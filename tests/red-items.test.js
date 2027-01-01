'use strict';
// Works on a temporary copy of the project, so the real shop files stay untouched.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const cp = require('node:child_process');

const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'red-'));
for (const dir of ['src', 'data', 'scripts', 'package.json']) fs.cpSync(path.join(root, dir), path.join(tmp, dir), { recursive: true });
fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules')), path.join(tmp, 'node_modules'), 'junction');
fs.writeFileSync(path.join(tmp, 'check.js'), `
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias')(__dirname);
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const service = require('@services/purchase.service');
const util = require('@utils/red-items.util');
require('./scripts/red-items').updateCatalog();
const red = [...util.redItems()];
const inv = { items: ['A', red[0]], itemCounts: [1, 2], costumes: [red[1], 'B'] };
util.stripInventory(inv);
assert.deepEqual(inv, { items: ['A'], itemCounts: [1], costumes: ['B'] });
const doc = new Player({ steamId: '765', coin: 200000, amethyst: 5000, inventory: {} });
doc.save = async () => doc;
Player.findById = async () => doc;
Player.findOneAndUpdate = async (f, u) => { for (const [k, v] of Object.entries(u.$inc)) if (k === 'coin' || k === 'amethyst') doc[k] += v; return doc; };
(async () => {
  const done = await service.purchase(doc, { productListingId: 'XMASGREEDYPOTSPECIAL' });
  assert.equal(doc.coin, 0);
  assert.equal(Object.keys(done.itemAddResult).length, red.length);
  doc.inventory = {}; doc.markModified('inventory');
  await service.purchase(doc, { productListingId: 'Bundle_CPH_01', selectedPriceTagIndex: 1 });
  assert.equal(doc.amethyst, 0);
  await assert.rejects(service.purchase(doc, { productListingId: 'Item_Rattan_Amethyst' }), /not found/i);
  console.log('red items tests ok');
})().catch((err) => { console.error(err); process.exit(1); });
`);
const result = cp.spawnSync(process.execPath, ['check.js'], { cwd: tmp, encoding: 'utf8', timeout: 90000 });
process.stdout.write(result.stdout + result.stderr);
assert.equal(result.status, 0);
fs.rmSync(tmp, { recursive: true, force: true });
