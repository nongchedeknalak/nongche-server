'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const router = require('express').Router();
const Broadcast = require('@models/broadcast.model');
const { requireAdminKey } = require('@controllers/announcement.controller');

const MAX_LENGTH = 200;
const DEFAULT_MINUTES = 30;
const MAX_MINUTES = 7 * 24 * 60;

const latestActive = () => Broadcast.findOne({ endsAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();

// ข้อความประจำ: ขึ้นเองทุกแมตช์เมื่อไม่มีประกาศจากแอดมิน
// อ่านไฟล์ใหม่ทุกครั้ง แก้ข้อความแล้วไม่ต้องรีสตาร์ทเซิร์ฟเวอร์
const DEFAULT_FILE = path.join(__dirname, '..', '..', 'data', 'static', 'broadcast.json');

function defaultMessage() {
  try {
    const config = JSON.parse(fs.readFileSync(DEFAULT_FILE, 'utf8').replace(/^\uFEFF/, ''));
    const text = String(config.text ?? '').trim().slice(0, MAX_LENGTH);
    if (config.enabled === false || !text) return null;
    // รหัสเปลี่ยนตามข้อความ ข้อความใหม่จะถูกแสดงอีกครั้ง
    return { _id: `default-${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}`, text };
  } catch (err) {
    console.error('[broadcast] อ่าน broadcast.json ไม่ได้:', err.message);
    return null;
  }
}

// ---- ฝั่งเกม --------------------------------------------------------------
// เกมส่ง lang และ l (รหัสข้อความล่าสุดที่เห็นแล้ว)
//   200 { l, text } = มีข้อความใหม่ ให้แสดง
//   202 {}          = ยังไม่มี เกมจะรอ 5 วินาทีแล้วถามใหม่
// ห้ามตอบ 204 หรือ 200 ที่ text ว่าง เพราะเกมจะถามซ้ำทันทีไม่หยุด
let seen = false;
router.all(['/live/notification/api/messages', '/preview/notification/api/messages'], async (req, res) => {
  if (!seen) {
    seen = true;
    console.log(`[broadcast] เกมเรียกเข้ามาแล้ว: ${req.method} ${req.originalUrl}`);
  }
  res.set('Cache-Control', 'no-store');
  try {
    const lastId = String(req.query?.l ?? req.body?.l ?? '');
    const message = (await latestActive().catch(() => null)) ?? defaultMessage();
    if (!message || String(message._id) === lastId) return res.status(202).json({});
    return res.status(200).json({ l: String(message._id), text: message.text });
  } catch (err) {
    console.error('[broadcast]', err);
    return res.status(202).json({});
  }
});

// ---- ฝั่งแอดมิน ------------------------------------------------------------
const ok = (res, data) => res.json({ status: 1, data, error: null });
const fail = (res, code, error) => res.status(code).json({ status: 0, data: null, error });
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error('[broadcast/admin]', err);
    fail(res, 500, 'Internal error');
  }
};

router.post('/admin/broadcast/current', requireAdminKey, handle(async (_req, res) => {
  ok(res, { message: await latestActive() });
}));

router.post('/admin/broadcast/send', requireAdminKey, handle(async (req, res) => {
  const text = String(req.body?.text ?? '').replace(/\s+/g, ' ').trim();
  const minutes = Number(req.body?.minutes ?? DEFAULT_MINUTES);
  if (!text || text.length > MAX_LENGTH) return fail(res, 400, `ข้อความต้องมี 1-${MAX_LENGTH} ตัวอักษร`);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
    return fail(res, 400, `จำนวนนาทีต้องเป็น 1-${MAX_MINUTES}`);
  }
  const message = await Broadcast.create({ text, endsAt: new Date(Date.now() + minutes * 60000) });
  return ok(res, { message });
}));

router.post('/admin/broadcast/stop', requireAdminKey, handle(async (_req, res) => {
  await Broadcast.deleteMany({});
  ok(res, { stopped: true });
}));

const ADMIN_PAGE = `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ประกาศในเกม</title>
<style>
body{font-family:system-ui,Segoe UI,Tahoma,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;background:#14161a;color:#e8e8ea}
h1{font-size:20px} label{display:block;margin:12px 0 4px;font-size:13px;color:#aab}
input,textarea{width:100%;box-sizing:border-box;padding:8px;border:1px solid #3a3f4a;border-radius:6px;background:#1d2026;color:#eee;font:inherit}
button{padding:9px 16px;border:0;border-radius:6px;background:#3b82f6;color:#fff;font:inherit;cursor:pointer;margin:12px 8px 0 0}
button.del{background:#b33} #msg,#now{margin-top:14px;min-height:20px}
</style></head><body>
<h1>ประกาศในเกม (แถบข้อความบนจอ)</h1>
<label>รหัสแอดมิน (ADMIN_KEY)</label><input id="key" type="password" autocomplete="off">
<label>ข้อความ (ไม่เกิน ${MAX_LENGTH} ตัวอักษร)</label><textarea id="text" rows="3" maxlength="${MAX_LENGTH}"></textarea>
<label>แสดงได้นานกี่นาที</label><input id="minutes" type="number" min="1" max="${MAX_MINUTES}" value="${DEFAULT_MINUTES}">
<button id="send">ส่งประกาศ</button><button id="check">ดูข้อความปัจจุบัน</button><button id="stop" class="del">หยุดประกาศ</button>
<div id="msg"></div><div id="now"></div>
<script>
const $=id=>document.getElementById(id);
function say(t,bad){const m=$('msg');m.textContent=t;m.style.color=bad?'#f77':'#7d7'}
async function api(path,body){
  const r=await fetch('/admin/broadcast/'+path,{method:'POST',headers:{'Content-Type':'application/json','x-admin-key':$('key').value},body:JSON.stringify(body||{})});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j.data;
}
async function current(){
  const d=await api('current'); const m=d.message;
  $('now').textContent=m?'กำลังประกาศ: '+m.text+' (ถึง '+new Date(m.endsAt).toLocaleString()+')':'ตอนนี้ไม่มีประกาศ';
}
const run=fn=>async()=>{try{await fn()}catch(e){say(e.message,1)}};
$('send').onclick=run(async()=>{await api('send',{text:$('text').value,minutes:Number($('minutes').value)});say('ส่งแล้ว');await current()});
$('check').onclick=run(async()=>{await current();say('โหลดแล้ว')});
$('stop').onclick=run(async()=>{await api('stop');say('หยุดประกาศแล้ว');await current()});
</script></body></html>`;

router.get('/admin/broadcast', (_req, res) => {
  res.set('Cache-Control', 'no-store').type('html').send(ADMIN_PAGE);
});

module.exports = router;
