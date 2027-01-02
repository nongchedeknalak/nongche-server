'use strict';
process.chdir(require('path').join(__dirname, '..'));
process.env.MONGO_URI ||= 'x'; process.env.MONGO_DB_NAME ||= 'x'; process.env.JWT_SECRET ||= 'x';
require('module-alias/register');
const assert = require('node:assert');
const service = require('@services/announcement.service');
const misc = require('@controllers/misc.controller');
const ctrl = require('@controllers/announcement.controller');

const mails = [{ _id: 'a', type: 'message' }];
service.listMail = async () => ({ mails, unreadCount: 1 });
service.claim = async (_p, id) => ({ claimedId: id });
const call = async (fn, body = {}) => {
  let out;
  const res = { status() { return this; }, json(v) { out = v; return this; } };
  await fn({ body, player: { steamId: '1' }, method: 'POST', originalUrl: '/x' }, res);
  return out;
};

(async () => {
  assert.deepEqual((await call(misc.getMailbox)).data.player.mailbox, mails);
  const c = await call(ctrl.mailClaim, { MailID: 'a' });
  assert.equal(c.data.claimedId, 'a');
  assert.deepEqual(c.data.player.mailbox, mails);
  console.log('mailbox shape tests ok');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
