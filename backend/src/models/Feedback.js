const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', default: null },
    category: { type: String, enum: ['accuracy', 'bug', 'feature', 'false_positive', 'false_negative', 'general'], default: 'general' },
    rating: { type: Number, min: 1, max: 5, required: true },
    message: { type: String, required: true, maxlength: 2000 },
    status: { type: String, enum: ['open', 'reviewed', 'resolved'], default: 'open' },
    adminResponse: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Feedback', feedbackSchema);
