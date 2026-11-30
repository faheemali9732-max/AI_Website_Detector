const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 60 },
    middleName: { type: String, trim: true, maxlength: 60, default: '' },
    lastName: { type: String, required: true, trim: true, maxlength: 60 },
    authMethod: { type: String, enum: ['email', 'phone'], required: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
      unique: true,
    },
    phone: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    countryCode: { type: String, trim: true, default: '+92' },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'moderator', 'admin'], default: 'user', index: true },
    status: {
      type: String,
      enum: ['pending', 'active', 'suspended', 'deleted'],
      default: 'pending',
      index: true,
    },
    isVerified: { type: Boolean, default: false },
    twoFactorEnabled: { type: Boolean, default: false },
    avatarUrl: { type: String, default: '' },
    acceptedTermsAt: { type: Date, required: true },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    lastLoginIp: { type: String, default: '' },
    googleId: { type: String, sparse: true, unique: true },
  },
  { timestamps: true }
);

userSchema.index({ createdAt: -1 });
userSchema.index({ status: 1, role: 1 });

userSchema.virtual('fullName').get(function getFullName() {
  return [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');
});

userSchema.set('toJSON', {
  virtuals: true,
  transform(_doc, ret) {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
