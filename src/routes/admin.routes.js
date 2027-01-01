'use strict';
const router = require('express').Router();
const crypto = require('node:crypto');
const config = require('@config');
const Player = require('@models/player.model');
const { GameLog, HitEvent } = require('@models/hit-event.model');

function requireAdmin(req, res, next) {
  const expected = String(config.adminKey || '');
  const given = String(req.get('x-admin-key') || '');
  if (!expected) return res.status(503).json({ error: 'ADMIN_KEY is not configured' });
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized' });
  next();
}
router.get('/admin', (_req, res) => res.sendFile(require('node:path').join(__dirname, '../../public/admin.html')));
router.use('/admin/api', requireAdmin);
router.get('/admin/api/summary', async (_req,res) => {
  const [players, logs, hits, online] = await Promise.all([
    Player.countDocuments(), GameLog.countDocuments(), HitEvent.countDocuments(), Player.countDocuments({isOnline:true})
  ]);
  res.json({players, logs, hits, online, db: require('mongoose').connection.name});
});
router.get('/admin/api/players', async (req,res) => {
  const q = String(req.query.q || '').trim();
  const filter = q ? {$or:[{steamId:{$regex:q.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&'),$options:'i'}},{'profile.displayName':{$regex:q.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&'),$options:'i'}}]} : {};
  const rows = await Player.find(filter).select('steamId profile coin amethyst amulet role banStatus isOnline lastOnline updatedAt').sort({updatedAt:-1}).limit(100).lean();
  res.json({players:rows});
});
router.patch('/admin/api/players/:steamId', async (req,res) => {
  const allowed = ['coin','amethyst','amulet','role','banStatus'];
  const update = {};
  for (const key of allowed) if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) update[key] = req.body[key];
  if (!Object.keys(update).length) return res.status(400).json({error:'No editable fields supplied'});
  for (const key of ['coin','amethyst','amulet']) if (key in update && (!Number.isSafeInteger(update[key]) || update[key] < 0)) return res.status(400).json({error:`${key} must be a non-negative integer`});
  if ('role' in update && !['survivor','hunter','admin'].includes(update.role)) return res.status(400).json({error:'Invalid role'});
  const player = await Player.findOneAndUpdate({steamId:req.params.steamId},{$set:update},{new:true,runValidators:true}).select('steamId profile coin amethyst amulet role banStatus');
  if (!player) return res.status(404).json({error:'Player not found'});
  console.log(`[ADMIN] player updated steamId=${req.params.steamId} fields=${Object.keys(update).join(',')}`);
  res.json({player});
});
router.get('/admin/api/logs', async (req,res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit,10)||50));
  const filter = {};
  if (['ingame','matchlog','errorlog','endgame'].includes(req.query.kind)) filter.kind=req.query.kind;
  if (req.query.steamId) filter.steamId=String(req.query.steamId);
  const logs = await GameLog.find(filter).sort({createdAt:-1}).limit(limit).lean();
  res.json({logs});
});
router.get('/admin/api/hits', async (req,res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit,10)||50));
  const hits = await HitEvent.find(req.query.steamId ? {$or:[{attackerId:String(req.query.steamId)},{victimId:String(req.query.steamId)}]} : {}).sort({createdAt:-1}).limit(limit).lean();
  res.json({hits});
});
module.exports = router;
