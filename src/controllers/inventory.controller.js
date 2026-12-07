const inventoryService = require('@services/inventory.service');
const Player = require('@models/player.model');
const { sendError, sendSuccess } = require('@utils/response.util');

function getAuthenticatedPlayer(req, res) {
  if (!req.player) {
    sendError(res, 401, 'Unauthorized - Invalid session');
    return null;
  }

  return req.player;
}

function getErrorStatusCode(message = '') {
  if (
    message.includes('not owned') ||
    message.includes('not found') ||
    message.includes('Invalid') ||
    message.includes('must contain') ||
    message.includes('required')
  ) {
    return 400;
  }

  return 500;
}

exports.getInventoryAll = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    return sendSuccess(res, inventoryService.getInventoryState(player));
  } catch (error) {
    console.error('getInventoryAll error:', error);
    return sendError(res, 500, error.message || 'Server error');
  }
};

exports.getCharacterSlot = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    const slots = inventoryService.getCharacterSlotData(player);

    if (!slots) {
      return sendError(res, 404, 'Character slot not found');
    }

    return sendSuccess(res, {
      session_token: player.session_token,
      slots,
      role: player.role,
    });
  } catch (error) {
    console.error('getCharacterSlot error:', error);
    return sendError(res, 500, error.message || 'Server error');
  }
};

exports.editCharacterSlot = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    const { role, slots = {} } = req.body;
    // Load the newest copy so an older copy can never overwrite newer data
    const latest = (await Player.findOne({ steamId: player.steamId })) || player;
    const result = await inventoryService.updateCharacterSlot(latest, slots, role);

    return sendSuccess(res, {
      session_token: latest.session_token,
      ...result,
    });
  } catch (error) {
    console.error('editCharacterSlot error:', error);
    return sendError(res, getErrorStatusCode(error.message), error.message || 'Server error');
  }
};

exports.editProfile = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    if (!req.body.profile) {
      return sendError(res, 400, 'Profile is required');
    }

    const updatedProfile = await inventoryService.updatePlayerProfile(player, req.body.profile);

    return sendSuccess(res, {
      profile: updatedProfile,
      session_token: player.session_token,
    });
  } catch (error) {
    console.error('Profile edit error:', error);
    return sendError(res, getErrorStatusCode(error.message), error.message || 'Internal server error');
  }
};

exports.editSticker = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    if (!req.body.stickerInfo) {
      return sendError(res, 400, 'Sticker info is required');
    }

    const updatedStickers = await inventoryService.updatePlayerStickers(
      player,
      req.body.stickerInfo
    );

    return sendSuccess(res, {
      stickerSlot: updatedStickers,
      session_token: player.session_token,
    });
  } catch (error) {
    console.error('Sticker edit error:', error);
    return sendError(res, getErrorStatusCode(error.message), error.message || 'Internal server error');
  }
};

exports.addItem = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    const { itemId, quantity = 1 } = req.body;

    if (!itemId) {
      return sendError(res, 400, 'itemId is required');
    }

    const result = await inventoryService.addItemToInventory(player, itemId, quantity);

    return sendSuccess(res, {
      ...result,
      session_token: player.session_token,
    });
  } catch (error) {
    console.error('Add item error:', error);
    return sendError(res, 500, error.message || 'Internal server error');
  }
};

exports.removeItem = async (req, res) => {
  try {
    const player = getAuthenticatedPlayer(req, res);

    if (!player) {
      return null;
    }

    if (!req.body.itemId) {
      return sendError(res, 400, 'itemId is required');
    }

    const result = await inventoryService.removeItemFromInventory(player, req.body.itemId);

    return sendSuccess(res, {
      ...result,
      session_token: player.session_token,
    });
  } catch (error) {
    console.error('Remove item error:', error);
    return sendError(res, 500, error.message || 'Internal server error');
  }
};

// Body: { "coin": 100000, "amethyst": 500, "amulet": 50, "steamId": "optional (default: yourself)" }
exports.grantWallet = async (req, res) => {
  try {
    const inc = {};

    for (const field of ['coin', 'amethyst', 'amulet']) {
      const value = req.body?.[field];

      if (value === undefined) {
        continue;
      }

      if (!Number.isInteger(value) || Math.abs(value) > 1e9) {
        return sendError(res, 400, `${field} must be a whole number`);
      }

      inc[field] = value;
    }

    if (Object.keys(inc).length === 0) {
      return sendError(res, 400, 'Send at least one of: coin, amethyst, amulet');
    }

    const target = String(req.body?.steamId || req.player.steamId);
    const updated = await Player.findOneAndUpdate({ steamId: target }, { $inc: inc }, { new: true });

    if (!updated) {
      return sendError(res, 404, 'Player not found');
    }

    return sendSuccess(res, {
      steamId: target,
      coin: updated.coin,
      amethyst: updated.amethyst,
      amulet: updated.amulet,
    });
  } catch (error) {
    console.error('grantWallet error:', error);
    return sendError(res, 500, 'Server error');
  }
};

exports.getWallet = async (req, res) => {
  const latest = (await Player.findOne({ steamId: req.player.steamId })) || req.player;
  const wallet = { coin: latest.coin || 0, amethyst: latest.amethyst || 0, amulet: latest.amulet || 0 };

  return sendSuccess(res, { ...wallet, currentCurrency: wallet });
};
