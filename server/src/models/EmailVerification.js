const { Schema, model } = require('mongoose');

/**
 * One emailed 6-digit code. Only an HMAC of the code is stored, never the code itself.
 * purpose 'signup' verifies a new account; 'email_change' confirms a new address before it replaces the old one.
 */
const emailVerificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: { type: String, enum: ['signup', 'email_change'], default: 'signup' },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    usedAt: { type: Date, default: null },
    // Set when a newer code replaces this one.
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

emailVerificationSchema.index({ email: 1, purpose: 1, createdAt: -1 });
emailVerificationSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
// Old codes are only kept for the hourly resend limit; MongoDB removes them after two days.
emailVerificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 24 * 60 * 60 });

module.exports = model('EmailVerification', emailVerificationSchema);
