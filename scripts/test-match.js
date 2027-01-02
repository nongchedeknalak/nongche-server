'use strict';

// Pretends one match was played, to check levels and relics without playing:
//   node scripts/test-match.js 7656119XXXXXXXXXX
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
require('module-alias/register');
const mongoose = require('mongoose');
const Player = require('@models/player.model');
const { awardMatch } = require('@services/match-progress.service');

(async () => {
  const steamId = process.argv[2];
  if (!steamId) throw new Error('usage: node scripts/test-match.js <SteamID>');
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  await Player.updateOne({ steamId }, { $set: { lastMatchAt: null } });
  const result = await awardMatch(steamId, null, 'test');
  if (!result) console.log('player not found');
  await mongoose.disconnect();
})().catch((err) => { console.error(err.message); process.exit(1); });
