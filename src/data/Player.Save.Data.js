'use strict';

// ---------------------------------------------------------------------------
// Player.Save.Data — one document per player in MongoDB.
//
// Collection name: "Player.Save.Data"   (you can rename it, see COLLECTION)
// Document: { steamId, save: {...}, savedAt, createdAt, updatedAt }
//
// It is a safe copy of the player's Savedata. The server writes it every time
// the game client saves (see src/models/player.model.js). It is created by
// MongoDB the first time something is written - nothing to set up by hand.
// ---------------------------------------------------------------------------

const mongoose = require('mongoose');
const { isPlainObject } = require('./save-snapshot');

const FILE_NAME = 'Player.Save.Data';
const COLLECTION = 'Player.Save.Data';

const schema = new mongoose.Schema(
  {
    steamId: { type: String, required: true, unique: true, index: true },
    save: { type: mongoose.Schema.Types.Mixed, default: {} },
    savedAt: { type: Date, default: Date.now },
  },
  { collection: COLLECTION, timestamps: true, minimize: false }
);

const Model = mongoose.models.PlayerSaveData || mongoose.model('PlayerSaveData', schema);

const playerSaveData = {
  // Returns the stored save object, or null when the player has none yet.
  async read(steamId) {
    if (!steamId) return null;
    const doc = await Model.findOne({ steamId: String(steamId) }).lean();
    return doc && isPlainObject(doc.save) ? doc.save : null;
  },

  // Creates or replaces the player's save document.
  async write(steamId, save) {
    if (!steamId) throw new Error('A SteamID is required to write Player.Save.Data');
    const payload = isPlainObject(save) ? save : {};
    await Model.updateOne(
      { steamId: String(steamId) },
      { $set: { save: payload, savedAt: new Date() }, $setOnInsert: { steamId: String(steamId) } },
      { upsert: true }
    );
    return { file: FILE_NAME, steamId: String(steamId), save: payload };
  },
};

module.exports = { playerSaveData, FILE_NAME, COLLECTION, Model };
