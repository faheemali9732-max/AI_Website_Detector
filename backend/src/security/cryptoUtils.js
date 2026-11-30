const crypto = require('crypto');

function generateSecureOtp(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function sha1Upper(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').toUpperCase();
}

function hmacSign(value, secret) {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

function normalizePhone(countryCode, phone) {
  const cc = String(countryCode || '+92').replace(/[^\d+]/g, '');
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  const stripped = digits.startsWith('0') && cc ? digits.slice(1) : digits;
  const prefix = cc.startsWith('+') ? cc : `+${cc}`;
  return `${prefix}${stripped}`;
}

function evaluatePasswordStrength(password = '') {
  const checks = {
    minLength: password.length >= 8,
    longLength: password.length >= 12,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasDigit: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };
  let score = 0;
  if (checks.minLength) score += 20;
  if (checks.longLength) score += 15;
  if (checks.hasUpper) score += 15;
  if (checks.hasLower) score += 15;
  if (checks.hasDigit) score += 15;
  if (checks.hasSymbol) score += 20;
  const valid = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasDigit && checks.hasSymbol;
  let label = 'Weak';
  if (score >= 85) label = 'Strong';
  else if (score >= 65) label = 'Good';
  else if (score >= 45) label = 'Fair';
  return { score, label, valid, checks };
}

module.exports = {
  generateSecureOtp,
  generateSecureToken,
  sha256,
  sha1Upper,
  hmacSign,
  timingSafeEqualStr,
  normalizeEmail,
  normalizePhone,
  evaluatePasswordStrength,
};
