module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: process.env.PORT || process.env.API_PORT || 3000,
  version: process.env.VERSION || 'prod',

  developers: process.env.DEVELOPERS
    ? process.env.DEVELOPERS.split(',').map(id => id.trim()).filter(Boolean)
    : [],

  // Secret for the admin page /admin/announcements (set ADMIN_KEY on Render).
  adminKey: process.env.ADMIN_KEY || '',

  mongo: {
    uri: process.env.MONGO_URI,
    dbName: process.env.MONGO_DB_NAME,
  },

  jwt: {
    secret: process.env.JWT_SECRET || "c6fcbf11479b44007e6129b",
    sessionExpiry: 24 * 60 * 60 * 1000,
  },

  steam: {
    apiKey: process.env.STEAM_API_KEY,
    appId: process.env.STEAM_APP_ID || 2334220,
    // api.steampowered.com (normal key) or partner.steam-api.com (publisher key)
    apiHost: process.env.STEAM_API_HOST || 'api.steampowered.com',
    // true = if Steam's server cannot confirm the ticket, trust the SteamID that is
    // written inside the ticket itself. Lets a private server work without a
    // publisher key, but anyone can then forge a ticket for another SteamID.
    allowUnverifiedTickets: String(process.env.ALLOW_UNVERIFIED_TICKETS || '').toLowerCase() === 'true',
  },

  cors: {
    allowedOrigins: [
      'http://localhost:3000',
      'api.homesweethomegame.com'
    ],
  },

  server: {
    version: '1.0.0',
  },
};
