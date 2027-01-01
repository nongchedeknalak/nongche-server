// เพิ่มไอเทม Item_Rattan_Chrismas เข้าเซิร์ฟเวอร์ โดยก๊อปข้อมูลจาก Item_Rattan_Amethyst
// วิธีรัน (ในโฟลเดอร์เซิร์ฟเวอร์):  node scripts/add-chrismas-rattan.js
// รันซ้ำได้ ไม่เพิ่มซ้ำ และสำรองไฟล์เดิมเป็น .bak-rattan
const fs = require('fs');
const path = require('path');

const OLD = 'Item_Rattan_Amethyst';
const NEW = 'Item_Rattan_Chrismas';
const NAME = 'Christmas Rattan';
const DATA = path.join(__dirname, '..', 'data', 'static');
const clone = (o) => JSON.parse(JSON.stringify(o));

function edit(rel, change) {
  const file = path.join(DATA, rel);
  const text = fs.readFileSync(file, 'utf8');
  const json = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!change(json)) return console.log('ข้าม (มีอยู่แล้ว):', rel);
  if (!fs.existsSync(file + '.bak-rattan')) fs.copyFileSync(file, file + '.bak-rattan');
  const indent = /\n( +|\t)/.exec(text);
  fs.writeFileSync(file, JSON.stringify(json, null, indent ? indent[1] : undefined));
  console.log('เพิ่มแล้ว:', rel);
}

function need(value, what) {
  if (!value) throw new Error('ไม่พบ ' + what);
  return value;
}

// รายการไอเทมทั้งหมดของเกม
edit('store/I_List.json', (j) => {
  const items = j.data.items;
  if (items.some((i) => i.shortCode === NEW)) return false;
  const item = clone(need(items.find((i) => i.shortCode === OLD), OLD + ' ใน I_List.json'));
  Object.assign(item, { _id: '6957c0de0000000000000101', shortCode: NEW, title: NAME, description: NAME });
  items.push(item);
  return true;
});

// สินค้าในร้าน (ราคาเท่า Amethyst)
edit('store/P_List.json', (j) => {
  const list = j.data.productListing;
  if (list.some((p) => p.shortCode === NEW)) return false;
  const product = clone(need(list.find((p) => p.shortCode === OLD), OLD + ' ใน P_List.json'));
  Object.assign(product, { _id: '6957c0de0000000000000102', shortCode: NEW, title: NEW, description: NEW });
  product.itemsInBundle = [{ shortCode: NEW, amount: 1 }];
  list.push(product);
  if (typeof j.data.totalDocument === 'number') j.data.totalDocument += 1;
  return true;
});

// คลังคอสเมติก
edit('inventory/S_Cosmetic.json', (j) => {
  // หา object ที่มี Amethyst อยู่ แล้วเพิ่มตัวใหม่ไว้ข้างกัน
  const find = (o) => {
    if (!o || typeof o !== 'object') return null;
    if (Object.prototype.hasOwnProperty.call(o, OLD)) return o;
    for (const v of Object.values(o)) { const r = find(v); if (r) return r; }
    return null;
  };
  const box = need(find(j), OLD + ' ใน S_Cosmetic.json');
  if (NEW in box) return false;
  box[NEW] = box[OLD];
  return true;
});

// ผู้เล่นใหม่ได้ไอเทมนี้ (เหมือน Amethyst)
edit('player/PlayerTemplate.json', (j) => {
  let changed = false;
  const walk = (o) => {
    if (Array.isArray(o)) {
      if (o.includes(OLD) && !o.includes(NEW)) { o.push(NEW); changed = true; }
      const skin = o.find((x) => x && x.skin_shortcode === OLD);
      if (skin && !o.some((x) => x && x.skin_shortcode === NEW)) {
        o.push(Object.assign(clone(skin), { skin_shortcode: NEW }));
        changed = true;
      }
    }
    if (o && typeof o === 'object') Object.values(o).forEach(walk);
  };
  walk(j);
  return changed;
});

console.log('เสร็จแล้ว ให้ปิดแล้วเปิดเซิร์ฟเวอร์ใหม่');
