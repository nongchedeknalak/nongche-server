'use strict';
process.env.MONGO_URI = 'x'; process.env.MONGO_DB_NAME = 'x'; process.env.JWT_SECRET = 'test-secret-value';
require('module-alias/register');
const assert = require('node:assert/strict');
const Player = require('@models/player.model');
const service = require('@services/player-data.service');
const immortal = require('@services/immortal.service');
immortal.ensureDefaults = async () => [];

(async () => {
  const player = new Player({ steamId: '765', coin: 5000, amethyst: 5000, amulet: 5000, inventory: {} });
  const res = await service.prepareAuthResponse(player, 'x', 't');
  const p = res.data.player;
  assert.deepEqual([p.coin, p.amethyst, p.amulet], [5000, 5000, 5000]);
  assert.deepEqual([p.inventory.inventory.Coin, p.inventory.inventory.Amethyst, p.inventory.inventory.Amulet], [5000, 5000, 5000]);
  console.log('authen currency tests ok');
})().catch((err) => { console.error(err); process.exit(1); });
