'use strict';

const assert = require('node:assert/strict');
const slotUtil = require('../src/utils/character-slot.util');

function makeSlot(character, over = {}) {
  return {
    level_data: { level: 0, currenctExp: 0, totalExp: 0, nextLevelExp: 0 },
    character,
    perkPassive: ['None', 'None', 'None'],
    cosmetic_hat: 'None',
    cosmetic_cloth: 'None',
    cosmetic_back: 'None',
    cosmetic_acc1: 'None',
    cosmetic_acc2: 'None',
    cosmetic_acc3: 'None',
    cosmetic_item: {
      cosmetic_Item_rattan: 'None',
      cosmetic_Item_chaplet: 'None',
    },
    cosmetic_pose: { cosmetic_pose_victory: 'None', cosmetic_pose_dead: 'None' },
    cosmetic_emote: { cosmetic_emote_00: 'None', cosmetic_emote_01: 'None' },
    cosmetic_effect: { cosmetic_effect_dead: 'None', cosmetic_effect_kill: 'None' },
    item: { item_offering: 'None', item_talisman: 'None' },
    skill: { skill_curse: 'None' },
    ...over,
  };
}

const dressedSurvivor = makeSlot('Survivor_Pang3P', {
  perkPassive: ['PP_Survivor_A', 'PP_Survivor_B', 'PP_Survivor_C'],
  cosmetic_hat: 'Head_Sur_00172',
  cosmetic_cloth: 'Skin_P3_P_SexyGlam',
  cosmetic_back: 'Back_Sur_00064',
  cosmetic_weapon: 'Weapon_Katana_007',
  cosmetic_item: {
    cosmetic_Item_rattan: 'Item_Rattan_Gold',
    cosmetic_Item_chaplet: 'None',
  },
  cosmetic_pose: { cosmetic_pose_victory: 'Pose_Sur_001', cosmetic_pose_dead: 'None' },
  cosmetic_effect: { cosmetic_effect_dead: 'FX_Death_01', cosmetic_effect_kill: 'None' },
});

const body = {
  role: 'survivor',
  session_token: 'token-123',
  matchId: 'match-1',
  slots: {
    hunterSlot: Array.from({ length: 15 }, (_, i) => makeSlot(`Hunter_${i}`)),
    survivorSlot: Array.from({ length: 19 }, (_, i) => makeSlot(`Survivor_${i}`)),
    hunterslot: { '0': makeSlot('Hunter_Pray') },
    survivorslot: { '1': dressedSurvivor },
    characterhunteritem: 'Hunter_Pray',
    characteritem: 'Survivor_Pang3P',
  },
};

// 1. Richest wrapper wins, transport keys are not part of the loadout.
const picked = slotUtil.pickSlotPayload(body);
assert.deepEqual(Object.keys(picked).sort(), [
  'characterhunteritem',
  'characteritem',
  'hunterSlot',
  'hunterslot',
  'survivorSlot',
  'survivorslot',
]);
assert.equal(picked.hunterSlot.length, 15);
assert.equal(picked.survivorSlot.length, 19);
assert.equal(picked.role, undefined);

// 2. Every saved cosmetic survives normalization (nothing is filtered).
const player = {
  steamId: '76561198000000000',
  role: 'survivor',
  inventory: { characters: ['Survivor_Pang3P', 'Hunter_Pray'] },
};
const slots = slotUtil.normalizeSlotData(player, picked);
assert.equal(slots.hunterSlot.length, 15);
assert.equal(slots.survivorSlot.length, 19);
assert.equal(slots.survivorslot['1'].cosmetic_hat, 'Head_Sur_00172');
assert.equal(slots.survivorslot['1'].cosmetic_cloth, 'Skin_P3_P_SexyGlam');
assert.equal(slots.survivorslot['1'].cosmetic_back, 'Back_Sur_00064');
assert.equal(slots.survivorslot['1'].cosmetic_weapon, 'Weapon_Katana_007');
assert.equal(slots.survivorslot['1'].cosmetic_item.cosmetic_Item_rattan, 'Item_Rattan_Gold');
assert.deepEqual(slots.survivorslot['1'].perkPassive, [
  'PP_Survivor_A',
  'PP_Survivor_B',
  'PP_Survivor_C',
]);
assert.equal(slots.characterhunteritem, 'Hunter_Pray');
assert.equal(slots.characteritem, 'Survivor_Pang3P');
assert.ok(typeof slots.updatedAt === 'string' && !Number.isNaN(Date.parse(slots.updatedAt)));

// 3. Storing and reading back is lossless (what we save is what we return).
assert.deepEqual(slotUtil.normalizeSlotData(player, slots), slots);

// 4. Flat bodies and stringified JSON are accepted too.
const flat = slotUtil.pickSlotPayload({
  role: 'survivor',
  hunterSlot: [dressedSurvivor],
  survivorslot: { '1': dressedSurvivor },
  characteritem: 'Survivor_Pang3P',
});
assert.equal(flat.hunterSlot.length, 1);
assert.equal(flat.survivorslot['1'].cosmetic_cloth, 'Skin_P3_P_SexyGlam');
assert.equal(flat.role, undefined);
assert.equal(slotUtil.pickSlotPayload({ characterSlot: JSON.stringify(picked) }).survivorSlot.length, 19);

// 5. Mongo operator / prototype keys can never reach $set.
const hostile = JSON.parse(
  '{"slots":{"hunterSlot":[],"survivorslot":{"0":{"character":"Survivor_Tim"}},"__proto__":{"polluted":true},"$set":{"bad":1},"a.b":1}}'
);
const cleaned = slotUtil.pickSlotPayload(hostile);
assert.equal(cleaned.__proto__.polluted, undefined);
assert.equal(cleaned.$set, undefined);
assert.equal(Object.prototype.polluted, undefined);

// 6. Ownership problems are reported as warnings, not used to delete data.
const ownedOnly = { inventory: { characters: [] } };
const warnings = slotUtil.collectOwnershipWarnings(ownedOnly, slots, (p, id) =>
  (p.inventory?.characters ?? []).includes(id)
);
assert.ok(warnings.includes('Cosmetic not owned: Head_Sur_00172'));
assert.equal(slots.survivorslot['1'].cosmetic_hat, 'Head_Sur_00172');

console.log('characterslot tests passed (6 checks)');
