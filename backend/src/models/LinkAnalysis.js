const mongoose = require('mongoose');

const linkAnalysisSchema = new mongoose.Schema(
  {
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    submittedUrl: { type: String, required: true },
    expandedUrl: { type: String, default: '' },
    isShortened: { type: Boolean, default: false },
    redirectCount: { type: Number, default: 0 },
    redirectChain: [{ type: mongoose.Schema.Types.Mixed }],
    trackingParams: [{ type: String }],
    suspiciousParams: [{ type: String }],
    reputationSignals: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LinkAnalysis', linkAnalysisSchema);
