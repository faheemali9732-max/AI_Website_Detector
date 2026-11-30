const mongoose = require('mongoose');

const scanSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    scanType: {
      type: String,
      required: true,
      enum: [
        'universal',
        'website',
        'link',
        'product',
        'price',
        'shopping',
        'reviews',
        'phone',
        'email',
        'message',
        'qr',
        'file',
        'image',
        'deepfake',
        'fakenews',
        'social',
        'job',
        'investment',
        'payment',
        'domain',
        'breach',
        'password',
        'conversation',
        'document',
        'brand',
        'screenshot',
      ],
      index: true,
    },
    target: { type: String, required: true, maxlength: 4000 },
    normalizedTarget: { type: String, default: '', index: true },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'completed',
      index: true,
    },
    riskScore: { type: Number, min: 0, max: 100, default: null },
    riskCategory: {
      type: String,
      enum: ['Low observed risk', 'Moderate risk', 'Suspicious', 'High risk', 'Inconclusive'],
      default: 'Inconclusive',
      index: true,
    },
    summary: { type: String, default: '' },
    isFavorite: { type: Boolean, default: false, index: true },
    isSaved: { type: Boolean, default: true },
    durationMs: { type: Number, default: 0 },
    shareTokenHash: { type: String, sparse: true, select: false },
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: 'ScanResult' },
  },
  { timestamps: true }
);

scanSchema.index({ userId: 1, createdAt: -1 });
scanSchema.index({ userId: 1, scanType: 1, riskCategory: 1 });

module.exports = mongoose.model('Scan', scanSchema);
