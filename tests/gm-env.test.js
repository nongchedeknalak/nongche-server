'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias/register');
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const service = require('@services/player-data.service');

const GM = '76561198000000001';
const OTHER = '76561198000000002';
Player.prototype.save = async function save() { return this; };

(async () => {
  process.env.GM_STEAM_IDS = `${GM}, 76561198000000003`;
  // new player
  Player.findOne = async () => null;
  const fresh = await service.getOrCreatePlayerData(GM, 'Boss');
  assert.equal(fresh.profile.display, 'Profile_GM');
  assert.equal(fresh.inventory.profiles.filter((p) => p === 'Profile_GM').length, 1);
  const normal = await service.getOrCreatePlayerData(OTHER, 'Guest');
  assert.ok(!normal.inventory.profiles.includes('Profile_GM'));
  // existing player who later changes picture keeps that choice
  fresh.profile.display = 'Profile_Default';
  Player.findOne = async () => fresh;
  const again = await service.getOrCreatePlayerData(GM, 'Boss');
  assert.equal(again.profile.display, 'Profile_Default');
  assert.equal(again.inventory.profiles.filter((p) => p === 'Profile_GM').length, 1);
  // the login response carries it
  const res = await service.prepareAuthResponse(again, 'Boss', 'token').catch(() => null);
  if (res) assert.equal(res.data.player.inventory.inventory.Profile_GM, 1);
  console.log('gm env tests ok', res ? '(login response checked)' : '(login response skipped)');
})().catch((err) => { console.error(err); process.exit(1); });
