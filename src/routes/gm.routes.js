'use strict';

// ให้/ถอด โปรไฟล์ GM ด้วย SteamID (ต้องใช้ ADMIN_KEY)
//   POST /admin/gm/grant   { "steamId": "7656..." }
//   POST /admin/gm/revoke  { "steamId": "7656..." }
//   header: x-admin-key: <ADMIN_KEY>

const router = require('express').Router();
const Player = require('@models/player.model');
const { requireAdminKey } = require('@controllers/announcement.controller');

const GM_PROFILE = 'Profile_GM';
const STEAM_ID_RE = /^7656\d{13}$/;

const fail = (res, code, error) => res.status(code).json({ status: 0, data: null, error });

const handle = (fn) => async (req, res) => {
  try {
    const steamId = String(req.body?.steamId ?? '').trim();
    if (!STEAM_ID_RE.test(steamId)) return fail(res, 400, 'SteamID ต้องเป็นตัวเลข 17 หลัก ขึ้นต้นด้วย 7656');
    const data = await fn(steamId);
    if (!data) return fail(res, 404, 'ไม่พบผู้เล่นนี้ ให้เข้าเกมอย่างน้อย 1 ครั้งก่อน');
    return res.json({ status: 1, data, error: null });
  } catch (err) {
    console.error('[gm]', err);
    return fail(res, 500, 'Internal error');
  }
};

router.post('/admin/gm/grant', requireAdminKey, handle(async (steamId) => {
  const player = await Player.findOneAndUpdate(
    { steamId },
    {
      $addToSet: { 'inventory.profiles': GM_PROFILE },
      $set: { 'profile.display': GM_PROFILE, 'profile.updatedAt': new Date() },
    },
    { returnDocument: 'after' }
  ).lean();
  if (!player) return null;
  console.log(`[gm] ให้โปรไฟล์ GM แก่ ${steamId}`);
  return { steamId, displayName: player.profile?.displayName ?? '', profile: GM_PROFILE };
}));

router.post('/admin/gm/revoke', requireAdminKey, handle(async (steamId) => {
  const player = await Player.findOneAndUpdate(
    { steamId },
    { $pull: { 'inventory.profiles': GM_PROFILE } },
    { returnDocument: 'after' }
  ).lean();
  if (!player) return null;
  // เปลี่ยนรูปกลับเฉพาะคนที่ใส่โปรไฟล์ GM อยู่
  await Player.updateOne(
    { steamId, 'profile.display': GM_PROFILE },
    { $set: { 'profile.display': 'Profile_Default', 'profile.updatedAt': new Date() } }
  );
  console.log(`[gm] ถอดโปรไฟล์ GM จาก ${steamId}`);
  return { steamId, displayName: player.profile?.displayName ?? '' };
}));

module.exports = router;
