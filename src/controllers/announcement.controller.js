const announcementService = require('@services/announcement.service');
const crypto = require('node:crypto');
const config = require('@config');
const { sendError, sendSuccess } = require('@utils/response.util');

const fail = (res, error) => {
  console.error('announcement error:', error.message);
  return sendError(res, error.statusCode || 500, error.statusCode ? error.message : 'Server error');
};

// Public: what the game calls. No login needed, so it also works on the title screen.
// GET|POST /live/announcement/get  ->  { announcements: [...] }
exports.getActive = async (req, res) => {
  try {
    const list = await announcementService.listActive();
    return sendSuccess(res, { announcements: list.map(item => announcementService.format(item)) });
  } catch (error) {
    return fail(res, error);
  }
};

// Admin guard: header "x-admin-key" must equal the ADMIN_KEY environment variable.
exports.requireAdminKey = (req, res, next) => {
  if (!config.adminKey) return sendError(res, 503, 'ADMIN_KEY is not set on the server');
  const given = Buffer.from(String(req.get('x-admin-key') || ''));
  const wanted = Buffer.from(config.adminKey);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return sendError(res, 403, 'Wrong admin key');
  return next();
};

exports.adminList = async (req, res) => {
  try {
    return sendSuccess(res, { announcements: await announcementService.listAll() });
  } catch (error) {
    return fail(res, error);
  }
};

exports.adminCreate = async (req, res) => {
  try {
    const created = await announcementService.create(req.body, 'admin');
    console.log(`[Announcement] created ${created._id}: ${created.title || created.message.slice(0, 40)}`);
    return sendSuccess(res, announcementService.format(created), 201);
  } catch (error) {
    return fail(res, error);
  }
};

exports.adminDelete = async (req, res) => {
  try {
    const removed = await announcementService.remove(req.body?.id || req.params.id);
    if (!removed) return sendError(res, 404, 'Announcement not found');
    return sendSuccess(res, { deleted: String(removed._id) });
  } catch (error) {
    return fail(res, error);
  }
};
