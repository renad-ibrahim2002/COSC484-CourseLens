const env = require('../config/env');
const { EmailOutbox } = require('../models');
const mailer = require('./mailer');

// Retry schedule after a failed send: 1, 2, 4, 8 and 16 minutes, then give up (6 attempts in all).
const MAX_ATTEMPTS = 6;
const backoffMinutes = (attempts) => 2 ** (attempts - 1);
const LOCK_MS = 2 * 60 * 1000;

/** Writes a message to the outbox. Pass the transaction session so it commits with the rest. */
async function queueEmail(message, session = null) {
  const [doc] = await EmailOutbox.create([{ ...message }], session ? { session } : {});
  return doc;
}

/**
 * Tries to send one queued message now. Never throws: a failure is recorded on the message
 * (attempts, lastError) and the message is scheduled for a retry, or marked failed after 6 attempts.
 */
async function sendQueued(id) {
  const now = new Date();
  const msg = await EmailOutbox.findOneAndUpdate(
    { _id: id, status: 'pending', $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { $set: { lockedUntil: new Date(now.getTime() + LOCK_MS) } },
    { new: true },
  );
  if (!msg) return null;
  const attempts = msg.attempts + 1;
  try {
    await mailer.deliver(msg);
    return EmailOutbox.findByIdAndUpdate(
      id,
      { $set: { status: 'sent', sentAt: new Date(), attempts, lockedUntil: null, lastError: null } },
      { new: true },
    );
  } catch (err) {
    const failed = attempts >= MAX_ATTEMPTS;
    if (!env.isTest) console.error(`[email] send failed (attempt ${attempts}/${MAX_ATTEMPTS}): ${err.message}`);
    return EmailOutbox.findByIdAndUpdate(
      id,
      {
        $set: {
          attempts,
          lastError: String(err.message || err).slice(0, 500),
          lockedUntil: null,
          ...(failed
            ? { status: 'failed' }
            : { nextAttemptAt: new Date(Date.now() + backoffMinutes(attempts) * 60 * 1000) }),
        },
      },
      { new: true },
    );
  }
}

/** Sends every message whose retry time has come. Called by the background worker. */
async function processOutbox(limit = 20) {
  const due = await EmailOutbox.find({ status: 'pending', nextAttemptAt: { $lte: new Date() } }, { _id: 1 })
    .sort({ nextAttemptAt: 1 })
    .limit(limit)
    .lean();
  for (const { _id } of due) await sendQueued(_id);
  return due.length;
}

let worker = null;
/** Retries due messages every 30 seconds while the API is running. */
function startOutboxWorker(intervalMs = 30 * 1000) {
  if (worker) return worker;
  worker = setInterval(() => {
    processOutbox().catch((e) => console.error('[email] outbox worker error:', e.message));
  }, intervalMs);
  worker.unref();
  return worker;
}

/* ---------- Message templates ---------- */

function verificationCodeEmail(to, code) {
  return {
    to,
    subject: `Your ${env.appName} verification code: ${code}`,
    text: [
      `Your ${env.appName} verification code is: ${code}`,
      '',
      'This code expires in 15 minutes.',
      `If you didn't sign up for ${env.appName}, you can ignore this email.`,
    ].join('\n'),
  };
}

function emailChangeCodeEmail(to, code) {
  return {
    to,
    subject: `Your ${env.appName} verification code: ${code}`,
    text: [
      `Your ${env.appName} verification code is: ${code}`,
      '',
      'Enter it to confirm this as the new email address for your account. This code expires in 15 minutes.',
      `If you didn't ask to change your email on ${env.appName}, you can ignore this email.`,
    ].join('\n'),
  };
}

const layout = (title, body, link, cta) => `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#15171c">
    <h2 style="margin:0 0 12px">${title}</h2>
    <p style="color:#555b66;line-height:1.5">${body}</p>
    <p><a href="${link}" style="display:inline-block;background:#2a4bd7;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none">${cta}</a></p>
    <p style="color:#555b66;font-size:12px">If the button does not work, open this link: ${link}</p>
  </div>`;

function resetEmail(user, link) {
  return {
    to: user.email,
    subject: `Reset your ${env.appName} password`,
    text: `Hi ${user.name}, open this link to choose a new password (expires in 1 hour): ${link}`,
    html: layout(
      'Reset your password',
      `Hi ${user.name}, click below to choose a new password. The link expires in 1 hour.`,
      link,
      'Choose a new password',
    ),
  };
}

/** Queues and immediately tries to send the password reset email. */
async function sendResetEmail(user, link) {
  const msg = await queueEmail(resetEmail(user, link));
  return sendQueued(msg._id);
}

module.exports = {
  queueEmail,
  sendQueued,
  processOutbox,
  startOutboxWorker,
  verificationCodeEmail,
  emailChangeCodeEmail,
  sendResetEmail,
  MAX_ATTEMPTS,
  backoffMinutes,
};
