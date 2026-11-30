const mongoose = require('mongoose');

const priceHistorySchema = new mongoose.Schema(
  {
    productKey: { type: String, required: true, index: true },
    productName: { type: String, required: true },
    retailer: { type: String, required: true },
    price: { type: Number, required: true },
    currency: { type: String, enum: ['PKR', 'USD', 'EUR', 'GBP'], default: 'USD' },
    sourceUrl: { type: String, default: '' },
    observedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

priceHistorySchema.index({ productKey: 1, observedAt: -1 });

module.exports = mongoose.model('PriceHistory', priceHistorySchema);
