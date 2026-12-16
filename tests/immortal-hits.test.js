'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const hits = require('../src/utils/hits.util');
const core = require('../src/utils/immortal-core.util');

(async () => {

const rawConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../data/static/player/immortal.json'), 'utf8')
);
const config = core.normalizeConfig(rawConfig);

// --- extractHits -----------------------------------------------------------
assert.equal(hits.extractHits({ hits: [{ damage: 10 }] }).length, 1);
assert.equal(
  hits.extractHits({ events: [{ type: 'hit', damage: 10 }, { type: 'join' }] }).length,
  1
);
assert.equal(hits.extractHits({ type: 'damage', victimId: 'v1', damage: 5 }).length, 1);
assert.deepEqual(hits.extractHits({ roomId: 'r1' }), []);

// --- normalizeHits ---------------------------------------------------------
const docs = hits.normalizeHits(
  [
    { matchId: 'room-1', victimId: 'v1', weaponId: 'Item_Rattan_Fairy', damage: 5000, eventId: 'e1' },
    { victimId: 'v2', weaponId: 'Item_Rattan_Amethyst', damage: 12, kill: true },
  ],
  { attackerId: '76561198000000000', matchId: 'room-1', source: 'api' }
);
assert.equal(docs.length, 2);
assert.equal(docs[0].damage, hits.MAX_HIT_DAMAGE);
assert.equal(docs[0].eventId, '76561198000000000:room-1:e1');
assert.equal(docs[1].matchId, 'room-1');
assert.equal(docs[1].kill, true); // hint for immortal-core, not stored
assert.throws(() => hits.normalizeHits([], { attackerId: 'a', matchId: 'm' }), { statusCode: 400 });

// --- recordHits strips the kill hint and dedupes by eventId ----------------
const ops = [];
const FakeHitEvent = {
  async bulkWrite(list) {
    ops.push(...list);
    return { insertedCount: 1, upsertedCount: 1 };
  },
};
const recorded = await hits.recordHits(FakeHitEvent, docs);
assert.deepEqual(recorded, { recorded: 2, duplicates: 0 });
assert.equal(ops.length, 2);
assert.ok(ops[0].updateOne);
assert.equal(ops[0].updateOne.filter.eventId, docs[0].eventId);
assert.equal(ops[0].updateOne.update.$setOnInsert.kill, undefined);
assert.equal(ops[1].insertOne.document.kill, undefined);

// --- config / defaults -----------------------------------------------------
assert.equal(config.length, 13);
const player = { steamId: 'p1', immortalData: [], markModified() {} };
assert.equal(core.fillDefaults(player.immortalData, config), true);
assert.equal(player.immortalData.length, 13);
const bag = player.immortalData.find((s) => s.skin_shortcode === 'HRK_Bag_00005');
assert.deepEqual(bag.activity.map((a) => a.skin_activity), [
  'Immortal_WardenKillVisitor',
  'AttackSurvivor',
]);
assert.equal(
  core.formatList(player.immortalData).every(
    (s) => s.activity.every((a) => a.skin_quest_status === 0)
  ),
  true,
  'game only sees skin_activity / goal / skin_quest_status'
);

// --- game report: running total and per-match restart ---------------------
let act = player.immortalData.find((s) => s.skin_shortcode === 'HRK_Bag_00005')
  .activity.find((a) => a.skin_activity === 'AttackSurvivor');
let res = core.applyReport(act, 7, { now: 1_000, mode: 'auto', sessionKey: 'match-1' });
assert.equal(res.total, 7);
Object.assign(act, res.fields);

res = core.applyReport(act, 8, { now: 2_000, mode: 'auto', sessionKey: 'match-1' });
assert.equal(res.total, 8, 'running total continues');
Object.assign(act, res.fields);

res = core.applyReport(act, 3, { now: 3_000, mode: 'auto', sessionKey: 'match-2' });
assert.equal(res.total, 11, 'new match adds on top of the lifetime total');
Object.assign(act, res.fields);

res = core.applyReport(act, 2, { now: 3_050, mode: 'auto', sessionKey: 'match-2' });
assert.equal(res.changed, false, 'late/out-of-order report ignored');
assert.equal(res.total, 11);

// --- addHitsToDoc ----------------------------------------------------------
const hp = { immortalData: core.toPlainList(player.immortalData), markModified() {} };
const moved = core.addHitsToDoc(
  hp,
  [
    { weaponId: 'Item_Rattan_Fairy', damage: 10 },
    { weaponId: 'Item_Rattan_Fairy', damage: 10 },
    { weaponId: 'unknown_weapon', damage: 10 },
  ],
  config
);
const rattanFairy = hp.immortalData.find((s) => s.skin_shortcode === 'Item_Rattan_Fairy')
  .activity.find((a) => a.skin_activity === 'Immortal_RattanStun');
const rattanAmethyst = hp.immortalData.find((s) => s.skin_shortcode === 'Item_Rattan_Amethyst')
  .activity.find((a) => a.skin_activity === 'Immortal_RattanStun');
const generic = hp.immortalData.find((s) => s.skin_shortcode === 'HRK_Bag_00005')
  .activity.find((a) => a.skin_activity === 'AttackSurvivor');
assert.equal(rattanFairy.skin_quest_status, 2, 'configured weapon counts to its own skin');
assert.equal(rattanAmethyst.skin_quest_status, 0, 'other red items are NOT inflated');
assert.equal(generic.skin_quest_status, 12, 'unknown weapon only moves generic attack');
assert.ok(moved.some((m) => m.skin === 'Item_Rattan_Fairy' && m.activity === 'Immortal_RattanStun'));

// A kill hint moves kill counters too.
const kp = { immortalData: core.toPlainList(player.immortalData), markModified() {} };
core.addHitsToDoc(kp, [{ weaponId: 'Belle_Cutter_00007', kill: true }], config);
assert.equal(
  kp.immortalData.find((s) => s.skin_shortcode === 'Belle_Cutter_00007')
    .activity[0].skin_quest_status,
  1
);

console.log('immortal-hits tests passed (9 groups)');

})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
