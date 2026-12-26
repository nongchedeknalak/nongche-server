'use strict';
const path = require('node:path');
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias').addAliases({
  '@config': path.join(__dirname, '../src/config'), '@controllers': path.join(__dirname, '../src/controllers'),
  '@services': path.join(__dirname, '../src/services'), '@models': path.join(__dirname, '../src/models'),
  '@utils': path.join(__dirname, '../src/utils'), '@data': path.join(__dirname, '../data'),
});
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const inv = require('@services/inventory.service');
const { OpenLootBox } = require('@controllers/gacha.controller');
const banner = require('../data/static/gacha/banner_greedy.json');

(async () => {
  const me = { _id: 'p', coin: 3000, inventory: { skins: [] } };
  let fail = false;
  Player.findOneAndUpdate = async (f, u) => { if (me.coin < f.coin.$gte) return null; me.coin += u.$inc.coin; return me; };
  Player.findById = async () => me;
  Player.updateOne = async (_f, u) => { for (const [k, v] of Object.entries(u.$inc)) me[k] += v; };
  inv.addItemToInventory = async (p, code) => { if (fail) throw new Error('boom'); p.inventory.skins.push(code); };

  const open = async (amount, code = 'greedy') => {
    const out = { code: 0, body: null };
    const res = { status(c) { out.code = c; return this; }, json(b) { out.body = b; return this; } };
    await OpenLootBox({ body: { loot_box_short_code: code, amount }, player: me }, res);
    return out;
  };

  const gold = banner.data.items.filter((i) => i.short_code.startsWith('Skin_'));
  const podDuang = banner.data.items.filter((i) => i.coin);
  assert.equal(gold.length, 217); assert.equal(podDuang.length, 5);
  assert.equal(banner.data.cost.amount, 1500);
  assert.equal(Math.round(banner.data.items.reduce((s, i) => s + i.weight, 0)), 100);

  assert.equal((await open(1, 'nope')).code, 400);
  assert.equal((await open(3)).code, 400, 'not enough coin');
  assert.equal(me.coin, 3000);

  Math.random = () => 0; // first gold skin
  await open(1);
  assert.equal(me.coin, 1500); assert.deepEqual(me.inventory.skins, [gold[0].short_code]);
  const d = await open(1); // same skin again
  assert.equal(d.body.data.lootdrops[0].is_dup, true); assert.equal(me.coin, 750);

  me.coin = 1500; Math.random = () => 0.999999; // last entry = Pod Duang (5)
  const c = await open(1);
  assert.equal(c.body.data.lootdrops[0].short_code, 'Bullet_Coin_rare5');
  assert.equal(me.coin, 500); assert.equal(me.inventory.skins.length, 1);

  me.coin = 1500; me.inventory.skins = []; fail = true; console.error = () => {};
  Math.random = () => 0;
  await open(1);
  assert.equal(me.coin, 1500, 'refunded when the skin could not be given');
  console.log('greedy pot tests ok');
})().catch((e) => { console.log(e); process.exit(1); });
