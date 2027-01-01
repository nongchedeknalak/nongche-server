'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias/register');
const assert = require('node:assert/strict');
const express = require('express');
const Player = require('@models/player.model');
const auth = require('@middleware/auth.middleware');

const db = { _id: 'p', coin: 50000, amethyst: 0, amulet: 0, inventory: {}, markModified() {}, async save() { return this; } };
const get = (path) => path.split('.').reduce((o, k) => o?.[k], db);
const inc = (changes = {}) => {
  for (const [path, value] of Object.entries(changes)) {
    const keys = path.split('.'); const last = keys.pop();
    const target = keys.reduce((o, k) => (o[k] ??= {}), db);
    target[last] = (target[last] || 0) + value;
  }
};
const matches = (filter) => Object.entries(filter).every(([k, v]) => {
  if (k === '_id') return true;
  if (k === '$or') return v.some(matches);
  if (v?.$exists === false) return get(k) === undefined;
  if (v?.$gte !== undefined) return (get(k) ?? 0) >= v.$gte;
  if (v?.$lte !== undefined) return get(k) !== undefined && get(k) <= v.$lte;
  return get(k) === v;
});
Player.findById = () => Object.assign(Promise.resolve(db), { lean: async () => db });
Player.findOneAndUpdate = async (f, u) => (matches(f) ? (inc(u.$inc), db) : null);
Player.updateOne = async (_f, u) => inc(u.$inc);
auth.verifySession = (req, _res, next) => { req.player = db; next(); };

const app = express();
app.use(express.json());
app.use('/', require('@routes'));
const server = app.listen(0, async () => {
  const post = async (url, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  const buy = (productListingId) => post('/live/purchase', { productListingId });
  const count = () => db.inventory.itemCounts?.[db.inventory.items.indexOf('Default_Gacha')] ?? 0;
  try {
    assert.equal((await buy('XMASGREEDYPOTSPECIAL')).status, 200);
    assert.equal(db.coin, 47500); assert.equal(count(), 1);
    assert.equal((await buy('XMASGREEDYPOTSPECIAL3')).status, 200);
    assert.equal(db.coin, 20500); assert.equal(count(), 61);
    db.coin = 50000;
    assert.equal((await buy('XMASGREEDYPOTSPECIAL3')).status, 409, '60 pack only once');
    assert.equal(db.coin, 50000);
    const open = await post('/live/lootboxgo/api/open', { loot_box_short_code: 'Default_Gacha', amount: 10 });
    assert.equal(open.status, 200);
    assert.equal(count(), 51, 'opening uses bought pots');
    assert.ok(db.coin >= 51000 && db.coin <= 55000, 'Pod Duang adds coin');
    assert.ok(open.body.data.lootdrops.every((d) => d.short_code.startsWith('Bullet_Coin_rare')));
    const inventory = require('@services/inventory.service');
    assert.equal(inventory.getInventoryState(db).lootBoxAmount, 51);
    assert.equal(open.body.data.lootdrops[9].short_code, 'Bullet_Coin_rare5', '10th pot is guaranteed');
    assert.equal(open.body.data.untilGuarantee, 10);
    const all = await post('/live/player/inventory/getAll', {});
    assert.equal(all.body.data.inventory.Default_Gacha, 51);
    for (let i = 0; i < 2; i++) await post('/live/lootboxgo/api/open', { loot_box_short_code: 'Default_Gacha', amount: 25 });
    assert.equal(count(), 1);
    const coinBefore = db.coin;
    assert.equal((await post('/live/lootboxgo/api/open', { loot_box_short_code: 'greedy', amount: 2 })).status, 402, 'no coin fallback');
    assert.equal(db.coin, coinBefore);
    console.log('pot pack tests ok');
  } catch (err) {
    console.error(err); process.exitCode = 1;
  } finally {
    server.close(); setImmediate(() => process.exit());
  }
});
