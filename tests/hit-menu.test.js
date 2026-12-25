'use strict';

// Hit counting end to end (no MongoDB): game -> log/hits/update -> counters ->
// what the main menu reads back.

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
  const gameService = require('@services/game.service');
  const immortalService = require('@services/immortal.service');
  const { bodySteamId } = require('@utils/hits.util');
  const { optionalSession } = require('@middleware/auth.middleware');
  const immortal = require('@controllers/immortal.controller');
  const immortalConfig = require('@controllers/immortal-config.controller');
  const game = require('@controllers/game.controller');
  const misc = require('@controllers/misc.controller');
  const router = require('@routes');

  const makeRes = () => ({
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  });
  const ID = '76561198000000001';
  const mkPlayer = () => ({
    steamId: ID, immortalData: [], markModified() {}, save: async () => {},
  });
  let me = mkPlayer();
  Player.findOne = async (q) => (q.steamId === ID ? me : null);
  HitEvent.bulkWrite = async (ops) => ({ insertedCount: ops.length, upsertedCount: 0 });
  authService.extractToken = () => null; // the game sends no token to the log API
  const created = [];
  GameLog.create = async (d) => { created.push(d); return d; };

  // --- 1. the sender id can sit in several places of a log payload --------
  assert.equal(bodySteamId({ GSID: ID }), ID);
  assert.equal(bodySteamId({ Player: { GSID: ID } }), ID);
  assert.equal(bodySteamId({ Player: [{ playerId: ID }] }), ID);
  assert.equal(bodySteamId({ data: [{ _id: ID }] }), ID);
  assert.equal(bodySteamId({}), null);

  // --- 2. log API WITHOUT a token counts the hit for the sender ----------
  const logRes = makeRes();
  await misc.addIngameLog({
    body: { GSID: ID, roomId: 'room-9', hits: [{ weaponId: 'HolyWater_PaperShoot', victimId: 'x', damage: 1 }] },
    headers: {},
  }, logRes);
  assert.equal(logRes.body.data.hitsRecorded, 1);
  assert.equal(logRes.body.data.immortalUpdated[0].skin, 'HolyWater_PaperShoot');
  assert.equal(me.immortalData.find((s) => s.skin_shortcode === 'HolyWater_PaperShoot').activity[0].skin_quest_status, 1);
  assert.equal(created.length, 1, 'raw payload stored');

  // noise events are not stored
  await misc.addIngameLog({ body: { Event: 'server.ping', GSID: ID }, headers: {} }, makeRes());
  await misc.addIngameLog({ body: { Event: 'server.fps', GSID: ID }, headers: {} }, makeRes());
  assert.equal(created.length, 1, 'server.ping / server.fps skipped');

  // --- 3. /immortal/player/update works without token and player_id ------
  const upd = async (req) => { const r = makeRes(); await immortal.updateImmortalPlayer(req, r); return r; };
  const base = { skin_shortcode: 'HolyWater_PaperShoot', skin_activity: 'Immortal_HolyWater' };
  let r = await upd({ body: { ...base, skin_quest_status: 4 } });
  assert.equal(r.code, 400, 'no token and no player_id: cannot know the player');
  r = await upd({ player: me, body: { ...base, skin_quest_status: 4, matchId: 'm1' } });
  assert.equal(r.body.status, 1);
  assert.equal(r.body.data.skin_quest_status, 4);
  r = await upd({ body: { ...base, player_id: ID, skin_quest_status: '2', matchId: 'm2' } });
  assert.equal(r.body.data.skin_quest_status, 6, 'numeric string accepted, new match adds on top');

  // --- 4. getmatch with the array the game sends -------------------------
  const gm = makeRes();
  await immortal.getImmortalPlayerMatch({ body: { player_id: [ID], match_id: '' } }, gm);
  assert.equal(gm.body.status, 1);
  assert.equal(gm.body.data[0].player_id, ID);
  assert.equal(gm.body.data[0].immortal_data.length, 13);

  // --- 5. main menu: /hshs/immortal/get is dynamic and shows the count ---
  function routeFor(r, p) {
    for (const layer of r.stack) {
      const routes = layer.route ? [layer.route] : (layer.handle?.stack ?? []).filter((l) => l.route).map((l) => l.route);
      const hit = routes.find((x) => x.path === p);
      if (hit) return hit;
    }
    return null;
  }
  assert.ok(routeFor(router, '/immortal/get'), '/hshs/immortal/get is served by the dynamic controller');
  assert.ok(routeFor(router, '/immortal/player/update'));

  const cfgRes = makeRes();
  cfgRes.json = function (p) { this.body = p; return this; };
  await immortalConfig.getImmortalConfig({ headers: {}, body: { player_id: [ID] } }, cfgRes);
  assert.equal(cfgRes.body.status, 1);
  const hw = cfgRes.body.data.find((e) => e.skin_shortcode === 'HolyWater_PaperShoot');
  assert.equal(hw.activity[0].skin_quest_status, 6);
  assert.equal(hw.use_count, 6);

  const mine = makeRes();
  await immortal.getImmortalPlayer({ player: me }, mine);
  assert.equal(mine.body.status, 1, 'status:1 present (the game reads it)');
  assert.equal(mine.body.usageCounts.HolyWater_PaperShoot, 6);

  // --- 6. lost-update protection: VersionError -> re-apply on fresh copy -
  let attempts = 0;
  const fresh = mkPlayer();
  fresh.constructor = undefined;
  const conflicted = {
    steamId: ID, immortalData: [], markModified() {},
    save: async () => { attempts += 1; const e = new Error('v'); e.name = 'VersionError'; throw e; },
  };
  conflicted.constructor = { findById: async () => fresh };
  const moved = await immortalService.addHits(conflicted, [{ weaponId: 'HolyWater_PaperShoot', damage: 1 }]);
  assert.equal(moved.length, 1);
  assert.equal(attempts, 1);
  assert.equal(fresh.immortalData.find((s) => s.skin_shortcode === 'HolyWater_PaperShoot').activity[0].skin_quest_status, 1,
    'hit is applied again on the fresh document instead of being lost');

  // --- 7. optionalSession never rejects ----------------------------------
  let nexted = false;
  await optionalSession({ headers: {} }, makeRes(), () => { nexted = true; });
  assert.equal(nexted, true);
  authService.extractToken = () => 'bad';
  authService.verifyToken = async () => { throw new Error('expired'); };
  nexted = false;
  await optionalSession({ headers: {} }, makeRes(), () => { nexted = true; });
  assert.equal(nexted, true, 'bad token: request goes on without a session');

  // --- 8. checkversion accepts any game version --------------------------
  gameService.getServerInfo = async () => ({ serverVersion: '1.0.6.0', ServerDevVersion: '1.0.6.0', IsOnline: true, IsDevOnline: true });
  gameService.getPlayerById = async () => null;
  delete process.env.STRICT_VERSION;
  const v = makeRes();
  await game.checkVersion({ body: { clientversion: '9.9.9.9' } }, v);
  assert.equal(v.code, 200);
  assert.equal(v.body.data.serverInfo.serverVersion, '9.9.9.9');
  assert.equal(v.body.data.serverInfo.correctversion, true);
  process.env.STRICT_VERSION = 'true';
  const v2 = makeRes();
  await game.checkVersion({ body: { clientversion: '9.9.9.9' } }, v2);
  assert.equal(v2.code, 400, 'STRICT_VERSION=true restores the old check');
  delete process.env.STRICT_VERSION;

  console.log('hit-menu tests passed (log without token, update, getmatch, menu config, retry, any version)');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
