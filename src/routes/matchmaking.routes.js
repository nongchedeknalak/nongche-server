'use strict';
const router = require('express').Router();
const { verifySession } = require('@middleware/auth.middleware');
const matchmaking = require('@controllers/matchmaking.controller');
router.post('/find', verifySession, matchmaking.findRoom);
router.post('/status', verifySession, matchmaking.roomStatus);
router.post('/leave', verifySession, matchmaking.leaveRoom);
module.exports = router;
