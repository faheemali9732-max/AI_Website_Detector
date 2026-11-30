const mongoose = require('mongoose');

const scamReportSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      enum: ['website', 'link', 'product', 'seller', 'phone', 'advertisement', 'message', 'job', 'investment', 'other'],
      required: true,
      index: true,
    },
    target: { type: String, required: true, trim: true, maxlength: 1000 },
    normalizedTarget: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    evidenceNotes: { type: String, default: '', maxlength: 2000 },
    moderationStatus: {
      type: String,
      enum: ['pending', 'under_review', 'confirmed', 'rejected', 'duplicate'],
      default: 'pending',
      index: true,
    },
    moderatorNote: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    upvotes: { type: Number, default: 1 },
  },
  { timestamps: true }
);

scamReportSchema.index({ normalizedTarget: 1, category: 1 });

module.exports = mongoose.model('ScamReport', scamReportSchema);
