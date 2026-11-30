const config = require('../config/env');
const { generateSecureToken, hmacSign, timingSafeEqualStr } = require('./cryptoUtils');
const AppError = require('../utils/AppError');

const CSRF_COOKIE_NAME = 'awd_csrf';

function issueCsrfToken(res) {
  const raw = generateSecureToken(24);
  const sig = hmacSign(raw, config.csrfSecret);
  const token = `${raw}.${sig}`;
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false, // Frontend JS reads cookie or /auth/csrf response and sends X-CSRF-Token header
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return token;
}

function verifyCsrfToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [raw, sig] = token.split('.');
  if (!raw || !sig) return false;
  const expected = hmacSign(raw, config.csrfSecret);
  return timingSafeEqualStr(sig, expected);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/verify-otp',
  '/api/v1/auth/resend-otp',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
  '/api/v1/auth/refresh',
]);

function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (CSRF_EXEMPT_PATHS.has(req.originalUrl.split('?')[0])) return next();

  // Only enforce CSRF when cookie-based auth is present or CSRF cookie is set
  const hasAuthCookie = Boolean(req.cookies?.awd_access || req.cookies?.awd_refresh);
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!hasAuthCookie && !cookieToken) {
    return next();
  }

  if (!cookieToken || !headerToken || !timingSafeEqualStr(cookieToken, headerToken) || !verifyCsrfToken(cookieToken)) {
    return next(new AppError('Invalid or missing CSRF token.', 403, 'CSRF_ERROR'));
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  issueCsrfToken,
  verifyCsrfToken,
  csrfProtection,
};
