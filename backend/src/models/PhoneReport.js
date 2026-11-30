const mongoose = require('mongoose');

const phoneReportSchema = new mongoose.Schema(
  {
    normalizedPhone: { type: String, required: true, index: true },
    countryCode: { type: String, default: '' },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: {
      type: String,
      enum: ['spam', 'phishing', 'impersonation', 'lottery_scam', 'fraud', 'telemarketing', 'other'],
      required: true,
    },
    description: { type: String, required: true, maxlength: 1000 },
    moderationStatus: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
  },
  { timestamps: true }
);

phoneReportSchema.index({ normalizedPhone: 1, reportedBy: 1 }, { unique: true });

module.exports = mongoose.model('PhoneReport', phoneReportSchema);
