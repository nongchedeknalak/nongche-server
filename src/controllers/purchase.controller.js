'use strict';

const purchaseService = require('@services/purchase.service');

exports.purchase = async (req, res) => {
  try {
    const data = await purchaseService.purchase(req.player, req.body ?? {});
    return res.json({ data, status: 200, mime: 'application/json' });
  } catch (err) {
    const code = err.statusCode ?? 500;
    if (code === 500) console.error('[purchase]', err);
    return res.status(code).json({ status: 0, data: null, error: err.message });
  }
};

// Logs purchase-looking calls nobody handled, so the real client path can be wired.
exports.logUnknown = (req, _res, next) => {
  console.log(`[store-probe] ${req.method} ${req.originalUrl} body keys: ${Object.keys(req.body ?? {}).join(',')}`);
  next();
};
