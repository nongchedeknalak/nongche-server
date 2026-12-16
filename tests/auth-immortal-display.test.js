'use strict';

process.env.MONGO_URI     ||= 'mongodb://127.0.0.1:27017';
process.env.MONGO_DB_NAME ||= 'hsho_test';
process.env.JWT_SECRET    ||= 'test-secret-long-enough-123';

const path = require('node:path');
require('module-alias').addAliases({
  '@src': path.join(__dirname, '../src'),
  '@config': path.join(__dirname, '../src/config'),
  '@routes': path.join(__dirname, '../src/routes'),
  '@controllers': path.join(__dirname, '../src/controllers'),
  '@services': path.join(__dirname, '../src/services'),
  '@models': path.join(__dirname, '../src/models'),
  '@utils': path.join(__dirname, '../src/utils'),
  '@middleware': path.join(__dirname, '../src/middleware'),
  '@data': path.join(__dirname, '../data'),
});

const assert = require('node:assert/strict');

(async () => {
  const playerData = require('@services/player-data.service');

  const player = {
    steamId: '76561198000000000',
    profile: { display: 'Profile_Default', displayName: 'Puppha' },
    inventory: { cosmeticconsume: ['Item_Rattan_Amethyst', 'HolyRice_00001'] },
    immortalData: [
      {
        skin_shortcode: 'Item_Rattan_Amethyst',
        isActive: true,
        activity: [
          { skin_activity: 'Immortal_RattanStun', goal: 900, skin_quest_status: 900 },
        ],
      },
    ],
    markModified() {},
    save: async () => {},
  };

  const res = await playerData.prepareAuthResponse(player, 'Puppha', 'token-1');
  const p = res.data.player;

  // The game reads these on the customization screen ("จำนวนครั้งที่ใช้").
  const skin = p.immortalData.find((s) => s.skin_shortcode === 'Item_Rattan_Amethyst');
  assert.ok(skin, '/authen must include immortalData');
  assert.equal(skin.activity[0].skin_quest_status, 900);
  assert.equal(p.inventory.inventory['Item_Rattan_Amethyst'], 900,
    'legacy inventory count mirrors the hit counter so the UI shows 900');

  // Counters that were never used must not be replaced by 0.
  assert.equal(p.inventory.inventory['HolyRice_00001'], 1);

  console.log('auth immortal-display test passed');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
