'use strict';

// ---------------------------------------------------------------------------
// Pure helpers for the Savedata snapshot (no database code, easy to test).
//
// A "Save Data" snapshot is a plain copy of everything the game client owns:
// wallet, profile, slots, inventory, the exact Unreal property names it sent
// (DefaultCharacter, CharacterItem, ...) and so on. It is stored in the
// player's own document (save_data) and mirrored into the Player.Save.Data
// collection.
// ---------------------------------------------------------------------------

// Property names the game client writes with its own spelling. The server
// keeps them exactly as received.
const UNREAL_ALIASES = [
  'DefaultCharacter', 'CharacterItem', 'CharacterHunterItem', 'StickerPreset',
  'SurvivorSlots', 'HunterSlots', 'StickerAssets', 'FrameImage',
  'PlayerCharacterInfo', 'CurseSlots', 'RelicSlots',
];

// Every field that belongs to the Savedata feature (used by player-data.service
// to tell an empty account shell from a real account).
const SAVE_FIELDS = [
  'save_data', 'save_updated_at', 'save_source', 'PlayerSaveGame',
  'rankData', 'playerStat', 'returnPlayerStatus', 'curseRelic',
  ...UNREAL_ALIASES,
];

const SAVE_SOURCES = ['game', 'admin', 'template', 'server', 'unknown'];

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// plain = player.toObject({ minimize: false })
function buildSaveSnapshot(plain) {
  const prior = isPlainObject(plain.save_data) ? plain.save_data : {};
  const snapshot = {
    ...prior,
    profile: plain.profile || {},
    coin: Number(plain.coin) || 0,
    amethyst: Number(plain.amethyst) || 0,
    amulet: Number(plain.amulet) || 0,
    characterSlot: plain.characterSlot ?? null,
    role: plain.role || 'survivor',
    playerRecord: plain.playerRecord ?? null,
    stickerSlot: plain.stickerSlot ?? null,
    inventory: plain.inventory ?? null,
    immortalData: plain.immortalData || [],
  };
  for (const key of ['PlayerSaveGame', 'curseRelic', 'rankData', ...UNREAL_ALIASES]) {
    if (plain[key] !== undefined && plain[key] !== null) snapshot[key] = plain[key];
  }
  // JSON round trip: drops undefined/functions and turns Dates into ISO text,
  // so the snapshot can never hold something Mongo cannot store.
  return JSON.parse(JSON.stringify(snapshot));
}

module.exports = { UNREAL_ALIASES, SAVE_FIELDS, SAVE_SOURCES, buildSaveSnapshot, isPlainObject };
