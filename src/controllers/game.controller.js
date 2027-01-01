'use strict';

const gameService          = require('@services/game.service');
const matchProgress        = require('@services/match-progress.service');
const { sendError, sendSuccess } = require('@utils/response.util');

exports.checkVersion = async (req, res) => {
  try {
    const clientVersion = req.body?.clientversion;
    const playerId      = req.body?.playerId;
    const serverInfo    = await gameService.getServerInfo();
    const formatted     = gameService.formatServerInfo(serverInfo);

    if (!gameService.isServerOnline(serverInfo)) {
      return sendError(res, 503, 'Server is under maintenance', {
        serverInfo: { ...formatted, correctversion: false },
      });
    }

    // Any game version may connect. Set STRICT_VERSION=true in .env to go back
    // to "client version must equal serverVersion".
    const strict = process.env.STRICT_VERSION === 'true';
    if (strict && !gameService.validateClientVersion(clientVersion, serverInfo.serverVersion)) {
      return sendError(res, 400, 'Client version mismatch. Please update your game.', {
        serverInfo: { ...formatted, correctversion: false },
      });
    }
    // Not strict: tell the game its own version is the current one, so a
    // client that compares serverVersion with its build number agrees too.
    if (!strict && clientVersion) {
      formatted.serverVersion = String(clientVersion);
      formatted.ServerDevVersion = String(clientVersion);
    }

    if (playerId) {
      const player = await gameService.getPlayerById(playerId);
      if (!player) {
        return sendError(res, 404, 'Invalid player ID.', { serverInfo: formatted });
      }
      if (gameService.isPlayerBanned(player)) {
        const banStatus = gameService.getBanStatus(player);
        return sendError(res, 403, banStatus.reason || 'Your account has been banned');
      }
    }

    return sendSuccess(res, { serverInfo: formatted });
  } catch (error) {
    return sendError(res, 500, 'Internal server error');
  }
};

exports.getBan = async (req, res) => {
  try {
    const playerId = req.body?.Player?.[0]?.playerId;

    if (!playerId) {
      return sendError(res, 400, 'No player ID provided');
    }

    const player = await gameService.getPlayerById(playerId);
    if (!player) {
      return sendError(res, 404, 'Player not found');
    }

    return sendSuccess(res, { banStatus: gameService.getBanStatus(player) });
  } catch (error) {
    return sendError(res, 500, 'Internal server error');
  }
};

exports.endGameResult = async (req, res) => {
  try {
    const player = req.player;
    const { role, isWin, escapedCount, roomId } = req.body ?? {};

    if (!roomId) {
      return sendError(res, 400, 'No active match found for this player');
    }

    let result;
    try {
      result = await gameService.applyEndGameResult(player, { role, isWin, escapedCount }, roomId);
    } catch (rewardError) {
      
      const statusCode = rewardError.statusCode ?? 500;
      return sendError(res, statusCode, rewardError.message || 'Internal server error');
    }

    await matchProgress.safeAward(player.steamId, null, 'endgameresult');
    return sendSuccess(res, result);
  } catch (error) {
    return sendError(res, 500, 'Internal server error');
  }
};
