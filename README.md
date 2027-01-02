# HSHO API (nongche-server)

เซิร์ฟเวอร์ API สำหรับเกม **Home Sweet Home Online** เขียนด้วย Node.js + Express + MongoDB
รับคำขอจากเกมภายใต้เส้นทาง `/live/*`, `/logapi/v1/*` และ `/datasync/*` พร้อมหน้าแอดมินสำหรับจัดการผู้เล่น ประกาศ โค้ดแลกของ และข้อความ broadcast

> ชื่อแพ็กเกจ: `hsho-nongcheapi` · โดย NONGCHE · License: ISC

---

## สารบัญ

- [ความสามารถ](#ความสามารถ)
- [ความต้องการของระบบ](#ความต้องการของระบบ)
- [ติดตั้งและรัน](#ติดตั้งและรัน)
- [ตั้งค่า .env](#ตั้งค่า-env)
- [โครงสร้างโปรเจกต์](#โครงสร้างโปรเจกต์)
- [เส้นทาง API](#เส้นทาง-api)
- [หน้าแอดมิน](#หน้าแอดมิน)
- [สคริปต์ดูแลระบบ](#สคริปต์ดูแลระบบ)
- [ข้อมูลคงที่ (data/static)](#ข้อมูลคงที่-datastatic)
- [ทดสอบ](#ทดสอบ)
- [ความปลอดภัย](#ความปลอดภัย)
- [แก้ปัญหาเบื้องต้น](#แก้ปัญหาเบื้องต้น)

---

## ความสามารถ

- **ล็อกอินผ่าน Steam** ออก JWT session อายุ 24 ชั่วโมง (`POST /live/player/authen`)
- **คลังไอเท็ม**: ตัวละคร สกิน โปรไฟล์ สติกเกอร์ ช่องตัวละคร เพิ่ม/ลบไอเท็ม
- **ร้านค้า**: รายการสินค้า ซื้อ ขาย (ตั้งอัตราได้) และแท็กลิสต์
- **กาชา (Greedy Pot / Bullet Pot)** ผ่าน `/live/lootboxgo`
- **ระบบ Immortal**: ความคืบหน้าสกิน/เควสต์ (ปิดไว้เป็นค่าเริ่มต้น)
- **Hits** บันทึกและดึงข้อมูลการโจมตี
- **ผลจบเกม, ความคืบหน้าแมตช์, เลเวล, ซ่อมพระเครื่อง/relic**
- **Loadout** ซิงก์ผ่าน `/datasync/v1/*` เก็บใน MongoDB
- **ประกาศ/กล่องจดหมาย, Broadcast, โค้ดแลกของ**
- **หน้าแอดมิน** ดูสรุป ผู้เล่น log แบน/ปลดแบน แก้เหรียญ
- **Health check** ที่ `GET /health`

## ความต้องการของระบบ

- Node.js 18 ขึ้นไป (แนะนำ 20 LTS)
- MongoDB (เครื่องเอง หรือ Atlas)
- (ไม่บังคับ) Steam Web API key สำหรับยืนยัน ticket ของผู้เล่น

## ติดตั้งและรัน

```bash
git clone <repo-url>
cd nongche-server-main
npm install

# สร้างไฟล์ .env (ดูตัวอย่างด้านล่าง)
npm start          # รันจริง  -> node server.js
npm run dev        # โหมดพัฒนา -> nodemon server.js
```

เมื่อรันสำเร็จจะเห็นแบนเนอร์ และ `[Server] Running on port 3000` ตรวจสอบได้ที่ `http://localhost:3000/health`

## ตั้งค่า .env

ต้องมี 3 ตัวแรกเสมอ ไม่เช่นนั้นเซิร์ฟเวอร์จะไม่เริ่ม

```env
# --- จำเป็น ---
MONGO_URI=mongodb://127.0.0.1:27017
MONGO_DB_NAME=hsho
JWT_SECRET=ใส่ค่าสุ่มยาวๆ

# --- ทั่วไป ---
PORT=3000                 # หรือ API_PORT
NODE_ENV=production
VERSION=prod
STRICT_VERSION=false      # true = เวอร์ชันเกมต้องตรงกับเซิร์ฟเวอร์

# --- Steam ---
STEAM_API_KEY=            # ว่างได้ (ดู "ความปลอดภัย")
STEAM_APP_ID=2334220

# --- แอดมิน / GM ---
ADMIN_KEY=ใส่คีย์ยาวๆ      # ว่าง = ปิดหน้าแอดมินทั้งหมด
GM_STEAM_IDS=7656119xxxxxxxxxx,7656119yyyyyyyyyy   # ได้โพรไฟล์ GM ตอนเข้าเกม
DEVELOPERS=               # SteamID คั่นด้วย ,

> อย่า commit ไฟล์ `.env` ขึ้น git

## โครงสร้างโปรเจกต์

```
nongche-server-main/
├── server.js            # จุดเริ่มต้น: เชื่อม MongoDB แล้วเปิดพอร์ต
├── public/admin.html    # หน้าแอดมิน
├── src/
│   ├── config/          # ค่าคอนฟิก + feature flags
│   ├── routes/          # กำหนดเส้นทางทั้งหมด (index.js รวมไว้ที่เดียว)
│   ├── controllers/     # รับ-ส่ง request/response
│   ├── services/        # ตรรกะธุรกิจ (auth, ซื้อ-ขาย, inventory, redeem ฯลฯ)
│   ├── models/          # Mongoose: player, match, loadout, transaction, ...
│   ├── middleware/      # verifySession / optionalSession
│   ├── utils/           # ฟังก์ชันช่วย (level, red-items, static-json ฯลฯ)
│   └── Health.js        # GET /health
├── data/static/         # ไฟล์ JSON คงที่ที่เซิร์ฟเวอร์ตอบให้เกม
├── scripts/             # สคริปต์ดูแลข้อมูล รันด้วยมือ
└── tests/               # เทสต์ (รันด้วย node ตรงๆ)
```

ใช้ `module-alias` จึงเขียน `require('@services/...')`, `@models`, `@utils`, `@config` ได้

### รูปแบบ response

```json
{ "status": 1, "data": { }, "error": null }
```

ผิดพลาดจะได้ `status: 0` พร้อมข้อความใน `error` ส่วนเส้นทางที่ไม่รู้จักตอบ 404 และพิมพ์ชื่อ path ลงคอนโซลเพื่อช่วยดูว่าเกมเรียกอะไร

### การยืนยันตัวตน

ส่ง token ได้ 3 แบบ: header `Authorization: Bearer <token>`, header `x-access-token`, หรือ `session_token` ใน body
`verifySession` จะปฏิเสธถ้าไม่มี token หรือผู้เล่นถูกแบน ส่วน `optionalSession` ปล่อยผ่านได้ (ใช้กับ log ที่เกมไม่ส่ง token มา)

## เส้นทาง API

**ผู้เล่นและคลัง** (ต้องมี session ยกเว้น authen)

| Method | Path | หน้าที่ |
|---|---|---|
| POST | `/live/player/authen` | ล็อกอินด้วย Steam ticket |
| POST | `/live/player/inventory/getAll` | ดึงคลังทั้งหมด |
| POST | `/live/player/inventory/addItem`, `removeItem` | เพิ่ม/ลบไอเท็ม |
| POST | `/live/player/characterslot/get`, `edit` | ช่องตัวละคร |
| POST | `/live/player/profile/edit`, `sticker/edit` | โพรไฟล์ / สติกเกอร์ |
| POST | `/live/player/hits/add`, `hits/get` | ข้อมูล hits |
| POST | `/live/player/curserelic/get` | รายการ relic |

**เกมและร้านค้า**

| Method | Path | หน้าที่ |
|---|---|---|
| POST | `/live/player/gameplay/checkversion` | ตรวจเวอร์ชัน/สถานะเซิร์ฟเวอร์ |
| POST | `/live/player/getban` | เช็กสถานะแบน |
| POST | `/live/player/gameplay/endgameresult` | ส่งผลจบเกม |
| POST | `/live/productlisting/list`, `/live/item/listall`, `/live/store/list` | แคตตาล็อกร้าน |
| POST | `/live/store/productlisting/list/tag` | แท็กลิสต์ |
| POST | `/live/store/sell/quote`, `/live/store/sell` | ประเมิน/ขายคืน |
| POST | `/live/*purchas\|buy\|checkout*` | ซื้อสินค้า |
| POST | `/live/lootboxgo/api/open` | เปิดกาชา |
| GET | `/live/lootboxgo/api/items?loot_box_short_code=greedy` | รายการในกาชา |
| POST | `/live/immortal/player/get`, `getmatch`, `update` | ระบบ Immortal |
| POST | `/live/mailbox/get`, `claim`, `claimall`, `read` | กล่องจดหมาย |
| POST | `/live/redeem`, `/redeem/api` | แลกโค้ด |

**Log และซิงก์**

| Method | Path | หน้าที่ |
|---|---|---|
| POST | `/logapi/v1/add/ingame`, `matchlog`, `errorlog` | log จากเกม |
| POST | `/logapi/v1/check/penalty`, `serverdetect` | ตรวจบทลงโทษ |
| POST | `/datasync/v1/*` | loadout (เก็บใน MongoDB) |

อื่นๆ: `GET /` (ภาพแบนเนอร์เมนู), `GET /health`, `GET /redeem` (หน้าใส่โค้ดสำหรับผู้เล่น)

## หน้าแอดมิน

ทุกเส้นทางแอดมินใช้ header **`x-admin-key: <ADMIN_KEY>`** (เทียบแบบ timing-safe) ถ้าไม่ตั้ง `ADMIN_KEY` จะตอบ 503

| หน้าเว็บ | ใช้ทำอะไร |
|---|---|
| `/admin` | สรุประบบ ผู้เล่น log hits แก้ `coin`/`amethyst`/`amulet`/`role` แบน/ปลดแบน ซ่อมของ |
| `/admin/announcements` | สร้าง/ลบประกาศ |
| `/admin/broadcast` | ส่ง/หยุดข้อความ broadcast |
| `/admin/redeem` | สร้าง/ดู/ลบโค้ดแลกของ |

API ของหน้าแอดมิน เช่น `GET /admin/api/summary`, `/admin/api/players`, `PATCH /admin/api/players/:steamId`,
`POST|DELETE /admin/api/players/:steamId/ban`, `POST /admin/api/players/:steamId/repair`, `GET /admin/api/logs`, `GET /admin/api/hits`
และ GM: `POST /admin/gm/grant`, `/admin/gm/revoke`

แผงนี้ไม่เปิดให้ query MongoDB ตามใจชอบ และไม่แก้คลังทั้งหมดของผู้เล่น

## สคริปต์ดูแลระบบ

รันในโฟลเดอร์โปรเจกต์ ส่วนใหญ่ต้องมี `.env` ที่ชี้ MongoDB ได้

| สคริปต์ | หน้าที่ |
|---|---|
| `node scripts/build-store-data.js` | สร้าง `P_List.json` / `S_List.json` ใหม่จาก `store/OLD/` โดยเก็บเฉพาะสินค้าที่ซื้อได้จริง |
| `node scripts/apply-greedy-gold.js [minAmethyst]` | ย้ายสกินระดับทอง/legendary (ราคา amethyst ≥ ค่าที่กำหนด, ปกติ 1800) ออกจากร้านไปไว้ในกาชา Greedy |
| `node scripts/add-pot-pack.js` | เพิ่มแพ็กหม้อละโมบ 60 หม้อ ราคา 27,000 Coin (แก้ `PRICE` ในไฟล์แล้วรันใหม่ได้) |
| `node scripts/add-chrismas-rattan.js` | เพิ่มไอเท็ม `Item_Rattan_Chrismas` (รันซ้ำได้ มีไฟล์สำรอง `.bak-rattan`) |
| `node scripts/red-items.js [--shop-only]` | จัดแพ็ก Red items ในร้าน **และริบ Red items จากผู้เล่นทุกคน** |
| `node scripts/repair-relics.js <steamId\|all>` | ซ่อม relic ให้เต็มความทนทาน |
| `node scripts/reset-bullet-pots.js` | รีเซ็ตหม้อ Bullet ของผู้เล่นทุกคนเป็น 0 (สำรองเป็น `bullet-pots-backup.json`) |
| `node scripts/show-matchlogs.js` | ดึงรายงานแมตช์ล่าสุดออกเป็น `matchlogs.json` |
| `node scripts/test-match.js <steamId>` | จำลองการเล่น 1 แมตช์ เพื่อเช็กเลเวล/relic |

⚠️ **ก่อนรัน `red-items.js`, `reset-bullet-pots.js`, `apply-greedy-gold.js` ให้สำรองฐานข้อมูลและไฟล์ `data/static` ก่อนเสมอ**
`red-items.js` ควรรันครั้งเดียวตอนปิดเซิร์ฟเวอร์ รันซ้ำจะริบของจากคนที่ซื้อแพ็กไปแล้วด้วย

## ข้อมูลคงที่ (data/static)

ไฟล์ JSON ที่เซิร์ฟเวอร์ตอบให้เกมโดยตรง แก้แล้วมีผลหลังรีสตาร์ท (หรือตามที่โค้ดโหลด)

| โฟลเดอร์ | เนื้อหา |
|---|---|
| `inventory/` | ตัวละคร สกิน ไอเท็ม โพรไฟล์ สติกเกอร์ perks ฯลฯ |
| `store/` | แคตตาล็อกร้าน (`P_List`, `S_List`, `I_List`), `taglist/`, `OLD/` (ต้นฉบับ), `purchase.json` |
| `gacha/`, `pots/` | แบนเนอร์และอัตราของกาชา Greedy / Bullet |
| `player/` | เทมเพลตผู้เล่น ตารางเลเวล `level.json` `red-items.json` `curserelic.json` `immortal.json` |
| `exprk/` | ตาราง EXP/แรงก์ |
| `broadcast.json`, `images/` | ข้อความ broadcast และภาพแบนเนอร์เมนู |

## ทดสอบ

```bash
npm test
```

`npm test` รันเทสต์ 8 ไฟล์หลักตามที่ระบุใน `package.json` (characterslot, smoke, immortal-hits, immortal-wiring, auth-immortal-display, immortal-config-display, hit-menu, purchase)
ไฟล์อื่นใน `tests/` รันแยกได้ด้วย `node tests/<ชื่อไฟล์>.test.js` เช่น `sell`, `redeem`, `repair`, `broadcast`, `announcement`, `pot-pack`, `red-items`, `match-progress`

## ความปลอดภัย

- **ถ้าไม่ตั้ง `STEAM_API_KEY`** เซิร์ฟเวอร์จะอ่าน SteamID จาก ticket ที่ส่งมาโดยไม่ยืนยันกับ Steam และแม้มี key แต่เรียก Steam ไม่สำเร็จก็จะถอยกลับมาใช้วิธีเดิม ทำให้ปลอมตัวเป็นผู้เล่นอื่นได้ ถ้าเปิดให้คนทั่วไปใช้ ควรตั้ง key และพิจารณาเอา fallback ออก
- ตั้ง `JWT_SECRET` และ `ADMIN_KEY` เป็นค่าสุ่มยาว อย่าใช้ค่าตัวอย่าง (`secret`, `changeme`, `very-good-key`) — โค้ดมีรายการค่าอ่อนแอไว้ แต่ยังไม่บล็อก
- ใช้ HTTPS และจำกัดการเข้าถึง `/admin*` ที่ระดับเครือข่าย/reverse proxy เมื่อใช้งานจริง
- อย่าเผยแพร่ `.env`, ค่า `ADMIN_KEY` หรือภาพหน้าจอที่มีคีย์

## แก้ปัญหาเบื้องต้น

| อาการ | วิธีตรวจ |
|---|---|
| เซิร์ฟเวอร์ปิดทันทีโดยไม่มีข้อความ | ตรวจ `MONGO_URI` / `MONGO_DB_NAME` (ถ้าเชื่อมต่อไม่ได้ โปรเซสจะ exit โดยไม่พิมพ์ error) |
| `Missing required environment variables` | ขาด `MONGO_URI`, `MONGO_DB_NAME` หรือ `JWT_SECRET` ใน `.env` |
| เกมเข้าไม่ได้ ขึ้นว่าเวอร์ชันไม่ตรง | ตั้ง `STRICT_VERSION=false` หรือแก้ `serverVersion` ในฐานข้อมูล |
| หน้า `/admin` ตอบ 503 | ยังไม่ได้ตั้ง `ADMIN_KEY` |
| เกมเรียก path ที่ไม่รองรับ | ดูบรรทัด `[404] METHOD /path` ในคอนโซล |
