'use strict';

const inventoryService         = require('@services/inventory.service');
const immortalService          = require('@services/immortal.service');
const playerDataService        = require('@services/player-data.service');
const { sendError, sendSuccess } = require('@utils/response.util');

function requirePlayer(req, res) {
  if (!req.player) {
    sendError(res, 401, 'Unauthorized — invalid session');
    return null;
  }
  return req.player;
}

function httpStatusFromError(message = '') {
  const clientErrors = ['not owned', 'not found', 'Invalid', 'must contain', 'required', 'must be'];
  return clientErrors.some((s) => message.includes(s)) ? 400 : 500;
}

exports.getInventoryAll = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;
    const state = inventoryService.getInventoryState(player);
    // The customization screen may read the attack counter from the inventory
    // response instead of /authen. Mirror the MongoDB counters here too.
    const immortalData = await immortalService.ensureDefaults(player);
    const usageCounts = immortalService.usageMap({ immortalData });
    return sendSuccess(res, {
      ...state,
      // Same "code: count" map that /authen sends, so menus can refresh pot counts.
      inventory: {
        ...playerDataService._convertInventoryToLegacy(player.inventory).inventory,
        Default_Gacha: state.lootBoxAmount,
        Bullet_Gacha: state.bulletAmount,
        Coin: state.coin,
        Amethyst: state.amethyst,
        Amulet: state.amulet,
      },
      immortalData,
      immortal_data: immortalData,
      usageCounts,
      totalHits: immortalService.totalHits({ immortalData }),
    });
  } catch (err) {
    return sendError(res, 500, err.message || 'Server error');
  }
};

exports.getCharacterSlot = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;

    // Read the block that /characterslot/edit wrote to MongoDB. If the player
    // has never saved anything, fall back to the game's default template.
    const slots =
      inventoryService.getCharacterSlotData(player) ??
      (await inventoryService.getDefaultCharacterSlot(player));

    // `characterSlot` is the name the game reads; `slots` is kept as an alias.
    // Both point at the exact same MongoDB-backed data.
    return sendSuccess(res, {
      session_token: player.session_token,
      characterSlot: slots,
      slots,
      role: player.role,
      updatedAt: slots.updatedAt,
    });
  } catch (err) {
    return sendError(res, 500, err.message || 'Server error');
  }
};

exports.editCharacterSlot = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;

    const body = req.body ?? {};
    const role = body.role;
    // Accept `slots`, `characterSlot`, `slotsData`, `Player.characterSlot`
    // or a flat body. The richest object is used, so no skin is dropped.
    const slotData = inventoryService.extractCharacterSlotPayload(body);

    const result = await inventoryService.updateCharacterSlot(player, slotData, role, {
      rawPayload: body,
      matchId: body.matchId ?? body.MatchID ?? body.matchID ?? null,
    });
    return sendSuccess(res, { session_token: player.session_token, ...result });
  } catch (err) {
    return sendError(res, httpStatusFromError(err.message), err.message || 'Server error');
  }
};

exports.editProfile = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;
    if (!req.body.profile) return sendError(res, 400, 'profile is required');
    const updated = await inventoryService.updatePlayerProfile(player, req.body.profile);
    return sendSuccess(res, { profile: updated, session_token: player.session_token });
  } catch (err) {
    return sendError(res, httpStatusFromError(err.message), err.message || 'Internal server error');
  }
};

exports.editSticker = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;
    if (!req.body.stickerInfo) return sendError(res, 400, 'stickerInfo is required');
    const updated = await inventoryService.updatePlayerStickers(player, req.body.stickerInfo);
    return sendSuccess(res, { stickerSlot: updated, session_token: player.session_token });
  } catch (err) {
    return sendError(res, httpStatusFromError(err.message), err.message || 'Internal server error');
  }
};

exports.addItem = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;
    const { itemId, quantity = 1 } = req.body;
    if (!itemId) return sendError(res, 400, 'itemId is required');
    const result = await inventoryService.addItemToInventory(player, itemId, quantity);
    return sendSuccess(res, { ...result, session_token: player.session_token });
  } catch (err) {
    return sendError(res, httpStatusFromError(err.message), err.message || 'Internal server error');
  }
};

exports.removeItem = async (req, res) => {
  try {
    const player = requirePlayer(req, res);
    if (!player) return;
    if (!req.body.itemId) return sendError(res, 400, 'itemId is required');
    const result = await inventoryService.removeItemFromInventory(player, req.body.itemId);
    return sendSuccess(res, { ...result, session_token: player.session_token });
  } catch (err) {
    return sendError(res, 500, err.message || 'Internal server error');
  }
};
