'use strict';

// SteamID ใน .env บรรทัด GM_STEAM_IDS จะได้โปรไฟล์ GM ตอนเข้าเกม
//   GM_STEAM_IDS=76561198000000001,76561198000000002

const GM_PROFILE = 'Profile_GM';

function gmSteamIds() {
  return String(process.env.GM_STEAM_IDS || '')
    .split(/[,;\s]+/)
    .map((id) => id.replace(/["']/g, ''))
    .filter(Boolean);
}

// ให้และใส่โปรไฟล์ GM เฉพาะครั้งแรก หลังจากนั้นผู้เล่นเปลี่ยนรูปเองได้
async function applyGmProfile(player) {
  if (!gmSteamIds().includes(String(player.steamId))) return player;
  const inventory = player.inventory ?? {};
  const profiles = Array.isArray(inventory.profiles) ? inventory.profiles : [];
  if (profiles.includes(GM_PROFILE)) return player;

  player.inventory = { ...inventory, profiles: [...profiles, GM_PROFILE] };
  player.markModified('inventory');
  player.profile.display = GM_PROFILE;
  player.profile.updatedAt = new Date();
  await player.save();
  console.log(`[gm] ให้โปรไฟล์ GM แก่ ${player.steamId} (จาก .env)`);
  return player;
}

module.exports = { GM_PROFILE, gmSteamIds, applyGmProfile };
