const express = require('express');

const staticJson = require('@utils/static-json.util');

const playerRoutes = require('./player.routes');
const storeRoutes = require('./store.routes');
const inventoryRoutes = require('./inventory.routes');
const immortalRoutes = require('./Immortal.routes');
const gameRoutes = require('./game.routes');
const gachaRoutes = require('./gacha.routes');
const rankRoutes = require('./rank.routes');
const curseRelicRoutes = require('./curserelic.routes');

const router = express.Router();

const LOOT_BOX_FILE_MAP = {
  Default_Gacha: 'static/pots/greedy.json',
  Bullet_Gacha: 'static/pots/bullet.json',
};

// DEBUG_REQUESTS=true: prints every /live request with its answer status (to find endpoint names the game uses)
if (process.env.DEBUG_REQUESTS === 'true') {
  router.use('/live', (req, res, next) => {
    const body = JSON.stringify(req.body || {}).slice(0, 600);
    res.on('finish', () => console.log(`[REQ] ${req.method} ${req.originalUrl} -> ${res.statusCode} body=${body}`));
    next();
  });
}

router.use('/live/player', playerRoutes);
router.use('/live/player', inventoryRoutes);
router.use('/live/player', rankRoutes);
router.use('/live', gameRoutes);
router.use('/live', storeRoutes);
router.use('/live', immortalRoutes);
router.use('/live/lootboxgo', gachaRoutes);

router.use('/live/immortal/get', staticJson.serve('static/player/immortal.json'));
router.use('/live/player/curserelic', curseRelicRoutes);

router.get('/live/lootboxgo/api/items', (req, res) => {
  const file = LOOT_BOX_FILE_MAP[req.query.loot_box_short_code];
  if (!file) {
    return res.status(404).json({ error: 'Loot box not found' });
  }
  return staticJson.serve(file)(req, res);
});

module.exports = router;
