'use strict';

// Smoke test: verifies that edit -> MongoDB $set -> get returns one identical
// block, without needing a live MongoDB (the model write is stubbed).
const path = require('node:path');
require('module-alias').addAliases({
  '@src': path.join(__dirname, '../src'),
  '@config': path.join(__dirname, '../src/config'),
  '@routes': path.join(__dirname, '../src/routes'),
  '@controllers': path.join(__dirname, '../src/controllers'),
  '@services': path.join(__dirname, '../src/services'),
  '@models': path.join(__dirname, '../src/models'),
  '@utils': path.join(__dirname, '../src/utils'),
  '@middleware': path.join(__dirname, '../src/middleware'),
  '@data': path.join(__dirname, '../data'),
});

const assert = require('node:assert/strict');
const inventoryService = require('@services/inventory.service');
const playerData = require('@services/player-data.service');
const Player = require('@models/player.model');
const loadoutService = require('@services/loadout.service');

let written = null;
Player.findOneAndUpdate = function (_filter, update) {
  written = update.$set;
  return { lean: async () => ({ ...written, role: written.role ?? 'survivor' }) };
};
loadoutService.syncLoadout = async (gsid, equipment) => ({
  ok: true,
  loadout: { gsid, version: 1, equipment },
});
loadoutService.getLoadout = async () => null;

const player = {
  _id: 'player-1',
  steamId: '76561198000000000',
  role: 'survivor',
  inventory: { characters: ['Survivor_Pang3P', 'Hunter_Pray'] },
  markModified() {},
};

const dressed = {
  level_data: { level: 3, currenctExp: 10, totalExp: 100, nextLevelExp: 200 },
  character: 'Survivor_Pang3P',
  perkPassive: ['PP_A', 'PP_B', 'PP_C'],
  cosmetic_hat: 'Head_Sur_00172',
  cosmetic_cloth: 'Skin_P3_P_SexyGlam',
  cosmetic_back: 'Back_Sur_00064',
  cosmetic_weapon: 'Weapon_Katana_007',
  cosmetic_item: { cosmetic_Item_rattan: 'Item_Rattan_Gold' },
  cosmetic_pose: { cosmetic_pose_victory: 'Pose_Sur_001' },
  cosmetic_emote: { cosmetic_emote_00: 'Emote_Sur_01' },
  cosmetic_effect: { cosmetic_effect_dead: 'FX_Death_01' },
  item: { item_offering: 'Item_Offering_1' },
  skill: { skill_curse: 'Skill_Curse_1' },
};

(async () => {
  const body = {
    role: 'survivor',
    session_token: 'token-123',
    slots: {
      hunterSlot: [{ character: 'Hunter_Pray', cosmetic_cloth: 'Skin_Nymph_D_Default' }],
      survivorSlot: [{ character: 'Survivor_Pang3P', cosmetic_cloth: 'Skin_Pang3P_D_Default' }],
      hunterslot: { '0': { character: 'Hunter_Pray' } },
      survivorslot: { '1': dressed },
      characterhunteritem: 'Hunter_Pray',
      characteritem: 'Survivor_Pang3P',
    },
  };

  const result = await inventoryService.updateCharacterSlot(player,
    inventoryService.extractCharacterSlotPayload(body), 'survivor', { rawPayload: body });
  assert.ok(written, 'edit must write to MongoDB');
  assert.deepEqual(written.characterSlot, result.slots);
  assert.equal(result.characterSlot.survivorslot['1'].cosmetic_weapon, 'Weapon_Katana_007');
  assert.equal(result.characterSlot.survivorslot['1'].cosmetic_back, 'Back_Sur_00064');
  assert.deepEqual(written.characterSlot, player.characterSlot);

  const getBlock = inventoryService.getCharacterSlotData(player);
  assert.deepEqual(getBlock, result.slots);
  assert.deepEqual(await playerData._buildCharacterSlotResponse(player), result.slots);

  // A different body shape (flat) still stores everything.
  const flatBody = { role: 'hunter', survivorslot: { '2': dressed }, characteritem: 'Survivor_Pang3P' };
  const flat = await inventoryService.updateCharacterSlot(player,
    inventoryService.extractCharacterSlotPayload(flatBody), 'hunter', { rawPayload: flatBody });
  assert.equal(written.characterSlot.survivorslot['2'].cosmetic_cloth, 'Skin_P3_P_SexyGlam');
  assert.deepEqual(flat.slots, written.characterSlot);

  // Controller responses use `characterSlot` (game's key) and `slots` alias.
  const controller = require('@controllers/inventory.controller');
  const makeRes = () => ({
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  });
  const editRes = makeRes();
  await controller.editCharacterSlot({ player, body }, editRes);
  assert.equal(editRes.body.status, 1);
  assert.deepEqual(editRes.body.data.characterSlot, written.characterSlot);
  assert.deepEqual(editRes.body.data.slots, written.characterSlot);

  const getRes = makeRes();
  await controller.getCharacterSlot({ player }, getRes);
  assert.equal(getRes.body.status, 1);
  assert.deepEqual(getRes.body.data.characterSlot, written.characterSlot);

  console.log('smoke test passed: edit -> MongoDB -> get round trip');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
