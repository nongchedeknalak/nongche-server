'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias/register');
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const service = require('@services/match-progress.service');
const slotUtil = require('@utils/character-slot.util');

const doc = new Player({
  steamId: '765', role: 'survivor',
  inventory: { items: ['OF_A', 'TM_B'], itemCounts: [2, 1] },
  characterSlot: {
    characteritem: 'Survivor_Tim',
    survivorSlot: [{ character: 'Survivor_Tim', level_data: { level: 99 }, item: { item_offering: 'OF_A', item_talisman: 'TM_B' } }],
    hunterSlot: [{ character: 'Hunter_Belle', item: { item_offering: 'None', item_talisman: 'None' } }],
  },
});
doc.save = async () => doc;
Player.findOneAndUpdate = async (filter, update) => {
  const limit = filter.$or[1].lastMatchAt.$lte;
  if (doc.lastMatchAt && doc.lastMatchAt > limit) return null;
  doc.lastMatchAt = update.$set.lastMatchAt;
  return doc;
};

(async () => {
  const fresh = slotUtil.normalizeSlotData(doc, doc.characterSlot);
  assert.equal(fresh.survivorSlot[0].level_data.level, 0, 'game value is ignored, starts at 0');

  await service.awardMatch('765');
  assert.equal(doc.characterLevels.Survivor_Tim, 500);
  assert.deepEqual([...doc.inventory.items], ['OF_A']);
  assert.deepEqual([...doc.inventory.itemCounts], [1]);
  assert.equal(doc.characterSlot.survivorSlot[0].item.item_talisman, 'None');
  assert.equal(doc.characterSlot.survivorSlot[0].item.item_offering, 'OF_A');

  assert.equal(await service.awardMatch('765'), null, 'second report of the same match is ignored');

  doc.lastMatchAt = new Date(0);
  await service.awardFromMatchLog({ data: [{ _id: '765' }] });
  assert.equal(doc.characterSlot.survivorSlot[0].level_data.level, 1);
  assert.equal(doc.inventory.items.length, 0);

  doc.lastMatchAt = new Date(0);
  await service.awardMatch('765', { character: 'Hunter_Belle' });
  assert.equal(doc.characterLevels.Hunter_Belle, 500);
  console.log('match progress tests ok');
})().catch((err) => { console.error(err); process.exit(1); });
