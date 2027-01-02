'use strict';
const router = require('express').Router();
const crypto = require('node:crypto');
const config = require('@config');
const Player = require('@models/player.model');
const { GameLog, HitEvent } = require('@models/hit-event.model');
const repairService = require('@services/repair.service');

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
  const q = String(req.query.q || '').trim().slice(0,120);
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? {$or:[{steamId:{$regex:safe,$options:'i'}},{'profile.displayName':{$regex:safe,$options:'i'}}]} : {};
  const rows = await Player.find(filter).select('-session_token').sort({updatedAt:-1}).lean();
  res.json({players:rows});
});
router.get('/admin/api/players/:steamId', async (req,res) => {
  const player = await Player.findOne({steamId:req.params.steamId}).select('-session_token').lean();
  if (!player) return res.status(404).json({error:'Player not found'});
  res.json({player});
});
router.patch('/admin/api/players/:steamId', async (req,res) => {
  const body = req.body || {};
  const update = {};
  for (const key of ['coin','amethyst','amulet']) {
    if (Object.prototype.hasOwnProperty.call(body,key)) {
      const value = Number(body[key]);
      if (!Number.isSafeInteger(value) || value < 0) return res.status(400).json({error:`${key} must be a non-negative integer`});
      update[key] = value;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body,'role')) {
    if (!['survivor','hunter','admin'].includes(body.role)) return res.status(400).json({error:'Invalid role'});
    update.role = body.role;
  }
  if (Object.prototype.hasOwnProperty.call(body,'displayName')) {
    const name = String(body.displayName).trim();
    if (!name || name.length > 32) return res.status(400).json({error:'Display name must be 1-32 characters'});
    update['profile.displayName'] = name;
    update['profile.updatedAt'] = new Date();
    update['profile.adminNameOverride'] = true;
  }
  for (const key of ['characterSlot','inventory','playerRecord','stickerSlot','characterLevels']) {
    if (Object.prototype.hasOwnProperty.call(body,key)) {
      if (body[key] === null || typeof body[key] !== 'object' || Array.isArray(body[key])) return res.status(400).json({error:`${key} must be a JSON object`});
      update[key] = body[key];
    }
  }
  if (Object.prototype.hasOwnProperty.call(body,'banStatus')) {
    const b = body.banStatus || {};
    update.banStatus = {
      permanentBanned: Boolean(b.permanentBanned),
      bannedUntil: b.bannedUntil || null,
      banMessageCode: Number.isFinite(Number(b.banMessageCode)) ? Number(b.banMessageCode) : 1,
      reason: String(b.reason || '').slice(0,500),
      updatedAt: new Date()
    };
  }
  if (!Object.keys(update).length) return res.status(400).json({error:'No editable fields supplied'});
  const player = await Player.findOneAndUpdate({steamId:req.params.steamId},{$set:update},{new:true,runValidators:true}).select('-session_token').lean();
  if (!player) return res.status(404).json({error:'Player not found'});
  console.log(`[ADMIN] player updated steamId=${req.params.steamId} fields=${Object.keys(update).join(',')}`);
  res.json({player});
});
router.post('/admin/api/players/:steamId/ban', async (req,res) => {
  const reason = String(req.body?.reason || 'Banned by administrator').slice(0,500);
  const until = req.body?.bannedUntil ? new Date(req.body.bannedUntil) : null;
  if (until && Number.isNaN(until.getTime())) return res.status(400).json({error:'Invalid bannedUntil date'});
  const banStatus = {permanentBanned: !until, bannedUntil: until, banMessageCode: Number(req.body?.banMessageCode)||1, reason, updatedAt:new Date()};
  const player = await Player.findOneAndUpdate({steamId:req.params.steamId},{$set:{banStatus}},{new:true}).select('-session_token').lean();
  if (!player) return res.status(404).json({error:'Player not found'});
  console.log(`[ADMIN] player banned steamId=${req.params.steamId}`);
  res.json({player});
});
router.delete('/admin/api/players/:steamId/ban', async (req,res) => {
  const player = await Player.findOneAndUpdate({steamId:req.params.steamId},{$set:{banStatus:{permanentBanned:false,bannedUntil:null,banMessageCode:1,reason:'',updatedAt:new Date()}}},{new:true}).select('-session_token').lean();
  if (!player) return res.status(404).json({error:'Player not found'});
  console.log(`[ADMIN] player unbanned steamId=${req.params.steamId}`);
  res.json({player});
});
router.post('/admin/api/players/:steamId/repair', async (req,res) => {
  const found = await Player.findOne({steamId:req.params.steamId}).select('_id').lean();
  if (!found) return res.status(404).json({error:'Player not found'});
  try {
    res.json(await repairService.repairAll(found._id, {free:true}));
  } catch (err) {
    if (!(err instanceof repairService.RepairError)) console.error('[ADMIN] repair', err);
    res.status(err.status ?? 500).json({error: err.status ? err.message : 'Internal error'});
  }
});
// ยอดนับหิตของผู้เล่นคนเดียว (แสดงในหน้า Players)
router.get('/admin/api/players/:steamId/hitsummary', async (req,res) => {
  try {
    const steamId = String(req.params.steamId);
    const weapons = await HitEvent.aggregate([
      { $match: { attackerId: steamId } },
      { $group: { _id: '$weaponId', hits: { $sum: 1 }, damage: { $sum: '$damage' } } },
      { $sort: { hits: -1 } },
    ]);
    const taken = await HitEvent.countDocuments({ victimId: steamId });
    res.json({
      hits: weapons.reduce((n, w) => n + w.hits, 0),
      damage: weapons.reduce((n, w) => n + w.damage, 0),
      taken,
      weapons: weapons.map((w) => ({ weaponId: w._id, hits: w.hits, damage: w.damage })),
    });
  } catch (err) {
    console.error('[ADMIN] hitsummary', err);
    res.status(500).json({error:'Internal error'});
  }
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
