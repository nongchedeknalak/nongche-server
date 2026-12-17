'use strict';

// Immortal progression is disabled by default. Red/Immortal rewards are
// obtained from the Greedy Pot instead. Set IMMORTAL_SYSTEM_ENABLED=true only
// if the old quest/progression feature is intentionally re-enabled.
const IMMORTAL_SYSTEM_ENABLED =
  String(process.env.IMMORTAL_SYSTEM_ENABLED ?? 'false').trim().toLowerCase() === 'true';

module.exports = { IMMORTAL_SYSTEM_ENABLED };
