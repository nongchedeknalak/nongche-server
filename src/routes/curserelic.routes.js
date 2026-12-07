const router = require('express').Router();
const authController = require('@controllers/auth.controller');
const curseRelic = require('@controllers/curserelic.controller');

// Mounted at /live/player/curserelic. The game's real save call name is not known yet, so several are accepted.
router.post('/get', authController.verifySession, curseRelic.get);
router.get('/get', authController.verifySession, curseRelic.get);
for (const action of ['edit', 'save', 'update', 'set', 'equip', 'use', 'repair', 'upgrade']) {
  router.post(`/${action}`, authController.verifySession, curseRelic.save);
}

module.exports = router;
