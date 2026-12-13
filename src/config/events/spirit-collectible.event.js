/**
 * Built-in collectible spirit event.
 * The event is enabled automatically when the server starts.
 * Set SPIRIT_EVENT_START_AT / SPIRIT_EVENT_END_AT to ISO timestamps if you
 * want a scheduled window. Leave them empty to keep the event active.
 */
const parseDate = (value) => (value ? new Date(value) : null);

const event = {
  id: 'spirit_collect_2026',
  name: 'Spirit Collection Event',
  description: 'Collect the hidden spirits in the map and receive a reward.',
  enabled: true,
  startAt: parseDate(process.env.SPIRIT_EVENT_START_AT),
  endAt: parseDate(process.env.SPIRIT_EVENT_END_AT),
  requiredCount: 5,
  reward: {
    type: 'coin',
    amount: 5000,
  },
  // Stable IDs for the Client/Mod to bind to actual in-map spawn transforms.
  spirits: [
    { id: 'spirit_01', name: 'Hidden Spirit 1' },
    { id: 'spirit_02', name: 'Hidden Spirit 2' },
    { id: 'spirit_03', name: 'Hidden Spirit 3' },
    { id: 'spirit_04', name: 'Hidden Spirit 4' },
    { id: 'spirit_05', name: 'Hidden Spirit 5' },
  ],
};

function getEventStatus(now = new Date()) {
  const beforeStart = event.startAt && now < event.startAt;
  const afterEnd = event.endAt && now > event.endAt;
  return {
    ...event,
    isActive: Boolean(event.enabled && !beforeStart && !afterEnd),
    status: !event.enabled ? 'disabled' : beforeStart ? 'scheduled' : afterEnd ? 'ended' : 'active',
  };
}

module.exports = { event, getEventStatus };
