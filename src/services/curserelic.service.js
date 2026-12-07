const Player = require('@models/player.model');
const staticJson = require('@utils/static-json.util');

const MAX_LEVEL = 10;

class CurseRelicService {
  // The player's own relics. First time: a copy of the default list (data/static/player/curserelic.json).
  async getRelics(player) {
    if (Array.isArray(player.curseRelic) && player.curseRelic.length > 0) {
      return player.curseRelic;
    }

    const defaults = (await staticJson.load('static/player/curserelic.json')).data.curseRelic;
    const copy = JSON.parse(JSON.stringify(defaults));
    await Player.updateOne({ steamId: player.steamId }, { $set: { curseRelic: copy } });
    return copy;
  }

  // Merge what the game sends (by ShortCode) into the saved list. Accepts an array, { curseRelic: [...] },
  // { relics: [...] } or one relic object. Unknown relics are ignored, numbers are kept in range.
  async saveRelics(player, body) {
    const sent = this.extract(body);
    const relics = JSON.parse(JSON.stringify(await this.getRelics(player)));
    let changed = 0;

    for (const entry of sent) {
      const code = entry.ShortCode || entry.shortCode;
      const relic = relics.find((item) => item.ShortCode === code);

      if (!relic) {
        continue;
      }

      const level = entry.Level ?? entry.level;
      const maxDurability = entry.MaxDurability ?? entry.maxDurability;
      const current = entry.CurrentDurability ?? entry.currentDurability;

      if (Number.isFinite(level)) relic.Level = Math.min(MAX_LEVEL, Math.max(0, Math.floor(level)));
      if (Number.isFinite(maxDurability)) relic.MaxDurability = Math.max(0, Math.floor(maxDurability));
      if (Number.isFinite(current)) relic.CurrentDurability = Math.max(0, Math.floor(current));
      relic.CurrentDurability = Math.min(relic.CurrentDurability, relic.MaxDurability);
      changed += 1;
    }

    if (changed > 0) {
      await Player.updateOne({ steamId: player.steamId }, { $set: { curseRelic: relics } });
    }

    return { relics, changed };
  }

  extract(body) {
    if (Array.isArray(body)) return body;
    if (Array.isArray(body?.curseRelic)) return body.curseRelic;
    if (Array.isArray(body?.relics)) return body.relics;
    if (Array.isArray(body?.CurseRelic)) return body.CurseRelic;
    if (body && (body.ShortCode || body.shortCode)) return [body];
    return [];
  }
}

module.exports = new CurseRelicService();
