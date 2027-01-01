'use strict';

/**
 * Single source of truth for the character-slot block.
 *
 * The game sends a block shaped like:
 *
 *   characterSlot: {
 *     hunterSlot:   [ ... ],
 *     survivorSlot: [ ... ],
 *     hunterslot:   { '0': {...}, ... },   // some clients use a map
 *     survivorslot: { '0': {...}, ... },   // level_data / perkPassive / cosmetics
 *     characterhunteritem: '...',
 *     characteritem: '...'
 *   }
 *
 * Every cosmetic id (hat / cloth / back / weapon / accessory / pose / emote /
 * effect / ...) lives somewhere inside that block. We never drop unknown keys:
 * whatever the game dresses up with is stored in MongoDB and given back
 * verbatim by /characterslot/get, /characterslot/edit and /authen.
 */

const levelUtil = require('./level.util');

const SLOT_ARRAY_KEYS = ['hunterSlot', 'survivorSlot'];
const SLOT_MAP_KEYS = ['hunterslot', 'survivorslot'];
const SLOT_KEYS = [...SLOT_ARRAY_KEYS, ...SLOT_MAP_KEYS];

// Keys that wrap the loadout but are not part of it.
const CONTROL_KEYS = new Set([
  'role',
  'session_token',
  'sessionToken',
  'matchId',
  'MatchID',
  'matchID',
  'Player',
  'gsid',
  'GSID',
  'steamId',
  'SteamID',
  'player_id',
  'playerId',
]);

const COSMETIC_FIELDS = new Set([
  'cosmetic_hat',
  'cosmetic_cloth',
  'cosmetic_back',
  'cosmetic_acc1',
  'cosmetic_acc2',
  'cosmetic_acc3',
  'cosmetic_item',
  'cosmetic_weapon',
  'cosmetic_Weapon',
  'ritual_stand',
  'ritual_ghost',
  'cosmetic_pose',
  'cosmetic_emote',
  'cosmetic_effect',
  'item',
  'item_offering',
  'item_talisman',
  'skill',
  'skill_curse',
  'skill_relic',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSafeKey(key) {
  return (
    key !== '__proto__' &&
    key !== 'constructor' &&
    key !== 'prototype' &&
    !key.startsWith('$') &&
    !key.includes('.') &&
    !key.includes('\0')
  );
}

/** Clone untrusted game data without prototype pollution or MongoDB operator keys. */
function deepClean(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 16) return null;
  if (Array.isArray(value)) return value.map((entry) => deepClean(entry, depth + 1));

  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isSafeKey(key)) continue; // eslint-disable-line no-continue
    clean[key] = deepClean(entry, depth + 1);
  }
  return clean;
}

function parsePossibleJson(value) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text.startsWith('{') && !text.startsWith('[')) return value;
  try {
    return JSON.parse(text);
  } catch (_) {
    return value;
  }
}

/**
 * Find the real loadout in a request body.
 * Supports `slots`, `characterSlot`, `slotsData`, `Player.characterSlot`
 * and a completely flat body. The richest object wins so no skin is lost.
 */
function pickSlotPayload(body) {
  const parsed = parsePossibleJson(body);
  if (!isPlainObject(parsed)) return {};

  const candidates = [
    parsed.characterSlot,
    parsed.slots,
    parsed.slotsData,
    parsed.Player && parsed.Player.characterSlot,
    parsed.Player && parsed.Player.slots,
  ].map(parsePossibleJson);

  let best = null;
  let bestScore = -1;
  for (const candidate of candidates) {
    if (!isPlainObject(candidate)) continue; // eslint-disable-line no-continue
    let size = Object.keys(candidate).length;
    for (const key of SLOT_KEYS) {
      const value = candidate[key];
      if (Array.isArray(value)) size += value.length;
      else if (isPlainObject(value)) size += Object.keys(value).length;
    }
    if (size > bestScore) {
      best = candidate;
      bestScore = size;
    }
  }

  if (best && bestScore > 0) {
    const merged = deepClean(best);
    // Pull any slot group that only exists in another wrapper or at the top
    // level, so a partial body can never discard a saved cosmetic group.
    for (const source of [parsed, ...candidates]) {
      if (!isPlainObject(source)) continue; // eslint-disable-line no-continue
      for (const key of SLOT_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(merged, key) &&
            Object.prototype.hasOwnProperty.call(source, key)) {
          merged[key] = deepClean(source[key]);
        }
      }
    }
    return merged;
  }

  // Flat payload: keep everything except the transport/control keys.
  const flat = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (CONTROL_KEYS.has(key)) continue; // eslint-disable-line no-continue
    flat[key] = deepClean(value);
  }
  return flat;
}

