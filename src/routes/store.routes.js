const router = require('express').Router();
const staticJson = require('@utils/static-json.util');

const { verifySession } = require('@middleware/auth.middleware');
const purchase = require('@controllers/purchase.controller');
const sell = require('@controllers/sell.controller');
const { Taglist } = require('@controllers/store.taglist.controller');

router.post('/productlisting/list', staticJson.serve('static/store/P_List.json'));
router.post('/item/listall', staticJson.serve('static/store/I_List.json'));
router.post('/store/list', staticJson.serve('static/store/S_List.json'));
router.post('/store/productlisting/list/tag', Taglist);

// Real purchase. The exact path the client uses is not confirmed, so several
// aliases are accepted; anything else that looks like a purchase gets logged.
router.post([
  '/purchase', '/store/purchase', '/productlisting/purchase', '/store/productlisting/purchase',
  '/purchasing/finalize', '/purchasing/purchase', '/store/buy', '/productlisting/buy', '/item/purchase',
], verifySession, purchase.purchase);
// Sell items back to the shop (new). /sell/quote tells the price without selling.
router.post('/store/sell/quote', verifySession, sell.quote);
router.post(['/store/sell', '/sell', '/store/item/sell', '/item/sell'], verifySession, sell.sell);
// Any other POST that looks like a purchase is logged and handled as one (the real
// client path was never confirmed), so a different path no longer breaks the shop.
router.post(/purchas|buy|checkout/i, purchase.logUnknown, verifySession, purchase.purchase);
router.all(/purchas|buy|checkout/i, purchase.logUnknown);

module.exports = router;
