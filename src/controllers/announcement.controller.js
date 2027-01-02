'use strict';

const crypto = require('node:crypto');
const config = require('@config');
const service = require('@services/announcement.service');

function fail(res, err, tag) {
  const code = err.statusCode ?? 500;
  if (code === 500) console.error(`[${tag}]`, err);
  return res.status(code).json({ status: 0, data: null, error: err.statusCode ? err.message : 'Internal error' });
}

// ---- game side -------------------------------------------------------------
exports.getActive = async (req, res) => {
  try {
    const announcements = await service.listActive(req.player ?? null);
    return res.json({ status: 1, data: { announcements }, error: null });
  } catch (err) {
    return fail(res, err, 'announcement/get');
  }
};

exports.claim = async (req, res) => {
  try {
    const body = req.body ?? {};
    const data = await service.claim(req.player, body.announcementId ?? body.id ?? body._id);
    return res.json({ status: 1, data, error: null });
  } catch (err) {
    return fail(res, err, 'announcement/claim');
  }
};

// Mailbox actions (mail id == announcement id). Names the game really uses are
// not confirmed, so the routes accept several aliases and log unknown ones.
// Every mailbox action answers with the fresh list, because the game rebuilds
// the screen from data.player.mailbox.
async function withMailbox(player, extra = {}) {
  const { mails, unreadCount } = await service.listMail(player);
  return { ...extra, unreadCount, mails, player: { mailbox: mails } };
}

// The request field names are not confirmed yet, so the body is logged.
const mailIdOf = (req) => {
  const b = req.body ?? {};
  console.log(`[mailbox-probe] ${req.method} ${req.originalUrl} body: ${JSON.stringify(b, (k, v) => (/token|ticket/i.test(k) ? undefined : v)).slice(0, 300)}`);
  return b.mailId ?? b.MailID ?? b.mailID ?? b.id ?? b._id ?? b.announcementId;
};

exports.mailRead = async (req, res) => {
  try {
    const data = await service.markRead(req.player, mailIdOf(req));
    return res.json({ status: 1, data: await withMailbox(req.player, data), error: null });
  } catch (err) {
    return fail(res, err, 'mailbox/read');
  }
};

exports.mailClaim = async (req, res) => {
  try {
    const data = await service.claim(req.player, mailIdOf(req));
    return res.json({ status: 1, data: await withMailbox(req.player, data), error: null });
  } catch (err) {
    return fail(res, err, 'mailbox/claim');
  }
};

exports.mailClaimAll = async (req, res) => {
  try {
    const { mails } = await service.listMail(req.player);
    const results = [];
    for (const m of mails.filter((x) => x.isClaimable)) {
      try { results.push({ mailId: m.id, ...(await service.claim(req.player, m.id)) }); }
      catch (e) { results.push({ mailId: m.id, error: e.message }); }
    }
    return res.json({ status: 1, data: await withMailbox(req.player, { results }), error: null });
  } catch (err) {
    return fail(res, err, 'mailbox/claimall');
  }
};

exports.mailProbe = (req, _res, next) => {
  console.log(`[mailbox-probe] ${req.method} ${req.originalUrl} body: ${JSON.stringify(req.body ?? {}).slice(0, 300)}`);
  next();
};

// ---- admin side (header x-admin-key) --------------------------------------
exports.requireAdminKey = (req, res, next) => {
  const expected = config.adminKey;
  if (!expected) return res.status(503).json({ status: 0, data: null, error: 'ADMIN_KEY is not set on the server' });
  const given = String(req.get('x-admin-key') ?? '');
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ status: 0, data: null, error: 'Wrong admin key' });
  return next();
};

exports.adminList = async (_req, res) => {
  try {
    return res.json({ status: 1, data: { announcements: await service.listAll() }, error: null });
  } catch (err) {
    return fail(res, err, 'admin/announcements/list');
  }
};

exports.adminCreate = async (req, res) => {
  try {
    const doc = await service.create(req.body ?? {}, 'admin');
    return res.json({ status: 1, data: { announcement: doc }, error: null });
  } catch (err) {
    return fail(res, err, 'admin/announcements/create');
  }
};

exports.adminDelete = async (req, res) => {
  try {
    await service.remove(req.body?.id);
    return res.json({ status: 1, data: { deleted: true }, error: null });
  } catch (err) {
    return fail(res, err, 'admin/announcements/delete');
  }
};
