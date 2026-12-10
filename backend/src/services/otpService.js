const config = require('../config/env');
const { OTPVerification } = require('../models');
const { generateSecureOtp, sha256 } = require('../security/cryptoUtils');
const { sendEmail, sendSms, isEmailConfigured, isTwilioConfigured } = require('../providers/communicationProviders');
const AppError = require('../utils/AppError');

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function isDummyTestEmail(email = '') {
  return /(@example\.com|@example\.org|@example\.net|\.test|\.local)$/i.test(String(email || '').trim());
}

async function issueOtp({ userId = null, identifier, channel, purpose }) {
  const existing = await OTPVerification.findOne({
    identifier,
    purpose,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  if (existing && Date.now() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS && existing.resendCount > 0) {
    const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - existing.lastSentAt.getTime())) / 1000);
    throw new AppError(`Please wait ${waitSeconds} seconds before requesting a new OTP.`, 429, 'OTP_COOLDOWN');
  }

  // Invalidate prior unused OTPs for same identifier + purpose
  await OTPVerification.updateMany({ identifier, purpose, usedAt: null }, { $set: { usedAt: new Date() } });

  const otp = generateSecureOtp(6);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await OTPVerification.create({
    userId,
    identifier,
    channel,
    purpose,
    otpHash: sha256(`${identifier}:${purpose}:${otp}`),
    attempts: 0,
    maxAttempts: 5,
    resendCount: existing ? existing.resendCount + 1 : 0,
    lastSentAt: new Date(),
    expiresAt,
  });

  let deliveryResult = { sent: false, provider: channel === 'email' ? 'email_unconfigured' : 'twilio', status: 'unavailable' };

  if (channel === 'email' && isEmailConfigured() && !config.isTest && !isDummyTestEmail(identifier)) {
    deliveryResult = await sendEmail({
      to: identifier,
      subject: 'AI Website Detector — Security Verification Code (OTP)',
      text: `AI Website Detector (Detect. Verify. Protect.)\n\nYour verification code is: ${otp}\nThis code expires in 10 minutes. Never share this code with anyone.`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;background:#050B18;color:#F8FAFC;padding:24px;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#38BDF8;">AI Website Detector</h2>
          <p style="margin:0 0 16px;color:#94A3B8;font-size:13px;">Detect. Verify. Protect.</p>
          <p>Use the one-time verification code below to complete your ${purpose.replace('_', ' ')}:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;background:#111D32;padding:16px 24px;border-radius:8px;display:inline-block;color:#22C55E;border:1px solid #1E3A5F;">
            ${otp}
          </div>
          <p style="margin-top:16px;color:#94A3B8;font-size:12px;">Expires in 10 minutes. If you did not request this, ignore this message.</p>
        </div>
      `,
    });
  } else if (channel === 'phone' && isTwilioConfigured()) {
    deliveryResult = await sendSms({
      to: identifier,
      body: `AI Website Detector verification code: ${otp}. Expires in 10 minutes. Do not share this code.`,
    });
  }

  const response = {
    sent: deliveryResult.sent,
    provider: deliveryResult.provider,
    deliveryStatus: deliveryResult.sent ? 'delivered' : 'provider_unavailable',
    expiresAt: expiresAt.toISOString(),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
  };

  // Strictly development-only OTP mechanism when external SMTP/SMS providers are unavailable
  if (!deliveryResult.sent && config.allowDevOtpPreview && !config.isProd) {
    response.devOtpPreview = otp;
    response.devNotice = 'Development-only OTP preview shown because SMTP/SMS credentials are not configured. Disabled in production.';
  }

  return response;
}

async function verifyOtpCode({ identifier, purpose, otp }) {
  const record = await OTPVerification.findOne({
    identifier,
    purpose,
    usedAt: null,
  })
    .sort({ createdAt: -1 })
    .select('+otpHash');

  if (!record) {
    throw new AppError('Incorrect OTP.', 400, 'INVALID_OTP');
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    throw new AppError('OTP has expired.', 400, 'OTP_EXPIRED');
  }

  if (record.attempts >= record.maxAttempts) {
    throw new AppError('Maximum OTP verification attempts exceeded. Please request a new code.', 429, 'OTP_MAX_ATTEMPTS');
  }

  const candidateHash = sha256(`${identifier}:${purpose}:${String(otp).trim()}`);
  if (candidateHash !== record.otpHash) {
    record.attempts += 1;
    await record.save();
    throw new AppError('Incorrect OTP.', 400, 'INVALID_OTP');
  }

  record.usedAt = new Date();
  await record.save();
  return record;
}

module.exports = {
  issueOtp,
  verifyOtpCode,
};
