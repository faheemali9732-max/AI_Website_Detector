const mongoose = require('mongoose');

const productVerificationSchema = new mongoose.Schema(
  {
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productName: { type: String, default: '' },
    brandName: { type: String, default: '' },
    modelNumber: { type: String, default: '' },
    barcode: { type: String, default: '' },
    barcodeValid: { type: Boolean, default: null },
    sellerName: { type: String, default: '' },
    productUrl: { type: String, default: '' },
    listedPrice: { type: Number, default: null },
    currency: { type: String, default: 'USD' },
    productCategory: { type: String, default: '' },
    serialNumber: { type: String, default: '' },
    batchNumber: { type: String, default: '' },
    qrPayload: { type: String, default: '' },
    evidenceCount: { type: Number, default: 0 },
    verdict: {
      type: String,
      enum: [
        'Authoritatively verified',
        'Low observed counterfeit risk',
        'Suspicious',
        'High counterfeit risk',
        'Insufficient information',
      ],
      default: 'Insufficient information',
    },
    evidenceList: [{ type: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductVerification', productVerificationSchema);
