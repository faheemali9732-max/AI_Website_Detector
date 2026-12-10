const axios = require('axios');
const nodemailer = require('nodemailer');
const config = require('../config/env');
const logger = require('../config/logger');
const { executeProviderRequest, unavailableProvider } = require('./baseProvider');
const { sha1Upper } = require('../security/cryptoUtils');

function isResendConfigured() {
  return Boolean(config.email?.resendApiKey);
}

function isBrevoConfigured() {
  return Boolean(config.email?.brevoApiKey);
}

function isSmtpConfigured() {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

function isEmailConfigured() {
  return isResendConfigured() || isBrevoConfigured() || isSmtpConfigured();
}

function parseFromIdentity(rawFrom = '') {
  const clean = String(rawFrom || '').trim();
  const match = clean.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return { name: match[1].replace(/^["']|["']$/g, '').trim(), email: match[2].trim() };
  }
  return { name: 'AI Website Detector', email: clean || 'no-reply@aiwebsitedetector.local' };
}

function isTwilioConfigured() {
  return Boolean(config.twilio.accountSid && config.twilio.authToken && config.twilio.fromNumber);
}

async function sendViaResend({ to, subject, html, text }) {
  const res = await axios.post(
    'https://api.resend.com/emails',
    {
      from: config.email?.from || config.smtp.from,
      to: [to],
      subject,
      html,
      text,
    },
    {
      timeout: 10000,
      headers: {
        Authorization: `Bearer ${config.email.resendApiKey}`,
        'Content-Type': 'application/json',
      },
    }
  );
  return {
    sent: true,
    provider: 'resend_https',
    status: 'ok',
    messageId: res.data?.id || null,
  };
}

async function sendViaBrevo({ to, subject, html, text }) {
  const sender = parseFromIdentity(config.email?.from || config.smtp.from);
  const res = await axios.post(
    'https://api.brevo.com/v3/smtp/email',
    {
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    },
    {
      timeout: 10000,
      headers: {
        'api-key': config.email.brevoApiKey,
        'Content-Type': 'application/json',
      },
    }
  );
  return {
    sent: true,
    provider: 'brevo_https',
    status: 'ok',
    messageId: res.data?.messageId || null,
  };
}

async function sendViaSmtp({ to, subject, html, text }) {
  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });

  const info = await transporter.sendMail({
    from: config.email?.from || config.smtp.from,
    to,
    subject,
    text,
    html,
  });

  return {
    sent: true,
    provider: 'smtp',
    status: 'ok',
    messageId: info.messageId,
  };
}

async function sendEmail({ to, subject, html, text }) {
  const mode = config.email?.provider || 'auto';
  const candidates = [];

  if (mode === 'resend') {
    if (isResendConfigured()) candidates.push(['resend_https', sendViaResend]);
  } else if (mode === 'brevo') {
    if (isBrevoConfigured()) candidates.push(['brevo_https', sendViaBrevo]);
  } else if (mode === 'smtp') {
    if (isSmtpConfigured()) candidates.push(['smtp', sendViaSmtp]);
  } else if (config.isProd) {
    // On hosted Free plans (e.g. Render Free), outbound SMTP 25/465/587 are blocked; prefer HTTPS 443 APIs first.
    if (isResendConfigured()) candidates.push(['resend_https', sendViaResend]);
    if (isBrevoConfigured()) candidates.push(['brevo_https', sendViaBrevo]);
    if (isSmtpConfigured()) candidates.push(['smtp', sendViaSmtp]);
  } else {
    if (isSmtpConfigured()) candidates.push(['smtp', sendViaSmtp]);
    if (isResendConfigured()) candidates.push(['resend_https', sendViaResend]);
    if (isBrevoConfigured()) candidates.push(['brevo_https', sendViaBrevo]);
  }

  if (candidates.length === 0) {
    return {
      sent: false,
      provider: mode === 'auto' ? 'email_unconfigured' : mode,
      status: 'unavailable',
      reason: 'No HTTPS email API (RESEND_API_KEY / BREVO_API_KEY) or SMTP credentials are configured.',
    };
  }

  let lastError = null;
  let lastProvider = candidates[0][0];
  for (const [providerName, senderFn] of candidates) {
    lastProvider = providerName;
    try {
      return await senderFn({ to, subject, html, text });
    } catch (err) {
      lastError = err.response?.data?.message || err.message;
      logger.error({ provider: providerName, error: lastError }, 'Email delivery failed');
    }
  }

  return {
    sent: false,
    provider: lastProvider,
    status: 'error',
    reason: lastError || 'Email delivery failed.',
  };
}

async function sendSms({ to, body }) {
  if (!isTwilioConfigured()) {
    return {
      sent: false,
      provider: 'twilio',
      status: 'unavailable',
      reason: 'Twilio SMS credentials are not configured.',
    };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.twilio.accountSid)}/Messages.json`;
  const auth = Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64');
  const form = new URLSearchParams({ To: to, From: config.twilio.fromNumber, Body: body }).toString();

  const res = await executeProviderRequest({
    provider: 'twilio',
    endpoint,
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    data: form,
    timeoutMs: 6000,
    retries: 0,
  });

  return {
    sent: res.status === 'ok',
    provider: 'twilio',
    status: res.status,
    reason: res.reason,
  };
}

async function checkEmailBreaches(email, userId = null) {
  const apiKey = config.providers.hibpApiKey;
  if (!apiKey) {
    return unavailableProvider('hibp_breach', 'HIBP_API_KEY is not configured. Email breach lookup requires an authorized Have I Been Pwned API key.');
  }

  const res = await executeProviderRequest({
    provider: 'hibp_breach',
    endpoint: `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`,
    headers: {
      'hibp-api-key': apiKey,
      'user-agent': 'AI-Website-Detector/1.0',
    },
    cacheKey: `hibp:email:${email.toLowerCase()}`,
    userId,
  });

  if (res.status === 'error' && res.reason?.includes('HTTP 404')) {
    return {
      provider: 'hibp_breach',
      available: true,
      status: 'ok',
      data: { breached: false, breachCount: 0, breaches: [] },
      reason: null,
      checkedAt: new Date().toISOString(),
    };
  }

  if (res.status !== 'ok') return res;
  const list = Array.isArray(res.data) ? res.data : [];
  return {
    ...res,
    data: {
      breached: list.length > 0,
      breachCount: list.length,
      breaches: list.map((b) => ({
        name: b.Name,
        title: b.Title,
        domain: b.Domain,
        breachDate: b.BreachDate,
        dataClasses: b.DataClasses || [],
        isVerified: Boolean(b.IsVerified),
      })),
    },
  };
}

// Privacy-preserving k-anonymity password check (sends only first 5 chars of SHA-1)
async function checkCompromisedPasswordPrefix(sha1Prefix, sha1Suffix, userId = null) {
  if (config.isTest) {
    return unavailableProvider('hibp_pwned_passwords', 'External Pwned Passwords lookup skipped in offline test mode.');
  }
  const cleanPrefix = String(sha1Prefix || '').toUpperCase().slice(0, 5);
  const cleanSuffix = String(sha1Suffix || '').toUpperCase();
  if (!/^[A-F0-9]{5}$/.test(cleanPrefix) || !/^[A-F0-9]{35}$/.test(cleanSuffix)) {
    return unavailableProvider('hibp_pwned_passwords', 'Invalid SHA-1 prefix/suffix format.');
  }

  const res = await executeProviderRequest({
    provider: 'hibp_pwned_passwords',
    endpoint: `https://api.pwnedpasswords.com/range/${cleanPrefix}`,
    headers: { 'Add-Padding': 'true' },
    timeoutMs: 4500,
    retries: 0,
    cacheKey: `pwned:${cleanPrefix}`,
    userId,
  });

  if (res.status !== 'ok' || typeof res.data !== 'string') return res;

  const lines = res.data.split(/\r?\n/);
  let matchCount = 0;
  for (const line of lines) {
    const [hashPart, countPart] = line.split(':');
    if (hashPart && hashPart.trim().toUpperCase() === cleanSuffix) {
      matchCount = Number(countPart) || 1;
      break;
    }
  }

  return {
    provider: 'hibp_pwned_passwords',
    available: true,
    status: 'ok',
    data: {
      compromised: matchCount > 0,
      exposureCount: matchCount,
      method: 'k-anonymity SHA-1 5-char prefix (raw password never transmitted)',
    },
    reason: null,
    checkedAt: new Date().toISOString(),
  };
}

function hashPasswordForKAnonymity(rawPassword) {
  const digest = sha1Upper(rawPassword);
  return { prefix: digest.slice(0, 5), suffix: digest.slice(5) };
}

module.exports = {
  isEmailConfigured,
  isResendConfigured,
  isBrevoConfigured,
  isSmtpConfigured,
  isTwilioConfigured,
  sendEmail,
  sendSms,
  checkEmailBreaches,
  checkCompromisedPasswordPrefix,
  hashPasswordForKAnonymity,
};
