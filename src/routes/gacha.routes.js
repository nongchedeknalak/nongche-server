const express = require('express');
const router = express.Router();

const gacha = require('@controllers/gacha.controller');
const { verifySession } = require('@middleware/auth.middleware');

router.post(['/api/open', '/open', '/api/lootbox/open', '/lootbox/open'], verifySession, gacha.OpenLootBox);

module.exports = router;
