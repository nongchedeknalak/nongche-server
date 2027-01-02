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
  const annos = []; const claims = []; const logs = [];
  const players = { p1: { _id: 'p1', steamId: '1', coin: 0, amethyst: 0, amulet: 0, items: [] },
                    p2: { _id: 'p2', steamId: '2', coin: 0, amethyst: 0, amulet: 0, items: [] } };
  let nextId = 1; let failItem = false;
  Announcement.create = async (d) => { const doc = { ...d, _id: String(nextId++).padStart(24, 'a'), claimedCount: 0, createdAt: new Date() }; annos.push(doc); return doc; };
  Announcement.find = () => chain(annos.filter((a) => a.active && (!a.startsAt || a.startsAt <= new Date()) && (!a.endsAt || a.endsAt > new Date())));
  Announcement.findOne = (f) => chain(annos.find((a) => a._id === f._id && a.active && (!a.endsAt || a.endsAt > new Date())) ?? null);
  Announcement.findOneAndUpdate = async (f, u) => { const a = annos.find((x) => x._id === f._id); if (!a || a.claimedCount >= a.maxClaims) return null; a.claimedCount += u.$inc.claimedCount; return a; };
  Announcement.updateOne = async (f, u) => { const a = annos.find((x) => x._id === f._id); a.claimedCount += u.$inc.claimedCount; };
  Announcement.findOneAndDelete = async (f) => { const i = annos.findIndex((a) => a._id === f._id); return i < 0 ? null : annos.splice(i, 1)[0]; };
  Claim.create = async (d) => { if (claims.some((c) => c.announcementId === d.announcementId && c.playerId === d.playerId)) { const e = new Error('dup'); e.code = 11000; throw e; } claims.push({ ...d }); };
  Claim.deleteOne = async (f) => { const i = claims.findIndex((c) => c.announcementId === f.announcementId && c.playerId === f.playerId); if (i >= 0) claims.splice(i, 1); };
  Claim.updateOne = async () => {};
  Claim.find = (f) => chain(claims.filter((c) => c.playerId === f.playerId));
  Player.findById = async (id) => players[id];
  Player.updateOne = async (f, u) => { for (const [k, v] of Object.entries(u.$inc ?? {})) players[f._id][k] += v; };
  Transaction.create = async (d) => { logs.push(d); };
  inv.addItemToInventory = async (doc, code, n) => { if (failItem) throw new Error('boom'); doc.items.push([code, n]); };

  // validation
  await assert.rejects(svc.create({ title: '', message: 'x' }), { statusCode: 400 });
  await assert.rejects(svc.create({ title: 't', message: 'm', rewards: { coin: -5 } }), { statusCode: 400 });
  await assert.rejects(svc.create({ title: 't', message: 'm', rewards: { items: [{ shortCode: 'bad code!', amount: 1 }] } }), { statusCode: 400 });
  await assert.rejects(svc.create({ title: 't', message: 'm', startsAt: '2030-01-02', endsAt: '2030-01-01' }), { statusCode: 400 });

  const plain = await svc.create({ title: 'ปิดปรับปรุง', message: 'พรุ่งนี้', type: 'maintenance' });
  const gift = await svc.create({ title: 'แจกของ', message: 'รับเลย', type: 'reward', maxClaims: 1, rewards: { coin: 500, amulet: 3, items: [{ shortCode: 'Skin_Gift_A', amount: 1 }] } });
  const expired = await svc.create({ title: 'old', message: 'old', endsAt: new Date(Date.now() - 1000).toISOString(), startsAt: new Date(Date.now() - 5000).toISOString(), rewards: { coin: 1 } });

  const list1 = await svc.listActive(players.p1);
  assert.equal(list1.length, 2, 'expired one is hidden');
  assert.equal(list1.find((a) => a.id === gift._id).claimable, true);
  assert.equal(list1.find((a) => a.id === plain._id).rewards, null);

  // no reward / bad id / expired
  await assert.rejects(svc.claim(players.p1, plain._id), { statusCode: 400 });
  await assert.rejects(svc.claim(players.p1, 'zzz'), { statusCode: 400 });
  await assert.rejects(svc.claim(players.p1, expired._id), { statusCode: 404 });

  // first claim works
  const r = await svc.claim(players.p1, gift._id);
  assert.equal(players.p1.coin, 500); assert.equal(players.p1.amulet, 3);
  assert.deepEqual(players.p1.items, [['Skin_Gift_A', 1]]);
  assert.equal(r.granted.coin, 500);
  assert.equal(logs.length, 1);
  // same player again -> refused, nothing granted twice
  await assert.rejects(svc.claim(players.p1, gift._id), { statusCode: 409 });
  assert.equal(players.p1.coin, 500);
  // stock of 1 is gone for p2, and p2 can claim again later (claim record released)
  await assert.rejects(svc.claim(players.p2, gift._id), { statusCode: 409 });
  assert.equal(players.p2.coin, 0);
  assert.equal(claims.filter((c) => c.playerId === 'p2').length, 0);
  assert.equal(gift.claimedCount, 1);
  const list2 = await svc.listActive(players.p1);
  assert.equal(list2.find((a) => a.id === gift._id).claimed, true);
  assert.equal(list2.find((a) => a.id === gift._id).claimable, false);

  // grant failure: claim released, stock returned, retry possible
  const gift2 = await svc.create({ title: 'g2', message: 'm', maxClaims: 5, rewards: { coin: 10, items: [{ shortCode: 'Item_X', amount: 1 }] } });
  failItem = true;
  await assert.rejects(svc.claim(players.p2, gift2._id), { statusCode: 500 });
  assert.equal(gift2.claimedCount, 0); assert.equal(players.p2.coin, 0);
  failItem = false;
  await svc.claim(players.p2, gift2._id);
  assert.equal(players.p2.coin, 10);

  // two simultaneous claims by the same player -> exactly one succeeds
  const gift3 = await svc.create({ title: 'g3', message: 'm', rewards: { coin: 7 } });
  players.p1.coin = 0;
  const res = await Promise.allSettled([svc.claim(players.p1, gift3._id), svc.claim(players.p1, gift3._id)]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(players.p1.coin, 7);

  // mailbox view
  const reads = [];
  Read.create = async (d) => { if (reads.some((r) => r.announcementId === d.announcementId && r.playerId === d.playerId)) { const e = new Error('dup'); e.code = 11000; throw e; } reads.push(d); };
  Read.find = (f) => chain(reads.filter((r) => r.playerId === f.playerId));
  const box = await svc.listMail(players.p2);
  const mGift = box.mails.find((m) => m.id === gift._id);
  assert.equal(mGift.title, 'แจกของ'); assert.equal(mGift.content, 'รับเลย');
  assert.equal(mGift.hasReward, true); assert.ok(mGift.attachments.some((a) => a.shortCode === 'Skin_Gift_A'));
  const mPlain = box.mails.find((m) => m.id === plain._id);
  assert.equal(mGift.type, 'getItem'); assert.equal(mGift.isClaim, false);
  assert.equal(mGift.payload.message.find((x) => x.lang === 'th').title, 'แจกของ');
  assert.ok(mGift.payload.items.some((i) => i.itemCode === 'Skin_Gift_A' && i.amount > 0));
  assert.equal(mPlain.type, 'message'); assert.equal('items' in mPlain.payload, false);
  assert.equal(mPlain.isRead, false); assert.equal(mPlain.hasReward, false);
  const unreadBefore = box.unreadCount;
  await svc.markRead(players.p2, plain._id); await svc.markRead(players.p2, plain._id); // twice is fine
  const box2 = await svc.listMail(players.p2);
  assert.equal(box2.mails.find((m) => m.id === plain._id).isRead, true);
  assert.equal(box2.unreadCount, unreadBefore - 1);
  // claimed mail counts as read
  const boxP1 = await svc.listMail(players.p1);
  assert.equal(boxP1.mails.find((m) => m.id === gift._id).isRead, true);
  await assert.rejects(svc.markRead(players.p2, 'nope'), { statusCode: 400 });

  // delete
  await svc.remove(plain._id);
  await assert.rejects(svc.remove(plain._id), { statusCode: 404 });
  console.log('announcement tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