function firstCharacter(slots) {
  if (Array.isArray(slots)) {
    for (const slot of slots) {
      if (isPlainObject(slot) && typeof slot.character === 'string' && slot.character) {
        return slot.character;
      }
    }
    return null;
  }
  if (isPlainObject(slots)) {
    for (const slot of Object.values(slots)) {
      if (isPlainObject(slot) && typeof slot.character === 'string' && slot.character) {
        return slot.character;
      }
    }
  }
  return null;
}

function isoStamp(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? new Date().toISOString() : value.toISOString();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

/**
 * Build the exact object that is stored and returned to the game.
 * Nothing is filtered out — the game is authoritative for its loadout.
 */
function normalizeSlotData(player, source) {
  const src = isPlainObject(source) ? deepClean(source) : {};
  const out = { ...src };

  // Defensive copy of both array and map style slots (including nested
  // cosmetic_item / weapon / backpack / emote / effect objects).
  for (const key of SLOT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      out[key] = deepClean(src[key]);
    }
  }

  const hunterFirst = firstCharacter(out.hunterSlot) ?? firstCharacter(out.hunterslot);
  const survivorFirst = firstCharacter(out.survivorSlot) ?? firstCharacter(out.survivorslot);

  if (typeof out.characterhunteritem !== 'string' || !out.characterhunteritem) {
    out.characterhunteritem = hunterFirst ?? 'Hunter_Belle';
  }
  if (typeof out.characteritem !== 'string' || !out.characteritem) {
    out.characteritem = survivorFirst ?? 'Survivor_Tim';
  }

  // Level and talisman count belong to the server, not to the game's payload.
  for (const slot of allSlots(out)) levelUtil.applyToSlot(player, slot);

  out.updatedAt = isoStamp(src.updatedAt);
  return out;
}

/** Walk a slot's nested values and collect the cosmetic ids it uses. */
function collectSlotCosmetics(slot) {
  const found = [];
  const walk = (value, key = '') => {
    if (value === null || typeof value !== 'object') {
      if (
        typeof value === 'string' &&
        value !== 'None' &&
        (COSMETIC_FIELDS.has(key) || key.startsWith('cosmetic_') || key.startsWith('skill_') ||
          key.startsWith('item_') || key.startsWith('ritual_'))
      ) {
        found.push(value);
      }
      return;
    }
    if (Array.isArray(value)) {
      if (key === 'perkPassive') {
        for (const perk of value) {
          if (typeof perk === 'string' && perk !== 'None') found.push(perk);
        }
      }
      return;
    }
    for (const [childKey, child] of Object.entries(value)) walk(child, childKey);
  };

  walk(slot.character, 'character');
  for (const [key, value] of Object.entries(slot)) {
    if (key === 'level_data' || key === 'updatedAt') continue; // eslint-disable-line no-continue
    walk(value, key);
  }
  return found;
}

function allSlots(slots) {
  const entries = [];
  for (const key of SLOT_KEYS) {
    const group = slots && slots[key];
    if (Array.isArray(group)) {
      for (const slot of group) if (isPlainObject(slot)) entries.push(slot);
    } else if (isPlainObject(group)) {
      for (const slot of Object.values(group)) if (isPlainObject(slot)) entries.push(slot);
    }
  }
  return entries;
}

/** Ownership issues are reported as warnings, never used to delete game data. */
function collectOwnershipWarnings(player, slots, ownsItem) {
  const warnings = [];
  for (const slot of allSlots(slots)) {
    for (const itemId of collectSlotCosmetics(slot)) {
      if (typeof ownsItem === 'function' && !ownsItem(player, itemId)) {
        warnings.push(`Cosmetic not owned: ${itemId}`);
      }
    }
  }
  if (
    slots.characterhunteritem &&
    typeof ownsItem === 'function' &&
    !ownsItem(player, slots.characterhunteritem)
  ) {
    warnings.push(`Hunter character not owned: ${slots.characterhunteritem}`);
  }
  if (
    slots.characteritem &&
    typeof ownsItem === 'function' &&
    !ownsItem(player, slots.characteritem)
  ) {
    warnings.push(`Survivor character not owned: ${slots.characteritem}`);
  }
  return [...new Set(warnings)];
}

module.exports = {
  SLOT_ARRAY_KEYS,
  SLOT_MAP_KEYS,
  SLOT_KEYS,
  isPlainObject,
  deepClean,
  pickSlotPayload,
  normalizeSlotData,
  collectOwnershipWarnings,
  isoStamp,
};
