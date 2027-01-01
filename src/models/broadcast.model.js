'use strict';

const mongoose = require('mongoose');

// ข้อความประกาศที่เด้งบนจอตอนเล่น (Ingame_Broadcast)
const broadcastSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 200 },
    endsAt: { type: Date, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Broadcast', broadcastSchema);
