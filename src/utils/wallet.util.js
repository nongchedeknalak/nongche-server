const authService = require('@services/auth.service');

function getWallet(player) {
  return {
    coin: player?.coin || 0,
    amethyst: player?.amethyst || 0,
    amulet: player?.amulet || 0,
  };
}

// Express middleware for pages that do not require a login (shop lists).
// If the request carries a valid session token, the player's real wallet is added to the answer
// as data.currentCurrency (same name the purchase answer uses), so the game can show it.
async function attachWallet(req, res, next) {
  try {
    const token = authService.extractToken(req);
    const player = token ? await authService.verifyToken(token) : null;

    if (player) {
      const send = res.json.bind(res);

      res.json = (body) => {
        if (body && typeof body === 'object' && body.data && typeof body.data === 'object') {
          body.data.currentCurrency = getWallet(player);
        }

        return send(body);
      };
    }
  } catch (error) {
    // no / bad token: answer the list without a wallet
  }

  return next();
}

module.exports = { getWallet, attachWallet };
