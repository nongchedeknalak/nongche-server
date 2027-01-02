'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias/register');
const assert = require('node:assert/strict');
const express = require('express');
const Player = require('@models/player.model');
const service = require('@services/match-progress.service');
const playerData = require('@services/player-data.service');
const immortal = require('@services/immortal.service');
const levelUtil = require('@utils/level.util');

const doc = new Player({
  steamId: '765', role: 'survivor',
  inventory: { items: ['OF_A', 'TM_B'], itemCounts: [2, 1] },
  characterSlot: {
    characteritem: 'Survivor_Tim',
    survivorSlot: [{ character: 'Survivor_Tim', skill: { skill_relic: 'Relic_Pang3P' }, item: { item_offering: 'OF_A', item_talisman: 'TM_B' } }],
  },
});
doc.save = async () => doc;
const matches = (cond) => Object.entries(cond).every(([k, v]) => {
  const have = doc[k] ?? null;
  if (v === null) return have === null;
  if (v.$ne !== undefined) return have !== v.$ne;
  if (v.$lte !== undefined) return have !== null && have <= v.$lte;
  return have === v;
});
Player.findOneAndUpdate = async (filter, update) => {
  if (!filter.$or.some(matches)) return null;
  Object.assign(doc, update.$set);
  return doc;
};
immortal.findPlayer = async () => doc;
immortal.matchEntries = async () => [];
immortal.ensureDefaults = async () => [];
const minutesAgo = (m) => new Date(Date.now() - m * 60_000);

const app = express();
app.use(express.json());
app.use('/', require('@routes'));
const server = app.listen(0, async () => {
  try {
    const call = () => fetch(`http://127.0.0.1:${server.address().port}/live/immortal/player/getmatch`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ player_id: ['765'], match_id: '' }),
    });
    assert.equal((await call()).status, 200);
    assert.equal(doc.characterLevels.Survivor_Tim, 500);
    assert.equal(doc.relicWear.Relic_Pang3P, 1);
    assert.deepEqual([...doc.inventory.items], ['OF_A']);
    assert.deepEqual([...doc.inventory.itemCounts], [1]);
    await call();
    doc.lastMatchAt = minutesAgo(12);
    await service.awardMatch('765', null, 'matchlog');
    assert.equal(doc.characterLevels.Survivor_Tim, 500, 'start and end of one match count once');
    await call();
    assert.equal(doc.characterLevels.Survivor_Tim, 1000, 'next match counts');

    let res = await playerData.prepareAuthResponse(doc, 'x', 't');
    assert.deepEqual([res.data.player.playerStat.level, res.data.player.playerStat.exp], [1, 1000]);
    assert.equal(res.data.player.curseRelic.find((r) => r.ShortCode === 'Relic_Pang3P').CurrentDurability, 18);

    doc.relicWear = { Relic_Pang3P: levelUtil.rules().relicDurability - 1 };
    doc.lastMatchAt = null;
    await service.awardMatch('765', null, 'matchlog');
    assert.equal(doc.characterSlot.survivorSlot[0].skill.skill_relic, 'None', 'broken relic is taken off');
    res = await playerData.prepareAuthResponse(doc, 'x', 't');
    assert.ok(!res.data.player.curseRelic.some((r) => r.ShortCode === 'Relic_Pang3P'));
    console.log('match progress tests ok');
  } catch (err) {
    console.error(err); process.exitCode = 1;
  } finally {
    server.close(); setImmediate(() => process.exit());
  }
});
