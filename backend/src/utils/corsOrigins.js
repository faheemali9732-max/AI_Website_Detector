const config = require('../config/env');
const AppError = require('../utils/AppError');

const LAN_ORIGIN_PATTERN =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d{1,5})?$/i;

function parseConfiguredOrigins() {
  const raw = [config.frontendUrl, process.env.CORS_ALLOWED_ORIGINS || '']
    .filter(Boolean)
    .join(',');

  const origins = raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (!config.isProd) {
    origins.push('http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost', 'http://127.0.0.1');
  }

  return Array.from(new Set(origins));
}

function isOriginPermitted(origin) {
  if (!origin) return true;
  const cleanOrigin = String(origin).trim().replace(/\/+$/, '');
  const allowedOrigins = parseConfiguredOrigins();

  if (allowedOrigins.includes(cleanOrigin)) {
    return true;
  }

  // Allow wildcards like https://*.vercel.app when explicitly configured in FRONTEND_URL / CORS_ALLOWED_ORIGINS
  for (const allowed of allowedOrigins) {
    if (allowed.startsWith('https://*.') || allowed.startsWith('http://*.')) {
      const [proto, hostPattern] = allowed.split('://*.');
      if (cleanOrigin.startsWith(`${proto}://`) && cleanOrigin.endsWith(`.${hostPattern}`)) {
        return true;
      }
    }
  }

  if (!config.isProd || process.env.ALLOW_LAN_ORIGINS === 'true') {
    if (LAN_ORIGIN_PATTERN.test(cleanOrigin)) {
      return true;
    }
  }

  return false;
}

function corsOriginCallback(origin, callback) {
  if (isOriginPermitted(origin)) {
    return callback(null, true);
  }
  return callback(new AppError('Origin not allowed by CORS policy.', 403, 'CORS_FORBIDDEN'), false);
}

module.exports = {
  parseConfiguredOrigins,
  isOriginPermitted,
  corsOriginCallback,
};
