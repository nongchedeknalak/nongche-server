'use strict';

const mongoose = require('mongoose');

const redeemCodeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    rewards: {
      coin: { type: Number, default: 0 },
      amethyst: { type: Number, default: 0 },
      amulet: { type: Number, default: 0 },
      items: { type: [{ _id: false, shortCode: String, amount: Number }], default: [] },
    },
    maxUses: { type: Number, default: 0 }, // 0 = unlimited (still once per player)
    usedBy: { type: [String], default: [] },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RedeemCode', redeemCodeSchema);
