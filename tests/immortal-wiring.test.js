'use strict';

process.env.MONGO_URI     ||= 'mongodb://127.0.0.1:27017';
process.env.MONGO_DB_NAME ||= 'hsho_test';
process.env.JWT_SECRET    ||= 'test-secret-long-enough-123';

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

(async () => {
  const { HitEvent, GameLog } = require('@models/hit-event.model');
  const Player = require('@models/player.model');
  const authService = require('@services/auth.service');
  const immortalService = require('@services/immortal.service');
  const hitsController = require('@controllers/hits.controller');
  const immortal = require('@controllers/immortal.controller');
  const misc = require('@controllers/misc.controller');
  const router = require('@routes');

  const makeRes = () => ({
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  });

  const fakePlayer = {
    steamId: '76561198000000000',
    immortalData: [],
    markModified() {},
    save: async () => {},
  };
  Player.findOne = async () => fakePlayer;
  HitEvent.bulkWrite = async () => ({ insertedCount: 1, upsertedCount: 0 });
  HitEvent.aggregate = async () => [{ totalHits: 1, totalDamage: 20 }];
  HitEvent.countDocuments = async () => 0;
  GameLog.create = async () => ({});
  authService.extractToken = () => 'token';
  authService.verifyToken = async () => ({ steamId: fakePlayer.steamId });

  // --- /live/player/hits/add ---------------------------------------------
  const addRes = makeRes();
  await hitsController.addHits({
    player: fakePlayer,
    body: { matchId: 'room-1', hits: [{ victimId: 'v1', weaponId: 'Item_Rattan_Fairy', damage: 10 }] },
  }, addRes);
  assert.equal(addRes.body.status, 1);
  assert.equal(addRes.body.data.recorded, 1);
  assert.equal(addRes.body.data.immortalUpdated.length, 1);
  assert.equal(addRes.body.data.immortalUpdated[0].skin, 'Item_Rattan_Fairy');

  // A hit with no matchId must still be counted (continuous counting).
  const noMatchRes = makeRes();
  await hitsController.addHits({
    player: fakePlayer,
    body: { hits: [{ victimId: 'v1', weaponId: 'Item_Rattan_Fairy', damage: 10 }] },
  }, noMatchRes);
  assert.equal(noMatchRes.body.status, 1);
  assert.equal(noMatchRes.body.data.recorded, 1);

  const getRes = makeRes();
  await hitsController.getHits({ player: fakePlayer, body: {} }, getRes);
  assert.equal(getRes.body.data.totalHits, 1);

  // --- /immortal/player/update uses session-aware counters ---------------
  const body = (value, matchId) => ({
    player_id: fakePlayer.steamId,
    skin_shortcode: 'Item_Rattan_Fairy',
    skin_activity: 'Immortal_RattanStun',
    skin_quest_status: value,
    matchId,
  });
  const r1 = makeRes();
  await immortal.updateImmortalPlayer({ body: body(3, 'm1') }, r1);
  assert.equal(r1.body.data.skin_quest_status, 3);
  const r2 = makeRes();
  await immortal.updateImmortalPlayer({ body: body(2, 'm2') }, r2);
  assert.equal(r2.body.data.skin_quest_status, 5, 'new match grows lifetime total');
  const r3 = makeRes();
  await immortal.updateImmortalPlayer({ body: body(1, 'm2') }, r3);
  assert.equal(r3.body.data.skin_quest_status, 5, 'late report ignored');

  const listRes = makeRes();
  await immortal.getImmortalPlayer({ player: fakePlayer }, listRes);
  assert.equal(listRes.body.data.length, 13);
  assert.deepEqual(Object.keys(listRes.body.data[0]), ['skin_shortcode', 'isActive', 'activity']);

  // --- /logapi/v1/add/ingame also counts hits into red counters ----------
  let logArgs = null;
  const originalAddHits = immortalService.addHits;
  immortalService.addHits = async (player, hits) => {
    logArgs = { player, hits };
    return [{ skin: 'HRK_Bag_00005', activity: 'AttackSurvivor', total: 6, added: 1 }];
  };
  const logRes = makeRes();
  await misc.addIngameLog({
    body: { hits: [{ matchId: 'room-2', victimId: 'v2', weaponId: 'unknown', damage: 5 }] },
  }, logRes);
  immortalService.addHits = originalAddHits;
  assert.equal(logRes.body.status, 1);
  assert.equal(logRes.body.data.hitsRecorded, 1);
  assert.equal(logRes.body.data.immortalUpdated.length, 1);
  assert.equal(logArgs.player, fakePlayer);
  assert.equal(logArgs.hits[0].weaponId, 'unknown');

  // --- route mounted at /live/player/hits/* -------------------------------
  function hasRoute(router, path) {
    for (const layer of router.stack) {
      const routes = layer.route ? [layer.route] :
        (layer.handle?.stack ?? []).filter((l) => l.route).map((l) => l.route);
      if (routes.some((r) => r.path === path)) return true;
    }
    return false;
  }
  assert.equal(hasRoute(router, '/hits/add'), true);
  assert.equal(hasRoute(router, '/hits/get'), true);

  console.log('immortal wiring tests passed: hits/add, hits/get, update, get, logapi');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
