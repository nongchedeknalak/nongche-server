const crypto = require('crypto');
const Player = require('@models/player.model');
const MatchRoom = require('@models/match-room.model');
const { sendError } = require('@utils/response.util');

const MAX_SAVE_BYTES = 256 * 1024;
const safeSaveKeys = new Set(['settings', 'progress', 'gameOptions', 'lastLocation', 'tutorial', 'customData']);

const saveDataService = require('@services/savedata.service');

exports.get = async (req, res) => {
  try {
    const player = await Player.findOne({ steamId: req.player.steamId });
    return res.status(200).json({ status: 1, data: { steamId: req.player.steamId, ...saveDataService.getSaveData(player), savedata: player?.gameSaveData || {}, updatedAt: player?.updatedAt || null } });
  } catch (error) { console.error('Savedata get error:', error); return sendError(res, 500, 'Could not load player data'); }
};

exports.save = async (req, res) => {
  try {
    const payload = req.body?.savedata ?? req.body?.data ?? req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return sendError(res, 400, 'savedata must be an object');
    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_SAVE_BYTES) return sendError(res, 413, 'savedata is too large (max 256 KB)');

    // Match results / stats / rank (playerStat, playerRecord, rankData, ...): merged into the player's document.
    // Currency, inventory and skins are never taken from the client.
    const hasProgress = saveDataService.CLIENT_WRITABLE_FIELDS.some((field) => payload[field] !== undefined);
    let progress = null;
    if (hasProgress) {
      const fresh = await Player.findOne({ steamId: req.player.steamId });
      progress = await saveDataService.applySaveData(fresh, payload);
    }

    const patch = {};
    for (const [key, value] of Object.entries(payload)) {
      if (safeSaveKeys.has(key)) patch[`gameSaveData.${key}`] = value;
    }
    let game = null;
    if (Object.keys(patch).length) {
      const player = await Player.findOneAndUpdate({ steamId: req.player.steamId }, { $set: { ...patch, lastOnline: new Date(), isOnline: true } }, { new: true }).select('gameSaveData updatedAt');
      game = player.gameSaveData;
    }
    if (!progress && !game) return sendError(res, 400, 'No supported savedata fields. Allowed: ' + [...saveDataService.CLIENT_WRITABLE_FIELDS, ...safeSaveKeys].join(', '));
    return res.status(200).json({ status: 1, data: { ...(progress || {}), savedata: game, updatedAt: new Date().toISOString() } });
  } catch (error) { console.error('Savedata save error:', error); return sendError(res, 500, 'Could not save player data'); }
};

function roomView(room) {
  if (!room) return null;
  return { roomId: room.roomId, ownerSteamId: room.ownerSteamId, playerSteamIds: room.playerSteamIds, maxPlayers: room.maxPlayers, status: room.status, mode: room.mode, metadata: room.metadata, lastActivityAt: room.lastActivityAt };
}

// ---- Room numbers --------------------------------------------------------
// Format: HSHN-<owner SteamID>   e.g. HSHN-76561198012345678
// One room per owner. If an earlier room of the same owner is still alive with other
// players in it, the next one gets a suffix: HSHN-76561198012345678-2, -3, ...
const ROOM_PREFIX = 'HSHN-';
const LIVE_STATUSES = ['waiting', 'starting', 'playing'];

async function pickRoomId(steamId) {
  const base = `${ROOM_PREFIX}${steamId}`;
  for (let n = 1; n <= 50; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const busy = await MatchRoom.exists({ roomId: candidate, status: { $in: LIVE_STATUSES }, 'playerSteamIds.0': { $exists: true } });
    if (!busy) return candidate;
  }
  throw new Error('Too many open rooms for this player');
}

// Creates the player's room. An old finished/closed/empty room with the same number is replaced.
async function openRoom(steamId, { maxPlayers, mode, metadata }) {
  const roomId = await pickRoomId(steamId);
  await MatchRoom.deleteOne({ roomId });
  await Player.updateMany({ currentRoomId: roomId, steamId: { $ne: steamId } }, { $unset: { currentRoomId: 1 } });
  return MatchRoom.create({ roomId, ownerSteamId: steamId, playerSteamIds: [steamId], maxPlayers, mode, metadata: metadata || {} });
}

// Players may type the number in any case: hshn-7656... -> HSHN-7656...
function normalizeRoomId(value) {
  const text = String(value || '').trim();
  return /^hshn-/i.test(text) ? ROOM_PREFIX + text.slice(ROOM_PREFIX.length) : text;
}

exports.createRoom = async (req, res) => {
  try {
    const steamId = req.player.steamId;
    await MatchRoom.updateMany({ playerSteamIds: steamId, status: { $in: ['waiting', 'starting'] } }, { $pull: { playerSteamIds: steamId } });
    const maxPlayers = Math.min(16, Math.max(1, Number(req.body?.maxPlayers) || 5));
    const room = await openRoom(steamId, { maxPlayers, mode: String(req.body?.mode || 'default').slice(0, 40), metadata: req.body?.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {} });
    await Player.updateOne({ steamId }, { $set: { currentRoomId: room.roomId, isOnline: true, lastOnline: new Date() } });
    return res.status(201).json({ status: 1, data: { room: roomView(room) } });
  } catch (error) { console.error('Create room error:', error); return sendError(res, 500, 'Could not create room'); }
};

