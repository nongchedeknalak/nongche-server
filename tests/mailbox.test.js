'use strict';
const path = require('node:path');
process.env.MONGO_URI = process.env.MONGO_URI || 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias').addAliases({
  '@src': path.join(__dirname, '../src'), '@config': path.join(__dirname, '../src/config'),
  '@routes': path.join(__dirname, '../src/routes'), '@controllers': path.join(__dirname, '../src/controllers'),
  '@services': path.join(__dirname, '../src/services'), '@models': path.join(__dirname, '../src/models'),
  '@utils': path.join(__dirname, '../src/utils'), '@middleware': path.join(__dirname, '../src/middleware'),
  '@data': path.join(__dirname, '../data'),
});
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const Announcement = require('@models/announcement.model');
const Claim = require('@models/announcement-claim.model');
const Transaction = require('@models/transaction.model');
const Read = require('@models/announcement-read.model');
const inv = require('@services/inventory.service');
const svc = require('@services/announcement.service');

const chain = (v) => { const p = Promise.resolve(v); p.sort = () => p; p.limit = () => p; p.lean = () => p; return p; };

(async () => {
  const A = '76561198000000001'; const B = '76561198000000002';
  const annos = []; const reads = []; const claims = [];
  const pa = { _id: 'pa', steamId: A }; const pb = { _id: 'pb', steamId: B };
  const match = (a, f) => (!f._id || a._id === f._id) && (!f.targetSteamId || f.targetSteamId.$in.includes(a.targetSteamId ?? null));
  let n = 1;
  Announcement.create = async (d) => { const doc = { ...d, _id: String(n++).padStart(24, 'a'), claimedCount: 0, createdAt: new Date() }; annos.push(doc); return doc; };
  Announcement.find = (f) => chain(annos.filter((a) => match(a, f)));
  Announcement.findOne = (f) => chain(annos.find((a) => match(a, f)) ?? null);
  Player.exists = async (f) => ([A, B].includes(f.steamId) ? { _id: 1 } : null);
  Claim.find = (f) => chain(claims.filter((c) => c.playerId === f.playerId && f.announcementId.$in.includes(c.announcementId)));
  Read.find = (f) => chain(reads.filter((r) => r.playerId === f.playerId));
  Read.updateOne = async (f, u) => { let r = reads.find((x) => x.playerId === f.playerId && x.announcementId === f.announcementId); if (!r) { r = { ...f }; reads.push(r); } Object.assign(r, u.$set); };

  await assert.rejects(svc.create({ title: 't', message: 'm', targetSteamId: '123' }), { statusCode: 400 });
  await assert.rejects(svc.create({ title: 't', message: 'm', targetSteamId: '76561198000000009' }), { statusCode: 404 });

  const all = await svc.create({ title: 'all', message: 'm' });
  const mine = await svc.create({ title: 'mine', message: 'm', targetSteamId: A, rewards: { coin: 5 } });
  const ids = async (p) => (await svc.listMail(p)).mails.map((m) => m.title).sort();

  assert.deepEqual(await ids(pa), ['all', 'mine']);
  assert.deepEqual(await ids(pb), ['all'], 'other players do not see a private mail');
  assert.deepEqual((await svc.listActive(pa)).map((m) => m.title), ['all'], 'private mail is not a public announcement');
  await assert.rejects(svc.claim(pb, mine._id), { statusCode: 404 });
  await assert.rejects(svc.deleteMail(pb, mine._id), { statusCode: 404 });
  await assert.rejects(svc.deleteMail(pa, mine._id), { statusCode: 409 });

  claims.push({ playerId: 'pa', announcementId: mine._id });
  await svc.deleteMail(pa, mine._id);
  await svc.deleteMail(pa, all._id);
  assert.deepEqual(await ids(pa), []);
  assert.deepEqual(await ids(pb), ['all'], 'deleting only affects that player');
  console.log('mailbox tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
