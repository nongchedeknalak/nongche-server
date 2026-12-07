const express = require('express');
const router = express.Router();

const game = require("@controllers/game.controller");
const authController = require('@controllers/auth.controller');

router.post('/player/gameplay/checkversion', game.checkVersion);
router.post('/player/getban', game.getBan);
// the game asks for stats + rank (was answered with 404 before)
router.post('/player/playerstat/get', authController.verifySession, game.getPlayerStat);
router.get('/player/playerstat/get', authController.verifySession, game.getPlayerStat);

module.exports = router;