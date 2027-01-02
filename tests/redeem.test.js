'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
process.env.ADMIN_KEY = 'test-admin-key';
require('module-alias/register');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const express = require('express');
const Player = require('@models/player.model');
const RedeemCode = require('@models/redeem-code.model');

const sid = '76561198000000001';
const player = new Player({ steamId: sid, coin: 100, inventory: { items: [], itemCounts: [] } });
player.save = async () => player;
Player.findOne = async (f) => (f.steamId === sid ? player : null);
Player.findById = async () => player;
Player.updateOne = async (_f, u) => { for (const [k, v] of Object.entries(u.$inc)) player[k] += v; };

const codes = new Map();
RedeemCode.create = async (d) => {
  if (codes.has(d.code)) throw Object.assign(new Error('dup'), { code: 11000 });
  const doc = { ...d, usedBy: [] }; codes.set(d.code, doc); return doc;
};
RedeemCode.findOne = (f) => ({ lean: async () => structuredClone(codes.get(f.code) ?? null) });
RedeemCode.findOneAndUpdate = async (f, u) => {
  const d = codes.get(f.code);
  if (!d || d.usedBy.includes(f.usedBy.$ne) || (d.maxUses && d.usedBy.length >= d.maxUses)) return null;
  d.usedBy.push(u.$push.usedBy); return d;
};

const app = express();
app.use(express.json());
app.use('/', require('@routes'));
const server = app.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (url, body, key) => {
    const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'x-admin-key': key } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const make = (body) => post('/admin/redeem/create', body, 'test-admin-key');
  try {
    assert.equal((await post('/admin/redeem/create', { code: 'AAAA', coin: 1 })).status, 401);
    assert.equal((await make({ code: 'newyear', coin: 500, items: [{ shortCode: 'Default_Gacha', amount: 5 }] })).status, 200);
    assert.equal((await make({ code: 'BAD1', items: [{ shortCode: 'Nope_Item' }] })).status, 400);
    assert.equal((await make({ code: 'NEWYEAR', coin: 1 })).status, 409);
    const ok = await post('/redeem/api', { steamId: sid, code: ' newyear ' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(player.coin, 600);
    assert.deepEqual([...player.inventory.items], ['Default_Gacha']);
    assert.deepEqual([...player.inventory.itemCounts], [5]);
    assert.equal((await post('/redeem/api', { steamId: sid, code: 'NEWYEAR' })).status, 409);
    assert.equal((await post('/redeem/api', { steamId: sid, code: 'NOPE' })).status, 404);
    assert.equal(player.coin, 600);
    await make({ code: 'INGAME', coin: 50 });
    const game = await post('/live/ogilvy/activate', { code: 'ingame', player_id: [sid], display_name: 'x', game_type: 'hsho' });
    assert.equal(game.status, 200, JSON.stringify(game.body));
    assert.equal(game.body.status, 1);
    assert.equal(player.coin, 650);
    assert.equal((await post('/live/ogilvy/activate', { code: 'INGAME', player_id: sid })).status, 409);
    for (const url of ['/redeem', '/admin/redeem']) {
      const html = await (await fetch(base + url)).text();
      new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
    }
    console.log('redeem tests ok');
  } catch (err) {
    console.error(err); process.exitCode = 1;
  } finally {
    server.close(); setImmediate(() => process.exit());
  }
});
