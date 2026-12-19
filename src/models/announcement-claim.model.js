'use strict';

const mongoose = require('mongoose');

// One document per (announcement, player). The unique index is what makes a
// reward claimable exactly once, even with two simultaneous requests.
const claimSchema = new mongoose.Schema(
  {
    announcementId: { type: mongoose.Schema.Types.ObjectId, required: true },
    playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
    steamId: { type: String, default: '' },
    granted: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

claimSchema.index({ announcementId: 1, playerId: 1 }, { unique: true });

module.exports = mongoose.model('AnnouncementClaim', claimSchema);
