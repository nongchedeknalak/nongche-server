const { event, getEventStatus } = require('@config/events/spirit-collectible.event');

class SpiritEventService {
  getPublicEvent() {
    const current = getEventStatus();
    return {
      id: current.id,
      name: current.name,
      description: current.description,
      isActive: current.isActive,
      status: current.status,
      startAt: current.startAt,
      endAt: current.endAt,
      requiredCount: current.requiredCount,
      reward: current.reward,
      spirits: current.spirits,
    };
  }

  getPlayerProgress(player) {
    const saved = player.eventProgress?.[event.id] || {};
    const collected = Array.isArray(saved.collectedSpirits) ? saved.collectedSpirits : [];
    return {
      eventId: event.id,
      collectedSpirits: collected,
      collectedCount: collected.length,
      requiredCount: event.requiredCount,
      completed: collected.length >= event.requiredCount,
      rewardClaimed: saved.rewardClaimed === true,
    };
  }

  async collectSpirit(player, spiritId) {
    const current = getEventStatus();
    if (!current.isActive) {
      throw new Error('Spirit event is not active');
    }

    if (typeof spiritId !== 'string' || !event.spirits.some((spirit) => spirit.id === spiritId)) {
      throw new Error('Invalid spirit ID');
    }

    if (!player.eventProgress || typeof player.eventProgress !== 'object') {
      player.eventProgress = {};
    }

    const progress = player.eventProgress[event.id] || {
      collectedSpirits: [],
      rewardClaimed: false,
      completedAt: null,
      rewardClaimedAt: null,
    };

    if (!Array.isArray(progress.collectedSpirits)) progress.collectedSpirits = [];

    if (progress.collectedSpirits.includes(spiritId)) {
      return {
        alreadyCollected: true,
        progress: this.getPlayerProgress(player),
        reward: null,
      };
    }

    progress.collectedSpirits.push(spiritId);
    progress.collectedSpirits = [...new Set(progress.collectedSpirits)];

    let reward = null;
    if (progress.collectedSpirits.length >= event.requiredCount) {
      progress.completedAt = progress.completedAt || new Date();
      if (!progress.rewardClaimed) {
        if (event.reward.type === 'coin') {
          player.coin = (Number(player.coin) || 0) + event.reward.amount;
          reward = { type: 'coin', amount: event.reward.amount };
        }
        progress.rewardClaimed = true;
        progress.rewardClaimedAt = new Date();
      }
    }

    player.eventProgress[event.id] = progress;
    player.markModified('eventProgress');
    await player.save();

    return {
      alreadyCollected: false,
      progress: this.getPlayerProgress(player),
      reward,
    };
  }
}

module.exports = new SpiritEventService();
