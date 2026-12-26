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
  const authService = require('@services/auth.service');
  const Player = require('@models/player.model');
  const configController = require('@controllers/immortal-config.controller');

  const fakePlayer = {
    steamId: '76561198000000000',
    immortalData: [
      {
        skin_shortcode: 'Item_Rattan_Amethyst',
        isActive: true,
        activity: [{ skin_activity: 'Immortal_RattanStun', goal: 1, skin_quest_status: 600 }],
      },
    ],
    markModified() {},
    save: async () => {},
  };

  const res = () => ({
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  });

  authService.extractToken = () => 'token';
  authService.verifyToken = async () => fakePlayer;

  const authed = res();
  await configController.getImmortalConfig({ headers: {}, body: {} }, authed);
  const row = authed.body.data.find((s) => s.skin_shortcode === 'Item_Rattan_Amethyst');
  assert.equal(row.skin_quest_status, 600);
  assert.equal(row.use_count, 600);
  assert.equal(row.activity[0].skin_quest_status, 600);
  assert.equal(row.activity[0].use_count, 600);

  // No token -> plain config (no fake progress).
  authService.extractToken = () => null;
  const anon = res();
  await configController.getImmortalConfig({ headers: {} }, anon);
  const anonRow = anon.body.data.find((s) => s.skin_shortcode === 'Item_Rattan_Amethyst');
  assert.equal(anonRow.skin_quest_status, undefined);

  // Static endpoint called without a token but with player_id still shows DB.
  Player.findOne = async () => fakePlayer;
  const byId = res();
  await configController.getImmortalConfig(
    { headers: {}, body: { player_id: fakePlayer.steamId } }, byId
  );
  const byIdRow = byId.body.data.find((s) => s.skin_shortcode === 'Item_Rattan_Amethyst');
  assert.equal(byIdRow.activity[0].skin_quest_status, 600);
  assert.equal(byId.body.totalHits, 600);

  console.log('immortal config display test passed (MongoDB 600 -> menu 600)');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
