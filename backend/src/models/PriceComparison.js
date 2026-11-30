const mongoose = require('mongoose');

const priceComparisonSchema = new mongoose.Schema(
  {
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    query: { type: String, required: true, index: true },
    currency: { type: String, enum: ['PKR', 'USD', 'EUR', 'GBP'], default: 'USD' },
    listedPrice: { type: Number, default: null },
    originalClaimedPrice: { type: Number, default: null },
    referencePrice: { type: Number, default: null },
    observedAverage: { type: Number, default: null },
    observedLowest: { type: Number, default: null },
    observedHighest: { type: Number, default: null },
    fakeDiscountFlag: { type: Boolean, default: false },
    anomalies: [{ type: String }],
    offers: [{ type: mongoose.Schema.Types.Mixed }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('PriceComparison', priceComparisonSchema);
