'use strict';

// ใส่โค้ดแลกของ
//   ผู้เล่น : http://127.0.0.1:<PORT>/redeem        (ใส่ SteamID + โค้ด)
//   แอดมิน  : http://127.0.0.1:<PORT>/admin/redeem  (สร้าง/ลบโค้ด ใช้ ADMIN_KEY)
//   API จากเกม (มี session) : POST /live/redeem  { "code": "..." }
const router = require('express').Router();
const Player = require('@models/player.model');
const redeemService = require('@services/redeem.service');
const { requireAdminKey } = require('@controllers/announcement.controller');
const { verifySession, optionalSession } = require('@middleware/auth.middleware');
const immortalService = require('@services/immortal.service');
const repairService = require('@services/repair.service');

// พิมพ์ REPAIR ในช่องใส่โค้ดของเกม = จ่ายพดด้วงซ่อมเครื่องรางทั้งหมด (ใช้ซ้ำได้)
async function redeemOrRepair(player, rawCode) {
  if (String(rawCode ?? '').trim().toUpperCase() !== 'REPAIR') return redeemService.redeem(player, rawCode);
  try {
    const result = await repairService.repairAll(player._id);
    return { code: 'REPAIR', granted: { coin: 0, amethyst: 0, amulet: 0, items: [] }, ...result };
  } catch (err) {
    if (err instanceof repairService.RepairError) throw new redeemService.RedeemError(err.status, err.message);
    throw err;
  }
}

const handle = (fn) => async (req, res) => {
  try {
    return res.json({ status: 1, data: await fn(req), error: null });
  } catch (err) {
    if (!(err instanceof redeemService.RedeemError)) console.error('[redeem]', err);
    return res.status(err.status ?? 500).json({ status: 0, data: null, error: err.status ? err.message : 'Internal error' });
  }
};

// 10 tries per minute per computer, so codes cannot be guessed quickly.
const tries = new Map();
function limit(req, res, next) {
  const now = Date.now();
  const recent = (tries.get(req.ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return res.status(429).json({ status: 0, data: null, error: 'ลองบ่อยเกินไป รอ 1 นาที' });
  tries.set(req.ip, [...recent, now]);
  return next();
}

router.post('/redeem/api', limit, handle(async (req) => {
  const steamId = String(req.body?.steamId ?? '').trim();
  const player = /^7656\d{13}$/.test(steamId) ? await Player.findOne({ steamId }) : null;
  if (!player) throw new redeemService.RedeemError(404, 'ไม่พบผู้เล่น ใส่ SteamID 17 หลัก และต้องเคยเข้าเกมแล้ว');
  return redeemService.redeem(player, req.body?.code);
}));
router.post('/live/redeem', verifySession, limit, handle((req) => redeemOrRepair(req.player, req.body?.code)));

// The code box inside the game: { code, player_id, display_name, game_type }
router.post('/live/ogilvy/activate', limit, optionalSession, handle(async (req) => {
  const player = req.player ?? (await immortalService.findPlayer(req.body?.player_id));
  if (!player) throw new redeemService.RedeemError(404, 'ไม่พบผู้เล่น');
  try {
    return await redeemOrRepair(player, req.body?.code);
  } catch (err) {
    console.log(`[redeem] in-game refused (${req.body?.code}): ${err.message}`);
    throw err;
  }
}));

router.post('/admin/redeem/create', requireAdminKey, handle((req) => redeemService.create(req.body)));
router.post('/admin/redeem/list', requireAdminKey, handle(() => redeemService.list()));
router.post('/admin/redeem/delete', requireAdminKey, handle((req) => redeemService.remove(req.body?.code)));

const page = (title, body, script) => `<!doctype html><html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:sans-serif;max-width:520px;margin:30px auto;padding:0 16px;background:#111;color:#eee}
input,textarea,button{width:100%;box-sizing:border-box;padding:10px;margin:4px 0 12px;font-size:16px;background:#222;color:#eee;border:1px solid #555;border-radius:6px}
button{background:#8b1e1e;cursor:pointer}#out{white-space:pre-wrap}li button{width:auto;margin-left:8px;padding:2px 8px}</style></head>
<body><h2>${title}</h2>${body}<p id="out"></p><script>
const $=(id)=>document.getElementById(id);
async function call(url,body,key){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-admin-key':key||''},body:JSON.stringify(body)});return r.json();}
${script}
</script></body></html>`;

router.get('/redeem', (_req, res) => res.type('html').send(page('ใส่โค้ดแลกของ',
  '<label>SteamID (17 หลัก)</label><input id="sid"><label>โค้ด</label><input id="code"><button id="go">แลกรับ</button>',
  `$('go').onclick=async()=>{const r=await call('/redeem/api',{steamId:$('sid').value,code:$('code').value});
$('out').textContent=r.status===1?'รับของแล้ว ปิดเกมแล้วเปิดใหม่':r.error;};`)));

router.get('/admin/redeem', (_req, res) => res.type('html').send(page('จัดการโค้ด',
  `<label>ADMIN_KEY</label><input id="key" type="password">
<label>โค้ด</label><input id="code" placeholder="NEWYEAR2027">
<label>Coin</label><input id="coin" type="number" value="0"><label>Amethyst</label><input id="amethyst" type="number" value="0">
<label>Amulet</label><input id="amulet" type="number" value="0">
<label>ไอเทม (บรรทัดละ 1 อย่าง: ShortCode จำนวน)</label><textarea id="items" rows="3" placeholder="Default_Gacha 5"></textarea>
<label>ใช้ได้กี่คน (0 = ไม่จำกัด)</label><input id="max" type="number" value="0">
<label>หมดอายุในกี่วัน (0 = ไม่หมด)</label><input id="days" type="number" value="0">
<button id="make">สร้างโค้ด</button><button id="show">ดูโค้ดทั้งหมด</button><ul id="list"></ul>`,
  `async function show(){const r=await call('/admin/redeem/list',{},$('key').value);if(r.status!==1){$('out').textContent=r.error;return;}
$('list').replaceChildren(...r.data.map(c=>{const li=document.createElement('li');li.textContent=c.code+' ใช้แล้ว '+c.usedBy.length+'/'+(c.maxUses||'ไม่จำกัด');
const b=document.createElement('button');b.textContent='ลบ';b.onclick=async()=>{await call('/admin/redeem/delete',{code:c.code},$('key').value);show();};li.appendChild(b);return li;}));}
$('show').onclick=show;
$('make').onclick=async()=>{const items=$('items').value.split('\\n').map(l=>l.trim()).filter(Boolean).map(l=>{const [shortCode,amount]=l.split(/\\s+/);return {shortCode,amount:Number(amount||1)};});
const r=await call('/admin/redeem/create',{code:$('code').value,coin:+$('coin').value,amethyst:+$('amethyst').value,amulet:+$('amulet').value,items,maxUses:+$('max').value,days:+$('days').value},$('key').value);
$('out').textContent=r.status===1?'สร้างแล้ว: '+r.data.code:r.error;if(r.status===1)show();};`)));

module.exports = router;
