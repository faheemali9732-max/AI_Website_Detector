const mongoose = require('mongoose');

const captchaChallengeSchema = new mongoose.Schema(
  {
    challengeId: { type: String, required: true, unique: true, index: true },
    answerHash: { type: String, required: true, select: false },
    accessibleAnswerHash: { type: String, required: true, select: false },
    usedAt: { type: Date, default: null },
    ipAddress: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

captchaChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('CaptchaChallenge', captchaChallengeSchema);
