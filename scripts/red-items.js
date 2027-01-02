'use strict';

// Run once with the server stopped:  node scripts/red-items.js
//   1. Bundle_CPH_01 = every red item + new description, price 200000 coin or 5000 amethyst
//   2. every other shop listing that contains a red item is closed
//   3. red items are taken away from all players
// Backups are written first.
// WARNING: running it again also takes red items back from players who bought the pack.
// Use  node scripts/red-items.js --shop-only  to update only the shop.
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
require('module-alias/register');
const { redItems, stripInventory, unequip } = require('@utils/red-items.util');

const PACK = 'Bundle_CPH_01';
const DESCRIPTION = 'ซื้อจะได้ของแดงทั้งหมด';
const PRICES = [{ currencyType: 1, price: 200000 }, { currencyType: 2, price: 5000 }];

function editJson(relative, change) {
  const file = path.join(ROOT, relative);
  const raw = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(`${file}.bak-red-${Date.now()}`, raw);
  const data = JSON.parse(raw.replace(/^\uFEFF/, ''));
  change(data);
  fs.writeFileSync(file, JSON.stringify(data, null, raw.trim().includes('\n') ? 2 : 0));
}

function updateCatalog() {
  const red = redItems();
  if (!red.size) throw new Error('red-items.json is missing or empty');
  const hasRed = (p) => (p.itemsInBundle ?? []).some((i) => red.has(i.shortCode));
  const makePack = (p) => {
    p.itemsInBundle = [...red].map((shortCode) => ({ shortCode, amount: 1 }));
    p.priceTags = PRICES.map((t) => ({ ...t }));
    p.discountPriceTags = [];
    p.isActive = true;
    p.description = DESCRIPTION;
    p.maxQuantityPerUser = 99999999999;
  };

  let closed = 0;
  let packs = 0;
  editJson('data/static/store/P_List.json', (data) => {
    for (const p of Object.values(data.data.productListing)) {
      if (p.shortCode === PACK) { makePack(p); packs++; }
      else if (hasRed(p) && p.isActive) { p.isActive = false; closed++; }
    }
  });
  editJson('data/static/store/S_List.json', (data) => {
    for (const store of data.data.store) {
      const shelf = store.productListingOnShelfWithTitle ?? [];
      const gone = new Set(shelf.filter((p) => p.shortCode !== PACK && hasRed(p)).map((p) => p._id));
      shelf.filter((p) => p.shortCode === PACK).forEach(makePack);
      store.productListingOnShelfWithTitle = shelf.filter((p) => !gone.has(p._id));
      store.productListingOnShelf = (store.productListingOnShelf ?? []).filter((id) => !gone.has(id));
    }
  });
  if (!packs) throw new Error(`${PACK} not found in P_List.json`);
  console.log(`shop: ${PACK} now has ${red.size} red items, closed ${closed} other listings`);
}

async function lockPlayers() {
  const mongoose = require('mongoose');
  const Player = require('@models/player.model');
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  const players = await Player.find({});
  const backup = [];
  const changed = [];
  for (const player of players) {
    const before = { characterSlot: structuredClone(player.toObject().characterSlot) };
    const removed = player.inventory ? stripInventory(player.inventory) : [];
    const unequipped = unequip(player.characterSlot);
    if (!removed.length && !unequipped) continue;
    backup.push({ steamId: player.steamId, removed, characterSlot: before.characterSlot });
    player.markModified('inventory');
    player.markModified('characterSlot');
    changed.push(player);
  }
  const file = path.join(ROOT, `red-items-backup-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(backup, null, 2));
  for (const player of changed) await player.save();
  console.log(`players: removed red items from ${changed.length}, backup: ${file}`);
  await mongoose.disconnect();
}

if (require.main === module) {
  (async () => {
    // database first: if it fails, the shop stays untouched
    if (!process.argv.includes('--shop-only')) await lockPlayers();
    updateCatalog();
  })().catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = { updateCatalog };
