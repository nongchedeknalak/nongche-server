'use strict';

const { randomUUID } = require('crypto');
const Match = require('@models/match.model');

const ROOM_SIZE = 5;

function publicMatch(match) {
  return {
    room_id: match.roomId,
    status: match.status,
    max_players: ROOM_SIZE,
    player_count: match.players.length,
    players: match.players.map((p) => ({ steam_id: p.steamId, role: p.role })),
    my_role: match.players.find((p) => p.steamId === match.__mySteamId)?.role ?? null,
  };
}

exports.findRoom = async (req, res) => {
  try {
    const steamId = String(req.player.steamId);
    const existing = await Match.findOne({ 'players.steamId': steamId, status: { $in: ['forming', 'ready'] } });
    if (existing) {
      existing.__mySteamId = steamId;
      return res.json({ status: 'success', data: publicMatch(existing) });
    }

    // Try to join an existing room with a single atomic update.
    let match = await Match.findOneAndUpdate(
      { status: 'forming', 'players.steamId': { $ne: steamId }, $expr: { $lt: [{ $size: '$players' }, ROOM_SIZE] } },
      { $push: { players: { steamId, role: 'survivor' } } },
      { new: true, sort: { createdAt: 1 } }
    );

    if (!match) {
      match = await Match.create({ roomId: randomUUID(), players: [{ steamId, role: 'hunter' }], status: 'forming' });
    }
    if (match.players.length >= ROOM_SIZE) {
      match.status = 'ready';
      await match.save();
    }
    match.__mySteamId = steamId;
    return res.json({ status: 'success', data: publicMatch(match) });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Could not find a room' });
  }
};

exports.roomStatus = async (req, res) => {
  try {
    const steamId = String(req.player.steamId);
    const match = await Match.findOne({ 'players.steamId': steamId, status: { $in: ['forming', 'ready'] } });
    if (!match) return res.status(404).json({ status: 'error', message: 'You are not in a room' });
    match.__mySteamId = steamId;
    return res.json({ status: 'success', data: publicMatch(match) });
  } catch (_) {
    return res.status(500).json({ status: 'error', message: 'Could not load room status' });
  }
};

exports.leaveRoom = async (req, res) => {
  try {
    const steamId = String(req.player.steamId);
    const match = await Match.findOneAndUpdate(
      { 'players.steamId': steamId, status: { $in: ['forming', 'ready'] } },
      { $pull: { players: { steamId } }, $set: { status: 'forming' } },
      { new: true }
    );
    if (match && match.players.length === 0) {
      match.status = 'closed';
      await match.save();
    } else if (match) {
      match.players.forEach((player, index) => { player.role = index === 0 ? 'hunter' : 'survivor'; });
      match.status = match.players.length >= ROOM_SIZE ? 'ready' : 'forming';
      await match.save();
    }
    return res.json({ status: 'success', data: { left: Boolean(match) } });
  } catch (_) {
    return res.status(500).json({ status: 'error', message: 'Could not leave room' });
  }
};
