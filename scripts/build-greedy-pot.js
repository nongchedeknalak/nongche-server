'use strict';

// Fills the Greedy Pot with every "gold" skin = the top shop price tier
// (2,880 amethyst) in data/static/store/P_List.json.
// Run again after editing the shop:  node scripts/build-greedy-pot.js

const fs = require('node:fs');
const path = require('node:path');

const GOLD_PRICE = 2880;
const GOLD_CURRENCY_TYPE = 2;
const DUPLICATE_COIN = 750; // coin given back when the player already owns the skin
const PRICE_PER_OPEN = 1500; // coin

// Chances in percent; they add up to 100.
const GOLD_PERCENT = 5; // shared equally by all gold skins
// Pod Duang (Bullet_Coin_rareN) is paid out as coin right away.
const POD_DUANG_PERCENT = { 1: 40, 2: 25, 3: 15, 4: 10, 5: 5 };

const file = (p) => path.join(__dirname, '..', 'data', 'static', p);
const read = (p) => JSON.parse(fs.readFileSync(file(p), 'utf8').replace(/^\uFEFF/, ''));
const write = (p, data) => fs.writeFileSync(file(p), JSON.stringify(data, null, 2) + '\n');

const products = read('store/P_List.json').data.productListing;
const seen = new Set();
const items = [];

for (const p of products) {
  const code = p.shortCode ?? '';
  const isGold = (p.priceTags ?? []).some((t) => t.currencyType === GOLD_CURRENCY_TYPE && t.price === GOLD_PRICE);
  if (!code.startsWith('Skin_') || !isGold || /testing/i.test(code) || seen.has(code)) continue;
  seen.add(code);
  items.push({
    short_code: code,
    name: p.title,
    type: 'skin',
    rarity: '5',
    amount: 1,
    duplicate_exchange: { enable: true, short_code: 'coin', amount: DUPLICATE_COIN, type: 'currency' },
  });
}

if (items.length === 0) throw new Error('No gold skins found, files were not changed');

// gold skins share GOLD_PERCENT
for (const item of items) item.weight = GOLD_PERCENT / items.length;

// Pod Duang: how much coin each one is worth comes from the shop list
for (const [rare, percent] of Object.entries(POD_DUANG_PERCENT)) {
  const code = `Bullet_Coin_rare${rare}`;
  const coin = products.find((p) => p.shortCode === code)?.itemsInBundle?.find((b) => b.shortCode === 'Coin')?.amount;
  if (!coin) throw new Error(`${code} is missing in P_List.json`);
  items.push({
    short_code: code,
    name: `Bullet Coin (${rare})`,
    type: 'bullet_coin',
    rarity: String(rare),
    amount: 1,
    coin,
    weight: percent,
  });
}

const banner = read('gacha/banner_greedy.json');
banner.data.cost = { short_code: 'coin', amount: PRICE_PER_OPEN };
banner.data.items = items;
write('gacha/banner_greedy.json', banner);
write('pots/greedy.json', { data: { items } });

// New accounts must not start with these skins, or the pot only gives duplicates.
const template = read('player/PlayerTemplate.json');
const owned = template.inventory.skins;
template.inventory.skins = owned.filter((code) => !seen.has(code));
write('player/PlayerTemplate.json', template);

console.log(`Greedy Pot: ${seen.size} gold skins (${GOLD_PERCENT}%) + Pod Duang, ${PRICE_PER_OPEN} coin per open`);
console.log(`Removed ${owned.length - template.inventory.skins.length} gold skins from the new-player template`);
