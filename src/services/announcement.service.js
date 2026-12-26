'use strict';

const Player = require('@models/player.model');
const Announcement = require('@models/announcement.model');
const AnnouncementClaim = require('@models/announcement-claim.model');
const AnnouncementRead = require('@models/announcement-read.model');
const Transaction = require('@models/transaction.model');
const inventoryService = require('@services/inventory.service');

const TYPES = ['info', 'warning', 'maintenance', 'event', 'reward'];
const MAX_CURRENCY = 10_000_000;
const MAX_ITEM_AMOUNT = 999;
const MAX_ITEMS = 20;
const SHORTCODE_RE = /^[A-Za-z0-9_\-]{1,100}$/;
const ID_RE = /^[a-f0-9]{24}$/i;
const STEAM_ID_RE = /^7656\d{13}$/;

class AnnouncementError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function toDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new AnnouncementError(400, `${field} is not a valid date`);
  return d;
}

function toInt(value, field, max) {
  const n = value === undefined || value === null || value === '' ? 0 : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new AnnouncementError(400, `${field} must be a whole number 0-${max}`);
  return n;
}

function hasRewards(r) {
  return !!r && ((r.coin ?? 0) > 0 || (r.amethyst ?? 0) > 0 || (r.amulet ?? 0) > 0 || (r.items?.length ?? 0) > 0);
}

