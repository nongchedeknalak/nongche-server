'use strict';

// Levels, talisman / offering counts and relic (เครื่องราง) durability.
// The numbers live in data/static/player/level.json.
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  expPerMatch: 500, expPerLevel: 1000, maxLevel: 50, minMinutesBetweenMatches: 5,
  relicDurability: 20, relicWearPerMatch: 1, repairCoinPerPoint: 50,
};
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

/** Account level shown by the game: all character EXP added together. */
function accountStat(player) {
  const total = Object.values(player?.characterLevels ?? {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const { level } = levelData(total);
  return { level, exp: total };
}

const durabilityLeft = (player, code) =>
  Math.max(0, rules().relicDurability - (Number(player?.relicWear?.[code]) || 0));

/** The player's relic list: real durability, broken relics left out. */
function relicList(player, base = []) {
  const { relicDurability } = rules();
  return (base ?? [])
    .map((r) => ({ ...r, MaxDurability: relicDurability, CurrentDurability: durabilityLeft(player, r.ShortCode) }))
    .filter((r) => r.CurrentDurability > 0);
}

/** Server-owned values are written over whatever the game sent for one slot. */
function applyToSlot(player, slot) {
  if (!slot || typeof slot.character !== 'string') return;
  slot.level_data = levelData(player?.characterLevels?.[slot.character]);

  // A broken relic cannot stay equipped.
  for (const field of ['skill_curse', 'skill_relic']) {
    const id = slot.skill?.[field];
    if (id && id !== 'None' && durabilityLeft(player, id) <= 0) slot.skill[field] = 'None';
  }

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

module.exports = { rules, levelData, accountStat, durabilityLeft, relicList, applyToSlot };
