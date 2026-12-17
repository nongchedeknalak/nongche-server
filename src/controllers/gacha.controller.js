'use strict';

const staticJson = require('@utils/static-json.util');
const inventoryService = require('@services/inventory.service');
const Player = require('@models/player.model');

const FREE_GREEDY_PULLS = 100;
const GREEDY_PULL_COST = 100;
const GREEDY_FILE = 'static/pots/greedy.json';

async function claimFirstLoginGreedyGift(player) {
  // Atomic condition guarantees the 100 free pulls can only be granted once.
  const updated = await Player.findOneAndUpdate(
    { _id: player._id, greedyFreeGrantClaimed: { $ne: true } },
    { $set: { greedyFreeGrantClaimed: true }, $inc: { greedyFreePulls: FREE_GREEDY_PULLS } },
    { new: true }
  );
  if (updated) {
    player.greedyFreeGrantClaimed = true;
    player.greedyFreePulls = updated.greedyFreePulls;
    return updated.greedyFreePulls;
  }
  const latest = await Player.findById(player._id).select('greedyFreePulls greedyFreeGrantClaimed');
  player.greedyFreeGrantClaimed = latest?.greedyFreeGrantClaimed ?? true;
  player.greedyFreePulls = latest?.greedyFreePulls ?? 0;
  return player.greedyFreePulls;
}

exports.claimFirstLoginGreedyGift = claimFirstLoginGreedyGift;

exports.GetGreedyStatus = async (req, res) => {
  try {
    const freePulls = await claimFirstLoginGreedyGift(req.player);
    const player = await Player.findById(req.player._id).select('coin');
    return res.json({ status: 'success', data: { free_pulls: freePulls, coin: player?.coin ?? 0, paid_pull_cost: GREEDY_PULL_COST } });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Could not load greedy pot status' });
  }
};

exports.OpenLootBox = async (req, res) => {
  try {
    const { loot_box_short_code, amount } = req.body;
    if (loot_box_short_code !== 'greedy') return res.status(400).json({ status: 'error', message: 'Only greedy loot box is configured' });
    const parsedAmount = Number.parseInt(amount, 10);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 1 || parsedAmount > 100) {
      return res.status(400).json({ status: 'error', message: 'amount must be between 1 and 100' });
    }

    const player = req.player;
    await claimFirstLoginGreedyGift(player);
    const current = await Player.findById(player._id).select('greedyFreePulls coin');
    const freeUsed = Math.min(parsedAmount, current?.greedyFreePulls ?? 0);
    const paidPulls = parsedAmount - freeUsed;
    const coinCost = paidPulls * GREEDY_PULL_COST;

    // Atomic spend: simultaneous requests cannot overspend pulls or coins.
    const updated = await Player.findOneAndUpdate(
      { _id: player._id, greedyFreePulls: { $gte: freeUsed }, coin: { $gte: coinCost } },
      { $inc: { greedyFreePulls: -freeUsed, coin: -coinCost } },
      { new: true }
    );
    if (!updated) return res.status(400).json({ status: 'error', message: 'Not enough free pulls or coin' });

    const pot = await staticJson.load(GREEDY_FILE);
    const items = pot?.data?.items ?? [];
    if (!items.length) {
      // Refund if the configured pot is empty.
      await Player.updateOne({ _id: player._id }, { $inc: { greedyFreePulls: freeUsed, coin: coinCost } });
      return res.status(500).json({ status: 'error', message: 'Greedy pot has no items configured' });
    }

    const lootdrops = [];
    for (let i = 0; i < parsedAmount; i++) {
      const selected = items[Math.floor(Math.random() * items.length)];
      const duplicate = inventoryService.playerOwnsItem(player, selected.short_code) || lootdrops.some(x => x.short_code === selected.short_code);
      lootdrops.push({
        short_code: selected.short_code,
        name: selected.name,
        type: selected.type,
        rarity: selected.rarity,
        amount: 1,
        duplicate_exchange: selected.duplicate_exchange,
        is_dup: duplicate,
      });
    }

    try {
      for (const drop of lootdrops) {
        if (drop.is_dup && drop.duplicate_exchange?.enable && drop.duplicate_exchange.short_code === 'coin') {
          await Player.updateOne({ _id: player._id }, { $inc: { coin: Number(drop.duplicate_exchange.amount) || 0 } });
        } else if (!drop.is_dup) {
          await inventoryService.addItemToInventory(player, drop.short_code, 1);
        }
      }
    } catch (grantError) {
      // Do not silently claim success if inventory persistence failed.
      await Player.updateOne({ _id: player._id }, { $inc: { greedyFreePulls: freeUsed, coin: coinCost } });
      throw grantError;
    }

    const balance = await Player.findById(player._id).select('coin greedyFreePulls');
    return res.status(200).json({ status: 'success', data: {
      loot_box_type_str: 'greedy', loot_box_amount: parsedAmount, free_used: freeUsed,
      coin_spent: coinCost, remaining_free_pulls: balance?.greedyFreePulls ?? 0,
      coin: balance?.coin ?? 0, lootdrops,
    } });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Failed to open greedy pot' });
  }
};
