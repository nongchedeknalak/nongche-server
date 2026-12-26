'use strict';

const PlayerLoadout = require('@models/loadout.model');

const MAX_EQUIPMENT_BYTES = 256 * 1024;

/** Accept every id spelling the game has been seen to send. */
function extractGsid(body = {}) {
  if (!body || typeof body !== 'object') return '';
  const raw =
    body?.Player?.GSID ??
    body?.Player?.gsid ??
    body?.GSID ??
    body?.gsid ??
    body?.steamId ??
    body?.SteamID ??
    body?.player_id ??
    body?.playerId ??
    '';
  return typeof raw === 'string' ? raw.trim() : String(raw || '').trim();
}

function extractEquipment(body = {}) {
  if (!body || typeof body !== 'object') return null;
  return (
    body.equipment ??
    body.Equipment ??
    body.loadout ??
    body.Loadout ??
    body?.Player?.equipment ??
    body?.characterSlot ??
    body?.slots ??
    null
  );
}

function isValidEquipment(equipment) {
  if (equipment === null || typeof equipment !== 'object' || Array.isArray(equipment)) {
    return false;
  }
  if (Object.keys(equipment).length === 0) return false;
  try {
    return Buffer.byteLength(JSON.stringify(equipment), 'utf8') <= MAX_EQUIPMENT_BYTES;
  } catch (_) {
    return false;
  }
}

/**
 * Atomic, real-time write of one player's loadout. Uses an upsert so the first
 * save from the game creates the document and every later save overwrites it.
 */
async function syncLoadout(gsid, equipment, { matchId = null } = {}) {
  if (!gsid) return { ok: false, reason: 'missing_gsid' };

  if (!isValidEquipment(equipment)) {
    const existing = await PlayerLoadout.findOne({ gsid }).lean();
    return { ok: false, reason: 'no_valid_equipment', loadout: existing };
  }

  if (matchId) {
    const dup = await PlayerLoadout.findOne({ gsid, lastMatchId: String(matchId) }).lean();
    if (dup) return { ok: true, duplicate: true, loadout: dup };
  }

  const set = { equipment };
  if (matchId) set.lastMatchId = String(matchId);

  const loadout = await PlayerLoadout.findOneAndUpdate(
    { gsid },
    { $set: set, $inc: { version: 1 }, $setOnInsert: { gsid } },
    { new: true, upsert: true }
  ).lean();

  return { ok: true, duplicate: false, loadout };
}

async function getLoadout(gsid) {
  if (!gsid) return null;
  return PlayerLoadout.findOne({ gsid }).lean();
}

function formatLoadout(doc) {
  if (!doc) return { equipment: {}, version: 0, updatedAt: null };
  return {
    equipment: doc.equipment || {},
    version: doc.version,
    lastMatchId: doc.lastMatchId ?? null,
    updatedAt: doc.updatedAt,
  };
}

module.exports = {
  PlayerLoadout,
  MAX_EQUIPMENT_BYTES,
  extractGsid,
  extractEquipment,
  isValidEquipment,
  syncLoadout,
  getLoadout,
  formatLoadout,
};
