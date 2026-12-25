'use strict';

const mongoose = require('mongoose');

/**
 * PlayerLoadout — MongoDB copy of the loadout the game is currently using.
 *
 * Written by InventoryService.updateCharacterSlot() (POST
 * /live/player/characterslot/edit) and by the /datasync/v1/* routes, read by
 * /datasync/v1/loadout/get. This is what keeps the in-game loadout and the
 * database in sync without the player having to re-equip after a match.
 */
const loadoutSchema = new mongoose.Schema(
  {
    gsid: { type: String, required: true, unique: true, index: true },
    equipment: { type: mongoose.Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 0 }, // bumps on every successful write
    lastMatchId: { type: String, default: null }, // makes match-end idempotent
  },
  { timestamps: true, minimize: false }
);

module.exports =
  mongoose.models.PlayerLoadout || mongoose.model('PlayerLoadout', loadoutSchema);
