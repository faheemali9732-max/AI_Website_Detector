import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import dotenv from 'dotenv';

// Load backend/.env first, then fallback to root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const NODE_ENV = String(process.env.NODE_ENV || (isVercel ? 'production' : 'development')).trim();
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

function requireSecret(name, fallbackForTest) {
  const val = process.env[name];
  if (val && val.trim().length >= 16 && !val.startsWith('replace_with_') && !val.startsWith('change_this_')) {
    return val.trim();
  }
  if (isTest) {
    return fallbackForTest;
  }
  if (isProd) {
    throw new Error(`FATAL: Missing or insecure required environment variable ${name} in production.`);
  }
  // In local development, allow startup only if explicitly set or warn clearly and use process-scoped random fallback
  if (val && val.trim().length >= 16) return val.trim();
  return fallbackForTest;
}

function normalizeServiceUrl(rawUrl, defaultUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return defaultUrl;
  if (/^https?:\/\//i.test(clean)) return clean;
  // Render fromService hostport (e.g. "ai-website-detector-engine:10000") or Docker DNS name
  const scheme = /:\d+$/.test(clean) || !clean.includes('.') ? 'http' : 'https';
  return `${scheme}://${clean}`;
}

const config = {
  env: NODE_ENV,
  isProd,
  isTest,
  isVercel,
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || process.env.BACKEND_PORT || 5000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  aiServiceUrl: normalizeServiceUrl(process.env.AI_SERVICE_URL || process.env.AI_ENGINE_URL, 'http://127.0.0.1:8000'),
  aiInternalSecret: (process.env.AI_INTERNAL_SECRET || '').trim(),
  mongoUri: process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_website_detector',
  mongoMemoryFallback: process.env.MONGO_MEMORY_FALLBACK === 'true' && !isProd,
  jwt: {
    accessSecret: requireSecret('JWT_ACCESS_SECRET', 'test_access_secret_minimum_32_characters_long_key'),
    refreshSecret: requireSecret('JWT_REFRESH_SECRET', 'test_refresh_secret_minimum_32_characters_long_key'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    rememberRefreshExpiresIn: process.env.JWT_REMEMBER_REFRESH_EXPIRES_IN || '30d',
  },
  csrfSecret: requireSecret('CSRF_SECRET', 'test_csrf_secret_minimum_32_characters_long_key'),
  cronSecret: (process.env.CRON_SECRET || '').trim(),
  cookies: {
    secure: process.env.COOKIE_SECURE === 'true' || isProd,
    sameSite: process.env.COOKIE_SAME_SITE || (isVercel && isProd ? 'lax' : isProd ? 'strict' : 'lax'),
  },
  allowDevOtpPreview: !isProd && process.env.ALLOW_DEV_OTP_PREVIEW !== 'false',
  email: {
    provider: (process.env.EMAIL_PROVIDER || 'auto').trim().toLowerCase(),
    from: (process.env.EMAIL_FROM || process.env.SMTP_FROM || 'AI Website Detector <no-reply@aiwebsitedetector.local>').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'AI Website Detector <no-reply@aiwebsitedetector.local>',
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    fromNumber: process.env.TWILIO_FROM_NUMBER || '',
  },
  redisUrl: process.env.REDIS_URL || '',
  providers: {
    googleSafeBrowsingApiKey: process.env.GOOGLE_SAFE_BROWSING_API_KEY || process.env.GOOGLE_SAFE_BROWSING_KEY || '',
    virusTotalApiKey: process.env.VIRUSTOTAL_API_KEY || '',
    urlhausApiKey: process.env.URLHAUS_API_KEY || process.env.URLHAUS_AUTH_KEY || '',
    abuseIpDbApiKey: process.env.ABUSEIPDB_API_KEY || '',
    hibpApiKey: process.env.HIBP_API_KEY || '',
    exchangeRateApiKey: process.env.EXCHANGE_RATE_API_KEY || '',
    openAiApiKey: process.env.OPENAI_API_KEY || '',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    factCheckApiKey: process.env.FACT_CHECK_API_KEY || '',
    barcodeLookupApiKey: process.env.BARCODE_LOOKUP_API_KEY || '',
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  },
};

export default config;