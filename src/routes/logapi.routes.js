'use strict';

const router = require('express').Router();
const misc = require('@controllers/misc.controller');
const { optionalSession } = require('@middleware/auth.middleware');

router.post('/add/ingame',        optionalSession, misc.addIngameLog);
router.post('/add/matchlog',      optionalSession, misc.addMatchLog);
router.post('/add/errorlog',      optionalSession, misc.addErrorLog);
router.post('/check/penalty',     misc.checkPenalty);
router.post('/check/serverdetect', misc.checkServerDetect);

module.exports = router;
