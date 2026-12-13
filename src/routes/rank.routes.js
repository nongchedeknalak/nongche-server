const router = require('express').Router();
const authController = require('@controllers/auth.controller');
const rank = require('@controllers/rank.controller');

const login = authController.verifySession;

router.post('/rank/get', login, rank.getRank);
router.get('/rank/get', login, rank.getRank);
router.post('/rank/report', login, rank.reportResult);
router.post('/rank/set', login, authController.requireDeveloper, rank.setRank);
router.post('/leaderboard/get', login, rank.leaderboard);
router.get('/leaderboard/get', login, rank.leaderboard);

module.exports = router;
