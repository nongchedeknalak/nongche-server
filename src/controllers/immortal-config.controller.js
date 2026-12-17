'use strict';

/**
 * /live/immortal/get used to be a plain static file: the game received the
 * quest config (goal) but no progress, so the customization screen always
 * showed "จำนวนครั้งที่ใช้: 0" even though MongoDB already had hits counted.
 *
 * Now the same config is served with the logged-in player's live counters
 * merged in. Clients without a token still get the plain config.
 */

const staticJson = require('@utils/static-json.util');
const authService = require('@services/auth.service');
const immortalService = require('@services/immortal.service');
const { IMMORTAL_SYSTEM_ENABLED } = require('@config/feature-flags');

function withCount(activity, liveActivity) {
  const n = Number(liveActivity?.skin_quest_status) || 0;
  return {
    ...activity,
    skin_quest_status: n,
    // Aliases: different client builds read different names for the same
    // "times used" number. All of them carry the MongoDB value.
    use_count: n,
    usage_count: n,
    used_count: n,
    item_use_count: n,
    hit_count: n,
  };
}

exports.getImmortalConfig = async (req, res) => {
  try {
    if (!IMMORTAL_SYSTEM_ENABLED) {
      return res.json({ status: 1, data: [], immortalData: [], immortal_data: [], totalHits: 0, disabled: true, error: null });
    }
    const base = await staticJson.load('static/player/immortal.json');

    let player = null;
    try {
      const token = authService.extractToken(req);
      if (token) player = await authService.verifyToken(token);
    } catch (_) {
      // Fall through to the id sent in the request.
    }

    // This endpoint used to be static, so the game often calls it WITHOUT a
    // token. Accept the player id in the body/query as well, otherwise the
    // menu would fall back to the config (and show 0 hits).
    if (!player) {
      const id = req.body?.player_id ?? req.body?.steamId ?? req.body?.steam_id ??
        req.query?.player_id ?? req.query?.steamId ?? req.query?.steam_id;
      if (id) player = await immortalService.findPlayer(id); // accepts an array too
    }

    if (!player) return res.json(base);
    if (base && base.status === undefined) base.status = 1;

    const live = await immortalService.ensureDefaults(player);
    const byCode = new Map(live.map((skin) => [skin.skin_shortcode, skin]));
    const configRows = Array.isArray(base.data) ? base.data : [];

    const data = configRows.map((entry) => {
      const skin = byCode.get(entry.skin_shortcode);
      const status = Math.max(
        0,
        ...(skin?.activity ?? []).map((a) => Number(a.skin_quest_status) || 0)
      );
      return {
        ...entry,
        isActive: skin?.isActive ?? entry.isActive,
        skin_quest_status: status,
        use_count: status,
        usage_count: status,
        used_count: status,
        item_use_count: status,
        hit_count: status,
        activity: (Array.isArray(entry.activity) ? entry.activity : []).map((act) =>
          withCount(
            act,
            (skin?.activity ?? []).find((a) => a.skin_activity === act.skin_activity)
          )
        ),
      };
    });

    // The menu may read a flat immortalData / immortal_data block instead of
    // walking `data[].activity[]`. Send both, straight from MongoDB.
    return res.json({
      ...base,
      status: 1,
      error: null,
      data,
      immortalData: live,
      immortal_data: live,
      totalHits: Math.max(0, ...live.flatMap((s) =>
        (s.activity ?? []).map((a) => Number(a.skin_quest_status) || 0))),
    });
  } catch (err) {
    console.error('[ImmortalConfig] failed:', err);
    return res.status(500).json({ status: 0, data: null, error: 'Failed to load immortal config' });
  }
};
