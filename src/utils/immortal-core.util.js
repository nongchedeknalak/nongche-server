'use strict';

/**
 * immortal-core.js  -  lifetime counters for the Immortal ("red") items.
 *
 * Ported from the original server ("HSHO Soure Code API BY Malakor", immortal.js)
 * and wired into this project's single-file layout.
 *
 * Every counter is one  skin_shortcode +  skin_activity  pair:
 *
 *     skin_quest_status   lifetime total (never goes down)
 *     goal                what the game needs to finish the quest (config)
 *     session_base/_last/_at/_key   which match the last report belonged to
 *
 * The game reports a counter in two possible ways:
 *     "I am at 7 now"   -> a running total
 *     "3 this match"    -> a per-match count that restarts at 0 every match
 * applyReport() works out which one it is and keeps ONE lifetime total either
 * way (mode 'auto', see the table in applyReport).
 *
 * Two ways to advance a counter:
 *   1. the game itself  -> POST /hshs/immortal/player/update (applyToDoc)
 *   2. the server       -> hits we counted ourselves          (addHitsToDoc)
 *
 * Everything here is pure: no fs, no MongoDB, no Express.  The config comes
 * from data/static/player/immortal.json (loaded by game-core.loadImmortalConfig)
 * and the player document is passed in, so the logic is testable without a DB.
 */

const toInt = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
};

// ---------------------------------------------------------------------------
// config: which items exist and what their goals are
// ---------------------------------------------------------------------------

/** Accepts the file's { status, data: [...] } envelope or a bare array. */
function normalizeConfig(raw) {
  const list = Array.isArray(raw?.data) ? raw.data : Array.isArray(raw) ? raw : [];
  return list
    .filter((e) => e && typeof e.skin_shortcode === 'string' && e.skin_shortcode)
    .map((e) => ({
      skin_shortcode: e.skin_shortcode,
      isActive: e.isActive !== false,
      activity: (Array.isArray(e.activity) ? e.activity : [])
        .filter((a) => a && typeof a.skin_activity === 'string' && a.skin_activity)
        .map((a) => ({ skin_activity: a.skin_activity, goal: toInt(a.goal) ?? 1 })),
    }));
}

// ---------------------------------------------------------------------------
// list helpers
// ---------------------------------------------------------------------------
function toPlainList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(Boolean)
    .map((e) => (typeof e.toObject === 'function' ? e.toObject() : structuredClone(e)));
}

/**
 * Make sure every item/counter from the config exists (status 0 when new) and
 * that goals match the config. Mutates `list`. Returns true when something changed.
 */
function fillDefaults(list, config) {
  let changed = false;
  for (const cfg of config ?? []) {
    let skin = list.find((e) => e.skin_shortcode === cfg.skin_shortcode);
    if (!skin) {
      skin = { skin_shortcode: cfg.skin_shortcode, isActive: cfg.isActive, activity: [] };
      list.push(skin);
      changed = true;
    }
    if (!Array.isArray(skin.activity)) { skin.activity = []; changed = true; }

    for (const a of cfg.activity) {
      const act = skin.activity.find((x) => x.skin_activity === a.skin_activity);
      if (!act) {
        skin.activity.push({ skin_activity: a.skin_activity, goal: a.goal, skin_quest_status: 0 });
        changed = true;
      } else if (act.goal !== a.goal) {
        act.goal = a.goal;
        changed = true;
      }
    }
  }
  return changed;
}

/** What the game gets back: only the three fields it knows. */
function formatList(arr) {
  return toPlainList(arr).map((skin) => ({
    skin_shortcode: skin.skin_shortcode,
    isActive: skin.isActive !== false,
    activity: (Array.isArray(skin.activity) ? skin.activity : []).map((a) => {
      // One lifetime total from MongoDB, exposed under every name the game
      // builds may read for "จำนวนครั้งที่ใช้" (number of attacks).
      const n = toInt(a.skin_quest_status) ?? 0;
      return {
        skin_activity: a.skin_activity,
        goal: toInt(a.goal) ?? 0,
        skin_quest_status: n,
        use_count: n,
        usage_count: n,
        used_count: n,
        item_use_count: n,
        hit_count: n,
      };
    }),
  }));
}

