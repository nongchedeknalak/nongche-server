'use strict';

const { saveWithRetry } = require('@utils/save-retry.util');
const slotUtil        = require('@utils/character-slot.util');
const staticJson      = require('@utils/static-json.util');
const Player          = require('@models/player.model');
const loadoutService  = require('@services/loadout.service');

const OWNERSHIP_CATEGORIES = Object.freeze([
  'characters', 'skins', 'perks', 'profiles', 'stickers',
  'heads', 'backs', 'costumes', 'rituals', 'cosmeticconsume',
  'bundles', 'poses', 'effects', 'items',
]);

const CHARACTER_SKIN_MAP = Object.freeze({
  Hunter_Pray:             'Skin_Nymph_D_Default',
  Skin_Pray_D_Default:     'Skin_Nymph_D_Default',
  Hunter_Werewolf:         'Skin_Nylcan_D_Default',
  Skin_Werewolf_D_Default: 'Skin_Nylcan_D_Default',
  Survivor_Security:       'Skin_SeGuard_D_Default',
  Skin_Security_D_Default: 'Skin_SeGuard_D_Default',
  Survivor_StudentF:       'Skin_Student_D_Default',
  Skin_StudentF_D_Default: 'Skin_Student_D_Default',
  Survivor_JapanTouristF:  'Skin_TouristJap_D_Default',
  Skin_JapanTouristF_D_Default: 'Skin_TouristJap_D_Default',
});

const INVENTORY_DEFAULTS = Object.freeze({
  devAccount:      false,
  characters:      [],
  items:           [],
  itemCounts:      [],
  skins:           [],
  perks:           [],
  profiles:        [],
  stickers:        [],
  heads:           [],
  backs:           [],
  costumes:        [],
  rituals:         [],
  cosmeticconsume: [],
  bundles:         [],
  poses:           [],
  effects:         [],
  lootBoxAmount:   50,
  bulletAmount:    50,
});

const ITEM_CATEGORY_RULES = Object.freeze([
  { test: (id) => id.startsWith('Hunter_') || id.startsWith('Survivor_'),    category: 'characters' },
  { test: (id) => id.startsWith('Skin_'),                                     category: 'skins' },
  { test: (id) => id.startsWith('PP_'),                                       category: 'perks' },
  { test: (id) => id.startsWith('Profile_'),                                  category: 'profiles' },
  { test: (id) => id.startsWith('Sticker_'),                                  category: 'stickers' },
  { test: (id) => id.startsWith('Head_'),                                     category: 'heads' },
  { test: (id) => id.startsWith('Back_'),                                     category: 'backs' },
  { test: (id) => id.startsWith('Pose_'),                                     category: 'poses' },
  { test: (id) => id.startsWith('Bundle_'),                                   category: 'bundles' },
  { test: (id) => id.startsWith('FX_Warden_Transform_'),                     category: 'effects' },
  {
    test: (id) =>
      id.startsWith('Item_Ritual') || id.startsWith('Ritual_') || id.startsWith('Item_Sacrifice'),
    category: 'rituals',
  },
  {
    test: (id) =>
      id.startsWith('Item_')       || id.startsWith('HolyRice_')   ||
      id.startsWith('HolyWater_')  || id.startsWith('Holywater_')  ||
      id.startsWith('EnergyDrink_')|| id.startsWith('SacredThread_')||
      id.startsWith('Syringe_')    || id.startsWith('Error_'),
    category: 'cosmeticconsume',
  },
]);

const COSTUME_KEYWORDS = Object.freeze([
  '_Mask_', '_Puppet_', '_Scissors_', '_Cutter_', '_Armband_', '_Anklets_',
  '_Earring_', '_Earing_', '_Collar_', '_Belt_', '_Bracelet_', '_Necklace_',
  '_Gaiters_', '_KeyChain_', '_Chain_', '_Hook_', '_Katana_', '_Rapier_',
  '_Knife_', '_Pet_', '_Rabbit_', '_Sheep_', '_Deer_', '_Bag_',
  '_Keyboard_', '_KeyBoard_', '_Mic_',
]);

const HUNTER_COSMETIC_FIELDS  = ['cosmetic_hat', 'cosmetic_cloth', 'cosmetic_back', 'cosmetic_acc1', 'cosmetic_acc2', 'cosmetic_acc3'];
const SURVIVOR_COSMETIC_FIELDS = ['cosmetic_hat', 'cosmetic_cloth', 'cosmetic_back'];

class InventoryService {
    getInventoryState(player) {
    const inv = player.inventory ?? {};
    const count = (id) => {
      const i = Array.isArray(inv.items) ? inv.items.indexOf(id) : -1;
      return i < 0 ? 0 : Number(inv.itemCounts?.[i]) || 0;
    };
    return {
      ...INVENTORY_DEFAULTS,
      ...inv,
      // Pot counters shown by the game follow what is really in the bag.
      lootBoxAmount: count('Default_Gacha') + (Number(inv.greedyPotTickets) || 0),
      bulletAmount:  count('Bullet_Gacha'),
      coin:      player.coin      ?? 0,
      amethyst:  player.amethyst  ?? 0,
      amulet:    player.amulet    ?? 0,
    };
  }

