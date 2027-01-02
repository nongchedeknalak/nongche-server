'use strict';
process.chdir(require('path').join(__dirname, '..'));
require('module-alias/register');
const assert = require('node:assert');
const Player = require('@models/player.model');
const repair = require('@services/repair.service');

let doc = { _id: 'p', steamId: '1', coin: 500, relicWear: { Relic_A: 3, Relic_B: 20 } };
Player.findById = async () => structuredClone(doc);
Player.findOneAndUpdate = async (filter, update) => {
  if (filter.coin && doc.coin < filter.coin.$gte) return null;
  doc.relicWear = update.$set.relicWear;
  doc.coin += update.$inc?.coin ?? 0;
  return structuredClone(doc);
};

(async () => {
  assert.equal(repair.quote(doc).cost, 23 * 50);
  await assert.rejects(repair.repairAll('p'), (e) => e.status === 402);
  assert.equal(doc.coin, 500);
  doc.coin = 2000;
  const r = await repair.repairAll('p');
  assert.deepEqual([r.cost, doc.coin, doc.relicWear], [1150, 850, {}]);
  await assert.rejects(repair.repairAll('p'), (e) => e.status === 409);
  doc.relicWear = { Relic_A: 5 };
  assert.equal((await repair.repairAll('p', { free: true })).cost, 0);
  assert.equal(doc.coin, 850);
  console.log('repair tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
