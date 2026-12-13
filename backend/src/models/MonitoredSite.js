const mongoose = require('mongoose');

const monitoringHistoryEntrySchema = new mongoose.Schema(
  {
    checkedAt: { type: Date, default: Date.now },
    riskScore: { type: Number, default: null },
    riskCategory: { type: String, default: 'Inconclusive' },
    httpStatus: { type: Number, default: null },
    sslValid: { type: Boolean, default: null },
    changed: { type: Boolean, default: false },
    changeSummary: { type: String, default: '' },
  },
  { _id: false }
);

const monitoredSiteSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    domain: { type: String, required: true, trim: true, lowercase: true, index: true },
    label: { type: String, trim: true, maxlength: 120, default: '' },
    consentGranted: { type: Boolean, required: true, default: false },
    intervalMinutes: { type: Number, min: 15, max: 10080, default: 60 },
    emailAlerts: { type: Boolean, default: true },
    inAppAlerts: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },
    lastCheckedAt: { type: Date, default: null },
    nextCheckAt: { type: Date, default: Date.now, index: true },
    lastRiskScore: { type: Number, default: null },
    lastRiskCategory: { type: String, default: null },
    lastHttpStatus: { type: Number, default: null },
    lastSslValid: { type: Boolean, default: null },
    lastError: { type: String, default: null },
    history: { type: [monitoringHistoryEntrySchema], default: [] },
  },
  { timestamps: true }
);

monitoredSiteSchema.index({ userId: 1, domain: 1 }, { unique: true });

module.exports = mongoose.model('MonitoredSite', monitoredSiteSchema);
