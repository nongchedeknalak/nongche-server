'use strict';

const express = require('express');

const staticJson        = require('@utils/static-json.util');
const staticImage       = require('@utils/static-image.util');
const playerRoutes      = require('./player.routes');
const storeRoutes       = require('./store.routes');
const inventoryRoutes   = require('./inventory.routes');
const hitsRoutes        = require('./hits.routes');
const immortalRoutes    = require('./Immortal.routes');
const gameRoutes        = require('./game.routes');
const gachaRoutes       = require('./gacha.routes');
const matchmakingRoutes = require('./matchmaking.routes');
const miscRoutes        = require('./misc.routes');
const logapiRoutes      = require('./logapi.routes');
const datasyncRoutes    = require('./datasync.routes');
const misc              = require('@controllers/misc.controller');

const router = express.Router();

router.get('/', staticImage.serve('mainmenu_banner'));
router.use('/live/player',       playerRoutes);
router.use('/live/player',       inventoryRoutes);
router.use('/live/player',       hitsRoutes);
router.use('/live',              gameRoutes);
router.use('/live',              storeRoutes);
router.use('/live',              immortalRoutes);
router.use('/live/lootboxgo',    gachaRoutes);
router.use('/live/player/matchmaking', matchmakingRoutes);
router.use('/live',              miscRoutes);
router.use('/logapi/v1',         logapiRoutes);
// /datasync/v1/* — in-game loadout backed by MongoDB (paths are absolute).
router.use('/',                  datasyncRoutes);

// /live/immortal/get is served by routes/Immortal.routes.js (dynamic: config + live counters)
router.use('/live/player/curserelic/get',   staticJson.serve('static/player/curserelic.json'));

router.get('/live/lootboxgo/api/items', (req, res, next) => {
  if (req.query.loot_box_short_code !== 'greedy') return res.status(404).json({ error: 'Loot box not found' });
  return staticJson.serve('static/gacha/banner_greedy.json')(req, res, next);
});

module.exports = router;
