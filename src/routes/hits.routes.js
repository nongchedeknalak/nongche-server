'use strict';

const express = require('express');
const router = express.Router();
const { verifySession } = require('@middleware/auth.middleware');
const hits = require('@controllers/hits.controller');

// mounted at /live/player
router.post('/hits/add', verifySession, hits.addHits);
router.post('/hits/get', verifySession, hits.getHits);

module.exports = router;
