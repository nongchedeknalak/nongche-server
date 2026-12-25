'use strict';

/**
 * gamelog.service.js - what the game posts to /logapi/v1/* stored in MongoDB.
 *
 * Adapted from gamelog.js (single-file layout):
 *   - noise events (server.ping / server.fps / CCU:*) are dropped, they fire
 *     several times per second per player and are never useful;
 *   - at most MAX_LOGS_PER_PLAYER rows are kept per steamId;
 *   - recordGameLog NEVER throws: a failed log write must not break the
 *     request of the game.
 */

const { HitEvent, GameLog } = require('@models/hit-event.model');

const MAX_LOG_BYTES = 256 * 1024;
const MAX_LOGS_PER_PLAYER = 200;
const SKIP_EVENT_RE = /^(server\.(ping|fps)|CCU:Login|CCU:Logout)$/i;

/** Payloads over MAX_LOG_BYTES are replaced by { truncated: true }. */
function fitPayload(payload) {
  try {
    if (Buffer.byteLength(JSON.stringify(payload ?? null), 'utf8') > MAX_LOG_BYTES) {
      return { truncated: true };
    }
    return payload;
  } catch (_) {
    return { unserializable: true };
  }
}

async function recordGameLog({ kind, steamId = null, roomId = null, payload, hitsRecorded = 0 }) {
  try {
    const event = payload && typeof payload === 'object' ? String(payload.Event ?? '') : '';
    if (event && SKIP_EVENT_RE.test(event)) return null;

    const doc = await GameLog.create({ kind, steamId, roomId, payload: fitPayload(payload), hitsRecorded });

    if (steamId) {
      const total = await GameLog.countDocuments({ steamId });
      if (total > MAX_LOGS_PER_PLAYER) {
        const overflow = await GameLog.find({ steamId })
          .sort({ createdAt: -1 })
          .skip(MAX_LOGS_PER_PLAYER)
          .select('_id')
          .lean();
        if (overflow.length) {
          await GameLog.deleteMany({ _id: { $in: overflow.map((d) => d._id) } });
        }
      }
    }
    return doc;
  } catch (err) {
    console.warn(`[GameLog] save failed (${kind}):`, err.message);
    return null;
  }
}

/** Attack totals for one player (what /live/player/hits/get answers). */
async function hitTotals(steamId, matchId = null) {
  const dealtFilter = { attackerId: steamId, ...(matchId ? { matchId } : {}) };
  const takenFilter = { victimId: steamId, ...(matchId ? { matchId } : {}) };

  const [totals] = await HitEvent.aggregate([
    { $match: dealtFilter },
    { $group: { _id: null, totalHits: { $sum: 1 }, totalDamage: { $sum: '$damage' } } },
  ]);
  const hitsTaken = await HitEvent.countDocuments(takenFilter);

  return {
    matchId,
    totalHits: totals?.totalHits ?? 0,
    totalDamage: totals?.totalDamage ?? 0,
    hitsTaken,
  };
}

module.exports = {
  MAX_LOG_BYTES,
  MAX_LOGS_PER_PLAYER,
  SKIP_EVENT_RE,
  fitPayload,
  recordGameLog,
  hitTotals,
};
