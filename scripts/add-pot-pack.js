// เพิ่มแพ็ก "หม้อละโมบ 60 หม้อ" เข้าร้านค้า ราคา 27,000 Coin
// วิธีรัน (ในโฟลเดอร์เซิร์ฟเวอร์):  node scripts/add-pot-pack.js
// อยากเปลี่ยนราคา ให้แก้ PRICE แล้วรันใหม่
'use strict';

const fs = require('fs');
const path = require('path');

const CODE = 'Greedy_Pot_60';
const DRAWS = 60;
const PRICE = 27000;
const CURRENCY = 1; // 1 = Coin, 2 = Amethyst, 4 = Amulet

const file = path.join(__dirname, '..', 'data', 'static', 'store', 'P_List.json');
const text = fs.readFileSync(file, 'utf8');
const json = JSON.parse(text.replace(/^\uFEFF/, ''));
const list = json.data.productListing;

const product = {
  _id: '6957c0de0000000000000060',
  title: 'Greedy Pot - 60 Draws',
  description: 'Greedy Pot - 60 Draws',
  shortCode: CODE,
  steamProductId: null,
  imageURL: '',
  tags: ['bundle'],
  isActive: true,
  itemsInBundle: [{ amount: DRAWS, shortCode: 'Greedy_Pot_Ticket' }],
  maxQuantityPerUser: 1, // เซิร์ฟเวอร์จำกัดเปิดหม้อคนละ 60 ครั้ง
  priceTags: [{ currencyType: CURRENCY, price: PRICE }],
  discountPriceTags: [],
  listingPolicy: { type: 1, startAt: '2027-01-01T00:00:00+07:00' },
  discountPolicy: {},
  createdAt: '2027-01-01T00:00:00+07:00',
};

const index = list.findIndex((p) => p.shortCode === CODE);
if (index >= 0) list[index] = product;
else {
  list.push(product);
  if (typeof json.data.totalDocument === 'number') json.data.totalDocument += 1;
}

if (!fs.existsSync(file + '.bak-potpack')) fs.copyFileSync(file, file + '.bak-potpack');
const indent = /\n( +|\t)/.exec(text);
fs.writeFileSync(file, JSON.stringify(json, null, indent ? indent[1] : undefined));
console.log(`${index >= 0 ? 'อัปเดต' : 'เพิ่ม'}แพ็ก ${CODE}: ${DRAWS} หม้อ ราคา ${PRICE}`);
console.log('ให้ปิดแล้วเปิดเซิร์ฟเวอร์ใหม่');
