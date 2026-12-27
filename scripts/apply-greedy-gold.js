'use strict';
// Moves gold/legendary skins out of the shop and into the Greedy Pot.
// The catalog has no rarity field, so "gold/legendary" = skin products whose
// amethyst price is >= MIN_AMETHYST (default 1800, the two highest price tiers).
// Usage: node scripts/apply-greedy-gold.js [minAmethyst]
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../data/static');
const MIN = Number(process.argv[2] || process.env.GOLD_MIN_AMETHYST || 1800);
const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const wr = (f, o) => fs.writeFileSync(path.join(dir, f), JSON.stringify(o));

const P = rd('store/P_List.json');
const prods = Object.values(P.data.productListing);
const isGold = (p) => {
  if (!p.tags?.includes('skin') || !Array.isArray(p.itemsInBundle) || p.itemsInBundle.length !== 1) return false;
  if (!/^Skin_/.test(p.itemsInBundle[0].shortCode)) return false;
  const t = p.priceTags?.[0];
  return !!t && t.currencyType === 2 && t.price >= MIN;
};
const gold = prods.filter(isGold);
const goldCodes = new Map();
gold.forEach((p) => { if (!goldCodes.has(p.itemsInBundle[0].shortCode)) goldCodes.set(p.itemsInBundle[0].shortCode, p.title); });

// 1) close them in the shop
const goldIds = new Set(gold.map((p) => p._id));
gold.forEach((p) => { p.isActive = false; });
wr('store/P_List.json', P);
const S = rd('store/S_List.json');
for (const s of S.data.store) {
  s.productListingOnShelf = (s.productListingOnShelf || []).filter((id) => !goldIds.has(id));
  s.productListingOnShelfWithTitle = (s.productListingOnShelfWithTitle || []).filter((p) => !goldIds.has(p._id));
}
wr('store/S_List.json', S);

// 2) put exactly those skins in the Greedy Pot
const items = [...goldCodes].map(([short_code, name]) => ({
  short_code, name, type: 'skin', rarity: '5',
  duplicate_exchange: { enable: true, short_code: 'coin', amount: 500, type: 'currency' },
}));
wr('pots/greedy.json', { data: { items } });
const B = rd('gacha/banner_greedy.json');
B.data.items = items;
wr('gacha/banner_greedy.json', B);
console.log(`threshold ${MIN} amethyst: ${gold.length} shop listings closed, ${items.length} skins in Greedy Pot`);
