'use strict';

const immortalService = require('@services/immortal.service');
const { asId } = require('@utils/hits.util');
const { sendSuccess, sendError } = require('@utils/response.util');
const { IMMORTAL_SYSTEM_ENABLED } = require('@config/feature-flags');

// The real server answers {"status":1,"data":[...],"error":null}. Extra keys
// (immortalData / usageCounts / totalHits) are kept for client builds that
// read the counters under another name.
const errorResponse = (res, status, error) =>
  res.status(status).json({ status: 0, data: [], error });

exports.getImmortalPlayer = async (req, res) => {
  try {
    const player = req.player;
    if (!player) return errorResponse(res, 401, 'Unauthorized');
    if (!IMMORTAL_SYSTEM_ENABLED) {
      return res.status(200).json({ status: 1, data: [], immortalData: [], usageCounts: {}, totalHits: 0, disabled: true, error: null });
    }

    // Fill any missing red-item counters from the config, then return the
    // list straight from MongoDB.
    const formattedData = await immortalService.ensureDefaults(player);
    return res.status(200).json({
      status: 1,
      data: formattedData,
      immortalData: formattedData,
      usageCounts: immortalService.usageMap({ immortalData: formattedData }),
      totalHits: immortalService.totalHits({ immortalData: formattedData }),
      error: null,
    });
  } catch (err) {
    console.error('[Immortal] get failed:', err);
    return errorResponse(res, 500, 'Internal server error');
  }
};

// The game sends player_id as an ARRAY here: {"player_id":["7656..."],"match_id":""}
exports.getImmortalPlayerMatch = async (req, res) => {
  try {
    const raw = req.body?.player_id ?? req.query?.player_id;
    const ids = [].concat(raw ?? []).map(String).filter(Boolean);
    if (ids.length === 0) return errorResponse(res, 400, 'player_id is required');
    if (!IMMORTAL_SYSTEM_ENABLED) {
      return sendSuccess(res, ids.map((id) => ({ player_id: id, immortal_data: [] })));
    }

    const found = [];
    for (const id of ids) {
      const p = await immortalService.findPlayer(id);
      if (p) found.push(p);
    }
    if (found.length === 0) return errorResponse(res, 404, 'Player not found');

    return sendSuccess(res, await immortalService.matchEntries(found));
  } catch (err) {
    console.error('[Immortal] getmatch failed:', err);
    return errorResponse(res, 500, 'Internal server error');
  }
};

// One report from the game: "skin X / activity Y / value N". The number is
// turned into a LIFETIME total (immortal-core.applyReport), so progress made
// in one match still counts after the next one starts - whether the game
// sends a running total or a per-match count.
// The route uses optionalSession: the game does not always send a token, and
// player_id is optional when it does.
exports.updateImmortalPlayer = async (req, res) => {
  try {
    if (!IMMORTAL_SYSTEM_ENABLED) {
      return sendSuccess(res, { disabled: true, message: 'Immortal progression is disabled; obtain red items from the Greedy Pot.' });
    }
    const { player_id, skin_shortcode, skin_quest_status, skin_activity } = req.body ?? {};

    if (!skin_shortcode || skin_quest_status === undefined || skin_quest_status === null || !skin_activity) {
      return errorResponse(res, 400, 'Missing required fields: skin_shortcode, skin_quest_status, skin_activity');
    }
    // some game builds send the number as a string ("7")
    const value = typeof skin_quest_status === 'string' && skin_quest_status.trim() !== ''
      ? Number(skin_quest_status) : skin_quest_status;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return errorResponse(res, 400, 'skin_quest_status must be a number');
    }

    const player = player_id ? await immortalService.findPlayer(player_id) : req.player ?? null;
    if (!player) {
      return player_id
        ? errorResponse(res, 404, 'Player not found')
        : errorResponse(res, 400, 'player_id is required');
    }

    const sessionKey = asId(
      req.body.matchId ?? req.body.match_id ?? req.body.roomId ?? req.body.room_id
    );
    const result = await immortalService.applyPlayerReport(
      player,
      { skin: skin_shortcode, activity: skin_activity, value, sessionKey },
      {
        mode: ['auto', 'absolute', 'add'].includes(process.env.IMMORTAL_MODE) ? process.env.IMMORTAL_MODE : 'auto',
        reorderMs: parseInt(process.env.IMMORTAL_REORDER_MS || '20000', 10),
        restartMs: parseInt(process.env.IMMORTAL_RESTART_MS || '90000', 10),
      }
    );

    console.log(
      `[Immortal] ${player.steamId} ${skin_shortcode}/${skin_activity}: game sent ${value},` +
      ` stored ${result.before} -> ${result.total} (${result.decision})`
    );

    // answer with OUR lifetime total, not with the value the game sent: that
    // is what the next /immortal/player/get returns
    return sendSuccess(res, {
      player_id:         player.steamId ?? player.auth?.[0]?.extId,
      skin_shortcode,
      skin_activity,
      skin_quest_status: result.total,
      decision:          result.decision,
      goal:              result.goal,
    });
  } catch (err) {
    console.error('[Immortal] update failed:', err);
    return errorResponse(res, 500, 'Internal server error');
  }
};
