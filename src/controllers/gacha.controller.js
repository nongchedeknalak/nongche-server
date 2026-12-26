'use strict';

const staticJson       = require('@utils/static-json.util');
const inventoryService = require('@services/inventory.service');
const Player           = require('@models/player.model');

// Name the game sends -> banner file. The real name is not confirmed yet, so
// unknown names are printed in the server log.
const LOOT_BOX_FILE_MAP = Object.freeze({
  greedy:        'static/gacha/banner_greedy.json',
  Default_Gacha: 'static/gacha/banner_greedy.json',
});

const CURRENCIES = Object.freeze(['coin', 'amethyst', 'amulet']);

/** Picks one item; the chance of each is its "weight" in the banner file. */
function pickItem(items) {
  const total = items.reduce((sum, i) => sum + (i.weight ?? 1), 0);
  let rand = Math.random() * total;
  for (const item of items) {
    rand -= item.weight ?? 1;
    if (rand < 0) return item;
  }
  return items[items.length - 1];
}

const fail = (res, code, message) => res.status(code).json({ status: 'error', message });

exports.OpenLootBox = async (req, res) => {
  try {
    const { loot_box_short_code, amount } = req.body ?? {};

    if (!loot_box_short_code) return fail(res, 400, 'loot_box_short_code is required');

    const parsedAmount = parseInt(amount, 10);
    if (!parsedAmount || parsedAmount < 1 || parsedAmount > 100) {
      return fail(res, 400, 'amount must be between 1 and 100');
    }

    if (!Object.hasOwn(LOOT_BOX_FILE_MAP, loot_box_short_code)) {
      console.log(`[greedy-pot] unknown loot_box_short_code: ${String(loot_box_short_code).slice(0, 100)}`);
      return fail(res, 400, 'Invalid loot box type');
    }

    const bannerData = await staticJson.load(LOOT_BOX_FILE_MAP[loot_box_short_code]);
    const banner = bannerData?.data ?? bannerData ?? {};
    const items = banner.items ?? [];
    if (items.length === 0) return fail(res, 500, 'Banner has no items configured');

    const currency = banner.cost?.short_code;
    const price = Number(banner.cost?.amount);
    if (!CURRENCIES.includes(currency) || !Number.isInteger(price) || price < 0) {
      return fail(res, 500, 'Banner cost is not configured');
    }

    const player = req.player;
    const total = price * parsedAmount;

    // Pay first, in one atomic step, so two requests cannot spend the same money.
    const paid = await Player.findOneAndUpdate(
      { _id: player._id, [currency]: { $gte: total } },
      { $inc: { [currency]: -total } },
      { returnDocument: 'after' }
    );
    if (!paid) return fail(res, 400, `Not enough ${currency}`);

    const lootdrops = [];
    const grantedThisPull = new Set();
    let refund = 0; // value of pulls that could not be delivered
    const exchange = {}; // Pod Duang and duplicate compensation, per currency

    for (let i = 0; i < parsedAmount; i++) {
      const item = pickItem(items);

      // Pod Duang: not stored in the inventory, it turns into coin.
      if (item.coin > 0) {
        exchange.coin = (exchange.coin ?? 0) + item.coin;
        lootdrops.push({
          short_code: item.short_code,
          name:       item.name,
          type:       item.type,
          rarity:     item.rarity,
          amount:     1,
          is_dup:     false,
        });
        continue;
      }
      const isDuplicate = grantedThisPull.has(item.short_code) || inventoryService.playerOwnsItem(paid, item.short_code);

      if (!isDuplicate) {
        try {
          await inventoryService.addItemToInventory(await Player.findById(player._id), item.short_code, 1);
          grantedThisPull.add(item.short_code);
        } catch (err) {
          console.error(`[greedy-pot] could not give ${item.short_code}:`, err);
          refund += price;
          continue;
        }
      }

      const dup = item.duplicate_exchange;
      if (isDuplicate && dup?.enable && CURRENCIES.includes(dup.short_code)) {
        exchange[dup.short_code] = (exchange[dup.short_code] ?? 0) + dup.amount;
      }

      lootdrops.push({
        short_code: item.short_code,
        name:       item.name,
        type:       item.type,
        rarity:     item.rarity,
        amount:     1,
        duplicate_exchange: dup,
        is_dup: isDuplicate,
      });
    }

    const back = { ...exchange };
    if (refund > 0) back[currency] = (back[currency] ?? 0) + refund;
    if (Object.keys(back).length > 0) await Player.updateOne({ _id: player._id }, { $inc: back });

    return res.status(200).json({
      status: 'success',
      data: {
        loot_box_type_str: loot_box_short_code,
        loot_box_amount:   parsedAmount,
        lootdrops,
      },
    });
  } catch (error) {
    console.error('[greedy-pot] open failed:', error);
    return fail(res, 500, 'Failed to open loot box');
  }
};
