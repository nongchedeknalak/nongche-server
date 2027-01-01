'use strict';

// "Red" (immortal) items are granted to every player.
// The list is data/static/player/red-items.json.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../../data/static/player/red-items.json');

function redItems() {
  try {
    return new Set(JSON.parse(fs.readFileSync(FILE, 'utf8').replace(/^\uFEFF/, '')));
  } catch (_) {
    return new Set();
  }
}

/** Add every configured red item to the correct inventory collection.
 * K_Cosmetic entries are stored in inventory.costumes; S_Cosmetic entries
 * are stored in inventory.cosmeticconsume. Existing entries are preserved.
 */
function grantRedItems(inventory = {}, red = redItems()) {
  const kCosmetics = new Set([
    'Belle_Cutter_00007', 'Ratri_Bracelet_00004', 'HRK_Bag_00005',
    'Kamiko_Mask_00013', 'Verona_Rapier_00001',
  ]);
  inventory.costumes = Array.isArray(inventory.costumes) ? inventory.costumes : [];
  inventory.cosmeticconsume = Array.isArray(inventory.cosmeticconsume) ? inventory.cosmeticconsume : [];
  let changed = false;
  for (const id of red) {
    const target = kCosmetics.has(id) ? inventory.costumes : inventory.cosmeticconsume;
    if (!target.includes(id)) { target.push(id); changed = true; }
  }
  return changed;
}

module.exports = { redItems, grantRedItems };
