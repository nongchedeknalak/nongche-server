'use strict';

const mongoose = require('mongoose');

// Which announcements (mails) a player has opened. One row per player+announcement.
const readSchema = new mongoose.Schema(
  {
    announcementId: { type: mongoose.Schema.Types.ObjectId, required: true },
    playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // Set when the player removed this mail from their mailbox.
    deletedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

readSchema.index({ announcementId: 1, playerId: 1 }, { unique: true });

module.exports = mongoose.model('AnnouncementRead', readSchema);
