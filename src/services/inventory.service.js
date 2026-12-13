'use strict';

const OWNERSHIP_CATEGORIES = [
  'characters',
  'skins',
  'perks',
  'profiles',
  'stickers',
  'heads',
  'backs',
  'costumes',
  'rituals',
  'cosmeticconsume',
  'bundles',
  'poses',
  'effects',
  'items',
];

const CHARACTER_SKIN_MAP = {
  Hunter_Pray: 'Skin_Nymph_D_Default',
  Skin_Pray_D_Default: 'Skin_Nymph_D_Default',
  Hunter_Werewolf: 'Skin_Nylcan_D_Default',
  Skin_Werewolf_D_Default: 'Skin_Nylcan_D_Default',
  Survivor_Security: 'Skin_SeGuard_D_Default',
  Skin_Security_D_Default: 'Skin_SeGuard_D_Default',
  Survivor_StudentF: 'Skin_Student_D_Default',
  Skin_StudentF_D_Default: 'Skin_Student_D_Default',
  Survivor_JapanTouristF: 'Skin_TouristJap_D_Default',
  Skin_JapanTouristF_D_Default: 'Skin_TouristJap_D_Default',
};

const INVENTORY_DEFAULTS = {
  devAccount: false,
  characters: [],
  items: [],
  itemCounts: [],
  skins: [],
  perks: [],
  profiles: [],
  stickers: [],
  heads: [],
  backs: [],
  costumes: [],
  rituals: [],
  cosmeticconsume: [],
  bundles: [],
  poses: [],
  effects: [],
  lootBoxAmount: 50,
  bulletAmount: 50,
};

const ITEM_CATEGORY_RULES = [
  {
    matches: (id) =>
      id.startsWith('Hunter_') || id.startsWith('Survivor_'),
    category: 'characters',
  },
  { matches: (id) => id.startsWith('Skin_'), category: 'skins' },
  { matches: (id) => id.startsWith('PP_'), category: 'perks' },
  { matches: (id) => id.startsWith('Profile_'), category: 'profiles' },
  { matches: (id) => id.startsWith('Sticker_'), category: 'stickers' },
  { matches: (id) => id.startsWith('Head_'), category: 'heads' },
  { matches: (id) => id.startsWith('Back_'), category: 'backs' },
  { matches: (id) => id.startsWith('Pose_'), category: 'poses' },
  { matches: (id) => id.startsWith('Bundle_'), category: 'bundles' },
  {
    matches: (id) => id.startsWith('FX_Warden_Transform_'),
    category: 'effects',
  },
  {
    matches: (id) =>
      id.startsWith('Item_Ritual') ||
      id.startsWith('Ritual_') ||
      id.startsWith('Item_Sacrifice'),
    category: 'rituals',
  },
  {
    matches: (id) =>
      id.startsWith('Item_') ||
      id.startsWith('HolyRice_') ||
      id.startsWith('HolyWater_') ||
      id.startsWith('Holywater_') ||
      id.startsWith('EnergyDrink_') ||
      id.startsWith('SacredThread_') ||
      id.startsWith('Syringe_') ||
      id.startsWith('Error_'),
    category: 'cosmeticconsume',
  },
];

const COSTUME_KEYWORDS = [
  '_Mask_',
  '_Puppet_',
  '_Scissors_',
  '_Cutter_',
  '_Armband_',
  '_Anklets_',
  '_Earring_',
  '_Earing_',
  '_Collar_',
  '_Belt_',
  '_Bracelet_',
  '_Necklace_',
  '_Gaiters_',
  '_KeyChain_',
  '_Chain_',
  '_Hook_',
  '_Katana_',
  '_Rapier_',
  '_Knife_',
  '_Pet_',
  '_Rabbit_',
  '_Sheep_',
  '_Deer_',
  '_Bag_',
  '_Keyboard_',
  '_KeyBoard_',
  '_Mic_',
];

class InventoryService {
  getInventoryState(player) {
    const inventory = this.ensureInventoryArrays(player?.inventory);

    return {
      ...INVENTORY_DEFAULTS,
      ...inventory,
      coin: player?.coin || 0,
      amethyst: player?.amethyst || 0,
      amulet: player?.amulet || 0,
    };
  }

