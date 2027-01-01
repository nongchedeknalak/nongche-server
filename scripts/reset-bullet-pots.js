'use strict';

// Sets every player's Pod Duang pot (Bullet_Gacha) to 0. Run once.
// The old counts are saved to bullet-pots-backup.json first.
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
require('module-alias/register');
const mongoose = require('mongoose');
const Player = require('@models/player.model');

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  const players = await Player.find({}, { steamId: 1, inventory: 1 });
  const backup = [];
  for (const player of players) {
    const inv = player.inventory;
    if (!inv) continue;
    const i = Array.isArray(inv.items) ? inv.items.indexOf('Bullet_Gacha') : -1;
    backup.push({ steamId: player.steamId, bulletPots: i < 0 ? 0 : inv.itemCounts?.[i], bulletAmount: inv.bulletAmount });
    if (i >= 0) inv.itemCounts[i] = 0;
    inv.bulletAmount = 0;
    player.markModified('inventory');
  }
  const file = path.join(__dirname, '..', `bullet-pots-backup-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(backup, null, 2));
  for (const player of players) if (player.inventory) await player.save();
  console.log(`reset ${backup.length} players, backup: ${file}`);
  await mongoose.disconnect();
})().catch((err) => { console.error(err.message); process.exit(1); });
