const express = require('express');
const router = express.Router();
const authController = require('@controllers/auth.controller');
const inventoryController = require('@controllers/inventory.controller');


router.post('/inventory/getAll',
  authController.verifySession,
  inventoryController.getInventoryAll
);

router.post('/characterslot/get',
  authController.verifySession,
  inventoryController.getCharacterSlot
);

router.post('/characterslot/edit',
  authController.verifySession,
  inventoryController.editCharacterSlot
);

router.post('/profile/edit',
  authController.verifySession,
  inventoryController.editProfile
);

router.post('/sticker/edit',
  authController.verifySession,
  inventoryController.editSticker
);

router.post('/inventory/addItem',
  authController.verifySession,
  authController.requireDeveloper,
  inventoryController.addItem
);

router.post('/inventory/removeItem',
  authController.verifySession,
  authController.requireDeveloper,
  inventoryController.removeItem
);

// The player's current coin / amethyst / amulet
router.post('/wallet/get', authController.verifySession, inventoryController.getWallet);
router.get('/wallet/get', authController.verifySession, inventoryController.getWallet);

// GM only: add (or remove with a negative number) coin / amethyst / amulet
router.post('/wallet/grant',
  authController.verifySession,
  authController.requireDeveloper,
  inventoryController.grantWallet
);

module.exports = router;
