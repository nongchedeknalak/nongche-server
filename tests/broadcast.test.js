'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x';
process.env.JWT_SECRET = 'test-secret-value'; process.env.ADMIN_KEY = 'test-admin-key';
require('module-alias/register');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const Broadcast = require('@models/broadcast.model');

let rows = [];
Broadcast.findOne = (q) => ({ sort: () => ({ lean: async () => rows.filter((r) => r.endsAt > q.endsAt.$gt).at(-1) ?? null }) });
Broadcast.create = async (d) => { const r = { _id: `id${rows.length + 1}`, ...d }; rows.push(r); return r; };
Broadcast.deleteMany = async () => { rows = []; };

const app = express();
app.use(express.json()); app.use(express.urlencoded({ extended: true }));
app.use('/', require('@routes/broadcast.routes'));

const server = app.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const game = (q = '', p = 'live') => fetch(`${base}/${p}/notification/api/messages${q}`);
  const admin = (path, body, key = 'test-admin-key') => fetch(`${base}/admin/broadcast/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': key }, body: JSON.stringify(body ?? {}),
  });
  try {
    // default message from data/static/broadcast.json
    let r = await game('?lang=th&l=');
    assert.equal(r.status, 200);
    const first = await r.json();
    assert.equal(first.text, JSON.parse(fs.readFileSync('data/static/broadcast.json', 'utf8')).text);
    assert.equal((await game(`?l=${first.l}`)).status, 202, 'default shows once');
    assert.equal((await admin('send', { text: 'x' }, 'wrong')).status, 401);
    assert.equal((await admin('send', { text: '  ' })).status, 400);
    assert.equal((await admin('send', { text: 'สวัสดีปีใหม่', minutes: 5 })).status, 200);
    r = await game(`?lang=th&l=${first.l}`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.deepEqual(body, { l: 'id1', text: 'สวัสดีปีใหม่' });
    assert.equal((await game(`?l=${body.l}`)).status, 202, 'same message is not repeated');
    assert.equal((await game('', 'preview')).status, 200);
    rows[0].endsAt = new Date(Date.now() - 1000);
    assert.equal((await (await game()).json()).l, first.l, 'after expiry the default returns');
    await admin('send', { text: 'ข้อความสอง' });
    await admin('stop');
    assert.equal((await (await game()).json()).l, first.l, 'after stop the default returns');
    const page = await fetch(`${base}/admin/broadcast`);
    const html = await page.text();
    new Function(html.split('<script>')[1].split('</script>')[0]); // page script parses
    console.log('broadcast tests ok');
  } catch (err) {
    console.error(err); process.exitCode = 1;
  } finally {
    server.close();
  }
});
