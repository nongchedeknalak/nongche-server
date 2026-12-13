'use strict';

const crypto = require('node:crypto');
const config = require('@config');
const Player = require('@models/player.model');

const b64 = value => Buffer.from(value).toString('base64url');
function sign(unsigned) { return crypto.createHmac('sha256', config.jwt.secret).update(unsigned).digest('base64url'); }

class AuthService {
  generateJWT(steamId) {
    if (!config.jwt.secret) throw new Error('GAME_SESSION_SECRET is not configured');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify({ steamId, type: 'session', iat: now, exp: now + config.jwt.sessionExpiry }))}`;
    return `${unsigned}.${sign(unsigned)}`;
  }

  async verifyToken(token) {
    if (!config.jwt.secret || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const unsigned = `${parts[0]}.${parts[1]}`;
    const actual = Buffer.from(parts[2]);
    const expected = Buffer.from(sign(unsigned));
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    let claims;
    try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
    if (claims.type !== 'session' || !/^\d{17}$/.test(String(claims.steamId || '')) || Number(claims.exp) <= Math.floor(Date.now() / 1000)) return null;
    const player = await Player.findOne({ steamId: claims.steamId });
    return player?.session_token === token ? player : null;
  }

  // Reads the 64-bit SteamID that is written inside the raw ticket bytes.
  // This is NOT proof of anything (a ticket can be forged), so it is only used
  // when ALLOW_UNVERIFIED_TICKETS=true.
  parseSteamTicket(ticketHex) {
    try {
      const buffer = Buffer.from(String(ticketHex), 'hex');
      for (let i = 0; i + 8 <= buffer.length; i++) {
        const id = buffer.readBigUInt64LE(i).toString();
        if (id.length === 17 && id.startsWith('765')) return id;
      }
    } catch { /* fall through */ }
    return null;
  }

  async verifySteamTicket(ticket) {
    if (!/^(?:[a-f0-9]{2}){20,8192}$/i.test(String(ticket || ''))) {
      console.warn('[Steam Auth] rejected: ticket is missing or not a hex string');
      return { success: false, error: 'Invalid Steam session ticket' };
    }

    const fallback = (reason) => {
      if (config.steam.allowUnverifiedTickets) {
        const parsed = this.parseSteamTicket(ticket);
        if (parsed) {
          console.warn(`[Steam Auth] ${reason} -> ALLOW_UNVERIFIED_TICKETS is on, trusting SteamID ${parsed} from the ticket`);
          return { success: true, steamId: parsed };
        }
      }
      console.warn(`[Steam Auth] rejected: ${reason}`);
      return null;
    };

    if (!config.steam.apiKey || !/^\d+$/.test(String(config.steam.appId))) {
      return fallback('STEAM_API_KEY / STEAM_APP_ID is not set') || { success: false, error: 'Steam ticket validation is not configured' };
    }

    try {
      const requested = String(config.steam.apiHost).toLowerCase();
      const host = ['api.steampowered.com', 'partner.steam-api.com'].includes(requested) ? requested : 'api.steampowered.com';
      const url = new URL(`https://${host}/ISteamUserAuth/AuthenticateUserTicket/v1/`);
      url.searchParams.set('key', config.steam.apiKey);
      url.searchParams.set('appid', config.steam.appId);
      url.searchParams.set('ticket', ticket);
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      const text = await response.text();
      if (!response.ok) {
        return fallback(`Steam (${host}) answered HTTP ${response.status}`) || { success: false, error: `Steam returned HTTP ${response.status}` };
      }
      let body;
      try { body = JSON.parse(text); } catch {
        return fallback('Steam sent a reply that is not JSON') || { success: false, error: 'Steam returned an invalid response' };
      }
      const steamId = String(body?.response?.params?.steamid || '');
      if (/^\d{17}$/.test(steamId)) return { success: true, steamId };
      const why = body?.response?.error?.errordesc || 'no steamid in the reply';
      return fallback(`Steam rejected the ticket (${why})`) || { success: false, error: 'Steam rejected the session ticket' };
    } catch (error) {
      console.error('[Steam Auth]', error.message);
      return fallback(`could not reach Steam (${error.message})`) || { success: false, error: 'Could not verify Steam ticket' };
    }
  }

  async getSteamPlayerName(steamId) { return `Player_${String(steamId).slice(-6)}`; }
  // Legacy rows have no status field and were already playing: treat as approved.
  playerStatus(player) { return player?.status || 'approved'; }

  extractToken(req) { return req.headers.authorization?.replace(/^Bearer\s+/i, '') || req.body?.session_token || req.headers['x-access-token']; }
}

module.exports = new AuthService();
