'use strict';

// What happens to a player for one match: the character used gains EXP, the
// equipped relic loses durability and the talisman / offering is used up.
const Player = require('@models/player.model');
const slotUtil = require('@utils/character-slot.util');
const levelUtil = require('@utils/level.util');
const { saveWithRetry } = require('@utils/save-retry.util');

const START_SOURCE = 'getmatch';
const LONGEST_MATCH_MINUTES = 40;

function slotsOf(characterSlot, role) {
  const group = characterSlot?.[`${role}Slot`] ?? characterSlot?.[`${role}slot`] ?? [];
  return Object.values(group);
}

/** Character named in the match report, else the one selected in the lobby. */
function pickCharacter(player, report) {
  const named = JSON.stringify(report ?? {}).match(/"((?:Hunter|Survivor)_[A-Za-z0-9]+)"/)?.[1];
  const role = named ? named.split('_')[0].toLowerCase() : (player.role === 'hunter' ? 'hunter' : 'survivor');
  const selected = role === 'hunter' ? player.characterSlot?.characterhunteritem : player.characterSlot?.characteritem;
  return { role, character: named ?? selected ?? (role === 'hunter' ? 'Hunter_Belle' : 'Survivor_Tim') };
}

/** One match is reported several times (start and end): count it once. */
function notCountedYet(source, now) {
  const ago = (minutes) => new Date(now.getTime() - minutes * 60_000);
  const recent = ago(levelUtil.rules().minMinutesBetweenMatches);
  if (source === START_SOURCE) return [{ lastMatchAt: null }, { lastMatchAt: { $lte: recent } }];
  return [
    { lastMatchAt: null },
    { lastMatchSource: { $ne: START_SOURCE }, lastMatchAt: { $lte: recent } },
    // this match was already counted when it started
    { lastMatchSource: START_SOURCE, lastMatchAt: { $lte: ago(LONGEST_MATCH_MINUTES) } },
  ];
}

async function awardMatch(steamId, report = null, source = 'match') {
  if (!steamId) return null;
  const { expPerMatch, relicWearPerMatch } = levelUtil.rules();
  const now = new Date();

  const player = await Player.findOneAndUpdate(
    { steamId: String(steamId), $or: notCountedYet(source, now) },
    { $set: { lastMatchAt: now, lastMatchSource: source } },
    { new: true }
  );
  if (!player) {
    console.log(`[match] ${steamId} (${source}) not counted: this match was already counted, or no such player`);
    return null;
  }

  let result;
  await saveWithRetry(player, (doc) => {
    const { role, character } = pickCharacter(doc, report);

    doc.characterLevels = { ...(doc.characterLevels ?? {}) };
    doc.characterLevels[character] = (Number(doc.characterLevels[character]) || 0) + expPerMatch;
    doc.markModified('characterLevels');

    const used = [];
    const slot = slotsOf(doc.characterSlot, role).find((s) => s?.character === character);

    // relic (เครื่องราง): one point of durability per match
    const relic = role === 'hunter' ? slot?.skill?.skill_curse : slot?.skill?.skill_relic;
    if (relic && relic !== 'None') {
      doc.relicWear = { ...(doc.relicWear ?? {}) };
      doc.relicWear[relic] = (Number(doc.relicWear[relic]) || 0) + relicWearPerMatch;
      doc.markModified('relicWear');
      used.push(`${relic} durability=${levelUtil.durabilityLeft(doc, relic)}`);
    }

    // talisman / offering: one piece per match
    const inv = doc.inventory;
    if (slot?.item && Array.isArray(inv?.items)) {
      let changed = false;
      for (const field of ['item_offering', 'item_talisman']) {
        const id = slot.item[field];
        const index = id && id !== 'None' ? inv.items.indexOf(id) : -1;
        if (index < 0) continue;
        const left = Math.max(0, (Number(inv.itemCounts?.[index]) || 0) - 1);
        if (left > 0) inv.itemCounts[index] = left;
        else {
          inv.items.splice(index, 1);
          inv.itemCounts.splice(index, 1);
        }
        changed = true;
        used.push(`${id} left=${left}`);
      }
      if (changed) doc.markModified('inventory');
    }

    if (doc.characterSlot) {
      doc.characterSlot = slotUtil.normalizeSlotData(doc, doc.characterSlot);
      doc.markModified('characterSlot');
    }
    result = { character, level: levelUtil.levelData(doc.characterLevels[character]), used };
  });

  console.log(
    `[match] ${steamId} (${source}) ${result.character} exp=${result.level.totalExp} level=${result.level.level}` +
    (result.used.length ? ` | ${result.used.join(', ')}` : ' | no relic / talisman equipped')
  );
  return result;
}

/** Never let a progress error break the game's own request. */
async function safeAward(steamId, report, source) {
  try {
    return await awardMatch(steamId, report, source);
  } catch (err) {
    console.error(`[match] ${source} failed:`, err);
    return null;
  }
}

/** /logapi/v1/add/matchlog: { data: [ { _id: '<steamId>', ... } ] } */
async function awardFromMatchLog(body) {
  if (!Array.isArray(body?.data)) return;
  for (const entry of body.data.slice(0, 5)) {
    const id = entry?._id ?? entry?.steamId ?? entry?.playerId ?? entry?.player_id;
    if (typeof id === 'string' && id) await safeAward(id, entry, 'matchlog');
  }
}

module.exports = { awardMatch, safeAward, awardFromMatchLog };
