'use strict';

// "Red" (immortal) items: only obtainable from the Bundle_CPH_01 pack.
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

/** Removes red items from an inventory (items and itemCounts stay paired). */
function stripInventory(inventory = {}, red = redItems()) {
  const removed = [];
  for (const [key, list] of Object.entries(inventory)) {
    if (key === 'itemCounts' || !Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!red.has(list[i])) continue;
      removed.push({ list: key, id: list[i], count: key === 'items' ? inventory.itemCounts?.[i] : 1 });
      list.splice(i, 1);
      if (key === 'items') inventory.itemCounts?.splice(i, 1);
    }
  }
  return removed;
}

/** Takes equipped red items off every character slot. */
function unequip(value, red = redItems()) {
  let changed = false;
  if (!value || typeof value !== 'object') return changed;
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' && red.has(entry)) {
      value[key] = 'None';
      changed = true;
    } else if (unequip(entry, red)) changed = true;
  }
  return changed;
}

module.exports = { redItems, stripInventory, unequip };
