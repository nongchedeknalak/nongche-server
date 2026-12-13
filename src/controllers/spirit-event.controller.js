const spiritEventService = require('@services/spirit-event.service');
const { sendError, sendSuccess } = require('@utils/response.util');

exports.getStatus = async (req, res) => {
  try {
    return sendSuccess(res, {
      event: spiritEventService.getPublicEvent(),
      progress: spiritEventService.getPlayerProgress(req.player),
    });
  } catch (error) {
    console.error('Spirit event status error:', error);
    return sendError(res, 500, 'Could not load spirit event');
  }
};

exports.collect = async (req, res) => {
  try {
    const { spiritId } = req.body || {};
    if (!spiritId) return sendError(res, 400, 'spiritId is required');

    const result = await spiritEventService.collectSpirit(req.player, spiritId);
    return sendSuccess(res, result);
  } catch (error) {
    const clientError = [
      'Spirit event is not active',
      'Invalid spirit ID',
    ].includes(error.message);
    return sendError(res, clientError ? 400 : 500, error.message || 'Could not collect spirit');
  }
};
