'use strict';

const express  = require('express');
const router   = express.Router();
const { verifySession, optionalSession } = require('@middleware/auth.middleware');
const Immortal = require('@controllers/immortal.controller');
const ImmortalConfig = require('@controllers/immortal-config.controller');

// mounted at /hshs
router.post('/immortal/player/get',      verifySession,  Immortal.getImmortalPlayer);
router.post('/immortal/player/getmatch', Immortal.getImmortalPlayerMatch);
// optionalSession: the game does not always send a token with this report
router.post('/immortal/player/update',   optionalSession, Immortal.updateImmortalPlayer);

// Quest config + the logged-in player's live counters (main menu / customize
// screen). It used to be a plain static file, so the menu always showed 0.
router.all('/immortal/get', ImmortalConfig.getImmortalConfig);

module.exports = router;
