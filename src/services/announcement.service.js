const Announcement = require('@models/announcement.model');

class AnnouncementService {
  // Announcements that should be visible right now, newest first.
  async listActive(now = new Date()) {
    return Announcement.find({
      active: true,
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
  }

  async listAll() {
    return Announcement.find({}).sort({ createdAt: -1 }).limit(200).lean();
  }

  async create(body, createdBy) {
    const message = String(body?.message || '').trim();
    if (!message) throw Object.assign(new Error('Invalid: message is required'), { statusCode: 400 });
    const date = value => {
      if (!value) return null;
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) throw Object.assign(new Error('Invalid: bad date'), { statusCode: 400 });
      return parsed;
    };
    return Announcement.create({
      title: String(body.title || '').slice(0, 120),
      message: message.slice(0, 2000),
      type: ['info', 'warning', 'maintenance', 'event'].includes(body.type) ? body.type : 'info',
      active: body.active !== false,
      startsAt: date(body.startsAt),
      endsAt: date(body.endsAt),
      createdBy,
    });
  }

  async remove(id) {
    if (!/^[0-9a-f]{24}$/i.test(String(id || ''))) throw Object.assign(new Error('Invalid: bad id'), { statusCode: 400 });
    return Announcement.findByIdAndDelete(id);
  }

  // The shape sent to the game.
  format(doc) {
    return {
      id: String(doc._id),
      title: doc.title || '',
      message: doc.message,
      type: doc.type,
      startsAt: doc.startsAt || null,
      endsAt: doc.endsAt || null,
      createdAt: doc.createdAt,
    };
  }
}

module.exports = new AnnouncementService();
