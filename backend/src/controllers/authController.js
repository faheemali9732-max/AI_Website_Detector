const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User, Session, PasswordReset, UserSettings, Notification, AuditLog } = require('../models');
const {
  normalizeEmail,
  normalizePhone,
  generateSecureToken,
  sha256,
} = require('../security/cryptoUtils');
const { issueCsrfToken } = require('../security/csrfMiddleware');
const { createCaptchaChallenge, verifyAndConsumeCaptcha } = require('../services/captchaService');
const { issueOtp, verifyOtpCode } = require('../services/otpService');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

const BCRYPT_ROUNDS = config.isTest ? 8 : 12;

function resolveIdentifier(identifier, authMethod, countryCode = '+92') {
  const trimmed = String(identifier || '').trim();
  const isEmail = authMethod ? authMethod === 'email' : trimmed.includes('@');
  if (isEmail) {
    return { channel: 'email', normalized: normalizeEmail(trimmed) };
  }
  const hasPlus = trimmed.startsWith('+');
  return {
    channel: 'phone',
    normalized: hasPlus ? `+${trimmed.replace(/[^\d]/g, '')}` : normalizePhone(countryCode, trimmed),
  };
}

function setAuthCookies(res, { accessToken, refreshToken, rememberMe }) {
  const refreshMaxAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  res.cookie('awd_access', accessToken, {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path: '/',
    maxAge: 15 * 60 * 1000,
  });
  res.cookie('awd_refresh', refreshToken, {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path: '/api/v1/auth',
    maxAge: refreshMaxAge,
  });
  return issueCsrfToken(res);
}

function clearAuthCookies(res) {
  res.clearCookie('awd_access', { path: '/' });
  res.clearCookie('awd_refresh', { path: '/api/v1/auth' });
  res.clearCookie('awd_csrf', { path: '/' });
}

function signAccessToken(user, sessionId) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      sid: sessionId.toString(),
    },
    config.jwt.accessSecret,
    { expiresIn: config.jwt.accessExpiresIn }
  );
}

async function getCaptcha(req, res, next) {
  try {
    const challenge = await createCaptchaChallenge(req.ip);
    return sendSuccess(res, { message: 'CAPTCHA challenge generated.', data: challenge });
  } catch (err) {
    return next(err);
  }
}

async function getCsrf(req, res) {
  const csrfToken = issueCsrfToken(res);
  return sendSuccess(res, { message: 'CSRF token issued.', data: { csrfToken } });
}

