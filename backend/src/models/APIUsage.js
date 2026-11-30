const mongoose = require('mongoose');

const apiUsageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    provider: { type: String, required: true, index: true },
    endpoint: { type: String, required: true },
    method: { type: String, default: 'GET' },
    statusCode: { type: Number, default: 200 },
    latencyMs: { type: Number, default: 0 },
    cached: { type: Boolean, default: false },
    success: { type: Boolean, default: true },
  },
  { timestamps: true }
);

apiUsageSchema.index({ createdAt: -1 });
apiUsageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('APIUsage', apiUsageSchema);
