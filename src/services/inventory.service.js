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
  { matches: (itemId) => itemId.startsWith('Hunter_') || itemId.startsWith('Survivor_'), category: 'characters' },
  { matches: (itemId) => itemId.startsWith('Skin_'), category: 'skins' },
  { matches: (itemId) => itemId.startsWith('PP_'), category: 'perks' },
  { matches: (itemId) => itemId.startsWith('Profile_'), category: 'profiles' },
  { matches: (itemId) => itemId.startsWith('Sticker_'), category: 'stickers' },
  { matches: (itemId) => itemId.startsWith('Head_'), category: 'heads' },
  { matches: (itemId) => itemId.startsWith('Back_'), category: 'backs' },
  { matches: (itemId) => itemId.startsWith('Pose_'), category: 'poses' },
  { matches: (itemId) => itemId.startsWith('Bundle_'), category: 'bundles' },
  { matches: (itemId) => itemId.startsWith('FX_Warden_Transform_'), category: 'effects' },
  {
    matches: (itemId) =>
      itemId.startsWith('Item_Ritual') ||
      itemId.startsWith('Ritual_') ||
      itemId.startsWith('Item_Sacrifice'),
    category: 'rituals',
  },
  {
    matches: (itemId) =>
      itemId.startsWith('Item_') ||
      itemId.startsWith('HolyRice_') ||
      itemId.startsWith('HolyWater_') ||
      itemId.startsWith('Holywater_') ||
      itemId.startsWith('EnergyDrink_') ||
      itemId.startsWith('SacredThread_') ||
      itemId.startsWith('Syringe_') ||
      itemId.startsWith('Error_'),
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

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Copies "patch" on top of "base". Objects are merged field by field, everything else
// (strings, numbers, arrays) is replaced. Fields the game did not send are kept as they were.
function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return patch === undefined ? base : patch;
  }

  const result = { ...base };

  for (const key of Object.keys(patch)) {
    if (BLOCKED_KEYS.has(key)) {
      continue;
    }

    result[key] =
      isPlainObject(patch[key]) && isPlainObject(base[key])
        ? deepMerge(base[key], patch[key])
        : patch[key];
  }

  return result;
}

// Merge the slots the game sent into the slots we saved, matched by "character".
// A slot the game did not send stays untouched (this is what used to be lost).
function mergeSlots(savedSlots, sentSlots) {
  const result = (Array.isArray(savedSlots) ? savedSlots : []).map((slot) => ({ ...slot }));

  if (!Array.isArray(sentSlots)) {
    return result;
  }

  for (const sent of sentSlots) {
    if (!isPlainObject(sent) || !sent.character) {
      continue;
    }

    const index = result.findIndex((slot) => slot.character === sent.character);

    if (index >= 0) {
      result[index] = deepMerge(result[index], sent);
    } else {
      result.push(deepMerge({}, sent));
    }
  }

  return result;
}

class InventoryService {
  getInventoryState(player) {
    return {
      ...INVENTORY_DEFAULTS,
      ...(player.inventory || {}),
      coin: player.coin || 0,
      amethyst: player.amethyst || 0,
      amulet: player.amulet || 0,
    };
  }

  getOwnedAliases(itemId) {
    const mappedItemId = CHARACTER_SKIN_MAP[itemId] || itemId;
    return [itemId, mappedItemId].filter(Boolean);
  }

  playerOwnsItem(player, itemId) {
    if (!itemId || itemId === 'None') {
      return true;
    }

    const inventory = this.getInventoryState(player);
    const ownedAliases = this.getOwnedAliases(itemId);

    return OWNERSHIP_CATEGORIES.some((category) =>
      ownedAliases.some((alias) => inventory[category]?.includes(alias))
    );
  }

  async updatePlayerProfile(player, profileId) {
    if (!this.playerOwnsItem(player, profileId)) {
      throw new Error('Profile not owned by player');
    }

    player.profile.display = profileId;
    player.profile.updatedAt = new Date();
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
      stickerInfo.stickerpreset === undefined ||
      stickerInfo.stickerpreset < 0 ||
      stickerInfo.stickerpreset > 2
    ) {
      errors.push('Invalid sticker preset (must be 0, 1, or 2)');
    }

    if (!Array.isArray(stickerInfo.stickerSet) || stickerInfo.stickerSet.length !== 3) {
      errors.push('Sticker set must contain exactly 3 presets');
      return errors;
    }

