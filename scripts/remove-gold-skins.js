'use strict';

// Takes the Greedy Pot (gold) skins away from ONE existing account, so the pot
// can be tested / those skins have to be won again.
//   node scripts/remove-gold-skins.js 7656119XXXXXXXXXX

const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');

const pot = require('../data/static/pots/greedy.json');

async function main() {
  const steamId = process.argv[2] ?? '';
  if (!/^7656\d{13}$/.test(steamId)) throw new Error('Usage: node scripts/remove-gold-skins.js <SteamID 17 digits>');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in .env');

  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  const Player = require('../src/models/player.model');

  const codes = pot.data.items.map((i) => i.short_code);
  const result = await Player.updateOne({ steamId }, { $pull: { 'inventory.skins': { $in: codes } } });

  if (result.matchedCount === 0) console.log('No player with this SteamID');
  else console.log(result.modifiedCount ? 'Gold skins removed from this account' : 'This account had no gold skins');
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
