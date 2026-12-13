'use strict';

// ---------------------------------------------------------------------------
// Matchmaking.Data — durable snapshot of the matchmaking queue in MongoDB.
//
// Collection name: "Matchmaking.Data". A single document { key: 'queue',
// queue: [...] }. The queue itself stays in memory while the server runs;
// this file only lets a search survive a restart. Nothing in the current
// routes uses it yet - call loadQueue() once at startup and saveQueue() after
// every change when you add matchmaking.
// ---------------------------------------------------------------------------

const mongoose = require('mongoose');

const FILE_NAME = 'Matchmaking.Data';
const COLLECTION = 'Matchmaking.Data';

const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'queue' },
    queue: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { collection: COLLECTION, timestamps: true, minimize: false }
);

const Model = mongoose.models.MatchmakingData || mongoose.model('MatchmakingData', schema);

const matchmakingData = {
  // Stored queue entries (shape-checked). [] when nothing is stored yet.
  async loadQueue() {
    const doc = await Model.findOne({ key: 'queue' }).lean();
    const queue = doc?.queue;
    if (!Array.isArray(queue)) return [];
    return queue.filter(entry =>
      entry && typeof entry === 'object' && !Array.isArray(entry) &&
      typeof entry.steamId === 'string' && Number.isFinite(Number(entry.at)));
  },

  // Writes the whole queue (one document, last write wins).
  async saveQueue(queue) {
    const clean = (Array.isArray(queue) ? queue : []).map(entry => ({
      steamId: String(entry.steamId || ''),
      displayName: String(entry.displayName || 'Player'),
      gameMode: String(entry.gameMode || 'default'),
      region: String(entry.region || 'auto'),
      at: Number(entry.at) || Date.now(),
    })).filter(entry => entry.steamId);
    await Model.updateOne({ key: 'queue' }, { $set: { queue: clean } }, { upsert: true });
    return { file: FILE_NAME, queue: clean };
  },
};

module.exports = { matchmakingData, FILE_NAME, COLLECTION, Model };
