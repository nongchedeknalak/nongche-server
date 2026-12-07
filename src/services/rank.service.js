const fs = require('fs');
const path = require('path');
const Player = require('@models/player.model');

const SETTINGS = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../data/static/rank/ranks.json'), 'utf8')
);
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };

class RankService {
  get settings() {
    return SETTINGS;
  }

  isValidMode(mode) {
    return SETTINGS.modes.includes(mode);
  }

  // points -> { current_rank_point, current_rank_name, current_rank_tier }
  describe(points) {
    const safe = Math.max(0, Math.floor(Number(points) || 0));
    const steps = Math.floor(safe / SETTINGS.pointsPerDivision);
    const top = SETTINGS.ranks.length * SETTINGS.divisionsPerRank;

    if (steps >= top) {
      return {
        current_rank_point: safe,
        current_rank_name: SETTINGS.topRank.name,
        current_rank_tier: SETTINGS.topRank.tier,
      };
    }

    const rankIndex = Math.floor(steps / SETTINGS.divisionsPerRank);
    const tier = SETTINGS.divisionsPerRank - (steps % SETTINGS.divisionsPerRank); // 5 = V ... 1 = I

    return {
      current_rank_point: safe,
      current_rank_name: `${SETTINGS.ranks[rankIndex]} ${ROMAN[tier] || tier}`,
      current_rank_tier: tier,
    };
  }

  pointsOf(player, mode) {
    return Number(player?.rankData?.[mode]?.current_rank_point) || 0;
  }

  // Position on the leaderboard (1 = best). '-' when not in the top N or without points.
  async leaderboardNumber(player, mode) {
    const points = this.pointsOf(player, mode);

    if (points <= 0) {
      return '-';
    }

    const better = await Player.countDocuments({
      [`rankData.${mode}.current_rank_point`]: { $gt: points },
    });
    const position = better + 1;

    return position <= SETTINGS.leaderboardSize ? position : '-';
  }

  // Full rankData object for the game (all modes, with leaderboard number)
  async buildRankData(player) {
    const rankData = {};

    for (const mode of SETTINGS.modes) {
      rankData[mode] = {
        ...this.describe(this.pointsOf(player, mode)),
        leaderboard_number: await this.leaderboardNumber(player, mode),
      };
    }

    return rankData;
  }

  async setPoints(steamId, mode, points) {
    if (!this.isValidMode(mode)) {
      throw new Error(`Invalid mode (use: ${SETTINGS.modes.join(', ')})`);
    }

    const described = this.describe(points);
    await Player.updateOne(
      { steamId },
      { $set: { [`rankData.${mode}`]: { ...described, leaderboard_number: '-' } } }
    );

    return described;
  }

  // The server decides how many points a result is worth. The game only says win / lose / draw.
  async reportResult(player, mode, result) {
    if (!this.isValidMode(mode)) {
      throw new Error(`Invalid mode (use: ${SETTINGS.modes.join(', ')})`);
    }

    if (!(result in SETTINGS.pointsForResult)) {
      throw new Error(`Invalid result (use: ${Object.keys(SETTINGS.pointsForResult).join(', ')})`);
    }

    const last = player.rankData?.[mode]?.lastReportAt;

    if (last && Date.now() - new Date(last).getTime() < SETTINGS.minSecondsBetweenReports * 1000) {
      throw new Error('Invalid request: results are reported too fast');
    }

    const before = this.pointsOf(player, mode);
    const after = Math.max(0, before + SETTINGS.pointsForResult[result]);
    const described = this.describe(after);

    await Player.updateOne(
      { steamId: player.steamId },
      {
        $set: {
          [`rankData.${mode}`]: { ...described, leaderboard_number: '-', lastReportAt: new Date() },
        },
      }
    );

    return { mode, result, before, after, delta: after - before, ...described };
  }

  async leaderboard(mode, limit = 20) {
    if (!this.isValidMode(mode)) {
      throw new Error(`Invalid mode (use: ${SETTINGS.modes.join(', ')})`);
    }

    const field = `rankData.${mode}.current_rank_point`;
    const rows = await Player.find({ [field]: { $gt: 0 } })
      .sort({ [field]: -1 })
      .limit(Math.min(Math.max(1, Number(limit) || 20), SETTINGS.leaderboardSize))
      .select(`steamId profile.displayName rankData.${mode}`);

    return rows.map((row, index) => ({
      position: index + 1,
      steamId: row.steamId,
      displayName: row.profile?.displayName || '',
      ...this.describe(this.pointsOf(row, mode)),
    }));
  }
}

module.exports = new RankService();
