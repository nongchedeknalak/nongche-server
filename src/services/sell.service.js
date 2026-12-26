'use strict';

const config = require('@config');
const Player = require('@models/player.model');
const Transaction = require('@models/transaction.model');
const staticJson = require('@utils/static-json.util');
const inventoryService = require('@services/inventory.service');

const CURRENCY = Object.freeze({ 1: 'coin', 2: 'amethyst', 4: 'amulet' });
const CURRENCY_ORDER = Object.freeze([1, 2, 4]);
const MAX_QTY_PER_REQUEST = 99;
const MAX_ATTEMPTS = 5;

class SellError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

class SellService {
  constructor() {
    this._index = null;
  }

  /**
   * shortCode -> { currencyType, field, price } built from the shop list.
   * Only products that sell exactly 1 of one item count, so a bundle price is
   * never mistaken for the price of a single item. If an item has several
   * listings the cheaper currency (coin > amethyst > amulet) and the lowest
   * price win.
   */
  async _priceIndex() {
    if (this._index) return this._index;
    const file = await staticJson.load('static/store/P_List.json');
    const list = Object.values(file?.data?.productListing ?? {});
    const index = new Map();
    for (const p of list) {
      if (!p || !p.isActive || !Array.isArray(p.itemsInBundle) || p.itemsInBundle.length !== 1) continue;
      const bundle = p.itemsInBundle[0];
      if ((bundle.amount || 1) !== 1 || !bundle.shortCode) continue;
      const tag = (p.priceTags ?? []).find((t) => CURRENCY[t.currencyType] && t.price > 0);
      if (!tag) continue;
      const cur = index.get(bundle.shortCode);
      const better = !cur
        || CURRENCY_ORDER.indexOf(tag.currencyType) < CURRENCY_ORDER.indexOf(cur.currencyType)
        || (tag.currencyType === cur.currencyType && tag.price < cur.price);
      if (better) index.set(bundle.shortCode, { currencyType: tag.currencyType, field: CURRENCY[tag.currencyType], price: tag.price });
    }
    this._index = index;
    return index;
  }

  /** Price the shop pays for ONE unit, or null when the item is not sellable. */
  async quote(itemId) {
    const entry = (await this._priceIndex()).get(itemId);
    if (!entry) return null;
    const unit = Math.floor(entry.price * config.sell.rate);
    if (unit < 1) return null;
    return { field: entry.field, currencyType: entry.currencyType, unitPrice: unit, shopPrice: entry.price };
  }

  parseRequest(body = {}) {
    const itemId = body.itemId ?? body.shortCode ?? body.item ?? body.itemShortCode ?? body.id;
    const quantity = Number(body.quantity ?? body.amount ?? body.qty ?? 1);
    return { itemId: typeof itemId === 'string' ? itemId.trim() : itemId, quantity };
  }

  async sell(player, body) {
    if (!config.sell.enabled || config.sell.rate <= 0) throw new SellError(403, 'Selling is disabled');

    const { itemId, quantity } = this.parseRequest(body);
    if (!itemId || typeof itemId !== 'string') throw new SellError(400, 'itemId is required');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_REQUEST) {
      throw new SellError(400, 'Invalid quantity');
    }

    const category = inventoryService.resolveInventoryCategory(itemId);
    if (config.sell.blockedCategories.includes(category)) throw new SellError(403, 'This item cannot be sold');

    const quote = await this.quote(itemId);
    if (!quote) throw new SellError(400, 'This item cannot be sold');

    const stackable = category === 'items';
    if (!stackable && quantity !== 1) throw new SellError(400, 'This item can only be sold one at a time');
    const total = quote.unitPrice * quantity;

    // Compare-and-swap: the update only applies if the inventory arrays are
    // still exactly what we read. If something changed meanwhile (another
    // sell, a purchase) we re-read and try again, so an item can never be
    // sold twice and counts can never go negative.
    let done = false;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && !done; attempt++) {
      const fresh = await Player.findById(player._id);
      if (!fresh) throw new SellError(404, 'Player not found');
      const inv = fresh.inventory ?? {};

      let filter;
      let set;
      if (stackable) {
        const items = Array.isArray(inv.items) ? inv.items.slice() : [];
        const counts = Array.isArray(inv.itemCounts) ? inv.itemCounts.slice() : [];
        const idx = items.indexOf(itemId);
        if (idx < 0) throw new SellError(404, 'Item not owned');
        if ((counts[idx] ?? 0) < quantity) throw new SellError(409, 'Not enough items');
        const newItems = items.slice();
        const newCounts = counts.slice();
        newCounts[idx] -= quantity;
        if (newCounts[idx] <= 0) { newItems.splice(idx, 1); newCounts.splice(idx, 1); }
        filter = { _id: fresh._id, 'inventory.items': items, 'inventory.itemCounts': counts };
        set = { 'inventory.items': newItems, 'inventory.itemCounts': newCounts };
      } else {
        const arr = Array.isArray(inv[category]) ? inv[category].slice() : [];
        if (!arr.includes(itemId)) throw new SellError(404, 'Item not owned');
        filter = { _id: fresh._id, [`inventory.${category}`]: arr };
        set = { [`inventory.${category}`]: arr.filter((x) => x !== itemId) };
      }

      const res = await Player.updateOne(filter, { $set: set, $inc: { [quote.field]: total } });
      done = (res?.matchedCount ?? res?.n ?? 0) === 1;
    }
    if (!done) throw new SellError(409, 'Inventory is busy, try again');

    try {
      await Transaction.create({
        playerId: player._id, steamId: player.steamId, type: 'sell', ref: itemId,
        detail: { quantity, currency: quote.field, unitPrice: quote.unitPrice, total },
      });
    } catch (err) {
      console.error('[sell] could not write audit log:', err.message); // sale itself already succeeded
    }

    const final = await Player.findById(player._id);
    return {
      currentCurrency: { coin: final?.coin ?? 0, amethyst: final?.amethyst ?? 0, amulet: final?.amulet ?? 0 },
      sold: { itemId, quantity, currency: quote.field, unitPrice: quote.unitPrice, total },
    };
  }
}

module.exports = new SellService();
module.exports.SellError = SellError;