  getOwnedAliases(itemId) {
    const mappedItemId = CHARACTER_SKIN_MAP[itemId] || itemId;
    return [...new Set([itemId, mappedItemId].filter(Boolean))];
  }

  playerOwnsItem(player, itemId) {
    if (!itemId || itemId === 'None') {
      return true;
    }

    const inventory = this.getInventoryState(player);
    const aliases = this.getOwnedAliases(itemId);

    return OWNERSHIP_CATEGORIES.some((category) =>
      aliases.some((alias) => inventory[category]?.includes(alias))
    );
  }

  async updatePlayerProfile(player, profileId) {
    if (!playerOwnsItemSafe(this, player, profileId)) {
      throw new Error('Profile not owned by player');
    }

    if (!player.profile) {
      player.profile = {};
    }

    player.profile.display = profileId;
    player.profile.updatedAt = new Date();

    player.markModified('profile');
    await player.save();

    return {
      display: player.profile.display,
      displayName: player.profile.displayName,
      updatedAt: player.profile.updatedAt,
    };
  }

  validateStickerData(stickerInfo) {
    const errors = [];

    if (
      !Number.isInteger(stickerInfo?.stickerpreset) ||
      stickerInfo.stickerpreset < 0 ||
      stickerInfo.stickerpreset > 2
    ) {
      errors.push('Invalid sticker preset (must be 0, 1, or 2)');
    }

    if (
      !Array.isArray(stickerInfo?.stickerSet) ||
      stickerInfo.stickerSet.length !== 3
    ) {
      errors.push('Sticker set must contain exactly 3 presets');
      return errors;
    }

    stickerInfo.stickerSet.forEach((preset, index) => {
      if (!Array.isArray(preset) || preset.length !== 8) {
        errors.push(
          `Sticker preset ${index} must contain exactly 8 stickers`
        );
      }
    });

    return errors;
  }

  async updatePlayerStickers(player, stickerInfo) {
    const validationErrors = this.validateStickerData(stickerInfo);

    if (validationErrors.length > 0) {
      throw new Error(validationErrors.join(', '));
    }

    for (const preset of stickerInfo.stickerSet) {
      for (const sticker of preset) {
        if (!this.playerOwnsItem(player, sticker)) {
          throw new Error(`Sticker not owned: ${sticker}`);
        }
      }
    }

    if (!player.stickerSlot || typeof player.stickerSlot !== 'object') {
      player.stickerSlot = {};
    }

    player.stickerSlot.stickerpreset = stickerInfo.stickerpreset;
    player.stickerSlot.stickerSet = structuredClone(
      stickerInfo.stickerSet
    );

    player.markModified('stickerSlot');
    await player.save();

    return {
      stickerpreset: player.stickerSlot.stickerpreset,
      stickerSet: player.stickerSlot.stickerSet,
    };
  }

  getCharacterSlotData(player) {
    if (!player.characterSlot) {
      return null;
    }

    return structuredClone(
      typeof player.characterSlot.toObject === 'function'
        ? player.characterSlot.toObject()
        : player.characterSlot
    );
  }

  collectSlotValidationErrors(
    player,
    slots = [],
    slotLabel,
    cosmeticFields = []
  ) {
    const errors = [];

    for (const slot of slots) {
      if (!slot || typeof slot !== 'object') {
        errors.push(`${slotLabel} contains an invalid slot`);
        continue;
      }

      if (
        slot.character &&
        !this.playerOwnsItem(player, slot.character)
      ) {
        errors.push(
          `${slotLabel} character not owned: ${slot.character}`
        );
      }

      for (const field of cosmeticFields) {
        const cosmetic = slot[field];

        if (
          cosmetic &&
          cosmetic !== 'None' &&
          !this.playerOwnsItem(player, cosmetic)
        ) {
          errors.push(`Cosmetic not owned: ${cosmetic}`);
        }
      }

      for (const perk of slot.perkPassive || []) {
        if (
          perk &&
          perk !== 'None' &&
          !this.playerOwnsItem(player, perk)
        ) {
          errors.push(`Perk not owned: ${perk}`);
        }
      }
    }

    return errors;
  }

