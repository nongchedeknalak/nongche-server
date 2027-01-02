'use strict';

// ซ่อมเครื่องราง: คืนความทนทานเต็มให้ทุกชิ้นที่สึกหรือพังแล้ว
// ราคา = จำนวนแต้มความทนทานที่หายไป x repairCoinPerPoint (data/static/player/level.json)
const Player = require('@models/player.model');
const levelUtil = require('@utils/level.util');

class RepairError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** What is worn and what it costs to fix. */
function quote(player) {
  const { relicDurability, repairCoinPerPoint } = levelUtil.rules();
  const worn = Object.entries(player?.relicWear ?? {})
    .map(([code, wear]) => ({ code, points: Math.min(relicDurability, Math.max(0, Number(wear) || 0)) }))
    .filter((r) => r.points > 0);
  const points = worn.reduce((sum, r) => sum + r.points, 0);
  return { worn, points, cost: points * Math.max(0, Number(repairCoinPerPoint) || 0) };
}

/** free = true is for the admin panel. */
async function repairAll(playerId, { free = false } = {}) {
  const player = await Player.findById(playerId);
  if (!player) throw new RepairError(404, 'ไม่พบผู้เล่น');
  const { worn, points, cost } = quote(player);
  if (!points) throw new RepairError(409, 'เครื่องรางยังเต็มอยู่ ไม่ต้องซ่อม');
  const price = free ? 0 : cost;

  // Atomic: only pay and repair if the wear is still what was priced.
  const filter = { _id: player._id };
  for (const r of worn) filter[`relicWear.${r.code}`] = player.relicWear[r.code];
  if (price > 0) filter.coin = { $gte: price };
  const update = { $set: { relicWear: {} } };
  if (price > 0) update.$inc = { coin: -price };

  const saved = await Player.findOneAndUpdate(filter, update, { new: true });
  if (!saved) {
    const fresh = await Player.findById(playerId);
    if (price > 0 && (fresh?.coin ?? 0) < price) throw new RepairError(402, `พดด้วงไม่พอ ต้องใช้ ${price}`);
    throw new RepairError(409, 'ข้อมูลเพิ่งเปลี่ยน ลองใหม่อีกครั้ง');
  }
  console.log(`[repair] ${saved.steamId} relics=${worn.map((r) => r.code).join(',')} cost=${price} coin=${saved.coin}`);
  return { repaired: worn.map((r) => r.code), cost: price, coin: saved.coin ?? 0 };
}

module.exports = { RepairError, quote, repairAll };
