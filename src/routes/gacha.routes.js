const express = require('express');
const router = express.Router();

const gacha = require('@controllers/gacha.controller');
const { verifySession } = require('@middleware/auth.middleware');

router.post('/api/open', verifySession, gacha.OpenLootBox);
router.post('/api/greedy/status', verifySession, gacha.GetGreedyStatus);

module.exports = router;
