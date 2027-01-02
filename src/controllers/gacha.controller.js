'use strict';

const staticJson = require('@utils/static-json.util');
const inventoryService = require('@services/inventory.service');
const Player = require('@models/player.model');

const POT_FILE = 'static/pots/greedy.json';
const COST = 15;
const MAX_DRAWS = 60;
const MAX_PER_REQUEST = 30;

class GachaError extends Error { constructor(statusCode, message) { super(message); this.statusCode = statusCode; } }

exports.OpenLootBox = async (req, res) => {
  try {
    const player = req.player;
    if (!player) throw new GachaError(401, 'Login required');
    const body = req.body ?? {};
    const code = String(body.loot_box_short_code ?? body.lootBoxShortCode ?? body.short_code ?? body.shortCode ?? '');
    console.log(`[gacha] open code="${code}" body=${JSON.stringify(body).slice(0, 200)}`);
    // The client may send the pot under another spelling (Greedy, greedy_pot, ...)
    if (!/greedy|default_gacha/i.test(code)) throw new GachaError(400, 'Invalid loot box type');
    const amount = Number(body.amount ?? body.quantity ?? 1);
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PER_REQUEST) throw new GachaError(400, `amount must be between 1 and ${MAX_PER_REQUEST}`);

    const fresh = await Player.findById(player._id);
    if (!fresh) throw new GachaError(404, 'Player not found');
    const inv = fresh.inventory ?? {};
    const used = Number(inv.greedyPotUsed) || 0;
    if (used + amount > MAX_DRAWS) throw new GachaError(409, `Greedy Pot limit is ${MAX_DRAWS} draws per player`);

    const tickets = Number(inv.greedyPotTickets) || 0;
    const ticketUse = Math.min(tickets, amount);
    // Pots bought in the shop are "Default_Gacha" items: use those before coin.
    const slot = Array.isArray(inv.items) ? inv.items.indexOf('Default_Gacha') : -1;
    const owned = slot >= 0 ? Number(inv.itemCounts?.[slot]) || 0 : 0;
    const itemUse = Math.min(owned, amount - ticketUse);
    const coinUse = amount - ticketUse - itemUse;
    if ((fresh.coin ?? 0) < coinUse * COST) throw new GachaError(402, `Not enough coin. Need ${coinUse * COST} coin or buy draw packs in the shop`);

    const config = await staticJson.load(POT_FILE);
    const items = config?.data?.items ?? [];
    if (!items.length) throw new GachaError(503, 'Greedy Pot reward pool is empty; configure legendary skins first');

    // Reserve tickets, coin and per-player draw cap atomically to prevent double-spend.
    const filter = {
      _id: fresh._id,
      coin: { $gte: coinUse * COST },
      $or: [
        { 'inventory.greedyPotUsed': { $exists: false } },
        { 'inventory.greedyPotUsed': { $lte: MAX_DRAWS - amount } },
      ],
    };
    if (ticketUse) filter['inventory.greedyPotTickets'] = { $gte: ticketUse };
    const spend = { coin: -(coinUse * COST), 'inventory.greedyPotTickets': -ticketUse, 'inventory.greedyPotUsed': amount };
    if (itemUse) {
      filter[`inventory.items.${slot}`] = 'Default_Gacha';
      filter[`inventory.itemCounts.${slot}`] = { $gte: itemUse };
      spend[`inventory.itemCounts.${slot}`] = -itemUse;
    }
    const reserved = await Player.findOneAndUpdate(filter, { $inc: spend }, { new: true });
    if (!reserved) throw new GachaError(409, 'Balance, tickets or draw limit changed; try again');

    const lootdrops = [];
    try {
      for (let i = 0; i < amount; i++) {
        const item = items[Math.floor(Math.random() * items.length)];
        const duplicate = inventoryService.playerOwnsItem(reserved, item.short_code);
        if (duplicate) {
          const refund = Number(item.duplicate_exchange?.amount) || 500;
          await Player.updateOne({ _id: reserved._id }, { $inc: { coin: refund } });
          lootdrops.push({ ...item, amount: 1, is_dup: true, duplicate_exchange: { enable: true, short_code: 'coin', amount: refund, type: 'currency' } });
        } else {
          await inventoryService.addItemToInventory(await Player.findById(reserved._id), item.short_code, 1);
          lootdrops.push({ ...item, amount: 1, is_dup: false });
        }
      }
    } catch (err) {
      // The spend reservation is rolled back if delivery fails.
      await Player.updateOne({ _id: reserved._id }, { $inc: Object.fromEntries(Object.entries(spend).map(([k, v]) => [k, -v])) });
      throw err;
    }
    const final = await Player.findById(reserved._id).lean();
    return res.json({ status: 'success', data: { loot_box_type_str: 'greedy', loot_box_amount: amount, lootdrops, currentCurrency: { coin: final.coin ?? 0 }, remainingDraws: Math.max(0, MAX_DRAWS - (final.inventory?.greedyPotUsed ?? 0)), remainingTickets: final.inventory?.greedyPotTickets ?? 0 } });
  } catch (error) {
    const status = error.statusCode ?? 500;
    if (status === 500) console.error('[gacha:greedy]', error);
    return res.status(status).json({ status: 'error', message: status === 500 ? 'Failed to open loot box' : error.message });
  }
};