// ---------------------------------------------------------------------------
// the counting rule (game reports, mode 'auto' by default)
// ---------------------------------------------------------------------------
/**
 * Work out the new lifetime total for ONE counter.
 *
 * @param act    stored counter { skin_quest_status, session_base, session_last, session_at, session_key } or undefined
 * @param value  number the game just reported
 * @param opts   { now, mode: 'auto'|'absolute'|'add', sessionKey, reorderMs, restartMs }
 * @returns { total, decision, changed, fields }   fields = what to write back into the counter
 *
 * mode 'absolute' : total = max(stored, value)
 * mode 'add'      : total = stored + value
 * mode 'auto'     : session aware.  A "session" is one run of reports that belong to
 *                   one match.  total = sessionBase + value, where sessionBase is the
 *                   lifetime total at the moment the session started.
 *                   A new session starts when
 *                     - the game sends a different match/room id, or
 *                     - the number goes DOWN (counter restarted at 0 for the new match), or
 *                     - the same number comes again a long time later (restartMs), or
 *                     - it is the very first report and the value is not above the stored
 *                       total (the game does not know our total).
 *                   A smaller number a moment after a bigger one (reorderMs) is just a
 *                   late/out-of-order request and is ignored.
 *                   If the game really sends running totals, nothing ever restarts and
 *                   total simply follows the value, never going down.
 */
function applyReport(act, value, opts = {}) {
  const { now = Date.now(), mode = 'auto', sessionKey = null, reorderMs = 20000, restartMs = 90000 } = opts;

  const T = toInt(act?.skin_quest_status) ?? 0;
  const V = toInt(value);
  if (V === null) return { total: T, decision: 'invalid value', changed: false, fields: {} };

  if (mode === 'absolute') {
    const total = Math.max(T, V);
    return { total, decision: total === T ? 'absolute: same' : 'absolute', changed: total !== T, fields: { skin_quest_status: total } };
  }
  if (mode === 'add') {
    const total = T + V;
    return { total, decision: 'add', changed: V !== 0, fields: { skin_quest_status: total } };
  }

  const last = act?.session_last === null || act?.session_last === undefined ? null : toInt(act.session_last);
  const at   = act?.session_at ? new Date(act.session_at).getTime() : null;
  const gap  = at === null || Number.isNaN(at) ? Infinity : Math.max(0, now - at);
  const prevKey = act?.session_key ?? null;

  let base = toInt(act?.session_base) ?? 0;
  let restarted = false;

  if (last === null) {
    // first report we have ever seen for this counter
    if (T > 0 && V <= T) { base = T; restarted = true; }
  } else if (sessionKey && prevKey && sessionKey !== prevKey) {
    restarted = true;
  } else if (V < last) {
    if (gap > reorderMs) restarted = true;
    else return { total: T, decision: 'late request ignored', changed: false, fields: {} };
  } else if (V === last && !sessionKey && gap > restartMs) {
    restarted = true;
  }

  if (restarted) base = T;

  const total = Math.max(T, base + V);
  return {
    total,
    decision: restarted ? 'new match, added on top' : total > T ? 'counted' : 'same',
    changed: true,
    fields: {
      skin_quest_status: total,
      session_base: base,
      session_last: V,
      session_at: new Date(now),
      session_key: sessionKey ?? prevKey ?? null,
    },
  };
}

/**
 * Apply one report from the game to a player document (mutates doc.immortalData).
 * Safe to call again on a fresh copy after a save conflict.
 * @param rep { skin, activity, value, sessionKey }
 * @returns   { total, before, goal, decision, changed }
 */
