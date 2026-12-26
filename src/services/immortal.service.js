'use strict';

/**
 * ImmortalService - glue between the pure immortal-core rules and MongoDB.
 *
 *   - loads/validates data/static/player/immortal.json (cached)
 *   - fills missing red-item counters on a player document
 *   - applies a game report (session aware, mode 'auto')
 *   - applies hits counted by the server (/hits/add, /logapi/v1/add/*)
 */

const core       = require('@utils/immortal-core.util');
const Player     = require('@models/player.model');
const { saveWithRetry } = require('@utils/save-retry.util');
const staticJson = require('@utils/static-json.util');

let configCache = null;

async function getConfig() {
  if (!configCache) {
    const raw = await staticJson.load('static/player/immortal.json');
    configCache = core.normalizeConfig(raw);
  }
  return configCache;
}

async function reloadConfig() {
  configCache = null;
  return getConfig();
}

/**
 * Find a player by steamId or by Mongo _id. The game sometimes sends the id
 * as a one-element array ({"player_id":["7656..."]}).
 */
async function findPlayer(id) {
  const s = String([].concat(id ?? [])[0] ?? '');
  if (!s) return null;
  if (/^[a-f\d]{24}$/i.test(s)) {
    const byId = await Player.findById(s);
    if (byId) return byId;
  }
  return Player.findOne({ steamId: s });
}

/** Make sure every configured red item/counter exists on the player. */
async function ensureDefaults(player) {
  if (!player) return [];
  const config = await getConfig();
  const probe = core.toPlainList(player.immortalData);
  if (!core.fillDefaults(probe, config) && Array.isArray(player.immortalData)) {
    return core.formatList(player.immortalData);
  }
  const saved = await saveWithRetry(player, (doc) => {
    const list = core.toPlainList(doc.immortalData);
    core.fillDefaults(list, config);
    doc.immortalData = list;
    doc.markModified?.('immortalData');
  });
  return core.formatList(saved.immortalData);
}

/**
 * Game report -> lifetime counter (session aware).
 * saveWithRetry: the game fires many requests at once and a plain save() would
 * lose the count on a VersionError; the report is re-applied on a fresh copy.
 */
async function applyPlayerReport(player, rep, opts = {}) {
  if (!player) return null;
  const config = await getConfig();
  let result = null;
  await saveWithRetry(player, (doc) => {
    result = core.applyToDoc(doc, rep, config, opts);
  });
  return result;
}

/** Server-counted hits -> lifetime counters (same retry rule). */
async function addHits(player, hits) {
  if (!player || !Array.isArray(hits) || hits.length === 0) return [];
  const config = await getConfig();
  let moved = [];
  await saveWithRetry(player, (doc) => {
    moved = core.addHitsToDoc(doc, hits, config);
  });
  return moved;
}

/** One /immortal/player/getmatch entry per player (filled in memory, no write). */
async function matchEntries(players) {
  const config = await getConfig();
  return (players ?? []).map((p) => {
    const list = core.toPlainList(p.immortalData);
    core.fillDefaults(list, config);
    return {
      player_id: p.steamId ?? p.auth?.[0]?.extId,
      immortal_data: core.formatList(list).map(({ skin_shortcode, activity }) => ({ skin_shortcode, activity })),
    };
  });
}

function format(player) {
  return core.formatList(player?.immortalData);
}

/** { shortcode: lifetime attack count } taken straight from MongoDB. */
function usageMap(player) {
  const out = {};
  for (const skin of format(player)) {
    const n = (skin.activity ?? []).reduce(
      (max, act) => Math.max(max, Number(act.skin_quest_status) || 0), 0
    );
    out[skin.skin_shortcode] = n;
  }
  return out;
}

function totalHits(player) {
  return Object.values(usageMap(player)).reduce((sum, n) => sum + n, 0);
}

module.exports = {
  usageMap,
  totalHits,
  getConfig,
  reloadConfig,
  findPlayer,
  ensureDefaults,
  applyPlayerReport,
  addHits,
  matchEntries,
  format,
};
