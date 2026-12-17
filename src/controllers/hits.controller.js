'use strict';

const { asId, extractHits, normalizeHits, recordHits } = require('@utils/hits.util');
const { HitEvent } = require('@models/hit-event.model');
const immortalService = require('@services/immortal.service');
const { IMMORTAL_SYSTEM_ENABLED } = require('@config/feature-flags');
const { sendSuccess, sendError } = require('@utils/response.util');

// The attacker is ALWAYS the logged-in player (from the session), never from
// the request body, so nobody can add hits for someone else.
exports.addHits = async (req, res) => {
  try {
    const body = req.body ?? {};
    const found = extractHits(body);
    const raw = found.length ? found : [body];

    const docs = normalizeHits(raw, {
      attackerId: String(req.player.steamId),
      // Fall back to a constant room so a hit is never rejected just because
      // the game omitted a match id — counting must be continuous.
      matchId: asId(body.matchId ?? body.match_id ?? body.roomId ?? body.room_id) ?? 'default',
      source: 'api',
    });

    const { recorded, duplicates } = await recordHits(HitEvent, docs);

    // The same hits also advance the red (Immortal) item counters. A failure
    // here must not undo hits that were already written to MongoDB.
    let immortalUpdated = [];
    try {
      if (IMMORTAL_SYSTEM_ENABLED) immortalUpdated = await immortalService.addHits(req.player, docs);
    } catch (err) {
      console.error('[Hits] immortal update failed:', err);
    }

    return sendSuccess(res, { recorded, duplicates, immortalUpdated });
  } catch (err) {
    if (err.statusCode === 400) return sendError(res, 400, err.message);
    console.error('[Hits] add failed:', err);
    return sendError(res, 500, 'Internal server error');
  }
};

exports.getHits = async (req, res) => {
  try {
    const playerId = String(req.player.steamId);
    const matchId = asId(req.body?.matchId ?? req.body?.roomId);

    const dealtFilter = { attackerId: playerId, ...(matchId ? { matchId } : {}) };
    const takenFilter = { victimId: playerId, ...(matchId ? { matchId } : {}) };

    const [totals] = await HitEvent.aggregate([
      { $match: dealtFilter },
      { $group: { _id: null, totalHits: { $sum: 1 }, totalDamage: { $sum: '$damage' } } },
    ]);
    const hitsTaken = await HitEvent.countDocuments(takenFilter);

    return sendSuccess(res, {
      matchId,
      totalHits: totals?.totalHits ?? 0,
      totalDamage: totals?.totalDamage ?? 0,
      hitsTaken,
    });
  } catch (err) {
    console.error('[Hits] get failed:', err);
    return sendError(res, 500, 'Internal server error');
  }
};
