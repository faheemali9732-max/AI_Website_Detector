const mongoose = require('mongoose');

const productCatalogCacheSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    codeFormat: { type: String, default: 'UNKNOWN' },
    found: { type: Boolean, default: false },
    matchedProvider: { type: String, default: null },
    productName: { type: String, default: null },
    brandName: { type: String, default: null },
    manufacturerName: { type: String, default: null },
    productCategory: { type: String, default: null },
    modelNumber: { type: String, default: null },
    description: { type: String, default: null },
    imageUrl: { type: String, default: null },
    referenceImages: { type: mongoose.Schema.Types.Mixed, default: {} },
    ingredients: { type: String, default: null },
    allergens: { type: [String], default: [] },
    nutritionalInfo: { type: mongoose.Schema.Types.Mixed, default: null },
    materials: { type: String, default: null },
    storageInstructions: { type: String, default: null },
    usageInstructions: { type: String, default: null },
    packageQuantity: { type: String, default: null },
    specifications: { type: mongoose.Schema.Types.Mixed, default: {} },
    countryOfManufacture: { type: String, default: null },
    officialWebsite: { type: String, default: null },
    publicAddress: { type: String, default: null },
    pricing: { type: mongoose.Schema.Types.Mixed, default: null },
    sourcesTried: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sourceType: { type: String, enum: ['external_verified', 'admin_entered'], default: 'external_verified' },
    enteredByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductCatalogCache', productCatalogCacheSchema);
