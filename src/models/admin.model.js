'use strict';
const mongoose = require('mongoose');
const adminUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3, maxlength: 40 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'admin'], default: 'admin' },
  isActive: { type: Boolean, default: true },
  lastLoginAt: { type: Date, default: null },
}, { timestamps: true });
const adminSessionSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', required: true, index: true },
  username: { type: String, required: true },
  tokenId: { type: String, required: true, unique: true },
  ip: { type: String, default: '' },
  userAgent: { type: String, default: '' },
  lastSeenAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
  event: { type: String, enum: ['login', 'logout', 'failed_login'], default: 'login' },
}, { timestamps: true });
adminSessionSchema.index({ createdAt: -1 });
const AdminUser = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
const AdminSession = mongoose.models.AdminSession || mongoose.model('AdminSession', adminSessionSchema);
module.exports = { AdminUser, AdminSession };