class AnnouncementService {
  // Without a steamId only the mails for everyone match. Old documents have no
  // targetSteamId field at all, which null also matches.
  _activeFilter(steamId = '') {
    const now = new Date();
    return {
      active: true,
      targetSteamId: { $in: steamId ? ['', null, String(steamId)] : ['', null] },
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      ],
    };
  }

  normalizeRewards(input = {}) {
    const items = [];
    for (const it of Array.isArray(input.items) ? input.items : []) {
      const shortCode = String(it?.shortCode ?? '').trim();
      if (!SHORTCODE_RE.test(shortCode)) throw new AnnouncementError(400, `Invalid item code: ${shortCode || '(empty)'}`);
      const amount = it.amount === undefined ? 1 : Number(it.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > MAX_ITEM_AMOUNT) {
        throw new AnnouncementError(400, `Item amount for ${shortCode} must be 1-${MAX_ITEM_AMOUNT}`);
      }
      items.push({ shortCode, amount });
    }
    if (items.length > MAX_ITEMS) throw new AnnouncementError(400, `At most ${MAX_ITEMS} reward items`);
    return {
      coin: toInt(input.coin, 'coin', MAX_CURRENCY),
      amethyst: toInt(input.amethyst, 'amethyst', MAX_CURRENCY),
      amulet: toInt(input.amulet, 'amulet', MAX_CURRENCY),
      items,
    };
  }

  async create(input = {}, createdBy = 'admin') {
    const title = String(input.title ?? '').trim();
    const message = String(input.message ?? '').trim();
    if (!title || title.length > 120) throw new AnnouncementError(400, 'title is required (max 120 chars)');
    if (!message || message.length > 4000) throw new AnnouncementError(400, 'message is required (max 4000 chars)');
    const type = input.type ?? 'info';
    if (!TYPES.includes(type)) throw new AnnouncementError(400, `type must be one of ${TYPES.join(', ')}`);
    const startsAt = toDate(input.startsAt, 'startsAt');
    const endsAt = toDate(input.endsAt, 'endsAt');
    if (startsAt && endsAt && endsAt <= startsAt) throw new AnnouncementError(400, 'endsAt must be after startsAt');
    const rewards = this.normalizeRewards(input.rewards);
    const maxClaims = toInt(input.maxClaims, 'maxClaims', 1_000_000_000);
    const targetSteamId = String(input.targetSteamId ?? '').trim();
    if (targetSteamId) {
      if (!STEAM_ID_RE.test(targetSteamId)) throw new AnnouncementError(400, 'SteamID must be 17 digits starting with 7656');
      if (!(await Player.exists({ steamId: targetSteamId }))) throw new AnnouncementError(404, 'No player with this SteamID');
    }
    return Announcement.create({
      targetSteamId,
      title, message, type, active: input.active !== false, startsAt, endsAt, rewards, maxClaims, createdBy: String(createdBy).slice(0, 60),
    });
  }

  async listAll() {
    return Announcement.find({}).sort({ createdAt: -1 }).limit(200).lean();
  }

  async remove(id) {
    if (!ID_RE.test(String(id))) throw new AnnouncementError(400, 'Invalid id');
    const doc = await Announcement.findOneAndDelete({ _id: id });
    if (!doc) throw new AnnouncementError(404, 'Announcement not found');
    return doc;
  }

  _exhausted(a) {
    return (a.maxClaims ?? 0) > 0 && (a.claimedCount ?? 0) >= a.maxClaims;
  }

  format(a, claimed) {
    const rewards = hasRewards(a.rewards)
      ? { coin: a.rewards.coin ?? 0, amethyst: a.rewards.amethyst ?? 0, amulet: a.rewards.amulet ?? 0, items: (a.rewards.items ?? []).map((i) => ({ shortCode: i.shortCode, amount: i.amount })) }
      : null;
    return {
      id: String(a._id),
      title: a.title,
      message: a.message,
      type: a.type,
      startsAt: a.startsAt ?? null,
      endsAt: a.endsAt ?? null,
      createdAt: a.createdAt ?? null,
      rewards,
      claimed: !!claimed,
      claimable: !!rewards && !claimed && !this._exhausted(a),
    };
  }

  /** Active announcements; when a player is given, also whether they already claimed. */
  async listActive(player = null) {
    const docs = await Announcement.find(this._activeFilter()).sort({ createdAt: -1 }).limit(50).lean();
    let claimedSet = new Set();
    if (player && docs.length) {
      const claims = await AnnouncementClaim.find({ playerId: player._id, announcementId: { $in: docs.map((d) => d._id) } }).lean();
      claimedSet = new Set(claims.map((c) => String(c.announcementId)));
    }
    return docs.map((d) => this.format(d, claimedSet.has(String(d._id))));
  }

  /**
   * The same announcements, shaped as in-game mails for /live/mailbox/get.
   * The real client field names are NOT confirmed, so every common alias is
   * included (title/subject, message/content/body, isRead/read, ...).
   */
  async listMail(player) {
    const docs = await Announcement.find(this._activeFilter(player.steamId)).sort({ createdAt: -1 }).limit(50).lean();
    if (!docs.length) return { mails: [], unreadCount: 0 };
    const ids = docs.map((d) => d._id);
    const claims = await AnnouncementClaim.find({ playerId: player._id, announcementId: { $in: ids } }).lean();
    const reads = await AnnouncementRead.find({ playerId: player._id, announcementId: { $in: ids } }).lean();
    const claimed = new Set(claims.map((c) => String(c.announcementId)));
    const read = new Set(reads.map((c) => String(c.announcementId)));
    const deleted = new Set(reads.filter((r) => r.deletedAt).map((r) => String(r.announcementId)));
    let unread = 0;
    const mails = docs.filter((d) => !deleted.has(String(d._id))).map((d) => {
      const f = this.format(d, claimed.has(String(d._id)));
      const isRead = read.has(f.id) || f.claimed;
      if (!isRead) unread += 1;
      const attachments = f.rewards
        ? [
            ...['coin', 'amethyst', 'amulet'].filter((k) => f.rewards[k] > 0).map((k) => ({ type: 'currency', shortCode: k, amount: f.rewards[k] })),
            ...f.rewards.items.map((i) => ({ type: 'item', shortCode: i.shortCode, amount: i.amount })),
          ]
        : [];
      return {
        _id: f.id, id: f.id, mailId: f.id,
        title: f.title, subject: f.title,
        message: f.message, content: f.message, body: f.message,
        sender: 'SERVER', type: f.type,
        isRead, read: isRead,
        hasReward: !!f.rewards, hasAttachment: !!f.rewards,
        isClaimed: f.claimed, claimed: f.claimed, isClaimable: f.claimable,
        rewards: f.rewards, attachments,
        createdAt: f.createdAt, updatedAt: f.createdAt, expiredAt: f.endsAt,
      };
    });
    return { mails, unreadCount: unread };
  }

  /** Hides a mail for this player only. A reward that can still be claimed blocks it. */
  async deleteMail(player, id) {
    if (!ID_RE.test(String(id ?? ''))) throw new AnnouncementError(400, 'mailId is required');
    // no expiry filter here: the player may remove a mail that just expired
    const { targetSteamId } = this._activeFilter(player.steamId);
    const a = await Announcement.findOne({ _id: id, targetSteamId }).lean();
    if (!a) throw new AnnouncementError(404, 'Mail not found');
    const expired = !!a.endsAt && new Date(a.endsAt) <= new Date();
    if (hasRewards(a.rewards) && !expired && !this._exhausted(a)) {
      const claims = await AnnouncementClaim.find({ playerId: player._id, announcementId: { $in: [a._id] } }).lean();
      if (!claims.length) throw new AnnouncementError(409, 'Claim the reward before deleting this mail');
    }
    await AnnouncementRead.updateOne(
      { announcementId: a._id, playerId: player._id },
      { $set: { deletedAt: new Date() } },
      { upsert: true }
    );
    return { mailId: String(a._id), deleted: true };
  }

  async markRead(player, id) {
    if (!ID_RE.test(String(id ?? ''))) throw new AnnouncementError(400, 'mailId is required');
    const a = await Announcement.findOne({ _id: id, ...this._activeFilter(player.steamId) }).lean();
    if (!a) throw new AnnouncementError(404, 'Mail not found or expired');
    try {
      await AnnouncementRead.create({ announcementId: a._id, playerId: player._id });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // already read: fine
    }
    return { mailId: String(a._id), isRead: true };
  }

  async claim(player, id) {
    if (!ID_RE.test(String(id ?? ''))) throw new AnnouncementError(400, 'announcementId is required');
    const a = await Announcement.findOne({ _id: id, ...this._activeFilter(player.steamId) }).lean();
    if (!a) throw new AnnouncementError(404, 'Announcement not found or expired');
    if (!hasRewards(a.rewards)) throw new AnnouncementError(400, 'This announcement has no reward');

    // 1) Reserve the claim. The unique index (announcementId + playerId) makes a
    //    second attempt - even a simultaneous one - fail here.
    try {
      await AnnouncementClaim.create({ announcementId: a._id, playerId: player._id, steamId: player.steamId ?? '' });
    } catch (err) {
      if (err && err.code === 11000) throw new AnnouncementError(409, 'Reward already claimed');
      throw err;
    }

    const undo = { count: false };
    try {
      // 2) Limited stock: take one unit atomically.
      if ((a.maxClaims ?? 0) > 0) {
        const taken = await Announcement.findOneAndUpdate(
          { _id: a._id, $expr: { $lt: ['$claimedCount', '$maxClaims'] } },
          { $inc: { claimedCount: 1 } },
          { new: true }
        );
        if (!taken) throw new AnnouncementError(409, 'Reward is sold out');
        undo.count = true;
      }

      // 3) Items first (each one is its own safe write), then currency.
      const granted = { coin: 0, amethyst: 0, amulet: 0, items: {} };
      for (const it of a.rewards.items ?? []) {
        const doc = await Player.findById(player._id);
        await inventoryService.addItemToInventory(doc, it.shortCode, it.amount);
        granted.items[it.shortCode] = (granted.items[it.shortCode] ?? 0) + it.amount;
      }
      const inc = {};
      for (const f of ['coin', 'amethyst', 'amulet']) {
        if ((a.rewards[f] ?? 0) > 0) { inc[f] = a.rewards[f]; granted[f] = a.rewards[f]; }
      }
      if (Object.keys(inc).length) await Player.updateOne({ _id: player._id }, { $inc: inc });

      await AnnouncementClaim.updateOne({ announcementId: a._id, playerId: player._id }, { $set: { granted } }).catch(() => {});
      await Transaction.create({
        playerId: player._id, steamId: player.steamId, type: 'announcement_claim', ref: String(a._id), detail: granted,
      }).catch((e) => console.error('[announcement] audit log failed:', e.message));

      const final = await Player.findById(player._id);
      return {
        announcementId: String(a._id),
        granted,
        currentCurrency: { coin: final?.coin ?? 0, amethyst: final?.amethyst ?? 0, amulet: final?.amulet ?? 0 },
      };
    } catch (err) {
      // Let the player try again, and give the stock unit back.
      await AnnouncementClaim.deleteOne({ announcementId: a._id, playerId: player._id }).catch(() => {});
      if (undo.count) await Announcement.updateOne({ _id: a._id }, { $inc: { claimedCount: -1 } }).catch(() => {});
      if (err instanceof AnnouncementError) throw err;
      console.error('[announcement] claim failed:', err);
      throw new AnnouncementError(500, 'Failed to deliver reward, please try again');
    }
  }
}

module.exports = new AnnouncementService();
module.exports.AnnouncementError = AnnouncementError;