function applyToDoc(doc, rep, config = [], opts = {}) {
  const before = toPlainList(doc.immortalData);
  const list   = toPlainList(doc.immortalData);
  fillDefaults(list, config);

  let skin = list.find((e) => e.skin_shortcode === rep.skin);
  if (!skin) {
    skin = { skin_shortcode: rep.skin, isActive: true, activity: [] };
    list.push(skin);
  }
  if (!Array.isArray(skin.activity)) skin.activity = [];

  let act = skin.activity.find((a) => a.skin_activity === rep.activity);
  if (!act) {
    act = { skin_activity: rep.activity, goal: 0, skin_quest_status: 0 };
    skin.activity.push(act);
  }

  const storedBefore = toInt(act.skin_quest_status) ?? 0;
  const res = applyReport(act, rep.value, { ...opts, sessionKey: rep.sessionKey ?? null });
  Object.assign(act, res.fields);

  if (JSON.stringify(before) !== JSON.stringify(list)) {
    doc.immortalData = list;
    doc.markModified?.('immortalData');
  }
  return { ...res, before: storedBefore, goal: toInt(act.goal) ?? 0 };
}

// ---------------------------------------------------------------------------
// server-side counting: the hits WE saw, instead of (or on top of) a report
// ---------------------------------------------------------------------------
// Activities a plain hit can advance: "hit the survivor", "stun with rattan",
// "syringe", "holy water", "rice"...  Kill counters are NOT in here - a hit is
// not a kill; they only move when the game reports them or the payload says so.
const ATTACK_ACTIVITY_RE = /(attack|hit|damage|stun|syringe|holywater|magicrice)/i;
const isAttackActivity = (name) => ATTACK_ACTIVITY_RE.test(String(name ?? ''));
const isKillActivity   = (name) => /kill/i.test(String(name ?? ''));
const isGenericAttack  = (name) => /^attack/i.test(String(name ?? ''));

/**
 * Add hits the server counted itself to a player's lifetime counters.
 *
 * For every hit:
 *   - weaponId is one of the configured skin shortcodes -> only THAT item's
 *     attack counters move (the player used that immortal item).
 *   - otherwise only the generic "Attack..." counters move (we cannot know
 *     which red item was equipped, and inflating the item-specific counters
 *     would complete quests the player never did).
 *   - a payload that says kill: true / lethal / downed also moves "*Kill*" counters.
 *
 * @param hits    normalized hits from hits-core (or anything with weaponId/kill)
 * @param config  rows from immortal.json (normalizeConfig)
 * @returns       [{ skin, activity, total, added }]  what moved
 */
function addHitsToDoc(doc, hits, config = []) {
  if (!Array.isArray(hits) || hits.length === 0) return [];
  const list = toPlainList(doc.immortalData);
  const before = JSON.stringify(list);
  fillDefaults(list, config);

  const known = new Set((config ?? []).map((c) => c.skin_shortcode));
  const moved = new Map(); // "skin|activity" -> { skin, activity, total, added }

  for (const hit of hits) {
    // The game has used several names for the equipped red item id.
    const weapon = String(
      hit?.weaponId ?? hit?.weapon ?? hit?.skin_shortcode ?? hit?.itemId ?? hit?.item ?? ''
    ).trim();
    const byWeapon = weapon && known.has(weapon);
    const isKill = hit?.kill === true || hit?.lethal === true || hit?.downed === true;

    const skins = byWeapon
      ? list.filter((s) => s.skin_shortcode === weapon)
      : list.filter((s) => s.isActive !== false);

    for (const skin of skins) {
      for (const act of skin.activity ?? []) {
        const name = act.skin_activity;
        const counts = byWeapon
          ? isAttackActivity(name) || (isKill && isKillActivity(name))
          : isGenericAttack(name);
        if (!counts) continue;

        const key = `${skin.skin_shortcode}|${name}`;
        const entry = moved.get(key) ?? { skin: skin.skin_shortcode, activity: name, total: toInt(act.skin_quest_status) ?? 0, added: 0 };
        act.skin_quest_status = entry.total = entry.total + 1;
        entry.added += 1;
        moved.set(key, entry);
      }
    }
  }

  if (moved.size === 0) return [];
  if (JSON.stringify(list) !== before) {
    doc.immortalData = list;
    doc.markModified?.('immortalData');
  }
  return [...moved.values()];
}

module.exports = {
  toInt,
  normalizeConfig,
  toPlainList,
  fillDefaults,
  formatList,
  applyReport,
  applyToDoc,
  addHitsToDoc,
  isAttackActivity,
  isKillActivity,
  isGenericAttack,
};
