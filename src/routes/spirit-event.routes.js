const router = require('express').Router();
const authController = require('@controllers/auth.controller');
const spiritEventController = require('@controllers/spirit-event.controller');

router.post('/spirit/status', authController.verifySession, spiritEventController.getStatus);
router.post('/spirit/collect', authController.verifySession, spiritEventController.collect);

module.exports = router;