async function register(req, res, next) {
  try {
    const {
      firstName,
      middleName,
      lastName,
      authMethod,
      identifier,
      countryCode,
      password,
      captchaId,
      captchaAnswer,
    } = req.body;

    await verifyAndConsumeCaptcha(captchaId, captchaAnswer);

    const { channel, normalized } = resolveIdentifier(identifier, authMethod, countryCode);
    const query = channel === 'email' ? { email: normalized } : { phone: normalized };
    let existing = await User.findOne(query);

    if (existing && existing.isVerified && existing.status !== 'deleted') {
      throw new AppError('Account already exists.', 409, 'ACCOUNT_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    if (existing && !existing.isVerified) {
      existing.firstName = firstName;
      existing.middleName = middleName || '';
      existing.lastName = lastName;
      existing.passwordHash = passwordHash;
      existing.countryCode = countryCode || '+92';
      existing.acceptedTermsAt = new Date();
      existing.status = 'pending';
      await existing.save();
    } else {
      existing = await User.create({
        firstName,
        middleName: middleName || '',
        lastName,
        authMethod: channel,
        ...(channel === 'email' ? { email: normalized } : { phone: normalized }),
        countryCode: countryCode || '+92',
        passwordHash,
        status: 'pending',
        isVerified: false,
        acceptedTermsAt: new Date(),
      });
    }

    const otpMeta = await issueOtp({
      userId: existing._id,
      identifier: normalized,
      channel,
      purpose: 'registration',
    });

    await AuditLog.create({
      userId: existing._id,
      action: 'AUTH_REGISTER_INITIATED',
      resourceType: 'User',
      resourceId: existing._id.toString(),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
      status: 'success',
      details: { channel },
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Verification OTP issued. Please verify your account to complete registration.',
      data: {
        identifier: normalized,
        channel,
        requiresOtpVerification: true,
        ...otpMeta,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyRegistrationOtp(req, res, next) {
  try {
    const { identifier, authMethod, countryCode, otp } = req.body;
    const { channel, normalized } = resolveIdentifier(identifier, authMethod, countryCode);

    await verifyOtpCode({ identifier: normalized, purpose: 'registration', otp });

    const query = channel === 'email' ? { email: normalized } : { phone: normalized };
    const user = await User.findOne(query);
    if (!user) {
      throw new AppError('Registration record not found.', 404, 'USER_NOT_FOUND');
    }

    user.isVerified = true;
    user.status = 'active';
    await user.save();

    await UserSettings.findOneAndUpdate(
      { userId: user._id },
      { $setOnInsert: { userId: user._id } },
      { upsert: true, new: true }
    );

    await Notification.create({
      userId: user._id,
      type: 'security_alert',
      title: 'Welcome to AI Website Detector',
      message: 'Your account has been verified. Detect. Verify. Protect.',
      severity: 'success',
      link: '/dashboard',
    });

    await AuditLog.create({
      userId: user._id,
      action: 'AUTH_REGISTER_VERIFIED',
      resourceType: 'User',
      resourceId: user._id.toString(),
      ipAddress: req.ip,
      status: 'success',
    });

    return sendSuccess(res, {
      message: 'Registration successful. You may now log in.',
      data: { verified: true, identifier: normalized },
    });
  } catch (err) {
    return next(err);
  }
}

async function resendOtp(req, res, next) {
  try {
    const { identifier, authMethod, countryCode, purpose } = req.body;
    const { channel, normalized } = resolveIdentifier(identifier, authMethod, countryCode);
    const query = channel === 'email' ? { email: normalized } : { phone: normalized };
    const user = await User.findOne(query);

    if (!user) {
      if (purpose === 'password_reset') {
        return sendSuccess(res, {
          message: 'If an account matches that identifier, a new verification code has been sent.',
          data: { sent: true },
        });
      }
      throw new AppError('Account not found.', 404, 'USER_NOT_FOUND');
    }

    if (purpose === 'registration' && user.isVerified) {
      throw new AppError('Account is already verified. Please log in.', 400, 'ALREADY_VERIFIED');
    }

    const otpMeta = await issueOtp({
      userId: user._id,
      identifier: normalized,
      channel,
      purpose,
    });

    return sendSuccess(res, {
      message: 'Verification OTP resent.',
      data: { identifier: normalized, channel, ...otpMeta },
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { identifier, password, rememberMe, countryCode, captchaId, captchaAnswer } = req.body;
    const { channel, normalized } = resolveIdentifier(identifier, null, countryCode);
    const query = channel === 'email' ? { email: normalized } : { phone: normalized };

    const user = await User.findOne(query).select('+passwordHash');
    if (!user || user.status === 'deleted') {
      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS');
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      const waitMin = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      throw new AppError(
        `Account temporarily locked due to suspicious login attempts. Try again in ${waitMin} minute(s).`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    if (user.failedLoginAttempts >= 3) {
      if (!captchaId || !captchaAnswer) {
        throw new AppError('Security verification required. Please solve the CAPTCHA.', 403, 'CAPTCHA_REQUIRED', {
          requiresCaptcha: true,
        });
      }
      await verifyAndConsumeCaptcha(captchaId, captchaAnswer);
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        await Notification.create({
          userId: user._id,
          type: 'security_alert',
          title: 'Suspicious Login Activity Detected',
          message: 'Multiple failed login attempts locked your account for 15 minutes.',
          severity: 'danger',
          link: '/dashboard/settings',
        });
      }
      await user.save();

      await AuditLog.create({
        userId: user._id,
        action: 'AUTH_LOGIN_FAILED',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] || '',
        status: 'failure',
        details: { attempts: user.failedLoginAttempts },
      });

      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS', {
        requiresCaptcha: user.failedLoginAttempts >= 3,
      });
    }

    if (!user.isVerified || user.status === 'pending') {
      throw new AppError('Please verify your account with the OTP sent to you before logging in.', 403, 'ACCOUNT_UNVERIFIED');
    }

    if (user.status === 'suspended') {
      throw new AppError('Your account has been suspended. Please contact an administrator.', 403, 'ACCOUNT_SUSPENDED');
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastLoginAt = new Date();
    user.lastLoginIp = req.ip || '';
    await user.save();

    const refreshToken = generateSecureToken(48);
    const refreshExpiryMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const session = await Session.create({
      userId: user._id,
      refreshTokenHash: sha256(refreshToken),
      rememberMe: Boolean(rememberMe),
      userAgent: req.headers['user-agent'] || '',
      ipAddress: req.ip || '',
      expiresAt: new Date(Date.now() + refreshExpiryMs),
    });

    const accessToken = signAccessToken(user, session._id);
    const csrfToken = setAuthCookies(res, { accessToken, refreshToken, rememberMe });

    await AuditLog.create({
      userId: user._id,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'Session',
      resourceId: session._id.toString(),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
      status: 'success',
    });

    return sendSuccess(res, {
      message: 'Login successful.',
      data: {
        user: user.toJSON(),
        csrfToken,
        sessionId: session._id.toString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refreshSession(req, res, next) {
  try {
    const rawRefresh = req.cookies?.awd_refresh;
    if (!rawRefresh) {
      throw new AppError('Refresh token missing.', 401, 'REFRESH_MISSING');
    }

    const tokenHash = sha256(rawRefresh);
    const session = await Session.findOne({
      refreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).select('+refreshTokenHash');

    if (!session) {
      clearAuthCookies(res);
      throw new AppError('Session expired or revoked. Please log in again.', 401, 'SESSION_INVALID');
    }

    const user = await User.findById(session.userId);
    if (!user || user.status !== 'active' || !user.isVerified) {
      clearAuthCookies(res);
      throw new AppError('User account unavailable.', 401, 'UNAUTHORIZED');
    }

    // Rotate refresh token
    const nextRefresh = generateSecureToken(48);
    session.refreshTokenHash = sha256(nextRefresh);
    session.lastUsedAt = new Date();
    await session.save();

    const accessToken = signAccessToken(user, session._id);
    const csrfToken = setAuthCookies(res, {
      accessToken,
      refreshToken: nextRefresh,
      rememberMe: session.rememberMe,
    });

    return sendSuccess(res, {
      message: 'Session refreshed.',
      data: { user: user.toJSON(), csrfToken },
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const rawRefresh = req.cookies?.awd_refresh;
    if (rawRefresh) {
      await Session.updateOne({ refreshTokenHash: sha256(rawRefresh) }, { $set: { revokedAt: new Date() } });
    }
    if (req.sessionId) {
      await Session.updateOne({ _id: req.sessionId }, { $set: { revokedAt: new Date() } });
    }
    clearAuthCookies(res);

    if (req.user) {
      await AuditLog.create({
        userId: req.user._id,
        action: 'AUTH_LOGOUT',
        ipAddress: req.ip,
        status: 'success',
      });
    }

    return sendSuccess(res, { message: 'Logged out successfully.' });
  } catch (err) {
    return next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const { identifier, countryCode } = req.body;
    const { channel, normalized } = resolveIdentifier(identifier, null, countryCode);
    const query = channel === 'email' ? { email: normalized } : { phone: normalized };
    const user = await User.findOne(query);

    let devOtpData = {};
    if (user && user.isVerified && user.status !== 'deleted') {
      const otpMeta = await issueOtp({
        userId: user._id,
        identifier: normalized,
        channel,
        purpose: 'password_reset',
      });
      if (otpMeta.devOtpPreview) {
        devOtpData = { devOtpPreview: otpMeta.devOtpPreview, devNotice: otpMeta.devNotice };
      }
      await AuditLog.create({
        userId: user._id,
        action: 'AUTH_PASSWORD_RECOVERY_REQUESTED',
        ipAddress: req.ip,
        status: 'success',
      });
    }

    // Generic response to prevent account enumeration
    return sendSuccess(res, {
      message: 'If an account matches that identifier, a recovery verification code has been issued.',
      data: {
        identifier: normalized,
        channel,
        ...devOtpData,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyRecoveryOtp(req, res, next) {
  try {
    const { identifier, countryCode, otp } = req.body;
    const { channel, normalized } = resolveIdentifier(identifier, null, countryCode);

    const otpRecord = await verifyOtpCode({ identifier: normalized, purpose: 'password_reset', otp });
    const query = channel === 'email' ? { email: normalized } : { phone: normalized };
    const user = await User.findOne(query);
    if (!user) {
      throw new AppError('Invalid recovery request.', 400, 'INVALID_RECOVERY');
    }

    const resetToken = generateSecureToken(32);
    await PasswordReset.create({
      userId: user._id,
      identifier: normalized,
      tokenHash: sha256(resetToken),
      verifiedAt: new Date(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    return sendSuccess(res, {
      message: 'Identity verified. Proceed to set a new password.',
      data: {
        resetToken,
        identifier: normalized,
        otpId: otpRecord._id.toString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { identifier, countryCode, resetToken, newPassword } = req.body;
    const { normalized } = resolveIdentifier(identifier, null, countryCode);

    const resetRecord = await PasswordReset.findOneAndUpdate(
      {
        identifier: normalized,
        tokenHash: sha256(resetToken),
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { new: true }
    );

    if (!resetRecord) {
      throw new AppError('Password reset token is invalid or has expired.', 400, 'INVALID_RESET_TOKEN');
    }

    const user = await User.findById(resetRecord.userId);
    if (!user) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    // Revoke all active sessions after password reset
    await Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    await Notification.create({
      userId: user._id,
      type: 'security_alert',
      title: 'Password Changed Successfully',
      message: 'Your password was reset and all previous active sessions were signed out.',
      severity: 'warning',
      link: '/login',
    });

    await AuditLog.create({
      userId: user._id,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      ipAddress: req.ip,
      status: 'success',
    });

    return sendSuccess(res, {
      message: 'Password reset successful. Please log in with your new password.',
    });
  } catch (err) {
    return next(err);
  }
}

async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    const settings = await UserSettings.findOne({ userId: req.user._id });
    const csrfToken = req.cookies?.awd_csrf || issueCsrfToken(res);
    return sendSuccess(res, {
      message: 'Authenticated user retrieved.',
      data: {
        user: user.toJSON(),
        settings,
        csrfToken,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCaptcha,
  getCsrf,
  register,
  verifyRegistrationOtp,
  resendOtp,
  login,
  refreshSession,
  logout,
  forgotPassword,
  verifyRecoveryOtp,
  resetPassword,
  getMe,
};