    stickerInfo.stickerSet.forEach((preset, index) => {
      if (!Array.isArray(preset) || preset.length !== 8) {
        errors.push(`Sticker preset ${index} must contain exactly 8 stickers`);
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

    player.stickerSlot = {
      ...(player.stickerSlot || {}),
      stickerpreset: stickerInfo.stickerpreset,
      stickerSet: stickerInfo.stickerSet,
    };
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

    const ownedCharacters = player.inventory?.characters || [];
    const sanitizeSlots = (slots = []) =>
      slots.filter((slot) => slot.character === 'None' || ownedCharacters.includes(slot.character));

    return {
      hunterSlot: sanitizeSlots(player.characterSlot.hunterSlot),
      survivorSlot: sanitizeSlots(player.characterSlot.survivorSlot),
      characterhunteritem: ownedCharacters.includes(player.characterSlot.characterhunteritem)
        ? player.characterSlot.characterhunteritem
        : 'Hunter_Belle',
      characteritem: ownedCharacters.includes(player.characterSlot.characteritem)
        ? player.characterSlot.characteritem
        : 'Survivor_Tim',
    };
  }

  collectSlotValidationErrors(player, slots = [], slotLabel, cosmeticFields) {
    const errors = [];

    for (const slot of slots) {
      if (slot.character && !this.playerOwnsItem(player, slot.character)) {
        errors.push(`${slotLabel} character not owned: ${slot.character}`);
      }

      for (const cosmeticField of cosmeticFields) {
        const cosmetic = slot[cosmeticField];

        if (cosmetic && cosmetic !== 'None' && !this.playerOwnsItem(player, cosmetic)) {
          errors.push(`Cosmetic not owned: ${cosmetic}`);
        }
      }

      for (const perk of slot.perkPassive || []) {
        if (perk && perk !== 'None' && !this.playerOwnsItem(player, perk)) {
          errors.push(`Perk not owned: ${perk}`);
        }
      }
    }

    return errors;
  }

  validateCharacterSlot(player, slotData) {
    const errors = [
      ...this.collectSlotValidationErrors(player, slotData.hunterSlot, 'Hunter', [
        'cosmetic_hat',
        'cosmetic_cloth',
        'cosmetic_back',
        'cosmetic_acc1',
        'cosmetic_acc2',
        'cosmetic_acc3',
      ]),
      ...this.collectSlotValidationErrors(player, slotData.survivorSlot, 'Survivor', [
        'cosmetic_hat',
        'cosmetic_cloth',
        'cosmetic_back',
      ]),
    ];

    if (
      slotData.characterhunteritem &&
      !this.playerOwnsItem(player, slotData.characterhunteritem)
    ) {
      errors.push(`Hunter character not owned: ${slotData.characterhunteritem}`);
    }

    if (slotData.characteritem && !this.playerOwnsItem(player, slotData.characteritem)) {
      errors.push(`Survivor character not owned: ${slotData.characteritem}`);
    }

    return errors;
  }

  sanitizeCharacterSlots(player, slotData) {
    const ownedCharacters = player.inventory?.characters || [];
    const sanitize = (slots) =>
      Array.isArray(slots)
        ? slots.filter((slot) => slot.character === 'None' || ownedCharacters.includes(slot.character))
        : slots;

    return {
      ...slotData,
      hunterSlot: sanitize(slotData.hunterSlot),
      survivorSlot: sanitize(slotData.survivorSlot),
    };
  }

  // Saves the character slots the game sends (/live/player/characterslot/edit).
  // - only the characters that were sent are changed, the others stay as they were
  // - fields that were not sent keep their saved value
  // - everything is checked against what the player owns before anything is written
  // - only characterSlot (and role) is written, never the whole player document
  async updateCharacterSlot(player, slotData = {}, role) {
    let sent = this.sanitizeCharacterSlots(player, slotData);
    const rejected = [];

    if (process.env.STRICT_SLOT_OWNERSHIP === 'true') {
      // strict: one item the player does not own refuses the whole save
      const validationErrors = this.validateCharacterSlot(player, sent);

      if (validationErrors.length > 0) {
        throw new Error(validationErrors.join(', '));
      }
    } else {
      // default: only the items the player does not own are skipped (their saved value stays),
      // everything else in the same request is saved
      sent = this.dropUnownedFields(player, sent, rejected);

      if (rejected.length > 0) {
        console.warn(`characterslot/edit ${player.steamId}: skipped (not owned): ${rejected.join(', ')}`);
      }
    }

    const saved = isPlainObject(player.characterSlot) ? player.characterSlot : {};
    const next = { ...saved };
    let hasChanges = false;

    for (const key of ['hunterSlot', 'survivorSlot']) {
      if (Array.isArray(sent[key])) {
        next[key] = mergeSlots(saved[key], sent[key]);
        hasChanges = true;
      }
    }

    for (const key of ['characterhunteritem', 'characteritem']) {
      if (sent[key] !== undefined) {
        next[key] = sent[key];
        hasChanges = true;
      }
    }

    const changes = {};

    if (hasChanges) {
      next.updatedAt = new Date();
      changes.characterSlot = next;
    }

    if (role !== undefined && ['hunter', 'survivor'].includes(role)) {
      changes.role = role;
    }

    if (Object.keys(changes).length > 0) {
      for (const [key, value] of Object.entries(changes)) {
        player.set(key, value);
      }

      if (changes.characterSlot) {
        player.markModified('characterSlot');
      }

      await player.save();
    }

    return {
      slots: this.getCharacterSlotData(player),
      role: player.role,
      ...(rejected.length > 0 ? { rejected } : {}),
    };
  }

  // Removes (from a copy) every cosmetic / perk / character the player does not own.
  dropUnownedFields(player, slotData, rejected) {
    const cosmeticFields = {
      hunterSlot: ['cosmetic_hat', 'cosmetic_cloth', 'cosmetic_back', 'cosmetic_acc1', 'cosmetic_acc2', 'cosmetic_acc3'],
      survivorSlot: ['cosmetic_hat', 'cosmetic_cloth', 'cosmetic_back'],
    };
    const result = { ...slotData };

    for (const key of ['hunterSlot', 'survivorSlot']) {
      if (!Array.isArray(slotData[key])) {
        continue;
      }

      result[key] = slotData[key].map((slot) => {
        const clean = { ...slot };

        for (const field of cosmeticFields[key]) {
          if (clean[field] && clean[field] !== 'None' && !this.playerOwnsItem(player, clean[field])) {
            rejected.push(clean[field]);
            delete clean[field];
          }
        }

        if (Array.isArray(clean.perkPassive)) {
          clean.perkPassive = clean.perkPassive.map((perk) => {
            if (perk && perk !== 'None' && !this.playerOwnsItem(player, perk)) {
              rejected.push(perk);
              return 'None';
            }

            return perk;
          });
        }

        return clean;
      });
    }

    for (const key of ['characterhunteritem', 'characteritem']) {
      if (result[key] && !this.playerOwnsItem(player, result[key])) {
        rejected.push(result[key]);
        delete result[key];
      }
    }

    return result;
  }

  resolveInventoryCategory(itemId) {
    const directRule = ITEM_CATEGORY_RULES.find((rule) => rule.matches(itemId));

    if (directRule) {
      return directRule.category;
    }

    if (COSTUME_KEYWORDS.some((keyword) => itemId.includes(keyword))) {
      return 'costumes';
    }

    return 'items';
  }

  ensureInventoryArrays(inventory) {
    Object.entries(INVENTORY_DEFAULTS).forEach(([key, value]) => {
      if (Array.isArray(value) && !Array.isArray(inventory[key])) {
        inventory[key] = [];
      }
    });
  }

  async addItemToInventory(player, itemId, quantity = 1) {
    const inventory = player.inventory;
    this.ensureInventoryArrays(inventory);

    const category = this.resolveInventoryCategory(itemId);

    if (category === 'items') {
      const existingIndex = inventory.items.indexOf(itemId);

      if (existingIndex > -1) {
        inventory.itemCounts[existingIndex] = (inventory.itemCounts[existingIndex] || 0) + quantity;
      } else {
        inventory.items.push(itemId);
        inventory.itemCounts.push(quantity);
      }
    } else if (!inventory[category].includes(itemId)) {
      inventory[category].push(itemId);
    }

    player.markModified('inventory');
    await player.save();

    return { success: true, itemId, quantity };
  }

  async removeItemFromInventory(player, itemId) {
    const inventory = player.inventory;
    let removed = false;

    for (const category of OWNERSHIP_CATEGORIES) {
      const index = inventory[category]?.indexOf(itemId);

      if (index === undefined || index < 0) {
        continue;
      }

      inventory[category].splice(index, 1);

      if (category === 'items') {
        inventory.itemCounts.splice(index, 1);
      }

      removed = true;
    }

    if (removed) {
      player.markModified('inventory');
      await player.save();
    }

    return { success: removed, itemId };
  }
}

module.exports = new InventoryService();
