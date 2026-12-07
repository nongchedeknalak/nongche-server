const Player = require('@models/player.model');
const rankService = require('@services/rank.service');
const { sendError, sendSuccess } = require('@utils/response.util');

function statusFor(error) {
  return /^Invalid/.test(error.message) ? 400 : 500;
}

// POST /live/player/rank/get   ->  { rankData: { warden, visitor, 4v4 } }
exports.getRank = async (req, res) => {
  try {
    const latest = (await Player.findOne({ steamId: req.player.steamId })) || req.player;
    return sendSuccess(res, { rankData: await rankService.buildRankData(latest) });
  } catch (error) {
    console.error('getRank error:', error);
    return sendError(res, 500, 'Server error');
  }
};

// POST /live/player/rank/report   { "mode": "warden" | "visitor" | "4v4", "result": "win" | "lose" | "draw" }
exports.reportResult = async (req, res) => {
  try {
    const latest = (await Player.findOne({ steamId: req.player.steamId })) || req.player;
    const result = await rankService.reportResult(latest, req.body?.mode, req.body?.result);
    return sendSuccess(res, result);
  } catch (error) {
    console.error('reportResult error:', error.message);
    return sendError(res, statusFor(error), error.message);
  }
};

// GM only: POST /live/player/rank/set   { "mode": "4v4", "points": 1200, "steamId": "optional" }
exports.setRank = async (req, res) => {
  try {
    const points = req.body?.points;

    if (!Number.isInteger(points) || points < 0 || points > 1e6) {
      return sendError(res, 400, 'Invalid points (whole number 0 - 1000000)');
    }

    const target = String(req.body?.steamId || req.player.steamId);
    const described = await rankService.setPoints(target, req.body?.mode, points);
    return sendSuccess(res, { steamId: target, mode: req.body.mode, ...described });
  } catch (error) {
    console.error('setRank error:', error.message);
    return sendError(res, statusFor(error), error.message);
  }
};

// POST /live/player/leaderboard/get   { "mode": "4v4", "limit": 20 }
exports.leaderboard = async (req, res) => {
  try {
    const mode = req.body?.mode || req.query?.mode || 'visitor';
    const rows = await rankService.leaderboard(mode, req.body?.limit || req.query?.limit);
    return sendSuccess(res, { mode, leaderboard: rows });
  } catch (error) {
    console.error('leaderboard error:', error.message);
    return sendError(res, statusFor(error), error.message);
  }
};
