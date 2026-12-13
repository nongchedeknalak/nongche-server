'use strict';

const mongoose = require('mongoose');

const INVENTORY_DEFAULTS = {
  devAccount: false,
  characters: [],
  items: [],
  itemCounts: [],
  skins: [],
  perks: [],
  profiles: [],
  stickers: [],
  heads: [],
  backs: [],
  costumes: [],
  rituals: [],
  cosmeticconsume: [],
  bundles: [],
  poses: [],
  effects: [],
  lootBoxAmount: 50,
  bulletAmount: 50,
};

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
    activity: {
      type: [immortalActivitySchema],
      default: [],
    },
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

    auth: {
      type: [authSchema],
      default: [],
    },

    session_token: {
      type: String,
      default: null,
    },

    profile: {
      display: {
        type: String,
        default: 'Profile_Default',
      },
      displayName: {
        type: String,
        default: '',
      },
      lastNameUpdate: {
        type: Date,
        default: null,
      },
      updatedAt: {
        type: Date,
        default: Date.now,
      },
    },

    coin: {
      type: Number,
      default: 0,
    },

    amethyst: {
      type: Number,
      default: 0,
    },

    amulet: {
      type: Number,
      default: 0,
    },

    characterSlot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    role: {
      type: String,
      default: 'survivor',
    },

    banStatus: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    playerRecord: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    stickerSlot: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({
        stickerpreset: 0,
        stickerSet: [[], [], []],
      }),
    },

    // Mixed ต้อง markModified('inventory') ก่อน save ทุกครั้งที่แก้ข้อมูลภายใน
    inventory: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({
        ...INVENTORY_DEFAULTS,
        characters: [],
        items: [],
        itemCounts: [],
        skins: [],
        perks: [],
        profiles: [],
        stickers: [],
        heads: [],
        backs: [],
        costumes: [],
        rituals: [],
        cosmeticconsume: [],
        bundles: [],
        poses: [],
        effects: [],
      }),
    },

    immortalData: {
      type: [immortalDataSchema],
      default: [],
    },

    isOnline: {
      type: Boolean,
      default: false,
    },

    lastOnline: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

playerSchema.index({ 'auth.extId': 1 });

playerSchema.methods.updateImmortalProgress = function (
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

playerSchema.methods.getImmortalProgress = function (skinShortcode) {
  return this.immortalData.find(
    (entry) => entry.skin_shortcode === skinShortcode
  );
};

playerSchema.methods.isImmortalComplete = function (skinShortcode) {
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
