const mongoose = require('mongoose');

const watchlistSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    itemType: { type: String, enum: ['domain', 'product', 'seller', 'phone'], required: true },
    label: { type: String, required: true, trim: true, maxlength: 180 },
    target: { type: String, required: true, trim: true, maxlength: 1000 },
    targetPrice: { type: Number, default: null },
    currency: { type: String, enum: ['PKR', 'USD', 'EUR', 'GBP'], default: 'USD' },
    lastRiskScore: { type: Number, default: null },
    lastCheckedAt: { type: Date, default: Date.now },
    alertsEnabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

watchlistSchema.index({ userId: 1, target: 1 }, { unique: true });

module.exports = mongoose.model('Watchlist', watchlistSchema);
