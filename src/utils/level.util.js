'use strict';

// Character level and talisman rules. Numbers live in data/static/player/level.json.
const fs = require('fs');
const path = require('path');

const DEFAULTS = { expPerMatch: 500, expPerLevel: 1000, maxLevel: 50, minMinutesBetweenMatches: 3 };
const FILE = path.join(__dirname, '../../data/static/player/level.json');

function rules() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8').replace(/^\uFEFF/, '')) };
  } catch (_) {
    return DEFAULTS;
  }
}

function levelData(totalExp = 0) {
  const { expPerLevel, maxLevel } = rules();
  const total = Math.max(0, Number(totalExp) || 0);
  const level = Math.min(maxLevel, Math.floor(total / expPerLevel));
  return {
    level,
    currenctExp: level >= maxLevel ? 0 : total - level * expPerLevel, // spelling used by the game
    totalExp: total,
    nextLevelExp: expPerLevel,
  };
}

/** Server-owned values are written over whatever the game sent for one slot. */
function applyToSlot(player, slot) {
  if (!slot || typeof slot.character !== 'string') return;
  slot.level_data = levelData(player?.characterLevels?.[slot.character]);

  // A used-up (or never owned) talisman / offering cannot stay equipped.
  const inv = player?.inventory;
  if (!slot.item || !Array.isArray(inv?.items)) return;
  for (const field of ['item_offering', 'item_talisman']) {
    const id = slot.item[field];
    if (!id || id === 'None') continue;
    const index = inv.items.indexOf(id);
    if (index < 0 || (inv.itemCounts?.[index] ?? 1) <= 0) slot.item[field] = 'None';
  }
}

module.exports = { rules, levelData, applyToSlot };
