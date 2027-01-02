'use strict';

const RedeemCode = require('@models/redeem-code.model');
const Player = require('@models/player.model');
const inventoryService = require('@services/inventory.service');
const staticJson = require('@utils/static-json.util');

const CODE_RE = /^[A-Z0-9_-]{4,32}$/;
const MAX_CURRENCY = 10_000_000;
const MAX_AMOUNT = 999;

class RedeemError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const normalize = (code) => String(code ?? '').trim().toUpperCase();

/** Item codes this server knows, so a typo cannot be saved as a reward. */
async function knownItems() {
  const known = new Set(['Greedy_Pot_Ticket', 'Default_Gacha']);
  const store = await staticJson.load('static/store/P_List.json');
  for (const p of Object.values(store?.data?.productListing ?? {})) {
    for (const item of p.itemsInBundle ?? []) known.add(item.shortCode);
  }
  const template = await staticJson.load('static/player/PlayerTemplate.json');
  for (const list of Object.values(template?.inventory ?? {})) {
    if (Array.isArray(list)) for (const v of list) if (typeof v === 'string') known.add(v);
  }
  return known;
}

const whole = (value, name, max) => {
  const n = Number(value ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new RedeemError(400, `${name} ต้องเป็นจำนวนเต็ม 0 - ${max}`);
  return n;
};

async function create(input = {}) {
  const code = normalize(input.code);
  if (!CODE_RE.test(code)) throw new RedeemError(400, 'โค้ดต้องเป็น A-Z 0-9 _ - ยาว 4-32 ตัว');

  if (code === 'REPAIR') throw new RedeemError(400, 'REPAIR เป็นโค้ดของระบบซ่อม ใช้ชื่ออื่น');

  const rewards = {};
  for (const f of ['coin', 'amethyst', 'amulet']) rewards[f] = whole(input[f], f, MAX_CURRENCY);

  const known = await knownItems();
  rewards.items = (input.items ?? []).map((i) => {
    const shortCode = String(i.shortCode ?? '').trim();
    if (!known.has(shortCode)) throw new RedeemError(400, `ไม่รู้จักไอเทม: ${shortCode}`);
    const amount = whole(i.amount ?? 1, 'จำนวนไอเทม', MAX_AMOUNT);
    if (amount < 1) throw new RedeemError(400, 'จำนวนไอเทมต้องอย่างน้อย 1');
    return { shortCode, amount };
  });
  if (!rewards.coin && !rewards.amethyst && !rewards.amulet && !rewards.items.length) {
    throw new RedeemError(400, 'ต้องมีของรางวัลอย่างน้อย 1 อย่าง');
  }

  const days = whole(input.days, 'วันหมดอายุ', 3650);
  try {
    return await RedeemCode.create({
      code,
      rewards,
      maxUses: whole(input.maxUses, 'จำนวนครั้ง', 1_000_000),
      expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null,
    });
  } catch (err) {
    if (err?.code === 11000) throw new RedeemError(409, 'มีโค้ดนี้แล้ว');
    throw err;
  }
}

async function redeem(player, rawCode) {
  const code = normalize(rawCode);
  const steamId = String(player.steamId);
  const found = CODE_RE.test(code) ? await RedeemCode.findOne({ code }).lean() : null;
  if (!found) throw new RedeemError(404, 'ไม่พบโค้ดนี้');
  if (found.usedBy.includes(steamId)) throw new RedeemError(409, 'คุณใช้โค้ดนี้ไปแล้ว');
  if (found.expiresAt && found.expiresAt < new Date()) throw new RedeemError(410, 'โค้ดหมดอายุแล้ว');

  // Atomic: one use per player and never more than maxUses, even with double clicks.
  const taken = await RedeemCode.findOneAndUpdate(
    {
      code,
      usedBy: { $ne: steamId },
      $or: [{ maxUses: 0 }, { $expr: { $lt: [{ $size: '$usedBy' }, '$maxUses'] } }],
    },
    { $push: { usedBy: steamId } },
    { new: true }
  );
  if (!taken) throw new RedeemError(409, 'โค้ดนี้ถูกใช้ครบจำนวนแล้ว');

  const { rewards } = found;
  try {
    for (const item of rewards.items ?? []) {
      const doc = await Player.findById(player._id);
      await inventoryService.addItemToInventory(doc, item.shortCode, item.amount);
    }
    const inc = {};
    for (const f of ['coin', 'amethyst', 'amulet']) if (rewards[f] > 0) inc[f] = rewards[f];
    if (Object.keys(inc).length) await Player.updateOne({ _id: player._id }, { $inc: inc });
  } catch (err) {
    await RedeemCode.updateOne({ code }, { $pull: { usedBy: steamId } }).catch(() => {});
    console.error('[redeem] grant failed:', err);
    throw new RedeemError(500, 'ให้ของไม่สำเร็จ ลองใหม่อีกครั้ง');
  }

  console.log(`[redeem] ${steamId} used ${code}`);
  return { code, granted: rewards };
}

const list = () => RedeemCode.find().sort({ createdAt: -1 }).lean();
const remove = (code) => RedeemCode.deleteOne({ code: normalize(code) });

module.exports = { RedeemError, create, redeem, list, remove };
