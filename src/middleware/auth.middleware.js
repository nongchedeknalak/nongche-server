'use strict';

const authService    = require('@services/auth.service');
const playerDataService = require('@services/player-data.service');
const { sendError }  = require('@utils/response.util');

async function verifySession(req, res, next) {
  try {
    const token = authService.extractToken(req);

    if (!token) {
      return sendError(res, 401, 'No token provided');
    }

    const player = await authService.verifyToken(token);

    if (!player) {
      return sendError(res, 401, 'Invalid or expired token');
    }

    const banCheck = playerDataService.checkBanStatus(player);
    if (banCheck.banned) {
      return sendError(res, 403, banCheck.reason);
    }

    req.player = player;
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return sendError(res, 401, 'Token expired');
    }
    return sendError(res, 401, 'Invalid token');
  }
}

/**
 * Like verifySession, but never rejects: when the request carries a valid
 * token req.player is set, otherwise the request simply goes on without one.
 *
 * The game does not send a token with every call (the /logapi/* logs and
 * sometimes /immortal/player/update come without one), and answering those
 * with 401 means the hit/attack is lost and the game may show an error.
 */
async function optionalSession(req, _res, next) {
  try {
    const token = authService.extractToken(req);
    if (token) {
      const player = await authService.verifyToken(token);
      if (player && !playerDataService.checkBanStatus(player).banned) req.player = player;
    }
  } catch (_) {
    // bad / expired token: treat as "no session"
  }
  return next();
}

module.exports = { verifySession, optionalSession };
