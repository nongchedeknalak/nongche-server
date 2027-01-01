'use strict';

// What happens to a player after one match: the character used gains EXP and
// the equipped talisman / offering is used up (1 piece each).
const Player = require('@models/player.model');
const slotUtil = require('@utils/character-slot.util');
const levelUtil = require('@utils/level.util');
const { saveWithRetry } = require('@utils/save-retry.util');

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

async function awardMatch(steamId, report = null, source = 'match') {
  if (!steamId) return null;
  const { expPerMatch, minMinutesBetweenMatches } = levelUtil.rules();
  const now = new Date();
  const before = new Date(now.getTime() - minMinutesBetweenMatches * 60_000);

  // The game can report one match several times: only the first one counts.
  const player = await Player.findOneAndUpdate(
    { steamId: String(steamId), $or: [{ lastMatchAt: null }, { lastMatchAt: { $lte: before } }] },
    { $set: { lastMatchAt: now } },
    { new: true }
  );
  if (!player) return null;

  let result;
  await saveWithRetry(player, (doc) => {
    const { role, character } = pickCharacter(doc, report);

    doc.characterLevels = { ...(doc.characterLevels ?? {}) };
    doc.characterLevels[character] = (Number(doc.characterLevels[character]) || 0) + expPerMatch;
    doc.markModified('characterLevels');

    const used = [];
    const slot = slotsOf(doc.characterSlot, role).find((s) => s?.character === character);
    const inv = doc.inventory;
    if (slot?.item && Array.isArray(inv?.items)) {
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
        used.push({ id, left });
      }
      if (used.length) doc.markModified('inventory');
    }

    if (doc.characterSlot) {
      doc.characterSlot = slotUtil.normalizeSlotData(doc, doc.characterSlot);
      doc.markModified('characterSlot');
    }
    result = { character, level: levelUtil.levelData(doc.characterLevels[character]), used };
  });

  console.log(
    `[match] ${steamId} (${source}) ${result.character} exp=${result.level.totalExp} level=${result.level.level}` +
    (result.used.length ? ` used ${result.used.map((u) => `${u.id} left=${u.left}`).join(', ')}` : '')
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
