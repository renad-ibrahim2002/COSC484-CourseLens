/**
 * Six-digit email verification codes (sign-up and email change).
 * Rules: a code expires after 15 minutes, allows at most 5 attempts, works once, and a new code
 * cancels the previous one. At most one code per minute and VERIFICATION_HOURLY_LIMIT (default 5)
 * per hour are sent to the same address. Only an HMAC of each code is stored.
 */
const crypto = require('crypto');
const { Types } = require('mongoose');
const env = require('../config/env');
const { EmailVerification } = require('../models');
const { HttpError } = require('../utils/http');
const { queueEmail, verificationCodeEmail, emailChangeCodeEmail } = require('./email');

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// Keyed hash: a 6-digit code has only a million values, so a plain hash could be brute-forced from a
// database copy. The key comes from the server secret and never leaves the environment.
const codeKey = crypto.createHash('sha256').update(`email-code:${env.jwtSecret}`).digest();
const hashCode = (verificationKey, code) => crypto.createHmac('sha256', codeKey).update(`${verificationKey}:${code}`).digest('hex');

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

/** Masks an email for logs: s***@aubh.edu.bh */
const mask = (email = '') => email.replace(/^(.)[^@]*/, '$1***');

/** Log line for verification events (sent, resent, verified, failed, email changed). */
function logEvent(event, { userId, email, reason } = {}) {
  if (env.isTest) return;
  console.info(
    JSON.stringify({ at: new Date().toISOString(), type: 'auth', event, userId: userId && String(userId), email: mask(email), reason }),
  );
}

/**
 * Whether another code may be sent to this address now.
 * Returns { ok: true } or { ok: false, retryAfter: seconds }.
 */
async function sendAllowance(email, purpose) {
  const since = new Date(Date.now() - HOUR_MS);
  const recent = await EmailVerification.find({ email, purpose, createdAt: { $gte: since } }, { createdAt: 1 })
    .sort({ createdAt: -1 })
    .lean();
  if (recent[0] && Date.now() - recent[0].createdAt.getTime() < RESEND_COOLDOWN_MS) {
    return { ok: false, retryAfter: Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - recent[0].createdAt.getTime())) / 1000) };
  }
  if (recent.length >= env.verificationHourlyLimit) {
    const oldest = recent[recent.length - 1].createdAt.getTime();
    return { ok: false, retryAfter: Math.ceil((oldest + HOUR_MS - Date.now()) / 1000) };
  }
  return { ok: true };
}

/**
 * Creates a new code for userId/email, cancels earlier unused codes for the same purpose, and
 * queues the email. Pass a transaction session so the code and the email commit together.
 * Returns { code, outboxId }.
 */
async function issueCode({ userId, email, purpose = 'signup' }, session = null) {
  const opts = session ? { session } : {};
  const now = new Date();
  await EmailVerification.updateMany({ userId, purpose, usedAt: null, cancelledAt: null }, { $set: { cancelledAt: now } }, opts);
  const code = newCode();
  // The hash includes the record id, so equal codes never produce equal hashes.
  const _id = new Types.ObjectId();
  const [record] = await EmailVerification.create(
    [{ _id, userId, email, purpose, codeHash: hashCode(String(_id), code), expiresAt: new Date(now.getTime() + CODE_TTL_MS) }],
    opts,
  );
  const message = purpose === 'email_change' ? emailChangeCodeEmail(email, code) : verificationCodeEmail(email, code);
  const outbox = await queueEmail(message, session);
  return { code, outboxId: outbox._id, verificationId: record._id };
}

const codeError = (status, message, code, extra = {}) => {
  const err = new HttpError(status, message, [{ path: 'code', message }]);
  err.extra = { code, ...extra };
  return err;
};

/**
 * Checks a code against the newest code for `filter` ({ email, purpose } or { userId, purpose }).
 * Throws a clear error (wrong, expired, used, too many attempts) or returns the matched record,
 * now marked as used.
 */
async function checkCode(filter, code) {
  const latest = await EmailVerification.findOne(filter).sort({ createdAt: -1 });
  if (!latest || latest.cancelledAt) {
    throw codeError(400, 'That code is not correct. Check the email or request a new code.', 'INVALID_CODE');
  }
  if (latest.usedAt) throw codeError(400, 'This code has already been used. Request a new code if you need one.', 'CODE_USED');
  if (latest.expiresAt <= new Date()) {
    logEvent('verification_failed', { userId: latest.userId, email: latest.email, reason: 'expired' });
    throw codeError(400, 'This code has expired. Request a new code.', 'CODE_EXPIRED');
  }
  // Spend one attempt atomically before comparing, so parallel guesses cannot exceed the limit.
  const spent = await EmailVerification.findOneAndUpdate(
    { _id: latest._id, usedAt: null, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (!spent) {
    logEvent('verification_failed', { userId: latest.userId, email: latest.email, reason: 'too_many_attempts' });
    throw codeError(429, 'Too many wrong codes. Request a new code.', 'TOO_MANY_ATTEMPTS');
  }
  const given = Buffer.from(hashCode(String(spent._id), code), 'hex');
  const stored = Buffer.from(spent.codeHash, 'hex');
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    const attemptsLeft = MAX_ATTEMPTS - spent.attempts;
    logEvent('verification_failed', { userId: spent.userId, email: spent.email, reason: 'wrong_code' });
    const message =
      attemptsLeft > 0
        ? `That code is not correct. ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.`
        : 'That code is not correct, and that was the last attempt. Request a new code.';
    throw codeError(400, message, 'INVALID_CODE', { attemptsLeft });
  }
  // Single use: only one request can flip usedAt from null.
  const used = await EmailVerification.findOneAndUpdate({ _id: spent._id, usedAt: null }, { $set: { usedAt: new Date() } }, { new: true });
  if (!used) throw codeError(400, 'This code has already been used. Request a new code if you need one.', 'CODE_USED');
  return used;
}

module.exports = {
  issueCode,
  checkCode,
  sendAllowance,
  logEvent,
  hashCode,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
};
