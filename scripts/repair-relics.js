'use strict';

// Restores every relic to full durability:
//   node scripts/repair-relics.js 7656119XXXXXXXXXX
//   node scripts/repair-relics.js all
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
require('module-alias/register');
const mongoose = require('mongoose');
const Player = require('@models/player.model');

(async () => {
  const who = process.argv[2];
  if (!who) throw new Error('usage: node scripts/repair-relics.js <SteamID|all>');
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  const res = await Player.updateMany(who === 'all' ? {} : { steamId: who }, { $set: { relicWear: {} } });
  console.log(`repaired ${res.modifiedCount} player(s)`);
  await mongoose.disconnect();
})().catch((err) => { console.error(err.message); process.exit(1); });
