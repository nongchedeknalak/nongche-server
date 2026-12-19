'use strict';

const sellService = require('@services/sell.service');

exports.sell = async (req, res) => {
  try {
    const data = await sellService.sell(req.player, req.body ?? {});
    return res.json({ data, status: 200, mime: 'application/json' });
  } catch (err) {
    const code = err.statusCode ?? 500;
    if (code === 500) console.error('[sell]', err);
    return res.status(code).json({ status: 0, data: null, error: err.message });
  }
};

// What would the shop pay for this item?  POST /live/store/sell/quote {itemId}
exports.quote = async (req, res) => {
  try {
    const itemId = sellService.parseRequest(req.body ?? {}).itemId;
    const q = itemId ? await sellService.quote(itemId) : null;
    if (!q) return res.status(404).json({ status: 0, data: null, error: 'This item cannot be sold' });
    return res.json({ status: 1, data: { itemId, currency: q.field, unitPrice: q.unitPrice }, error: null });
  } catch (err) {
    console.error('[sell/quote]', err);
    return res.status(500).json({ status: 0, data: null, error: 'Failed' });
  }
};
