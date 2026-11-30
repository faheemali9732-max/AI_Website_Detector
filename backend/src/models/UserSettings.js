const mongoose = require('mongoose');

const userSettingsSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    theme: { type: String, enum: ['dark', 'light'], default: 'dark' },
    language: { type: String, enum: ['en', 'ur'], default: 'en' },
    currency: { type: String, enum: ['PKR', 'USD', 'EUR', 'GBP'], default: 'USD' },
    notifications: {
      emailAlerts: { type: Boolean, default: true },
      realTimeAlerts: { type: Boolean, default: true },
      highRiskAlerts: { type: Boolean, default: true },
      priceDropAlerts: { type: Boolean, default: true },
      securityAnnouncements: { type: Boolean, default: true },
    },
    privacy: {
      saveScanHistory: { type: Boolean, default: true },
      allowExternalFileLookupWithConsent: { type: Boolean, default: false },
      allowExternalAiAnalysis: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('UserSettings', userSettingsSchema);
