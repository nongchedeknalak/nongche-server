const router = require('express').Router();
const announcement = require('@controllers/announcement.controller');

const ADMIN_PAGE = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ประกาศ</title><style>
body{font-family:system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;background:#14161a;color:#e8e8ea}
input,textarea,select,button{width:100%;box-sizing:border-box;margin:4px 0 12px;padding:10px;border-radius:8px;border:1px solid #3a3f48;background:#1d2026;color:inherit;font:inherit}
button{background:#c0392b;border:0;cursor:pointer;font-weight:600}.row{display:flex;gap:8px}.row>*{flex:1}
.item{border:1px solid #3a3f48;border-radius:8px;padding:10px;margin:8px 0}.item small{opacity:.7}.item button{width:auto;margin:6px 0 0;padding:6px 12px}
</style></head><body><h2>ระบบประกาศ</h2>
<label>Admin key (ค่า ADMIN_KEY บน Render)</label><input id="key" type="password" autocomplete="off">
<label>หัวข้อ</label><input id="title" maxlength="120">
<label>ข้อความ</label><textarea id="message" rows="4" maxlength="2000"></textarea>
<div class="row"><div><label>ประเภท</label><select id="type"><option>info</option><option>warning</option><option>maintenance</option><option>event</option></select></div>
<div><label>หมดอายุ (ไม่ใส่ = จนกว่าจะลบ)</label><input id="endsAt" type="datetime-local"></div></div>
<button id="send">ส่งประกาศ</button><p id="msg"></p><h3>ประกาศทั้งหมด</h3><div id="list"></div>
<script>
const $=id=>document.getElementById(id);
const call=async(path,method,body)=>{const r=await fetch(path,{method,headers:{'content-type':'application/json','x-admin-key':$('key').value},body:body?JSON.stringify(body):undefined});return r.json();};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load(){const r=await call('/admin/announcements/list','POST');if(r.status!==1){$('list').textContent=r.error||'error';return;}
$('list').innerHTML=r.data.announcements.map(a=>'<div class="item"><b>'+esc(a.title||'(ไม่มีหัวข้อ)')+'</b> <small>'+esc(a.type)+(a.endsAt?' · ถึง '+new Date(a.endsAt).toLocaleString():'')+'</small><div>'+esc(a.message)+'</div><button data-id="'+a._id+'">ลบ</button></div>').join('')||'ยังไม่มี';}
$('send').onclick=async()=>{const body={title:$('title').value,message:$('message').value,type:$('type').value,endsAt:$('endsAt').value?new Date($('endsAt').value).toISOString():null};
const r=await call('/admin/announcements/create','POST',body);$('msg').textContent=r.status===1?'ส่งแล้ว':(r.error||'error');if(r.status===1){$('message').value='';$('title').value='';}load();};
$('list').onclick=async e=>{const id=e.target.dataset&&e.target.dataset.id;if(!id)return;await call('/admin/announcements/delete','POST',{id});load();};
$('key').onchange=load;
</script></body></html>`;

// Public (the game)
router.get('/live/announcement/get', announcement.getActive);
router.post('/live/announcement/get', announcement.getActive);

// Admin page + API (needs the x-admin-key header)
router.get('/admin/announcements', (req, res) => res.type('html').send(ADMIN_PAGE));
router.post('/admin/announcements/list', announcement.requireAdminKey, announcement.adminList);
router.post('/admin/announcements/create', announcement.requireAdminKey, announcement.adminCreate);
router.post('/admin/announcements/delete', announcement.requireAdminKey, announcement.adminDelete);

module.exports = router;
