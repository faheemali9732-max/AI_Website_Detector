const rateLimit = require('express-rate-limit');
const config = require('../config/env');

function createLimiter({ windowMs, max, code, message }) {
  return rateLimit({
    windowMs,
    max: config.isTest ? max * 10 : max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: { code, message },
        meta: { timestamp: new Date().toISOString() },
      });
    },
  });
}

const globalLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  code: 'RATE_LIMITED',
  message: 'Too many requests from this IP. Please slow down and try again shortly.',
});

const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  code: 'AUTH_RATE_LIMITED',
  message: 'Too many authentication attempts. Please wait before trying again.',
});

const otpLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  max: 12,
  code: 'OTP_RATE_LIMITED',
  message: 'Too many OTP requests. Please wait before requesting another code.',
});

const scanLimiter = createLimiter({
  windowMs: 5 * 60 * 1000,
  max: 60,
  code: 'SCAN_RATE_LIMITED',
  message: 'Scan rate limit reached. Please wait a moment before submitting more scans.',
});

module.exports = {
  globalLimiter,
  authLimiter,
  otpLimiter,
  scanLimiter,
};
