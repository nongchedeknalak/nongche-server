'use strict';

const mongoose = require('mongoose');

const rewardItemSchema = new mongoose.Schema(
  { shortCode: { type: String, required: true }, amount: { type: Number, default: 1 } },
  { _id: false }
);

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, maxlength: 120 },
    message: { type: String, required: true, maxlength: 4000 },
    type: { type: String, enum: ['info', 'warning', 'maintenance', 'event', 'reward'], default: 'info' },
    active: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    rewards: {
      coin: { type: Number, default: 0 },
      amethyst: { type: Number, default: 0 },
      amulet: { type: Number, default: 0 },
      items: { type: [rewardItemSchema], default: [] },
    },
    // 0 = unlimited. claimedCount is bumped atomically on every successful claim.
    maxClaims: { type: Number, default: 0 },
    claimedCount: { type: Number, default: 0 },
    createdBy: { type: String, default: 'admin' },
    // Empty = sent to everyone. A SteamID64 = private mail for that player only.
    targetSteamId: { type: String, default: '' },
  },
  { timestamps: true }
);

announcementSchema.index({ active: 1, startsAt: 1, endsAt: 1 });

module.exports = mongoose.model('Announcement', announcementSchema);