  validateCharacterSlot(player, slotData) {
    const errors = [];

    for (const key of ['hunterSlot', 'survivorSlot']) {
      if (
        slotData[key] !== undefined &&
        !Array.isArray(slotData[key])
      ) {
        errors.push(`${key} must be an array`);
      }

      if (
        Array.isArray(slotData[key]) &&
        (
          slotData[key].length > 32 ||
          slotData[key].some(
            (slot) =>
              !slot ||
              typeof slot !== 'object' ||
              Array.isArray(slot)
          )
        )
      ) {
        errors.push(`${key} contains invalid slot data`);
      }
    }

    for (const key of ['characterhunteritem', 'characteritem']) {
      if (
        slotData[key] !== undefined &&
        typeof slotData[key] !== 'string'
      ) {
        errors.push(`${key} must be a string`);
      }
    }

    errors.push(
      ...this.collectSlotValidationErrors(
        player,
        slotData.hunterSlot || [],
        'Hunter',
        [
          'cosmetic_hat',
          'cosmetic_cloth',
          'cosmetic_back',
          'cosmetic_acc1',
          'cosmetic_acc2',
          'cosmetic_acc3',
        ]
      )
    );

    errors.push(
      ...this.collectSlotValidationErrors(
        player,
        slotData.survivorSlot || [],
        'Survivor',
        [
          'cosmetic_hat',
          'cosmetic_cloth',
          'cosmetic_back',
        ]
      )
    );

    if (
      Buffer.byteLength(JSON.stringify(slotData), 'utf8') >
      200 * 1024
    ) {
      errors.push('Character slot data is too large');
    }

    return errors;
  }

  sanitizeCharacterSlots(player, slotData) {
    return structuredClone(slotData);
  }

  mergeLoadoutValue(previous, incoming) {
    if (Array.isArray(incoming)) {
      return structuredClone(incoming);
    }

    if (!incoming || typeof incoming !== 'object') {
      return incoming;
    }

    const result =
      previous &&
      typeof previous === 'object' &&
      !Array.isArray(previous)
        ? structuredClone(previous)
        : {};

    for (const [key, value] of Object.entries(incoming)) {
      result[key] =
        value && typeof value === 'object' && !Array.isArray(value)
          ? this.mergeLoadoutValue(result[key], value)
          : structuredClone(value);
    }

    return result;
  }

  mergeCharacterLoadouts(previous = [], incoming = []) {
    if (Array.isArray(incoming) && incoming.length === 0) {
      return [];
    }

    if (!Array.isArray(previous) || previous.length === 0) {
      return structuredClone(incoming);
    }

    if (!Array.isArray(incoming) || incoming.length === 0) {
      return structuredClone(previous);
    }

    const identity = (slot, index) =>
      String(
        slot.character ??
        slot.characterId ??
        slot.slotId ??
        slot.id ??
        `index:${index}`
      );

    const oldById = new Map(
      previous.map((slot, index) => [
        identity(slot, index),
        slot,
      ])
    );

    const merged = incoming.map((slot, index) => {
      const key = identity(slot, index);
      const oldSlot = oldById.get(key);

      oldById.delete(key);

      return oldSlot
        ? this.mergeLoadoutValue(oldSlot, slot)
        : structuredClone(slot);
    });

    for (const [key, slot] of oldById.entries()) {
      merged.push(structuredClone(slot));
    }

    return merged;
  }

  async updateCharacterSlot(player, slotData, role) {
    if (!slotData || typeof slotData !== 'object') {
      throw new Error('Invalid character slot data');
    }

    const sanitizedSlotData = this.sanitizeCharacterSlots(
      player,
      slotData
    );

    const validationErrors = this.validateCharacterSlot(
      player,
      sanitizedSlotData
    );

    if (validationErrors.length > 0) {
      throw new Error(validationErrors.join(', '));
    }

    const current =
      player.characterSlot &&
      typeof player.characterSlot === 'object'
        ? player.characterSlot
        : {};

    const merged = structuredClone(
      typeof current.toObject === 'function'
        ? current.toObject()
        : current
    );

    for (const [key, value] of Object.entries(sanitizedSlotData)) {
      if (key === 'hunterSlot' || key === 'survivorSlot') {
        merged[key] = this.mergeCharacterLoadouts(
          current[key] || [],
          value
        );
      } else {
        merged[key] = this.mergeLoadoutValue(
          current[key],
          value
        );
      }
    }

    player.characterSlot = merged;

    let hasChanges = Object.keys(sanitizedSlotData).length > 0;

    if (role !== undefined && ['hunter', 'survivor'].includes(role)) {
      player.role = role;
      hasChanges = true;
    }

    if (hasChanges) {
      player.markModified('characterSlot');
      await player.save();
    }

    return {
      slots: this.getCharacterSlotData(player),
      role: player.role,
    };
  }

