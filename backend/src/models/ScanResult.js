const mongoose = require('mongoose');

const riskFactorSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    title: { type: String, required: true },
    severity: { type: String, enum: ['info', 'low', 'medium', 'high', 'critical'], default: 'info' },
    weight: { type: Number, default: 0 },
    evidence: { type: String, required: true },
    source: { type: String, default: 'heuristic' },
  },
  { _id: false }
);

const scanResultSchema = new mongoose.Schema(
  {
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    overallRiskScore: { type: Number, min: 0, max: 100, default: null },
    riskCategory: {
      type: String,
      enum: ['Low observed risk', 'Moderate risk', 'Suspicious', 'High risk', 'Inconclusive'],
      required: true,
    },
    confidence: { type: Number, min: 0, max: 1, default: null },
    detectionMethods: [{ type: String }],
    dataSources: [{ type: String }],
    modelVersion: { type: String, default: null },
    riskFactors: [riskFactorSchema],
    limitations: [{ type: String }],
    recommendedActions: [{ type: String }],
    providerStatuses: { type: mongoose.Schema.Types.Mixed, default: {} },
    rawDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Additive optional evidence-based verification fields (backward-compatible)
    evidenceMetadata: { type: [mongoose.Schema.Types.Mixed], default: undefined },
    ocrExtracted: { type: mongoose.Schema.Types.Mixed, default: undefined },
    qrVerification: { type: mongoose.Schema.Types.Mixed, default: undefined },
    barcodeVerification: { type: mongoose.Schema.Types.Mixed, default: undefined },
    manufacturerVerification: { type: mongoose.Schema.Types.Mixed, default: undefined },
    productDetails: { type: mongoose.Schema.Types.Mixed, default: undefined },
    detectedCategory: { type: String, default: undefined },
    classification: { type: mongoose.Schema.Types.Mixed, default: undefined },
    utilityBillDetails: { type: mongoose.Schema.Types.Mixed, default: undefined },
    verificationBreakdown: { type: mongoose.Schema.Types.Mixed, default: undefined },
    authenticityAssessment: { type: mongoose.Schema.Types.Mixed, default: undefined },
    aiInsights: { type: mongoose.Schema.Types.Mixed, default: undefined },
    imageComparison: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ScanResult', scanResultSchema);
