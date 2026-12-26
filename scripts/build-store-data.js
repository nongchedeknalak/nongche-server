'use strict';
// Rebuild data/static/store/P_List.json and S_List.json from OLD/ catalog,
// keeping only products that can really be bought (active, price > 0,
// every bundled item exists in I_List.json).
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../data/static/store');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const items = new Set(rd('I_List.json').data.items.map((i) => i.shortCode));
const oldP = rd('OLD/P_List.json').data.productListing;
const oldS = rd('OLD/S_List.json').data.store;

const ok = (p) =>
  p.isActive &&
  Array.isArray(p.priceTags) && p.priceTags.length > 0 &&
  p.priceTags.every((t) => [1, 2, 4].includes(t.currencyType) && t.price > 0) &&
  Array.isArray(p.itemsInBundle) && p.itemsInBundle.length > 0 &&
  p.itemsInBundle.every((b) => items.has(b.shortCode));

const good = Object.values(oldP).filter(ok);
const ids = new Set(good.map((p) => p._id));
const productListing = {};
good.forEach((p, i) => { productListing[String(i)] = p; });

const store = oldS
  .map((s) => ({
    ...s,
    productListingOnShelf: (s.productListingOnShelf || []).filter((id) => ids.has(id)),
    productListingOnShelfWithTitle: (s.productListingOnShelfWithTitle || []).filter((p) => ids.has(p._id)),
  }))
  .filter((s) => s.productListingOnShelf.length > 0);

fs.writeFileSync(path.join(dir, 'P_List.json'), JSON.stringify({ data: { next: {}, previous: {}, totalDocument: good.length, productListing }, status: true }));
fs.writeFileSync(path.join(dir, 'S_List.json'), JSON.stringify({ data: { next: {}, previous: {}, store }, status: true }));
console.log('products', good.length, 'of', Object.keys(oldP).length, 'stores', store.map((s) => `${s.shortCode}:${s.productListingOnShelf.length}`).join(' '));
