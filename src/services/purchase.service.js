'use strict';

const Player = require('@models/player.model');
const staticJson = require('@utils/static-json.util');
const inventoryService = require('@services/inventory.service');

// currencyType in priceTags -> field on Player (mapping taken from the old catalog)
const CURRENCY = Object.freeze({ 1: 'coin', 2: 'amethyst', 4: 'amulet' });
const MAX_QTY_PER_REQUEST = 99;

class PurchaseError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

class PurchaseService {
  async _findProduct(ref) {
    const file = await staticJson.load('static/store/P_List.json');
    const list = Object.values(file?.data?.productListing ?? {});
    const key = String(ref);
    return list.find((p) => p._id === key || p.shortCode === key) ?? null;
  }

  /** Pull the fields out of whatever shape the client posts. */
  parseRequest(body = {}) {
    const ref = body.productListingId ?? body.productListingID ?? body.productId
      ?? body.listingId ?? body.id ?? body._id ?? body.shortCode ?? body.productShortCode;
    const qty = Number(body.quantity ?? body.amount ?? body.qty ?? 1);
    const idx = Number(body.selectedPriceTagIndex ?? body.priceTagIndex ?? body.priceIndex ?? 0);
    return { ref, quantity: qty, priceTagIndex: idx };
  }

  currentCurrency(p) {
    return { coin: p.coin ?? 0, amethyst: p.amethyst ?? 0, amulet: p.amulet ?? 0 };
  }

  async purchase(player, body) {
    const { ref, quantity, priceTagIndex } = this.parseRequest(body);
    if (!ref) throw new PurchaseError(400, 'productListingId is required');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_REQUEST) {
      throw new PurchaseError(400, 'Invalid quantity');
    }

    const product = await this._findProduct(ref);
    if (!product || !product.isActive) throw new PurchaseError(404, 'Product not found');

    const tag = product.priceTags?.[Number.isInteger(priceTagIndex) ? priceTagIndex : 0];
    const field = tag && CURRENCY[tag.currencyType];
    if (!field || !(tag.price > 0)) throw new PurchaseError(400, 'Product is not for sale');
    const total = tag.price * quantity;

    const max = product.maxQuantityPerUser;
    const hasLimit = Number.isInteger(max) && max > 0;
    if (hasLimit && quantity > max) throw new PurchaseError(409, 'Purchase limit reached');
    const counterPath = `inventory.purchaseCounts.${product._id}`;

    // Atomic: balance check + limit check + deduct + count, in one MongoDB op.
    const filter = { _id: player._id, [field]: { $gte: total } };
    if (hasLimit) {
      filter.$or = [
        { [counterPath]: { $exists: false } },
        { [counterPath]: { $lte: max - quantity } },
      ];
    }
    const update = { $inc: { [field]: -total, [counterPath]: quantity } };

    let reserved;
    try {
      reserved = await Player.findOneAndUpdate(filter, update, { new: true });
    } catch (err) {
      // inventory.purchaseCounts may not exist yet on old accounts
      if (!/Cannot create field|must be an object/i.test(err.message)) throw err;
      await Player.updateOne({ _id: player._id }, { $set: { 'inventory.purchaseCounts': {} } });
      reserved = await Player.findOneAndUpdate(filter, update, { new: true });
    }
    if (!reserved) {
      const fresh = await Player.findById(player._id);
      if (fresh && (fresh[field] ?? 0) < total) throw new PurchaseError(402, 'Not enough currency');
      throw new PurchaseError(409, 'Purchase limit reached');
    }

    const itemChanges = {};
    try {
      for (const b of product.itemsInBundle) {
        const n = (b.amount || 1) * quantity;
        const doc = await Player.findById(player._id);
        await inventoryService.addItemToInventory(doc, b.shortCode, n);
        itemChanges[b.shortCode] = (itemChanges[b.shortCode] ?? 0) + n;
      }
    } catch (err) {
      // grant failed: give the money back and release the purchase counter
      await Player.updateOne({ _id: player._id }, { $inc: { [field]: total, [counterPath]: -quantity } });
      throw new PurchaseError(500, 'Failed to deliver items, purchase refunded');
    }

    const final = await Player.findById(player._id);
    const now = new Date().toISOString();
    const id = String(Date.now());
    return {
      currentCurrency: this.currentCurrency(final),
      purchasing: {
        _id: id, orderId: id, userId: String(player._id), displayName: player.displayName ?? '',
        type_currency: field, balance: final[field], status: 0, purchasingToken: '',
        productListingId: product._id, redeemCode: null,
        purchasedBundleInfos: {
          title: product.title, descript: product.description ?? product.title,
          shortCode: product.shortCode, itemsInBundle: product.itemsInBundle,
          currency_type: tag.currencyType, price: tag.price, quantity,
        },
        selectedPriceTagIndex: priceTagIndex || 0, isDiscount: false,
        remark: 'from finalize purchasing', updatedAt: now, createdAt: now, completedAt: now,
      },
      purchasingLog: {
        _id: id, userId: String(player._id), status: 1, purchasingId: id, productListingId: product._id,
        remark: 'from finalize purchasing',
        logRefs: { itemAdd: [{ playerId: String(player._id), itemChanges, remark: 'from purchasing', timeStamp: now, _id: id }] },
        createdAt: now,
      },
      itemAddResult: itemChanges,
    };
  }
}

module.exports = new PurchaseService();
module.exports.PurchaseError = PurchaseError;
