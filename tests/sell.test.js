'use strict';
const path = require('node:path');
process.env.MONGO_URI = process.env.MONGO_URI || 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias').addAliases({
  '@src': path.join(__dirname, '../src'), '@config': path.join(__dirname, '../src/config'),
  '@routes': path.join(__dirname, '../src/routes'), '@controllers': path.join(__dirname, '../src/controllers'),
  '@services': path.join(__dirname, '../src/services'), '@models': path.join(__dirname, '../src/models'),
  '@utils': path.join(__dirname, '../src/utils'), '@middleware': path.join(__dirname, '../src/middleware'),
  '@data': path.join(__dirname, '../data'),
});
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const Transaction = require('@models/transaction.model');
const svc = require('@services/sell.service');
const inv = require('@services/inventory.service');

(async () => {
  // pick one skin and one consumable item that the shop sells singly
  const plist = require('../data/static/store/P_List.json').data.productListing;
  const single = plist.filter((p) => p.isActive && p.itemsInBundle.length === 1 && (p.itemsInBundle[0].amount || 1) === 1 && p.priceTags[0]?.currencyType === 1 && p.priceTags[0].price >= 100);
  const skin = single.map((p) => p.itemsInBundle[0].shortCode).find((c) => inv.resolveInventoryCategory(c) === 'skins');
  const stack = single.map((p) => p.itemsInBundle[0].shortCode).find((c) => inv.resolveInventoryCategory(c) === 'items');
  assert.ok(skin, 'found a sellable skin in the shop');

  const db = { _id: 'p1', steamId: '7656', coin: 10, amethyst: 0, amulet: 0,
    inventory: { skins: ['Skin_A', skin, 'Skin_B'], items: stack ? ['X', stack] : ['X'], itemCounts: stack ? [1, 5] : [1] } };
  const logs = [];
  Player.findById = async () => JSON.parse(JSON.stringify(db));
  Transaction.create = async (d) => { logs.push(d); };
  let racing = null;
  Player.updateOne = async (f, u) => {
    if (racing) { const r = racing; racing = null; await r(); }
    for (const [k, v] of Object.entries(f)) {
      if (k === '_id') continue;
      const cur = k.split('.').reduce((o, x) => o?.[x], db);
      if (JSON.stringify(cur) !== JSON.stringify(v)) return { matchedCount: 0 };
    }
    for (const [k, v] of Object.entries(u.$set ?? {})) { const ks = k.split('.'); const last = ks.pop(); ks.reduce((o, x) => o[x], db)[last] = v; }
    for (const [k, v] of Object.entries(u.$inc ?? {})) db[k] += v;
    return { matchedCount: 1 };
  };

  const quote = await svc.quote(skin);
  const shop = single.find((p) => p.itemsInBundle[0].shortCode === skin).priceTags[0].price;
  assert.equal(quote.unitPrice, Math.floor(shop * 0.3));
  assert.ok(quote.unitPrice < shop, 'selling pays less than buying');

  // sell a skin
  const r = await svc.sell(db, { itemId: skin });
  assert.equal(r.sold.total, quote.unitPrice);
  assert.equal(db.coin, 10 + quote.unitPrice);
  assert.ok(!db.inventory.skins.includes(skin) && db.inventory.skins.length === 2);
  assert.equal(logs.length, 1);

  // selling it again fails; unknown item fails
  await assert.rejects(svc.sell(db, { itemId: skin }), { statusCode: 404 });
  await assert.rejects(svc.sell(db, { itemId: 'Skin_NotInShop' }), { statusCode: 400 });
  await assert.rejects(svc.sell(db, {}), { statusCode: 400 });
  await assert.rejects(svc.sell(db, { itemId: skin, quantity: 0 }), { statusCode: 400 });
  // characters can never be sold
  await assert.rejects(svc.sell(db, { itemId: 'Hunter_Pray' }), { statusCode: 403 });

  // stackable items
  if (stack) {
    const q2 = await svc.quote(stack);
    const before = db.coin;
    await assert.rejects(svc.sell(db, { itemId: stack, quantity: 6 }), { statusCode: 409 });
    await svc.sell(db, { itemId: stack, quantity: 2 });
    assert.equal(db.inventory.itemCounts[db.inventory.items.indexOf(stack)], 3);
    assert.equal(db.coin, before + q2.unitPrice * 2);
    await svc.sell(db, { itemId: stack, quantity: 3 });
    assert.ok(!db.inventory.items.includes(stack), 'stack removed at zero');
    assert.equal(db.inventory.items.length, db.inventory.itemCounts.length);
  }

  // race: inventory changes between read and write -> retried, not double-paid
  db.inventory.skins = ['Skin_A', skin];
  const coinBefore = db.coin;
  racing = async () => { db.inventory.skins = ['Skin_A']; }; // someone else already sold it
  await assert.rejects(svc.sell(db, { itemId: skin }), { statusCode: 404 });
  assert.equal(db.coin, coinBefore, 'no money for an item that was already gone');

  console.log('sell tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
