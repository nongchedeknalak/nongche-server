module.exports = {
  env: process.env.NODE_ENV || 'development',
  // Render (and most hosts) give the port in PORT
  port: process.env.PORT || process.env.API_PORT || 3000,
  version: process.env.VERSION || 'prod',

  developers: process.env.DEVELOPERS
    ? process.env.DEVELOPERS.split(',').map(id => id.trim())
    : [],

  mongo: {
    uri: process.env.MONGO_URI,
    dbName: process.env.MONGO_DB_NAME,
  },

  player: {
    // Wallet of a NEW account. amethyst / amulet are the two special currencies shown in the game.
    starterCurrency: {
      coin: Number(process.env.STARTER_COIN ?? 250000),
      amethyst: Number(process.env.STARTER_AMETHYST ?? 5000),
      amulet: Number(process.env.STARTER_AMULET ?? 500),
    },
    // true = once per account, ADD the starter wallet to accounts that already exist
    grantStarterToExisting: process.env.GRANT_STARTER_TO_EXISTING === 'true',
    // Developer (GM) accounts are raised to at least this much at every login. 0 = off.
    devMinCurrency: {
      coin: Number(process.env.DEV_MIN_COIN ?? 0),
      amethyst: Number(process.env.DEV_MIN_AMETHYST ?? 0),
      amulet: Number(process.env.DEV_MIN_AMULET ?? 0),
    },
  },

  jwt: {
    secret: process.env.JWT_SECRET || "c6fcbf11479b44007e6129b",
    sessionExpiry: 24 * 60 * 60 * 1000,
  },

  steam: {
    apiKey: process.env.STEAM_API_KEY,
    appId: process.env.STEAM_APP_ID || 2334220,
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