    _getAliases(itemId) {
    const mapped = CHARACTER_SKIN_MAP[itemId];
    return mapped ? [itemId, mapped] : [itemId];
  }

    playerOwnsItem(player, itemId) {
    if (!itemId || itemId === 'None') return true;
    const inventory = this.getInventoryState(player);
    const aliases   = this._getAliases(itemId);
    return OWNERSHIP_CATEGORIES.some((cat) =>
      aliases.some((alias) => inventory[cat]?.includes(alias))
    );
  }

  async updatePlayerProfile(player, profileId) {
    if (!this.playerOwnsItem(player, profileId)) {
      throw new Error(`Profile not owned by player: ${profileId}`);
    }
    const saved = await saveWithRetry(player, (doc) => {
      doc.profile.display   = profileId;
      doc.profile.updatedAt = new Date();
    });
    return {
      display:     saved.profile.display,
      displayName: saved.profile.displayName,
      updatedAt:   saved.profile.updatedAt,
    };
  }

  _validateStickerData(stickerInfo) {
    const errors = [];
    if (stickerInfo.stickerpreset === undefined || stickerInfo.stickerpreset < 0 || stickerInfo.stickerpreset > 2) {
      errors.push('stickerpreset must be 0, 1, or 2');
    }
    if (!Array.isArray(stickerInfo.stickerSet) || stickerInfo.stickerSet.length !== 3) {
      errors.push('stickerSet must contain exactly 3 presets');
      return errors;
    }
    stickerInfo.stickerSet.forEach((preset, i) => {
      if (!Array.isArray(preset) || preset.length !== 8) {
        errors.push(`stickerSet[${i}] must contain exactly 8 stickers`);
      }
    });
    return errors;
  }

  async updatePlayerStickers(player, stickerInfo) {
    const errors = this._validateStickerData(stickerInfo);
    if (errors.length > 0) throw new Error(errors.join('; '));

    for (const preset of stickerInfo.stickerSet) {
      for (const sticker of preset) {
        if (!this.playerOwnsItem(player, sticker)) {
          throw new Error(`Sticker not owned: ${sticker}`);
        }
      }
    }

    const saved = await saveWithRetry(player, (doc) => {
      doc.stickerSlot.stickerpreset = stickerInfo.stickerpreset;
      doc.stickerSlot.stickerSet    = stickerInfo.stickerSet;
      doc.markModified('stickerSlot');
    });
    return {
      stickerpreset: saved.stickerSlot.stickerpreset,
      stickerSet:    saved.stickerSlot.stickerSet,
    };
  }

  /** Alias kept for callers of the old private helper. */
  _safeClone(value) {
    return slotUtil.deepClean(value);
  }

  /**
   * Build the exact `slots` object that is written to MongoDB and returned to
   * the game. No slot or cosmetic id is filtered: hunterSlot / survivorSlot /
   * hunterslot / survivorslot and every nested cosmetic_* (hat, cloth, back,
   * weapon, accessory, pose, emote, effect, ...) survive the round trip.
   */
  _normalizeCharacterSlots(player, source = {}) {
    return slotUtil.normalizeSlotData(player, source);
  }

  getCharacterSlotData(player) {
    if (!player.characterSlot) return null;
    return this._normalizeCharacterSlots(player, player.characterSlot);
  }

  /** Template used for a player who never dressed up / saved a loadout yet. */
  async getDefaultCharacterSlot(player) {
    if (!this._defaultSlotTemplate) {
      const template = await staticJson.load('static/player/PlayerTemplate.json');
      this._defaultSlotTemplate = template?.characterSlot ?? {};
    }
    return this._normalizeCharacterSlots(player, this._defaultSlotTemplate);
  }

  /** Extract the loadout from any body shape the game uses. */
  extractCharacterSlotPayload(body) {
    return slotUtil.pickSlotPayload(body);
  }

  /** Ownership issues are reported as warnings, never used to delete data. */
  _collectCharacterSlotWarnings(player, slots) {
    return slotUtil.collectOwnershipWarnings(player, slots, (p, id) =>
      this.playerOwnsItem(p, id)
    );
  }

