const Player = require('@models/player.model');
const curseRelicService = require('@services/curserelic.service');
const { sendError, sendSuccess } = require('@utils/response.util');

exports.get = async (req, res) => {
  try {
    const player = (await Player.findOne({ steamId: req.player.steamId })) || req.player;
    return sendSuccess(res, { curseRelic: await curseRelicService.getRelics(player) });
  } catch (error) {
    console.error('curserelic get error:', error);
    return sendError(res, 500, 'Server error');
  }
};

exports.save = async (req, res) => {
  try {
    const player = (await Player.findOne({ steamId: req.player.steamId })) || req.player;
    const { relics, changed } = await curseRelicService.saveRelics(player, req.body);
    return sendSuccess(res, { curseRelic: relics, changed });
  } catch (error) {
    console.error('curserelic save error:', error);
    return sendError(res, 500, 'Server error');
  }
};
