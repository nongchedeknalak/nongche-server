'use strict';
const path = require('node:path');
require('module-alias').addAliases({
  '@src': path.join(__dirname, '../src'), '@routes': path.join(__dirname, '../src/routes'),
  '@controllers': path.join(__dirname, '../src/controllers'), '@services': path.join(__dirname, '../src/services'),
  '@models': path.join(__dirname, '../src/models'), '@utils': path.join(__dirname, '../src/utils'),
  '@middleware': path.join(__dirname, '../src/middleware'), '@data': path.join(__dirname, '../data'),
});
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const svc = require('@services/purchase.service');
const inv = require('@services/inventory.service');

const P = require('../data/static/store/P_List.json').data.productListing;
const list = Object.values(P);
assert.ok(list.length > 1000, 'shop is stocked');
const coinProd = list.find((p) => p.priceTags[0]?.currencyType === 1 && p.priceTags[0]?.price > 0 && p.priceTags[0]?.price <= 500 && !p.maxQuantityPerUser);
const limited = list.find((p) => p.priceTags[0]?.currencyType === 1 && p.maxQuantityPerUser === 1);

// in-memory player store emulating the atomic ops used by the service
const db = { _id: 'p1', coin: 1000, amethyst: 0, amulet: 0, inventory: { purchaseCounts: {} } };
Player.findOneAndUpdate = async (f, u) => {
  const field = Object.keys(u.$inc)[0];
  if (db[field] < f[field].$gte) return null;
  if (f.$or) {
    const key = Object.keys(f.$or[0])[0].split('.').pop();
    const cur = db.inventory.purchaseCounts[key];
    if (cur !== undefined && cur > f.$or[1][Object.keys(f.$or[1])[0]].$lte) return null;
    db.inventory.purchaseCounts[key] = (cur ?? 0) + Object.values(u.$inc)[1];
  }
  db[field] += u.$inc[field];
  return db;
};
Player.findById = async () => db;
Player.updateOne = async () => {};
inv.addItemToInventory = async (_d, id, n) => { db.got = db.got || {}; db.got[id] = (db.got[id] || 0) + n; };

(async () => {
  const r = await svc.purchase(db, { productListingId: coinProd._id, quantity: 2 });
  assert.equal(r.currentCurrency.coin, 1000 - coinProd.priceTags[0].price * 2);
  assert.ok(Object.keys(db.got).length > 0);
  await assert.rejects(svc.purchase(db, { productListingId: coinProd._id, quantity: 99999 }), { statusCode: 400 });
  await assert.rejects(svc.purchase(db, { productListingId: 'nope' }), { statusCode: 404 });
  db.coin = 0;
  await assert.rejects(svc.purchase(db, { productListingId: coinProd._id }), { statusCode: 402 });
  if (limited) {
    db.coin = 10 ** 9;
    await svc.purchase(db, { productListingId: limited._id });
    await assert.rejects(svc.purchase(db, { productListingId: limited._id }), { statusCode: 409 });
  }
  // currency packs credit the balance; owned items are not charged again
  db.coin = 1000; db.inventory.skins = [];
  Player.updateOne = async (_f, u) => { for (const [k, v] of Object.entries(u.$inc ?? {})) db[k] += v; };
  const before = db.coin;
  await svc.purchase(db, { shortCode: 'Bullet_Coin_rare3' });
  assert.equal(db.coin, before - 300 + 300);
  await assert.rejects(svc.purchase(db, { shortCode: 'Bundle_BulletToToken' }), { statusCode: 404 });
  db.inventory.skins = ['Skin_Tida_GoldenL']; db.amethyst = 10000;
  await assert.rejects(svc.purchase(db, { shortCode: 'Skin_Tida_GoldenL' }), { statusCode: 409 });
  assert.equal(db.amethyst, 10000);
  console.log('purchase tests ok');
})();
