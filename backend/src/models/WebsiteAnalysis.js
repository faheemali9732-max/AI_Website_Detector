const mongoose = require('mongoose');

const websiteAnalysisSchema = new mongoose.Schema(
  {
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    url: { type: String, required: true },
    domain: { type: String, required: true, index: true },
    httpsEnabled: { type: Boolean, default: false },
    sslDetails: { type: mongoose.Schema.Types.Mixed, default: null },
    dnsRecords: { type: mongoose.Schema.Types.Mixed, default: {} },
    rdapSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    securityHeaders: { type: mongoose.Schema.Types.Mixed, default: {} },
    homographDetected: { type: Boolean, default: false },
    impersonatedBrand: { type: String, default: null },
    redirectChain: [{ type: mongoose.Schema.Types.Mixed }],
    mlPrediction: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('WebsiteAnalysis', websiteAnalysisSchema);