  async updateCharacterSlot(player, slotData, role, options = {}) {
    const body = options.rawPayload && typeof options.rawPayload === 'object'
      ? options.rawPayload
      : slotData;
    const raw = slotUtil.deepClean(body) ?? {};

    // The raw game payload is authoritative. If the controller already pulled
    // the loadout out of it, use that object as-is.
    const incoming = options.rawPayload
      ? slotUtil.pickSlotPayload(options.rawPayload)
      : slotUtil.isPlainObject(slotData) ? slotData : {};

    // This is the single source of truth: stored in MongoDB and echoed back.
    const slots = this._normalizeCharacterSlots(player, incoming);

    // Never block a real-time save because an item is missing from inventory.
    const warnings = this._collectCharacterSlotWarnings(player, slots);

    const set = {
      characterSlot: slots,          // exact block the game will read back
      characterSlotRaw: raw,         // untouched payload for audit/replay
    };
    if (role !== undefined && ['hunter', 'survivor'].includes(role)) set.role = role;

    // Atomic full overwrite — newest game state wins, no version conflicts.
    const saved = await Player.findOneAndUpdate(
      { _id: player._id },
      { $set: set },
      { new: true }
    ).lean();

    if (!saved) {
      await saveWithRetry(player, (doc) => {
        doc.characterSlot = slots;
        doc.characterSlotRaw = raw;
        if (set.role !== undefined) doc.role = set.role;
        doc.markModified('characterSlot');
        doc.markModified('characterSlotRaw');
      });
    }

    // Keep the in-memory document aligned with MongoDB for the rest of this
    // request and for anything else that reads req.player afterwards.
    player.characterSlot = slots;
    player.characterSlotRaw = raw;
    if (set.role !== undefined) player.role = set.role;
    if (typeof player.markModified === 'function') {
      player.markModified('characterSlot');
      player.markModified('characterSlotRaw');
    }

    // Mirror the same block into PlayerLoadout so /datasync/v1/loadout/get
    // serves the in-game loadout straight out of MongoDB as well.
    const gsid = loadoutService.extractGsid(raw) || String(player.steamId ?? '');
    const matchId = options.matchId ?? raw.matchId ?? raw.MatchID ?? raw.matchID ?? null;
    let loadout = null;
    if (gsid) {
      const synced = await loadoutService.syncLoadout(gsid, slots, { matchId });
      loadout = synced.loadout || (await loadoutService.getLoadout(gsid));
    }

    return {
      slots,
      characterSlot: slots,
      role: saved?.role ?? player.role,
      updatedAt: slots.updatedAt,
      loadoutVersion: loadout?.version ?? 0,
      ...(warnings.length ? { warnings } : {}),
    };
  }

  resolveInventoryCategory(itemId) {
    const rule = ITEM_CATEGORY_RULES.find((r) => r.test(itemId));
    if (rule) return rule.category;
    if (COSTUME_KEYWORDS.some((kw) => itemId.includes(kw))) return 'costumes';
    return 'items';
  }

  _ensureArrays(inventory) {
    for (const [key, val] of Object.entries(INVENTORY_DEFAULTS)) {
      if (Array.isArray(val) && !Array.isArray(inventory[key])) {
        inventory[key] = [];
      }
    }
  }

  async addItemToInventory(player, itemId, quantity = 1) {
    if (itemId === 'Greedy_Pot_Ticket') {
      await saveWithRetry(player, (doc) => {
        doc.inventory = doc.inventory ?? {};
        doc.inventory.greedyPotTickets = (Number(doc.inventory.greedyPotTickets) || 0) + quantity;
        doc.markModified('inventory');
      });
      return { success: true, itemId, quantity };
    }
    if (!itemId || typeof itemId !== 'string') {
      throw new Error('itemId must be a non-empty string');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('quantity must be a positive integer');
    }

    const category = this.resolveInventoryCategory(itemId);

    
    
    
    await saveWithRetry(player, (doc) => {
      const inventory = doc.inventory;
      this._ensureArrays(inventory);

      if (category === 'items') {
        const idx = inventory.items.indexOf(itemId);
        if (idx > -1) {
          inventory.itemCounts[idx] = (inventory.itemCounts[idx] ?? 0) + quantity;
        } else {
          inventory.items.push(itemId);
          inventory.itemCounts.push(quantity);
        }
      } else if (!inventory[category].includes(itemId)) {
        inventory[category].push(itemId);
      }

      doc.markModified('inventory');
    });

    return { success: true, itemId, quantity };
  }

  async removeItemFromInventory(player, itemId) {
    if (!itemId || typeof itemId !== 'string') {
      throw new Error('itemId must be a non-empty string');
    }

    let removed = false;

    await saveWithRetry(player, (doc) => {
      removed = false;
      const inventory = doc.inventory;
      for (const category of OWNERSHIP_CATEGORIES) {
        const idx = inventory[category]?.indexOf(itemId) ?? -1;
        if (idx < 0) continue;
        inventory[category].splice(idx, 1);
        if (category === 'items') inventory.itemCounts.splice(idx, 1);
        removed = true;
        break;
      }
      if (removed) doc.markModified('inventory');
    });

    return { success: removed, itemId };
  }
}

module.exports = new InventoryService();
