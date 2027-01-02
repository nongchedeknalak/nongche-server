'use strict';

// Greedy Pot: can only be opened with pots the player owns ("Default_Gacha"),
// and the pool holds Pod Duang only (data/static/pots/greedy.json).
const staticJson = require('@utils/static-json.util');
const Player = require('@models/player.model');

const POT_FILE = 'static/pots/greedy.json';
const MAX_PER_REQUEST = 30;

class GachaError extends Error { constructor(statusCode, message) { super(message); this.statusCode = statusCode; } }

/** Picks one item; the chance of each is its "weight". */
function pickItem(items) {
  let rand = Math.random() * items.reduce((sum, i) => sum + (i.weight ?? 1), 0);
  for (const item of items) {
    rand -= item.weight ?? 1;
    if (rand < 0) return item;
  }
  return items[items.length - 1];
}

exports.OpenLootBox = async (req, res) => {
  try {
    const player = req.player;
    if (!player) throw new GachaError(401, 'Login required');
    const body = req.body ?? {};
    const code = String(body.loot_box_short_code ?? body.lootBoxShortCode ?? body.short_code ?? body.shortCode ?? '');
    console.log(`[gacha] open code="${code}" body=${JSON.stringify(body).slice(0, 200)}`);
    if (!/greedy|default_gacha/i.test(code)) throw new GachaError(400, 'Invalid loot box type');
    const amount = Number(body.amount ?? body.quantity ?? 1);
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PER_REQUEST) throw new GachaError(400, `amount must be between 1 and ${MAX_PER_REQUEST}`);

    const fresh = await Player.findById(player._id);
    if (!fresh) throw new GachaError(404, 'Player not found');
    const inv = fresh.inventory ?? {};
    const tickets = Number(inv.greedyPotTickets) || 0;
    const slot = Array.isArray(inv.items) ? inv.items.indexOf('Default_Gacha') : -1;
    const owned = slot >= 0 ? Number(inv.itemCounts?.[slot]) || 0 : 0;
    const ticketUse = Math.min(tickets, amount);
    const itemUse = amount - ticketUse;
    if (owned < itemUse) throw new GachaError(402, `Not enough Greedy Pot. You have ${owned + tickets}`);

    const config = await staticJson.load(POT_FILE);
    const items = config?.data?.items ?? config?.items ?? [];
    if (!items.length) throw new GachaError(503, 'Greedy Pot reward pool is empty');

    // Take the pots in one atomic step, so two requests cannot spend the same pot.
    const filter = { _id: fresh._id };
    const spend = { 'inventory.greedyPotUsed': amount };
    if (ticketUse) {
      filter['inventory.greedyPotTickets'] = { $gte: ticketUse };
      spend['inventory.greedyPotTickets'] = -ticketUse;
    }
    if (itemUse) {
      filter[`inventory.items.${slot}`] = 'Default_Gacha';
      filter[`inventory.itemCounts.${slot}`] = { $gte: itemUse };
      spend[`inventory.itemCounts.${slot}`] = -itemUse;
    }
    let final = await Player.findOneAndUpdate(filter, { $inc: spend }, { new: true });
    if (!final) throw new GachaError(409, 'Pot count changed; try again');

    // Guarantee: every Nth pot a player ever opens gives the guaranteed reward.
    const guarantee = config?.data?.guarantee ?? config?.guarantee ?? {};
    const best = items.find((i) => i.short_code === guarantee.short_code);
    const every = Number(guarantee.every) || 0;
    const openedBefore = (Number(final.inventory?.greedyPotUsed) || 0) - amount;
    const drawn = Array.from({ length: amount }, (_, i) =>
      (best && every > 0 && (openedBefore + i + 1) % every === 0 ? best : pickItem(items)));
    const coin = drawn.reduce((sum, item) => sum + (Number(item.coin) || 0), 0);
    final = await Player.findOneAndUpdate({ _id: fresh._id }, { $inc: { coin } }, { new: true }); // Pod Duang turns into coin

    const lootdrops = drawn.map(({ short_code, name, type, rarity }) => ({ short_code, name, type, rarity, amount: 1, is_dup: false }));
    const left = (slot >= 0 ? Number(final.inventory?.itemCounts?.[slot]) || 0 : 0) + (Number(final.inventory?.greedyPotTickets) || 0);
    const untilGuarantee = every > 0 ? every - ((openedBefore + amount) % every) : null;
    console.log(`[gacha] ${final.steamId} opened ${amount}, coin +${coin}, pots left ${left}, guarantee in ${untilGuarantee}`);
    return res.json({ status: 'success', data: { loot_box_type_str: code, loot_box_amount: amount, lootdrops, currentCurrency: { coin: final.coin ?? 0, amethyst: final.amethyst ?? 0, amulet: final.amulet ?? 0 }, remainingPots: left, inventory: { Default_Gacha: left }, untilGuarantee } });
  } catch (error) {
    const status = error.statusCode ?? 500;
    if (status === 500) console.error('[gacha:greedy]', error);
    else console.log(`[gacha] refused: ${error.message}`);
    return res.status(status).json({ status: 'error', message: status === 500 ? 'Failed to open loot box' : error.message });
  }
};
