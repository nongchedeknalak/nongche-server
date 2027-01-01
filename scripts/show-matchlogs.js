'use strict';

// Writes the latest match reports sent by the game to matchlogs.json
require('dotenv').config();
require('module-alias/register');
const fs = require('fs');
const mongoose = require('mongoose');
const { GameLog } = require('@models/hit-event.model');

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
  const logs = await GameLog.find({ kind: { $in: ['matchlog', 'ingame'] } }).sort({ createdAt: -1 }).limit(60).lean();
  fs.writeFileSync('matchlogs.json', JSON.stringify(logs, null, 2));
  console.log(`saved ${logs.length} logs to matchlogs.json`);
  await mongoose.disconnect();
})().catch((err) => { console.error(err.message); process.exit(1); });
