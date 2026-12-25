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
const misc              = require('@controllers/misc.controller');

const router = express.Router();

router.get('/', staticImage.serve('mainmenu_banner'));
router.use('/hshs/player',       playerRoutes);
router.use('/hshs/player',       inventoryRoutes);
router.use('/hshs/player',       hitsRoutes);
router.use('/hshs',              gameRoutes);
router.use('/hshs',              storeRoutes);
router.use('/hshs',              immortalRoutes);
router.use('/hshs/lootboxgo',    gachaRoutes);
router.use('/hshs',              miscRoutes);
router.use('/logapi/v1',         logapiRoutes);
// /datasync/v1/* — in-game loadout backed by MongoDB (paths are absolute).
router.use('/',                  datasyncRoutes);

// /hshs/immortal/get is served by routes/Immortal.routes.js (dynamic: config + live counters)
router.use('/hshs/player/curserelic/get',   staticJson.serve('static/player/curserelic.json'));

const LOOT_BOX_FILE_MAP = Object.freeze({});

router.get('/hshs/lootboxgo/api/items', (req, res) => {
  const file = LOOT_BOX_FILE_MAP[req.query.loot_box_short_code];
  if (!file) {
    return res.status(404).json({ error: 'Loot box not found' });
  }
  return staticJson.serve(file)(req, res);
});

module.exports = router;
