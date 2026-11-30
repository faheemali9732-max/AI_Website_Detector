const mongoose = require('mongoose');

const otpVerificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    identifier: { type: String, required: true, index: true },
    channel: { type: String, enum: ['email', 'phone'], required: true },
    purpose: {
      type: String,
      enum: ['registration', 'password_reset', 'two_factor', 'sensitive_action'],
      required: true,
    },
    otpHash: { type: String, required: true, select: false },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    resendCount: { type: Number, default: 0 },
    lastSentAt: { type: Date, default: Date.now },
    usedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

otpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpVerificationSchema.index({ identifier: 1, purpose: 1, createdAt: -1 });

module.exports = mongoose.model('OTPVerification', otpVerificationSchema);
