'use strict';

const router = require('express').Router();
const ctrl = require('@controllers/announcement.controller');
const { verifySession, optionalSession } = require('@middleware/auth.middleware');

// Game side. get works with or without a token (with one, "claimed" is filled in).
router.all('/live/announcement/get', optionalSession, ctrl.getActive);
router.post('/live/announcement/claim', verifySession, ctrl.claim);

// Same thing through the mailbox (/live/mailbox/get itself is in misc.routes.js)
router.post(['/live/mailbox/claim', '/live/mailbox/receive', '/live/mailbox/reward/claim'], verifySession, ctrl.claim);
router.post('/live/mailbox/claimall', verifySession, ctrl.mailClaimAll);
router.post(['/live/mailbox/read', '/live/mailbox/open', '/live/mailbox/mark'], verifySession, ctrl.mailRead);
router.post(['/live/mailbox/delete', '/live/mailbox/remove'], verifySession, ctrl.mailDelete);
router.all(/^\/live\/mailbox\/(?!get)/, ctrl.mailProbe); // anything else the client calls shows up in the log

// Admin side
router.get('/admin/announcements', (_req, res) => {
  res.set('Cache-Control', 'no-store').type('html').send(ADMIN_PAGE);
});
router.post('/admin/announcements/list', ctrl.requireAdminKey, ctrl.adminList);
router.post('/admin/announcements/create', ctrl.requireAdminKey, ctrl.adminCreate);
router.post('/admin/announcements/delete', ctrl.requireAdminKey, ctrl.adminDelete);

const ADMIN_PAGE = `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>จัดการประกาศ</title>
<style>
body{font-family:system-ui,Segoe UI,Tahoma,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;background:#14161a;color:#e8e8ea}
h1{font-size:20px} label{display:block;margin:10px 0 4px;font-size:13px;color:#aab}
input,textarea,select{width:100%;box-sizing:border-box;padding:8px;border:1px solid #3a3f4a;border-radius:6px;background:#1d2026;color:#eee;font:inherit}
.row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px} .row2{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
button{padding:9px 16px;border:0;border-radius:6px;background:#3b82f6;color:#fff;font:inherit;cursor:pointer;margin-top:12px}
button.del{background:#b33;margin:0;padding:4px 10px} .card{border:1px solid #333845;border-radius:8px;padding:10px 12px;margin:10px 0;background:#1a1d23}
.muted{color:#8a90a0;font-size:12px} #msg{margin-top:10px;min-height:20px}
</style></head><body>
<h1>จัดการประกาศ และของรางวัล</h1>
<label>รหัสแอดมิน (ADMIN_KEY)</label><input id="key" type="password" autocomplete="off">
<button id="load">โหลดรายการ</button>
<h2 style="font-size:16px;margin-top:24px">สร้างประกาศใหม่</h2>
<label>ส่งถึง SteamID (เว้นว่าง = ส่งทุกคน)</label><input id="target" maxlength="17" inputmode="numeric">
<label>หัวข้อ</label><input id="title" maxlength="120">
<label>ข้อความ</label><textarea id="message" rows="4" maxlength="4000"></textarea>
<div class="row2"><div><label>ประเภท</label><select id="type"><option>info</option><option>event</option><option>reward</option><option>warning</option><option>maintenance</option></select></div>
<div><label>จำกัดจำนวนคนที่รับได้ (0 = ไม่จำกัด)</label><input id="maxClaims" type="number" min="0" value="0"></div></div>
<div class="row2"><div><label>เริ่มแสดง (เว้นว่าง = ทันที)</label><input id="startsAt" type="datetime-local"></div>
<div><label>หมดเวลา (เว้นว่าง = ไม่หมด)</label><input id="endsAt" type="datetime-local"></div></div>
<div class="row"><div><label>Coin</label><input id="coin" type="number" min="0" value="0"></div>
<div><label>Amethyst</label><input id="amethyst" type="number" min="0" value="0"></div>
<div><label>Amulet</label><input id="amulet" type="number" min="0" value="0"></div></div>
<label>ไอเทมที่แจก (บรรทัดละ 1 อย่าง: รหัส,จำนวน เช่น Skin_xxx,1)</label><textarea id="items" rows="3"></textarea>
<button id="create">สร้างประกาศ</button>
<div id="msg"></div>
<h2 style="font-size:16px;margin-top:24px">ประกาศทั้งหมด</h2><div id="list"></div>
<script>
const $=id=>document.getElementById(id);
function say(t,bad){const m=$('msg');m.textContent=t;m.style.color=bad?'#f77':'#7d7'}
async function api(path,body){
  const r=await fetch('/admin/announcements/'+path,{method:'POST',headers:{'Content-Type':'application/json','x-admin-key':$('key').value},body:JSON.stringify(body||{})});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j.data;
}
async function load(){
  try{const d=await api('list'); const box=$('list'); box.textContent='';
    for(const a of d.announcements){
      const c=document.createElement('div'); c.className='card';
      const t=document.createElement('b'); t.textContent='['+a.type+'] '+a.title; c.appendChild(t);
      const p=document.createElement('div'); p.textContent=a.message; c.appendChild(p);
      const r=a.rewards||{}; const parts=[]; if(r.coin)parts.push('coin '+r.coin); if(r.amethyst)parts.push('amethyst '+r.amethyst); if(r.amulet)parts.push('amulet '+r.amulet);
      for(const i of (r.items||[])) parts.push(i.shortCode+' x'+i.amount);
      const m=document.createElement('div'); m.className='muted';
      m.textContent='ถึง: '+(a.targetSteamId||'ทุกคน')+' | '+(parts.length?'รางวัล: '+parts.join(', ')+' | ':'')+'รับแล้ว '+(a.claimedCount||0)+(a.maxClaims?'/'+a.maxClaims:'')+' คน'+(a.endsAt?' | หมดเวลา '+new Date(a.endsAt).toLocaleString():''); c.appendChild(m);
      const b=document.createElement('button'); b.className='del'; b.textContent='ลบ';
      b.onclick=async()=>{ if(!confirm('ลบประกาศนี้?'))return; try{await api('delete',{id:a._id}); load()}catch(e){say(e.message,1)} }; c.appendChild(b);
      box.appendChild(c);
    }
    say('โหลดแล้ว '+d.announcements.length+' รายการ');
  }catch(e){say(e.message,1)}
}
$('load').onclick=load;
$('create').onclick=async()=>{
  const items=$('items').value.split('\\n').map(s=>s.trim()).filter(Boolean).map(l=>{const [c,n]=l.split(',');return{shortCode:(c||'').trim(),amount:Number((n||'1').trim())}});
  const body={targetSteamId:$('target').value.trim(),title:$('title').value,message:$('message').value,type:$('type').value,maxClaims:Number($('maxClaims').value||0),
    startsAt:$('startsAt').value?new Date($('startsAt').value).toISOString():null,endsAt:$('endsAt').value?new Date($('endsAt').value).toISOString():null,
    rewards:{coin:Number($('coin').value||0),amethyst:Number($('amethyst').value||0),amulet:Number($('amulet').value||0),items}};
  try{await api('create',body); say('สร้างแล้ว'); load()}catch(e){say(e.message,1)}
};
</script></body></html>`;

module.exports = router;
