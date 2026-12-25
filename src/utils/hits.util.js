'use strict';

/**
 * hits-core.js  -  hit (attack) counting helpers.
 *
 * Ported from the original server ("HSHO Soure Code API BY Malakor", hits.js).
 * Used by:
 *   - POST /hshs/player/hits/add        (game.js)
 *   - POST /logapi/v1/add/ingame|matchlog (game.js -> logHandler)
 *
 * Every hit that is counted becomes one HitEvent row in MongoDB (see
 * gamelog.js); the same normalized documents are also fed to the Immortal
 * counters (immortal-core.addHitsToDoc), which is how a "red" item ends up
 * counting attacks even when the game never calls /immortal/player/update.
 *
 * Pure - no database - so it is easy to test.
 */

const MAX_HIT_BATCH  = 200;
const MAX_HIT_DAMAGE = 1000;

const HIT_WORD = /hit|damage/i;

const asId = (v) =>
  v === undefined || v === null || v === '' ? null : String(v).slice(0, 64);

const pick = (o, ...keys) => {
  for (const k of keys) if (o?.[k] !== undefined && o?.[k] !== null && o?.[k] !== '') return o[k];
  return undefined;
};

/**
 * Find the hit entries inside an arbitrary game payload.
 * Accepts:  { hits: [...] }
 *           { events: [ { type: 'hit', ... }, ... ] }
 *           a single hit object  { victimId, damage, ... }
 * Returns [] when nothing in the payload looks like a hit.
 */
function extractHits(payload) {
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.hits)) return payload.hits;

  const events = payload.events ?? payload.Events;
  if (Array.isArray(events)) {
    return events.filter((e) =>
      HIT_WORD.test(String(pick(e, 'type', 'event', 'name', 'eventType') ?? ''))
    );
  }

  const looksLikeHit =
    HIT_WORD.test(String(pick(payload, 'type', 'event', 'eventType') ?? '')) ||
    (pick(payload, 'damage') !== undefined && pick(payload, 'victimId', 'victim_id') !== undefined);

  return looksLikeHit ? [payload] : [];
}

/**
 * Turn raw entries into HitEvent documents.
 *   attackerId   forced attacker (the logged-in player). If null, the entry's own
 *                attacker field is used (only for the un-authenticated log API).
 *   matchId      default match/room id when an entry has none of its own.
 * Throws { statusCode: 400 } on bad input so callers can map it to a response.
 * strict=false (log API) skips unusable entries instead of throwing.
 */
function normalizeHits(raw, { attackerId = null, matchId = null, source = 'api', strict = true } = {}) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_HIT_BATCH) {
    const err = new Error(`hits must contain 1-${MAX_HIT_BATCH} entries`);
    err.statusCode = 400;
    throw err;
  }

  const docs = [];
  for (const h of raw) {
    const mid = asId(pick(h, 'matchId', 'match_id', 'roomId', 'room_id') ?? matchId);
    const att = asId(attackerId ?? pick(h, 'attackerId', 'attacker_id', 'steamId', 'steam_id'));

    if (!mid || !att) {
      if (!strict) continue;
      const err = new Error(!mid ? 'matchId is required' : 'attacker is required');
      err.statusCode = 400;
      throw err;
    }

    const dmg = Math.floor(Number(pick(h, 'damage', 'dmg') ?? 0)) || 0;
    const doc = {
      matchId:    mid,
      attackerId: att,
      victimId:   asId(pick(h, 'victimId', 'victim_id')),
      weaponId:   asId(pick(h, 'weaponId', 'weapon_id')),
      damage:     Math.min(MAX_HIT_DAMAGE, Math.max(0, dmg)),
      source,
    };
    // kill hints are not stored on the row (the schema has no field for them),
    // they are passed straight to the Immortal counters by the caller
    const eventId = asId(pick(h, 'eventId', 'event_id', 'id'));
    if (eventId) doc.eventId = `${att}:${mid}:${eventId}`; // makes re-sent batches idempotent
    if (h?.kill === true || h?.lethal === true || h?.downed === true) doc.kill = true;
    docs.push(doc);
  }
  return docs;
}

/**
 * Steam id inside a /logapi payload. Those requests carry no session token, so
 * the id in the body is the only way to know who sent them. The game has used
 * several shapes (GSID, SteamID, Player[0].playerId, and the match result
 * wrapped in { data: [ { _id: '<steamId>' } ] }).
 */
const bodySteamId = (b) =>
  asId(
    [
      b?.Player?.GSID, b?.GSID, b?.SteamID, b?.steamId, b?.steam_id, b?.player_id, b?.playerId,
      b?.Player?.[0]?.playerId,
      b?.data?.[0]?._id, b?.data?.[0]?.steamId, b?.data?.[0]?.playerId, b?.data?.[0]?.player_id,
    ].find((v) => v !== undefined && v !== null && v !== '' && typeof v !== 'object')
  );

/**
 * Write docs to MongoDB. Entries with an eventId are upserted (so a retry of
 * the same batch does not double-count); the rest are plain inserts.
 * `kill` is a hint for the Immortal counters only — the HitEvent schema has no
 * such field, so it is stripped before the write.
 */
async function recordHits(HitEvent, docs) {
  if (!docs.length) return { recorded: 0, duplicates: 0 };

  const ops = docs.map((d) => {
    const { kill, ...row } = d;
    return d.eventId
      ? { updateOne: { filter: { eventId: d.eventId }, update: { $setOnInsert: row }, upsert: true } }
      : { insertOne: { document: row } };
  });

  const res = await HitEvent.bulkWrite(ops, { ordered: false });
  const recorded = (res.insertedCount ?? 0) + (res.upsertedCount ?? 0);
  return { recorded, duplicates: docs.length - recorded };
}

module.exports = {
  MAX_HIT_BATCH,
  MAX_HIT_DAMAGE,
  asId,
  pick,
  extractHits,
  normalizeHits,
  recordHits,
  bodySteamId,
};
