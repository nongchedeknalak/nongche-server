'use strict';

const mongoose = require('mongoose');

// MongoDB Atlas M0 (free) has a 512 MB limit. The game posts an event for
// every attack, chest, ping, fps... so raw logs are capped (see
// services/gamelog.service.js) and expire after 7 days.
const LOG_TTL_SECONDS = 7 * 24 * 60 * 60;

// ============================================================
// HitEvent  (hit counting: one row per hit, totals are aggregated)
// ============================================================

const hitEventSchema = new mongoose.Schema(
  {
    matchId:    { type: String, required: true, index: true },
    attackerId: { type: String, required: true, index: true },
    victimId:   { type: String, default: null, index: true },
    weaponId:   { type: String, default: null },
    damage:     { type: Number, default: 0, min: 0, max: 1000 },
    source:     { type: String, default: 'api' },
    eventId:    { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
// One row per eventId; rows without an eventId are not constrained.
hitEventSchema.index(
  { eventId: 1 },
  { unique: true, partialFilterExpression: { eventId: { $type: 'string' } } }
);
const HitEvent =
  mongoose.models.HitEvent || mongoose.model('HitEvent', hitEventSchema);

// ============================================================
// GameLog  (raw payloads from /logapi/v1/add/*, kept 7 days)
// ============================================================

const gameLogSchema = new mongoose.Schema(
  {
    kind:         { type: String, enum: ['ingame', 'matchlog', 'errorlog', 'endgame'], required: true, index: true },
    steamId:      { type: String, default: null, index: true },
    roomId:       { type: String, default: null, index: true },
    payload:      { type: mongoose.Schema.Types.Mixed },
    hitsRecorded: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false }
);
gameLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: LOG_TTL_SECONDS });
gameLogSchema.index({ steamId: 1, createdAt: -1 }); // for the per-player cap
const GameLog =
  mongoose.models.GameLog || mongoose.model('GameLog', gameLogSchema);

module.exports = { HitEvent, GameLog, LOG_TTL_SECONDS };
