const mongoose = require('mongoose');

const modelVersionSchema = new mongoose.Schema(
  {
    modelName: { type: String, required: true, index: true },
    taskType: { type: String, required: true },
    algorithm: { type: String, required: true },
    version: { type: String, required: true },
    datasetName: { type: String, required: true },
    metrics: {
      accuracy: Number,
      precision: Number,
      recall: Number,
      f1Score: Number,
      rocAuc: Number,
    },
    isActive: { type: Boolean, default: true },
    trainedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

modelVersionSchema.index({ modelName: 1, version: 1 }, { unique: true });

module.exports = mongoose.model('ModelVersion', modelVersionSchema);
