'use strict';

const REQUIRED = ['MONGO_URI', 'MONGO_DB_NAME', 'JWT_SECRET'];
const missing = REQUIRED.filter((key) => !process.env[key]);
if (missing.length > 0) {
  throw new Error(`[Config] Missing required environment variables: ${missing.join(', ')}`);
}

const WEAK_SECRETS = ['very-good-key', 'secret', 'changeme', 'c6fcbf11479b44007e6129b'];
if (WEAK_SECRETS.includes(process.env.JWT_SECRET)) {
}

module.exports = {
  env: process.env.NODE_ENV || 'development',

  port: parseInt(process.env.PORT || process.env.API_PORT || '3000', 10),

  version: process.env.VERSION || 'prod',

  developers: process.env.DEVELOPERS
    ? process.env.DEVELOPERS.split(',').map((id) => id.trim()).filter(Boolean)
    : [],

  // Admin pages (announcements) are locked behind this key; unset = disabled.
  adminKey: process.env.ADMIN_KEY || '',

  // Selling items back to the shop.
  sell: {
    enabled: process.env.SELL_ENABLED !== 'false',
    // sell price = shop price x rate. Clamped to 0..0.9 so selling is never
    // worth more than buying (no infinite-money loop). 0 turns selling off.
    rate: Math.min(0.9, Math.max(0, Number.isFinite(parseFloat(process.env.SELL_RATE)) ? parseFloat(process.env.SELL_RATE) : 0.3)),
    // categories that cannot be sold
    blockedCategories: (process.env.SELL_BLOCKED_CATEGORIES || 'characters,bundles').split(',').map((s) => s.trim()).filter(Boolean),
  },

  mongo: {
    uri:    process.env.MONGO_URI,
    dbName: process.env.MONGO_DB_NAME,
  },

  jwt: {

    secret:        process.env.JWT_SECRET,
    sessionExpiry: '24h',
  },

  steam: {
    apiKey: process.env.STEAM_API_KEY || null,
    appId:  parseInt(process.env.STEAM_APP_ID || '2334220', 10),
  },

  cors: {
    allowedOrigins: [
      'http://localhost:3000',
      'https://api.homesweethomegame.com',
    ],
  },

  server: {
    version: '1.0.0',
  },
};
