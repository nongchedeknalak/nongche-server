'use strict';

const staticJson = require('@utils/static-json.util');
const announcementService = require('@services/announcement.service');
const staticImage = require('@utils/static-image.util');
const { sendSuccess, sendError } = require('@utils/response.util');
const { asId, extractHits, normalizeHits, recordHits, bodySteamId } = require('@utils/hits.util');
const { HitEvent } = require('@models/hit-event.model');
const { recordGameLog } = require('@services/gamelog.service');
const authService = require('@services/auth.service');
const immortalService = require('@services/immortal.service');
const matchProgress = require('@services/match-progress.service');

const isProd = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// /logapi/v1/add/*  -- no longer stubs. Every call:
//   1. stores the raw payload in GameLog (7-day TTL, noise events skipped,
//      newest 200 per player - see services/gamelog.service.js)
//   2. turns any hit entries into HitEvent rows (what /hits/get counts)
//   3. advances the red (Immortal) counters for the attacker
// The log API is not behind verifySession and the game usually sends NO token
// here, so the player is found from the token when there is one and from the
// id inside the payload otherwise (GSID / SteamID / Player[0].playerId ...).
// ---------------------------------------------------------------------------
async function optionalSteamId(req) {
  if (req.player?.steamId) return String(req.player.steamId); // set by optionalSession
  try {
    const token = authService.extractToken(req);
    if (!token) return null;
    const p = await authService.verifyToken(token);
    return p ? String(p.steamId) : null;
  } catch (_) {
    return null;
  }
}

function ingest(kind) {
  return async (req, res) => {
    const body = req.body ?? {};
    if (kind === 'errorlog') {
      console.warn(`[GameError] ${body.State ?? ''} | ${body.ErrorMessage ?? ''}`.slice(0, 400));
    }

    let hitsRecorded = 0;
    let immortalUpdated = [];
    try {
      const tokenId = await optionalSteamId(req);
      const roomId = asId(body.roomId ?? body.room_id ?? body.matchId ?? body.match_id);
      const attackerId = tokenId ?? bodySteamId(body);

      if (kind !== 'errorlog') {
        const raw = extractHits(body);
        if (raw.length > 0) {
          // no roomId in most log payloads: count the attack anyway instead
          // of dropping it (the original server skipped the whole entry)
          const docs = normalizeHits(raw, {
            attackerId, matchId: roomId ?? 'no-match', source: kind, strict: false,
          });
          hitsRecorded = (await recordHits(HitEvent, docs)).recorded;

          // Same hits also advance the red (Immortal) item counters when the
          // attacker can be identified.
          const attacker = attackerId ?? docs.find((d) => d.attackerId)?.attackerId;
          if (attacker && docs.length) {
            try {
              const player = await immortalService.findPlayer(attacker);
              if (player) {
                immortalUpdated = await immortalService.addHits(player, docs);
                if (immortalUpdated.length) {
                  console.log(
                    `[Immortal:hits] ${player.steamId} ` +
                    immortalUpdated.map((c) => `+${c.added} ${c.skin}/${c.activity}=${c.total}`).join(', ') +
                    ` (from ${kind})`
                  );
                }
              }
            } catch (err) {
              console.error(`[LogApi] ${kind} immortal update failed:`, err);
            }
          }
        }
      }

      await recordGameLog({ kind, steamId: tokenId ?? attackerId, roomId, payload: body, hitsRecorded });
      if (kind === 'matchlog') await matchProgress.awardFromMatchLog(body);
      return sendSuccess(res, { logged: true, hitsRecorded, immortalUpdated });
    } catch (err) {
      // The game client should not see an error popup for a log call, so
      // answer 200 but say it failed -- the cause is in the server log.
      console.error(`[LogApi] ${kind} failed:`, err);
      return sendSuccess(res, { logged: false, hitsRecorded: 0 });
    }
  };
}

exports.addIngameLog = ingest('ingame');
exports.addMatchLog = ingest('matchlog');
exports.addErrorLog = ingest('errorlog');

exports.checkPenalty = (req, res) => {

  return sendSuccess(res, { hasPenalty: false, penaltyUntil: null });
};

exports.checkServerDetect = (req, res) => {

  return sendSuccess(res, { detected: false });
};

exports.getTreasureProgress = (req, res) => {
  const player = req.player;
  const progress = (player?.playerRecord && player.playerRecord.treasure) || {
    current_step: 0,
    completed: false,
    claimed_rewards: [],
  };
  return sendSuccess(res, { progress });
};

exports.getMailbox = async (req, res) => {
  try {
    // Mails are the active server announcements (see announcement.service.js).
    const data = await announcementService.listMail(req.player);
    // The game (Widget_Mailbox) reads the list from data.player.mailbox.
    console.log(`[mailbox/get] ${req.player.steamId} mails=${data.mails.length}`);
    return sendSuccess(res, { ...data, player: { mailbox: data.mails } });
  } catch (err) {
    console.error('[mailbox/get]', err);
    return sendSuccess(res, { mails: [], unreadCount: 0, player: { mailbox: [] } });
  }
};

const BANNER_FILE_MAP = Object.freeze({
  greedy: 'static/gacha/banner_greedy.json',
  bullet: 'static/gacha/banner_bullet.json',
});

exports.getGachaBanner = async (req, res) => {
  try {
    const bannerId = req.query?.id;
    const file = BANNER_FILE_MAP[bannerId];
    if (!file) {
      return sendError(res, 404, 'Banner not found');
    }
    const data = await staticJson.load(file);
    return res.json(data);
  } catch (error) {
    return sendError(res, 500, 'Failed to load banner');
  }
};

exports.genQr = (req, res) => {

  return sendSuccess(res, {
    qr_url: null,
    qr_text: null,
    enabled: false,
    message: 'QR service not available on this private server',
  });
};

exports.getExpRankTable = staticJson.serve('static/exprk/exprk_table.json');

exports.getBannerImage = staticImage.serveByParam('key');
