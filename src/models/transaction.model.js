'use strict';

const mongoose = require('mongoose');

// Audit trail for money / item movements that are not plain purchases:
// selling items back, claiming announcement rewards.
const transactionSchema = new mongoose.Schema(
  {
    playerId: { type: mongoose.Schema.Types.ObjectId, index: true },
    steamId: { type: String, index: true },
    type: { type: String, required: true, enum: ['sell', 'announcement_claim'] },
    ref: { type: String, default: '' },
    detail: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false }
);

module.exports = mongoose.model('Transaction', transactionSchema);
