const mongoose = require('mongoose');

// One announcement shown to players. Collection: "announcements".
const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, default: '', maxlength: 120 },
    message: { type: String, required: true, maxlength: 2000 },
    // info | warning | maintenance | event  (the game may use it for colour/icon)
    type: { type: String, enum: ['info', 'warning', 'maintenance', 'event'], default: 'info' },
    active: { type: Boolean, default: true },
    // Optional time window. Empty = from now / until deleted.
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    createdBy: { type: String, default: 'admin' },
  },
  { timestamps: true }
);

announcementSchema.index({ active: 1, startsAt: 1, endsAt: 1 });

module.exports = mongoose.model('Announcement', announcementSchema);
