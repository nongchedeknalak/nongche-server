'use strict';
const router = require('express').Router();
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('@config');
const Player = require('@models/player.model');
const { GameLog, HitEvent } = require('@models/hit-event.model');
const { AdminUser, AdminSession } = require('@models/admin.model');
const scrypt = promisify(crypto.scrypt);
const onlineWindowMs = 90 * 1000;

async function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  const [kind, salt, hex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hex) return false;
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}
function clientIp(req) { return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 100); }
function safeUser(user) { return { id: String(user._id), username: user.username, role: user.role, isActive: user.isActive, lastLoginAt: user.lastLoginAt }; }
async function bootstrapOwner() {
  const username = String(process.env.ADMIN_BOOTSTRAP_USER || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_BOOTSTRAP_PASSWORD || '');
  if (!username || !password) return;
  if (await AdminUser.exists({ username })) return;
  if (password.length < 12) throw new Error('ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters');
  await AdminUser.create({ username, passwordHash: await hashPassword(password), role: 'owner' });
  console.log(`[Admin] Bootstrap owner created: ${username}`);
}
async function requireAdmin(req, res, next) {
  try {
    const token = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Please sign in' });
    const payload = jwt.verify(token, config.jwt.secret);
    const user = await AdminUser.findById(payload.sub);
    if (!user || !user.isActive) return res.status(401).json({ error: 'Admin account is disabled' });
    const session = await AdminSession.findOne({ tokenId: payload.jti, adminId: user._id, endedAt: null });
    if (!session) return res.status(401).json({ error: 'Session expired' });
    req.admin = user; req.adminSession = session;
    await AdminSession.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } });
    next();
  } catch (_err) { return res.status(401).json({ error: 'Invalid or expired session' }); }
}
router.get('/admin', (_req, res) => res.sendFile(require('node:path').join(__dirname, '../../public/admin.html')));
router.post('/admin/api/login', async (req, res) => {
  await bootstrapOwner();
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = await AdminUser.findOne({ username }).select('+passwordHash');
  const valid = !!user && user.isActive && await verifyPassword(password, user.passwordHash);
  if (!valid) {
    // AdminSession.tokenId is required and unique; failed attempts need their own ID too.
    // Keep audit logging best-effort so a logging/database validation issue does not
    // turn an ordinary invalid password into an opaque HTTP 500.
    try {
      await AdminSession.create({
        adminId: user?._id || new mongoose.Types.ObjectId(),
        username: username || 'unknown',
        tokenId: crypto.randomUUID(),
        ip: clientIp(req),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        event: 'failed_login',
        endedAt: new Date()
      });
    } catch (logError) {
      console.error('[Admin] Failed to record failed login:', logError);
    }
    return res.status(401).json({ error: 'Username หรือ Password ไม่ถูกต้อง' });
  }
  const tokenId = crypto.randomUUID();
  const token = jwt.sign({ sub: String(user._id), jti: tokenId, role: user.role }, config.jwt.secret, { expiresIn: config.jwt.sessionExpiry || '24h' });
  user.lastLoginAt = new Date(); await user.save();
  await AdminSession.create({ adminId: user._id, username: user.username, tokenId, ip: clientIp(req), userAgent: String(req.headers['user-agent'] || '').slice(0, 300) });
  res.json({ token, user: safeUser(user) });
});
router.use('/admin/api', (req, res, next) => {
  if (['/login'].includes(req.path)) return next();
  return requireAdmin(req, res, next);
});
router.get('/admin/api/me', (req, res) => res.json({ user: safeUser(req.admin) }));
router.post('/admin/api/logout', async (req, res) => {
  await AdminSession.updateOne({ _id: req.adminSession._id }, { $set: { endedAt: new Date(), event: 'logout' } });
  res.json({ ok: true });
});
router.get('/admin/api/summary', async (_req,res) => {
  const [players, logs, hits, online, adminsOnline] = await Promise.all([
    Player.countDocuments(), GameLog.countDocuments(), HitEvent.countDocuments(), Player.countDocuments({isOnline:true}),
    AdminSession.countDocuments({ endedAt: null, lastSeenAt: { $gte: new Date(Date.now() - onlineWindowMs) } })
  ]);
  res.json({players, logs, hits, online, adminsOnline, db: mongoose.connection.name});
});
router.get('/admin/api/players', async (req,res) => {
  const q = String(req.query.q || '').trim();
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? {$or:[{steamId:{$regex:escaped,$options:'i'}},{'profile.displayName':{$regex:escaped,$options:'i'}}]} : {};
  const rows = await Player.find(filter).select('steamId profile coin amethyst amulet role banStatus isOnline lastOnline updatedAt inventory characterSlot immortalData characterLevels playerRecord stickerSlot auth').sort({updatedAt:-1}).limit(200).lean();
  res.json({players:rows});
});
router.patch('/admin/api/players/:steamId', async (req,res) => {
  const allowed = ['coin','amethyst','amulet','role','banStatus','profile.displayName','profile.display'];
  const update = {};
  for (const key of allowed) if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) update[key] = req.body[key];
  if (!Object.keys(update).length) return res.status(400).json({error:'No editable fields supplied'});
  for (const key of ['coin','amethyst','amulet']) if (key in update && (!Number.isSafeInteger(update[key]) || update[key] < 0)) return res.status(400).json({error:`${key} must be a non-negative integer`});
  if ('role' in update && !['survivor','hunter','admin'].includes(update.role)) return res.status(400).json({error:'Invalid role'});
  const player = await Player.findOneAndUpdate({steamId:req.params.steamId},{$set:update},{new:true,runValidators:true}).select('steamId profile coin amethyst amulet role banStatus');
  if (!player) return res.status(404).json({error:'Player not found'});
  res.json({player});
});
router.get('/admin/api/logs', async (req,res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit,10)||50)); const filter = {};
  if (['ingame','matchlog','errorlog','endgame'].includes(req.query.kind)) filter.kind=req.query.kind;
  if (req.query.steamId) filter.steamId=String(req.query.steamId);
  res.json({logs:await GameLog.find(filter).sort({createdAt:-1}).limit(limit).lean()});
});
router.get('/admin/api/hits', async (req,res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit,10)||50));
  const filter = req.query.steamId ? {$or:[{attackerId:String(req.query.steamId)},{victimId:String(req.query.steamId)}]} : {};
  res.json({hits:await HitEvent.find(filter).sort({createdAt:-1}).limit(limit).lean()});
});
router.get('/admin/api/admin-sessions', async (_req,res) => {
  const sessions = await AdminSession.find({ event: { $in: ['login','logout','failed_login'] } }).sort({createdAt:-1}).limit(100).lean();
  const now = Date.now();
  res.json({ sessions: sessions.map(s => ({ username:s.username, ip:s.ip, event:s.event, createdAt:s.createdAt, endedAt:s.endedAt, lastSeenAt:s.lastSeenAt, online:!s.endedAt && now - new Date(s.lastSeenAt).getTime() < onlineWindowMs })) });
});
router.get('/admin/api/admin-users', async (_req,res) => res.json({ admins:(await AdminUser.find().sort({createdAt:1}).lean()).map(safeUser) }));
router.post('/admin/api/admin-users', async (req,res) => {
  if (req.admin.role !== 'owner') return res.status(403).json({error:'Owner permission required'});
  const username = String(req.body?.username || '').trim().toLowerCase(); const password = String(req.body?.password || '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) return res.status(400).json({error:'Username ต้องยาว 3-40 ตัวและใช้ a-z, 0-9, . _ -'});
  if (password.length < 12) return res.status(400).json({error:'Password ต้องมีอย่างน้อย 12 ตัวอักษร'});
  if (await AdminUser.exists({username})) return res.status(409).json({error:'Username นี้มีอยู่แล้ว'});
  const user = await AdminUser.create({username,passwordHash:await hashPassword(password),role:'admin'});
  res.status(201).json({admin:safeUser(user)});
});
router.patch('/admin/api/admin-users/:id', async (req,res) => {
  if (req.admin.role !== 'owner') return res.status(403).json({error:'Owner permission required'});
  const user = await AdminUser.findById(req.params.id); if (!user) return res.status(404).json({error:'Admin not found'});
  if (user.role === 'owner' && String(user._id) !== String(req.admin._id)) return res.status(403).json({error:'Cannot edit another owner'});
  if (typeof req.body?.isActive === 'boolean') user.isActive = req.body.isActive;
  if (req.body?.password) { if (String(req.body.password).length < 12) return res.status(400).json({error:'Password ต้องมีอย่างน้อย 12 ตัวอักษร'}); user.passwordHash = await hashPassword(String(req.body.password)); }
  await user.save();
  if (!user.isActive) await AdminSession.updateMany({adminId:user._id,endedAt:null},{$set:{endedAt:new Date(),event:'logout'}});
  res.json({admin:safeUser(user)});
});
module.exports = router;
