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
const miscRoutes        = require('./misc.routes');
const logapiRoutes      = require('./logapi.routes');
const datasyncRoutes    = require('./datasync.routes');
const announcementRoutes = require('./announcement.routes');
const broadcastRoutes   = require('./broadcast.routes');
const gmRoutes          = require('./gm.routes');
const redeemRoutes      = require('./redeem.routes');
const misc              = require('@controllers/misc.controller');
const adminRoutes       = require('./admin.routes');
const levelUtil         = require('@utils/level.util');
const { optionalSession } = require('@middleware/auth.middleware');

const router = express.Router();
router.use('/', adminRoutes);

// Shows in cmd which calls the game really makes.
router.use(['/live', '/datasync', '/logapi/v1/add/matchlog'], (req, _res, next) => {
  console.log(`[req] ${new Date().toLocaleTimeString('th-TH')} ${req.method} ${req.originalUrl}`);
  next();
});

router.get('/', staticImage.serve('mainmenu_banner'));
router.use('/',                  announcementRoutes);
router.use('/',                  broadcastRoutes);
router.use('/',                  gmRoutes);
router.use('/',                  redeemRoutes);
router.use('/live/player',       playerRoutes);
router.use('/live/player',       inventoryRoutes);
router.use('/live/player',       hitsRoutes);
router.use('/live',              gameRoutes);
router.use('/live',              storeRoutes);
router.use('/live',              immortalRoutes);
router.use('/live/lootboxgo',    gachaRoutes);
router.use('/live',              miscRoutes);
router.use('/logapi/v1',         logapiRoutes);
// /datasync/v1/* — in-game loadout backed by MongoDB (paths are absolute).
router.use('/',                  datasyncRoutes);

// /live/immortal/get is served by routes/Immortal.routes.js (dynamic: config + live counters)
router.use('/live/player/curserelic/get', optionalSession, async (req, res, next) => {
  try {
    const file = await staticJson.load('static/player/curserelic.json');
    if (!req.player) return res.json(file);
    return res.json({ ...file, data: { ...file.data, curseRelic: levelUtil.relicList(req.player, file.data?.curseRelic) } });
  } catch (err) {
    return next(err);
  }
});

const LOOT_BOX_FILE_MAP = Object.freeze({
  greedy:        'static/gacha/banner_greedy.json',
  Default_Gacha: 'static/gacha/banner_greedy.json',
});

router.get('/live/lootboxgo/api/items', (req, res) => {
  const file = LOOT_BOX_FILE_MAP[req.query.loot_box_short_code];
  if (!file) {
    return res.status(404).json({ error: 'Loot box not found' });
  }
  return staticJson.serve(file)(req, res);
});

module.exports = router;
