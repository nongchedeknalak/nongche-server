const mongoose = require('mongoose');
const { UNREAL_ALIASES, SAVE_SOURCES, buildSaveSnapshot } = require('../data/save-snapshot');

const authSchema = new mongoose.Schema(
  {
    authType: { type: String, default: 'STEAM' },
    extId: { type: String, required: true },
    extraInfo: {
      microTxn: {
        state: { type: String, default: '' },
        country: { type: String, default: '' },
        currency: { type: String, default: '' },
        status: { type: String, default: 'Active' },
      },
    },
    authAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const immortalActivitySchema = new mongoose.Schema(
  {
    skin_activity: { type: String, required: true },
    goal: { type: Number, default: 1 },
    skin_quest_status: { type: Number, default: 0 },
  },
  { _id: false }
);

const immortalDataSchema = new mongoose.Schema(
  {
    skin_shortcode: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    activity: [immortalActivitySchema],
  },
  { _id: false }
);

const playerSchema = new mongoose.Schema(
  {
    steamId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    // Whitelist state. Legacy rows created before the whitelist existed have no
    // value here and are treated as approved (see isApproved in auth.service).
    status: { type: String, enum: ['approved', 'pending', 'banned'] },
    player_name: { type: String },
    discord_id: { type: String },
    notes: { type: String },
    // Markers written by player-data.service. They were missing from the schema,
    // so Mongoose silently dropped them and the "once only" seeding ran every login.
    __player_template_version: { type: Number, default: 0 },
    __currency_seed_version: { type: Number, default: 0 },
    auth: [authSchema],
    session_token: { type: String, default: null },
    profile: {
      display: { type: String, default: 'Profile_Default' },
      displayName: { type: String, default: '' },
      lastNameUpdate: { type: Date, default: null },
      updatedAt: { type: Date, default: Date.now },
    },
    coin: { type: Number, default: 0 },
    amethyst: { type: Number, default: 0 },
    amulet: { type: Number, default: 0 },
    characterSlot: { type: mongoose.Schema.Types.Mixed },
    role: { type: String, default: 'survivor' },
    banStatus: { type: mongoose.Schema.Types.Mixed },
    playerRecord: { type: mongoose.Schema.Types.Mixed },
    stickerSlot: { type: mongoose.Schema.Types.Mixed },
    inventory: { type: mongoose.Schema.Types.Mixed },
    immortalData: {
      type: [immortalDataSchema],
      default: [],
    },
    isOnline: { type: Boolean, default: false },
    lastOnline: { type: Date, default: Date.now },

    // ---- Savedata (what the game client saves) --------------------------
    // These fields were used by the services but missing here, so Mongoose
    // threw them away on every save.
    save_data: { type: mongoose.Schema.Types.Mixed },
    save_updated_at: { type: Date },
    // Who wrote the snapshot last: 'game' = the client, 'admin', 'server', ...
    save_source: { type: String, enum: SAVE_SOURCES },
    PlayerSaveGame: { type: mongoose.Schema.Types.Mixed },
    // Exact Unreal property names the client sends (DefaultCharacter, ...).
    ...Object.fromEntries(UNREAL_ALIASES.map(name => [name, { type: mongoose.Schema.Types.Mixed }])),
    // Systems that were coded but had nowhere to be stored.
    rankData: { type: mongoose.Schema.Types.Mixed },
    playerStat: { type: mongoose.Schema.Types.Mixed },
    returnPlayerStatus: { type: mongoose.Schema.Types.Mixed },
    curseRelic: { type: mongoose.Schema.Types.Mixed },
  },
  {
    timestamps: true,
  }
);

// A game save sets player._saveDataWrite = true before player.save(). Only then
// is the Savedata snapshot rebuilt (normal saves such as login or online state
// never touch it), and the snapshot is copied into the Player.Save.Data collection.
playerSchema.pre('save', async function stampSaveData() {
  if (this._saveDataWrite !== true) return;
  this.save_data = buildSaveSnapshot(this.toObject({ minimize: false }));
  this.save_updated_at = new Date();
  this.save_source = ['game', 'admin'].includes(this.save_source) ? this.save_source : 'game';
  this.$locals.mirrorSaveData = true;
});

playerSchema.post('save', async function mirrorSaveData(doc) {
  const wanted = doc.$locals && doc.$locals.mirrorSaveData;
  doc._saveDataWrite = false;
  if (!wanted) return;
  doc.$locals.mirrorSaveData = false;
  try {
    // required here (not at the top) so the model and the data file can load in any order
    const { playerSaveData } = require('../data/Player.Save.Data');
    await playerSaveData.write(doc.steamId, doc.save_data);
  } catch (error) {
    // The player document already holds the snapshot, so a failed copy must not fail the request.
    console.error('[Savedata] could not copy to Player.Save.Data:', error.message);
  }
});

playerSchema.index({ 'auth.extId': 1 });

playerSchema.methods.updateImmortalProgress = function updateImmortalProgress(
  skinShortcode,
  activityType
) {
  const immortal = this.immortalData.find(
    (entry) => entry.skin_shortcode === skinShortcode
  );

  if (!immortal) {
    return this.save();
  }

  const activity = immortal.activity.find(
    (entry) => entry.skin_activity === activityType
  );

  if (activity && activity.skin_quest_status < activity.goal) {
    activity.skin_quest_status += 1;
  }

  return this.save();
};

playerSchema.methods.getImmortalProgress = function getImmortalProgress(
  skinShortcode
) {
  return this.immortalData.find(
    (entry) => entry.skin_shortcode === skinShortcode
  );
};

playerSchema.methods.isImmortalComplete = function isImmortalComplete(
  skinShortcode
) {
  const immortal = this.immortalData.find(
    (entry) => entry.skin_shortcode === skinShortcode
  );

  if (!immortal) {
    return false;
  }

  return immortal.activity.every(
    (activity) => activity.skin_quest_status >= activity.goal
  );
};

module.exports = mongoose.model('Player', playerSchema);
