const { Schema, model } = require('mongoose');

/**
 * Emails waiting to be sent. A message is written here in the same transaction as the account or
 * code it belongs to, sent straight away, and retried with back-off if sending fails.
 */
const emailOutboxSchema = new Schema(
  {
    to: { type: String, required: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    html: { type: String },
    status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    // Stops two workers sending the same message at once.
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true },
);

emailOutboxSchema.index({ status: 1, nextAttemptAt: 1 });

module.exports = model('EmailOutbox', emailOutboxSchema);
