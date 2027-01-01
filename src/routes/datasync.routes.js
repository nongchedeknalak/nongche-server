'use strict';

/**
 * Data sync routes — the bridge between the in-game loadout and MongoDB.
 * Mounted at '/' (the paths already carry the /datasync/v1 prefix).
 */
const express = require('express');
const router = express.Router();
const { sendSuccess, sendError } = require('@utils/response.util');
const {
  extractGsid,
  extractEquipment,
  syncLoadout,
  getLoadout,
  formatLoadout,
} = require('@services/loadout.service');
const { safeAward } = require('@services/match-progress.service');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.post(
  '/datasync/v1/loadout/save',
  wrap(async (req, res) => {
    const gsid = extractGsid(req.body);
    if (!gsid) return sendError(res, 400, 'GSID is required');

    const result = await syncLoadout(gsid, extractEquipment(req.body));
    if (!result.ok) return sendError(res, 400, 'Invalid or empty equipment');

    return sendSuccess(res, formatLoadout(result.loadout));
  })
);

router.post(
  '/datasync/v1/loadout/get',
  wrap(async (req, res) => {
    const gsid = extractGsid(req.body);
    if (!gsid) return sendError(res, 400, 'GSID is required');

    return sendSuccess(res, formatLoadout(await getLoadout(gsid)));
  })
);

router.post(
  '/datasync/v1/match/end',
  wrap(async (req, res) => {
    const gsid = extractGsid(req.body);
    if (!gsid) return sendError(res, 400, 'GSID is required');

    const matchId =
      req.body?.matchId ?? req.body?.MatchID ?? req.body?.matchID ?? null;
    const equipment = extractEquipment(req.body);

    let doc;
    if (equipment) {
      const result = await syncLoadout(gsid, equipment, { matchId });
      doc = result.loadout || (await getLoadout(gsid));
    } else {
      doc = await getLoadout(gsid);
    }

    await safeAward(gsid, null, 'match/end');
    return sendSuccess(res, formatLoadout(doc));
  })
);

module.exports = router;