  resolveInventoryCategory(itemId) {
    if (typeof itemId !== 'string' || !itemId.trim()) {
      throw new Error('Invalid itemId');
    }

    const directRule = ITEM_CATEGORY_RULES.find((rule) =>
      rule.matches(itemId)
    );

    if (directRule) {
      return directRule.category;
    }

    if (
      COSTUME_KEYWORDS.some((keyword) =>
        itemId.includes(keyword)
      )
    ) {
      return 'costumes';
    }

    return 'items';
  }

  ensureInventoryArrays(inventory) {
    if (
      !inventory ||
      typeof inventory !== 'object' ||
      Array.isArray(inventory)
    ) {
      inventory = {};
    }

    for (const [key, value] of Object.entries(INVENTORY_DEFAULTS)) {
      if (Array.isArray(value)) {
        if (!Array.isArray(inventory[key])) {
          inventory[key] = [];
        }
      } else if (inventory[key] === undefined) {
        inventory[key] = value;
      }
    }

    if (inventory.itemCounts.length < inventory.items.length) {
      while (inventory.itemCounts.length < inventory.items.length) {
        inventory.itemCounts.push(1);
      }
    }

    return inventory;
  }

  async addItemToInventory(player, itemId, quantity = 1) {
    if (!player) {
      throw new Error('Player is required');
    }

    if (typeof itemId !== 'string' || !itemId.trim()) {
      throw new Error('Invalid itemId');
    }

    const normalizedItemId = itemId.trim();
    const normalizedQuantity = Number(quantity);

    if (
      !Number.isFinite(normalizedQuantity) ||
      normalizedQuantity <= 0
    ) {
      throw new Error('Quantity must be a positive number');
    }

    // ต้องกำหนดกลับเข้า Mongoose document ก่อนแก้ไข
    player.inventory = this.ensureInventoryArrays(
      player.inventory
    );

    const inventory = player.inventory;
    const category = this.resolveInventoryCategory(
      normalizedItemId
    );

    if (category === 'items') {
      const existingIndex = inventory.items.indexOf(
        normalizedItemId
      );

      if (existingIndex > -1) {
        inventory.itemCounts[existingIndex] =
          Number(inventory.itemCounts[existingIndex] || 0) +
          normalizedQuantity;
      } else {
        inventory.items.push(normalizedItemId);
        inventory.itemCounts.push(normalizedQuantity);
      }
    } else if (!inventory[category].includes(normalizedItemId)) {
      // Skin และ Perk เก็บเป็นรายการ unique ไม่ซ้อนจำนวน
      inventory[category].push(normalizedItemId);
    }

    player.markModified('inventory');
    await player.save();

    return {
      success: true,
      itemId: normalizedItemId,
      category,
      quantity: normalizedQuantity,
    };
  }

  async removeItemFromInventory(player, itemId) {
    if (!player || !itemId) {
      return {
        success: false,
        itemId,
      };
    }

    player.inventory = this.ensureInventoryArrays(
      player.inventory
    );

    const inventory = player.inventory;
    let removed = false;

    for (const category of OWNERSHIP_CATEGORIES) {
      const list = inventory[category];

      if (!Array.isArray(list)) {
        continue;
      }

      const index = list.indexOf(itemId);

      if (index < 0) {
        continue;
      }

      list.splice(index, 1);

      if (category === 'items') {
        inventory.itemCounts.splice(index, 1);
      }

      removed = true;
    }

    if (removed) {
      player.markModified('inventory');
      await player.save();
    }

    return {
      success: removed,
      itemId,
    };
  }
}

function playerOwnsItemSafe(service, player, itemId) {
  return service.playerOwnsItem(player, itemId);
}

module.exports = new InventoryService();