exports.joinRoom = async (req, res) => {
  try {
    const roomId = normalizeRoomId(req.body?.roomId);
    if (!roomId) return sendError(res, 400, 'roomId is required');
    const steamId = req.player.steamId;
    const room = await MatchRoom.findOneAndUpdate({ roomId, status: 'waiting', $expr: { $lt: [{ $size: '$playerSteamIds' }, '$maxPlayers'] } }, { $addToSet: { playerSteamIds: steamId }, $set: { lastActivityAt: new Date() } }, { new: true });
    if (!room) return sendError(res, 409, 'Room not found, full, or not joinable');
    await MatchRoom.updateMany({ roomId: { $ne: roomId }, playerSteamIds: steamId, status: { $in: ['waiting', 'starting'] } }, { $pull: { playerSteamIds: steamId } });
    await Player.updateOne({ steamId }, { $set: { currentRoomId: roomId, isOnline: true, lastOnline: new Date() } });
    return res.status(200).json({ status: 1, data: { room: roomView(room) } });
  } catch (error) { console.error('Join room error:', error); return sendError(res, 500, 'Could not join room'); }
};

exports.leaveRoom = async (req, res) => {
  try {
    const steamId = req.player.steamId;
    const roomId = normalizeRoomId(req.body?.roomId || req.player.currentRoomId);
    const filter = roomId ? { roomId, playerSteamIds: steamId } : { playerSteamIds: steamId, status: { $in: ['waiting', 'starting', 'playing'] } };
    const rooms = await MatchRoom.find(filter);
    for (const room of rooms) {
      room.playerSteamIds = room.playerSteamIds.filter((id) => id !== steamId);
      if (room.ownerSteamId === steamId) {
        if (room.playerSteamIds.length) room.ownerSteamId = room.playerSteamIds[0];
        else room.status = 'closed';
      }
      room.lastActivityAt = new Date();
      await room.save();
    }
    await Player.updateOne({ steamId }, { $unset: { currentRoomId: 1 }, $set: { isOnline: true, lastOnline: new Date() } });
    return res.status(200).json({ status: 1, data: { left: true, roomsUpdated: rooms.length } });
  } catch (error) { console.error('Leave room error:', error); return sendError(res, 500, 'Could not leave room'); }
};

exports.findRoom = async (req, res) => {
  try {
    const steamId = req.player.steamId;
    const maxPlayers = Math.min(16, Math.max(1, Number(req.body?.maxPlayers) || 5));
    const mode = String(req.body?.mode || 'default').slice(0, 40);
    let room = await MatchRoom.findOneAndUpdate({ status: 'waiting', mode, maxPlayers: { $gte: maxPlayers }, playerSteamIds: { $ne: steamId }, $expr: { $lt: [{ $size: '$playerSteamIds' }, '$maxPlayers'] } }, { $addToSet: { playerSteamIds: steamId }, $set: { lastActivityAt: new Date() } }, { new: true, sort: { createdAt: 1 } });
    if (!room) {
      room = await openRoom(steamId, { maxPlayers, mode });
    }
    await MatchRoom.updateMany({ roomId: { $ne: room.roomId }, playerSteamIds: steamId, status: { $in: ['waiting', 'starting'] } }, { $pull: { playerSteamIds: steamId } });
    await Player.updateOne({ steamId }, { $set: { currentRoomId: room.roomId, isOnline: true, lastOnline: new Date() } });
    return res.status(200).json({ status: 1, data: { room: roomView(room), matched: room.playerSteamIds.length > 1 } });
  } catch (error) { console.error('Find room error:', error); return sendError(res, 500, 'Could not find a room'); }
};

exports.roomStatus = async (req, res) => {
  const steamId = req.player.steamId;
  const room = await MatchRoom.findOne({ playerSteamIds: steamId, status: { $in: ['waiting', 'starting', 'playing'] } }).sort({ updatedAt: -1 });
  return res.status(200).json({ status: 1, data: { room: roomView(room) } });
};

exports.heartbeat = async (req, res) => {
  const steamId = req.player.steamId;
  await Player.updateOne({ steamId }, { $set: { isOnline: true, lastOnline: new Date() } });
  const roomId = normalizeRoomId(req.body?.roomId || req.player.currentRoomId);
  if (roomId) await MatchRoom.updateOne({ roomId, playerSteamIds: steamId, status: { $in: ['waiting', 'starting', 'playing'] } }, { $set: { lastActivityAt: new Date() } });
  return res.status(200).json({ status: 1, data: { alive: true } });
};

// /live/player/playerstat/get : the game asks for the player's stats (level, mmr, match history, records, rank).
// The stats are returned both under "playerStat" and spread at the top of data, so either reading works.
exports.playerStatGet = async (req, res) => {
  try {
    const player = await Player.findOne({ steamId: req.player.steamId });
    const save = saveDataService.buildClientSaveData(player);
    return res.status(200).json({ status: 1, error: null, data: { ...save.playerStat, ...save, playerStat: save.playerStat } });
  } catch (error) { console.error('playerstat get error:', error); return sendError(res, 500, 'Could not load player stats'); }
};

// Any of playerstat/save, playerstat/update, playerrecord/save ... : same safe merge as savedata/save.
exports.playerStatSave = async (req, res) => {
  try {
    const body = req.body || {};
    // Accept { playerStat: {...} }, { savedata: {...} }, or the stat object itself.
    const hasWrapped = saveDataService.CLIENT_WRITABLE_FIELDS.some((field) => body[field] !== undefined);
    const payload = hasWrapped ? body : (body.savedata || body.data || { playerStat: body });
    const fresh = await Player.findOne({ steamId: req.player.steamId });
    const result = await saveDataService.applySaveData(fresh, payload);
    return res.status(200).json({ status: 1, error: null, data: result });
  } catch (error) { console.error('playerstat save error:', error); return sendError(res, 400, error.message || 'Could not save player stats'); }
};
