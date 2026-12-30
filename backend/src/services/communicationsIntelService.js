const { PhoneReport } = require('../models');
const { normalizePhone } = require('../security/cryptoUtils');
const { callAiEngine } = require('./aiEngineClient');
const { buildExplainableReport } = require('./riskScoringService');

const COUNTRY_PREFIXES = [
  { code: '+92', country: 'Pakistan', minDigits: 10, maxDigits: 10 },
  { code: '+1', country: 'United States / Canada', minDigits: 10, maxDigits: 10 },
  { code: '+44', country: 'United Kingdom', minDigits: 10, maxDigits: 10 },
  { code: '+971', country: 'United Arab Emirates', minDigits: 9, maxDigits: 9 },
  { code: '+966', country: 'Saudi Arabia', minDigits: 9, maxDigits: 9 },
  { code: '+91', country: 'India', minDigits: 10, maxDigits: 10 },
  { code: '+61', country: 'Australia', minDigits: 9, maxDigits: 9 },
  { code: '+49', country: 'Germany', minDigits: 10, maxDigits: 11 },
];

function detectPhoneMetadata(rawNumber, countryCode = '+92') {
  const cleaned = String(rawNumber || '').trim();
  const normalized = cleaned.startsWith('+') ? `+${cleaned.replace(/[^\d]/g, '')}` : normalizePhone(countryCode, cleaned);
  const matchedCountry = COUNTRY_PREFIXES.find((c) => normalized.startsWith(c.code)) || null;
  const localDigits = matchedCountry ? normalized.slice(matchedCountry.code.length) : normalized.replace(/^\+/, '');
  const validE164 = /^\+[1-9]\d{7,14}$/.test(normalized);

  let carrierHint = 'Unknown (no paid HLR/carrier lookup configured)';
  if (matchedCountry?.code === '+92' && localDigits.length === 10) {
    if (localDigits.startsWith('30')) carrierHint = 'Pakistan Mobile Network (Jazz/Mobilink prefix pattern)';
    else if (localDigits.startsWith('31')) carrierHint = 'Pakistan Mobile Network (Zong prefix pattern)';
    else if (localDigits.startsWith('32')) carrierHint = 'Pakistan Mobile Network (Warid/Jazz prefix pattern)';
    else if (localDigits.startsWith('33')) carrierHint = 'Pakistan Mobile Network (Ufone prefix pattern)';
    else if (localDigits.startsWith('34')) carrierHint = 'Pakistan Mobile Network (Telenor prefix pattern)';
    else if (localDigits.startsWith('355')) carrierHint = 'Pakistan Mobile Network (SCOM prefix pattern)';
  }

  return {
    normalized,
    validE164,
    country: matchedCountry?.country || 'International',
    countryCode: matchedCountry?.code || countryCode,
    carrierHint,
  };
}

async function analyzePhoneNumber({ phoneNumber, countryCode = '+92' }) {
  const meta = detectPhoneMetadata(phoneNumber, countryCode);
  const factors = [];

  if (!meta.validE164) {
    factors.push({
      code: 'INVALID_PHONE_FORMAT',
      title: 'Invalid International E.164 Phone Format',
      severity: 'medium',
      weight: 20,
      evidence: `Number "${phoneNumber}" does not conform to valid E.164 length/structure.`,
      source: 'phone_validator',
    });
  }

  const reports = await PhoneReport.find({ normalizedPhone: meta.normalized }).sort({ createdAt: -1 }).limit(20).lean();
  const verifiedReports = reports.filter((r) => r.moderationStatus === 'verified');

  if (reports.length > 0) {
    factors.push({
      code: 'COMMUNITY_PHONE_REPORTS',
      title: 'Community Spam / Scam Reports Found',
      severity: verifiedReports.length > 0 || reports.length >= 3 ? 'high' : 'medium',
      weight: Math.min(55, reports.length * 15 + verifiedReports.length * 10),
      evidence: `${reports.length} community report(s) (${verifiedReports.length} verified) filed against ${meta.normalized}.`,
      source: 'community_phone_registry',
    });
  }

  return buildExplainableReport({
    factors,
    inconclusive: meta.validE164 && reports.length === 0,
    detectionMethods: ['e164_validation', 'prefix_country_detection', 'community_spam_database'],
    dataSources: ['local_phone_validator', 'mongodb_phone_reports'],
    limitations: [
      'Private owner identities, personal addresses, and unauthorized location data are never exposed.',
      'Absence of community reports does not guarantee a caller is legitimate (caller ID spoofing is possible).',
    ],
    rawDetails: {
      ...meta,
      reportCount: reports.length,
      verifiedReportCount: verifiedReports.length,
      recentCategories: [...new Set(reports.map((r) => r.category))],
    },
  });
}

const SCAM_MESSAGE_RULES = [
  {
    code: 'OTP_THEFT_REQUEST',
    title: 'OTP / Verification Code Solicitation',
    severity: 'critical',
    weight: 40,
    regex: /(?:\b(?:share|send|tell|give|confirm|bhejen|batayen|batao)\b.{0,30}\b(?:otp|pin|code|cvv|password)\b|\b(?:otp|pin)\s*(?:code)?\s*(?:share|send|required|bhejen)\b|(?:او\s*ٹی\s*پی|پن\s*کوڈ|تصدیقی\s*کوڈ|پاسورڈ|خفیہ\s*کوڈ).{0,35}(?:شیئر|بھیج|بتا|درج|فراہم)|(?:شیئر|بھیج|بتا).{0,25}(?:او\s*ٹی\s*پی|پن\s*کوڈ|تصدیقی\s*کوڈ|پاسورڈ))/i,
  },
  {
    code: 'PRIZE_LOTTERY_BAIT',
    title: 'Fake Prize / Lottery / Jeeto Bait',
    severity: 'high',
    weight: 32,
    regex: /(?:\b(?:congratulations|won a prize|lottery|jackpot|inaam|jeeto|lucky draw|benazir income|bisp|ehsaas program)\b|انعام|لاٹری|جیت|قرعہ\s*اندازی|بینظیر\s*انکم|احساس\s*پروگرام)/i,
  },
  {
    code: 'URGENCY_THREAT',
    title: 'Artificial Urgency or Account Suspension Threat',
    severity: 'high',
    weight: 26,
    regex: /(?:\b(?:account.{0,20}(?:suspend|block|close|freeze|band)|within 24 hours|urgent action|immediate verification|legal action|arrest warrant)\b|اکاؤنٹ.{0,20}(?:بند|بلاک|معطل)|(?:24|چوبیس)\s*گھنٹوں|فوری\s*(?:کارروائی|تصدیق)|قانونی\s*کارروائی)/i,
  },
  {
    code: 'ADVANCE_FEE_REQUEST',
    title: 'Advance Fee / Processing Payment Demand',
    severity: 'high',
    weight: 30,
    regex: /(?:\b(?:processing fee|registration fee|clearance fee|tax fee|send rs|transfer pkr|easypaisa|jazzcash|gift card|crypto deposit)\b|(?:پروسیسنگ|رجسٹریشن|کلیئرنس|ٹیکس)\s*فیس|(?:رقم|پیسے|روپے).{0,20}(?:بھیجیں|منتقل|جمع))/i,
  },
  {
    code: 'PHISHING_URL_IN_TEXT',
    title: 'Embedded Link Inside Unsolicited Message',
    severity: 'medium',
    weight: 16,
    regex: /https?:\/\/[^\s]+|bit\.ly\/|tinyurl\.com\//i,
  },
  {
    code: 'PAKISTAN_WALLET_IMPERSONATION',
    title: 'Pakistan Digital Wallet Impersonation (JazzCash / Easypaisa / NayaPay / SadaPay)',
    severity: 'critical',
    weight: 36,
    regex: /(?:\b(?:jazzcash|easypaisa|nayapay|sadapay|zindigi)\b.{0,80}\b(?:mpin|otp|pin|block|verify|suspended|upgrade|biometric|raqam|bhejen|limit)\b|(?:جاز\s*کیش|ایزی\s*پیسہ|نیا\s*پے|سدا\s*پے|زندگی\s*ایپ).{0,90}(?:او\s*ٹی\s*پی|پن|بلاک|بند|تصدیق|معطل|اپ\s*گریڈ|بایومیٹرک|رقم|بھیج|حد))/i,
  },
  {
    code: 'PAKISTAN_BANK_IMPERSONATION',
    title: 'Pakistan Banking Verification / Biometric Block Scam',
    severity: 'critical',
    weight: 36,
    regex: /(?:\b(?:hbl|ubl|mcb|meezan bank|bank alfalah|allied bank|askari bank|state bank|sbp|raast)\b.{0,80}\b(?:biometric|cnic|otp|pin|verify|suspend|dormant|update|tax|tasdeeq)\b|(?:ایچ\s*بی\s*ایل|یو\s*بی\s*ایل|ایم\s*سی\s*بی|میزان\s*بینک|بینک\s*الفلاح|اسٹیٹ\s*بینک|راست).{0,90}(?:بایومیٹرک|شناختی\s*کارڈ|او\s*ٹی\s*پی|پن|تصدیق|بند|معطل|بلاک|ٹیکس))/i,
  },
  {
    code: 'PAKISTAN_GOVT_IMPERSONATION',
    title: 'Pakistan Government / Agency Impersonation Bait (NADRA / BISP / Ehsaas / FBR / FIA)',
    severity: 'high',
    weight: 32,
    regex: /(?:\b(?:nadra|bisp|ehsaas|benazir income|fbr|fia cyber|pta device|kamyab jawan|pm youth loan)\b.{0,80}\b(?:fee|charges|verify|approved|cash|25000|14000|imdad|tax|block|register|click)\b|(?:نادرا|بے\s*نظیر\s*انکم|احساس|ایف\s*بی\s*آر|ایف\s*آئی\s*اے|پی\s*ٹی\s*اے).{0,90}(?:فیس|تصدیق|منظور|امداد|کیش|بلاک|رجسٹر|ٹیکس|25000|14000))/i,
  },
  {
    code: 'PAKISTAN_COURIER_CUSTOMS_SCAM',
    title: 'Pakistan Courier / Parcel / Customs Clearance Scam',
    severity: 'high',
    weight: 28,
    regex: /(?:\b(?:tcs|leopards|pakistan post|m&p|trax|customs pakistan|fbr customs)\b.{0,80}\b(?:parcel|customs|clearance|duty|fee|cod|address update|held)\b|(?:ٹی\s*سی\s*ایس|لیپرڈز|پاکستان\s*پوسٹ|کسٹمز).{0,90}(?:پارسل|کلیئرنس|فیس|ڈیوٹی|پتہ|رکا\s*ہوا))/i,
  },
  {
    code: 'PAKISTAN_SCAM_URDU_PATTERNS',
    title: 'Urdu / Roman Urdu Fraud & Urgency Patterns',
    severity: 'high',
    weight: 28,
    regex: /(?:\b(?:apka account|aap ka account|band ho jayega|biometric tasdeeq|imdad hasil|muft data|raqam bhejen|ghar baithe kamayen|sirf aj|fori tor par)\b|اکاؤنٹ\s*(?:بند|بلاک)|بند\s*ہو\s*جائے\s*گا|بلاک\s*ہو\s*جائے\s*گا|فوری\s*تصدیق|بایومیٹرک|گھر\s*بیٹھے\s*کمائیں|انعام\s*نکل|امداد\s*حاصل|مفت\s*ڈیٹا|رقم\s*بھیجیں)/i,
  },
  {
    code: 'SECRECY_ISOLATION',
    title: 'Secrecy / Isolation Request',
    severity: 'high',
    weight: 22,
    regex: /(?:\b(?:do not tell anyone|keep this secret|don't tell your family|between us only|kisi ko mat batana)\b|کسی\s*کو\s*مت\s*بتا|راز\s*رکھیں)/i,
  },
  {
    code: 'ROMANCE_TRUST_EXPLOITATION',
    title: 'Rapid Affection / Emergency Financial Appeal',
    severity: 'high',
    weight: 24,
    regex: /(?:\b(?:stuck at airport|customs fee|hospital emergency|my love.{0,20}send money|military deployment.{0,20}transfer)\b|ایئرپورٹ\s*پر\s*پھنس|ہسپتال\s*ایمرجنسی)/i,
  },
  {
    code: 'INTIMIDATION_EXTORTION',
    title: 'Threatening / Extortion Language',
    severity: 'critical',
    weight: 34,
    regex: /(?:\b(?:leak your photos|arrest warrant|police case|pay immediately or else|blackmail|warant|muqadma)\b|تصاویر\s*لیک|گرفتاری\s*وارنٹ|بلیک\s*میل|فوری\s*ادائیگی\s*ورنہ)/i,
  },
];

function analyzeTextWithPatterns(text = '') {
  const sentences = String(text)
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const factors = [];
  const highlightedWarnings = [];

  for (const rule of SCAM_MESSAGE_RULES) {
    if (rule.regex.test(text)) {
      const matchingSentence = sentences.find((s) => rule.regex.test(s)) || text.slice(0, 180);
      factors.push({
        code: rule.code,
        title: rule.title,
        severity: rule.severity,
        weight: rule.weight,
        evidence: `Matched pattern in text: "${matchingSentence.slice(0, 180)}"`,
        source: 'multilingual_scam_nlp',
      });
      highlightedWarnings.push({
        excerpt: matchingSentence.slice(0, 220),
        reason: rule.title,
        severity: rule.severity,
      });
    }
  }

  return { factors, highlightedWarnings, extractedUrls: text.match(/https?:\/\/[^\s<>"']+/gi) || [] };
}

async function analyzeEmailSecurity(payload) {
  const { senderEmail = '', replyToEmail = '', subject = '', body = '', rawHeaders = '' } = payload;
  const fullText = `${subject}\n${body}`;
  const { factors, highlightedWarnings, extractedUrls } = analyzeTextWithPatterns(fullText);

  const senderDomain = senderEmail.includes('@') ? senderEmail.split('@')[1].toLowerCase().trim() : '';
  const replyDomain = replyToEmail.includes('@') ? replyToEmail.split('@')[1].toLowerCase().trim() : '';

  if (senderDomain && replyDomain && senderDomain !== replyDomain) {
    factors.push({
      code: 'REPLY_TO_MISMATCH',
      title: 'Sender and Reply-To Domain Mismatch',
      severity: 'high',
      weight: 26,
      evidence: `Sender domain "${senderDomain}" differs from Reply-To domain "${replyDomain}".`,
      source: 'email_header_analyzer',
    });
  }

  // Parse SPF / DKIM / DMARC if rawHeaders provided
  const headerAuth = { spf: 'not_provided', dkim: 'not_provided', dmarc: 'not_provided' };
  if (rawHeaders) {
    const spfMatch = rawHeaders.match(/spf=(pass|fail|softfail|neutral|none)/i);
    const dkimMatch = rawHeaders.match(/dkim=(pass|fail|none)/i);
    const dmarcMatch = rawHeaders.match(/dmarc=(pass|fail|none)/i);
    if (spfMatch) headerAuth.spf = spfMatch[1].toLowerCase();
    if (dkimMatch) headerAuth.dkim = dkimMatch[1].toLowerCase();
    if (dmarcMatch) headerAuth.dmarc = dmarcMatch[1].toLowerCase();

    if (['fail', 'softfail'].includes(headerAuth.spf) || headerAuth.dkim === 'fail' || headerAuth.dmarc === 'fail') {
      factors.push({
        code: 'EMAIL_AUTH_FAILURE',
        title: 'SPF / DKIM / DMARC Authentication Failure',
        severity: 'critical',
        weight: 35,
        evidence: `Email headers indicate failed authentication (SPF: ${headerAuth.spf}, DKIM: ${headerAuth.dkim}, DMARC: ${headerAuth.dmarc}).`,
        source: 'email_header_analyzer',
      });
    }
  }

  const mlRes = await callAiEngine('/predict/message', { text: fullText });
  let modelVersion = null;
  if (mlRes.available && mlRes.data) {
    modelVersion = mlRes.data.model_version || null;
    if (mlRes.data.label === 'scam' || (mlRes.data.probability_scam || 0) >= 0.6) {
      factors.push({
        code: 'ML_EMAIL_SCAM_MODEL',
        title: 'AI NLP Model Flagged Phishing/Scam Language',
        severity: 'high',
        weight: Math.round((mlRes.data.probability_scam || 0.6) * 28),
        evidence: `Trained ${mlRes.data.algorithm || 'NLP'} model estimated ${(mlRes.data.probability_scam * 100).toFixed(1)}% scam probability.`,
        source: 'python_ml_engine',
      });
    }
  }

  const mlScamProb = typeof mlRes.data?.probability_scam === 'number' ? mlRes.data.probability_scam : null;
  const mlCertainty = mlScamProb !== null ? Number(Math.max(mlScamProb, 1 - mlScamProb).toFixed(4)) : null;

  return buildExplainableReport({
    factors,
    inconclusive: !fullText.trim() && !rawHeaders.trim(),
    detectionMethods: ['email_header_inspection', 'multilingual_phishing_nlp', ...(mlRes.available ? ['ml_text_classification'] : [])],
    dataSources: ['local_email_analyzer', ...(mlRes.available ? ['python_ml_engine'] : [])],
    modelVersion,
    confidence: mlCertainty,
    limitations: !rawHeaders ? ['Full SMTP headers were not provided; SPF/DKIM/DMARC verification was skipped.'] : [],
    rawDetails: {
      senderEmail,
      replyToEmail,
      senderDomain,
      headerAuth,
      extractedUrls,
      highlightedWarnings,
      mlPrediction: mlRes.data || null,
      mlScamProbability: mlScamProb,
      mlCertainty,
    },
  });
}

async function analyzeSmsWhatsapp({ messageText = '', channel = 'sms' }) {
  const normalizedText = String(messageText || '').trim();
  if (!normalizedText) {
    return buildExplainableReport({
      factors: [],
      inconclusive: true,
      detectionMethods: ['multilingual_scam_patterns'],
      dataSources: ['local_message_analyzer'],
      limitations: ['No readable message text or OCR output was provided for linguistic/scam inspection.'],
      rawDetails: {
        channel,
        detectedLanguage: 'Unknown',
        extractedUrls: [],
        highlightedWarnings: [],
      },
    });
  }

  const { factors, highlightedWarnings, extractedUrls } = analyzeTextWithPatterns(normalizedText);
  const mlRes = await callAiEngine('/predict/message', { text: normalizedText });
  let modelVersion = null;

  if (mlRes.available && mlRes.data) {
    modelVersion = mlRes.data.model_version || null;
    if (mlRes.data.label === 'scam' || (mlRes.data.probability_scam || 0) >= 0.6) {
      factors.push({
        code: 'ML_SMS_SCAM_MODEL',
        title: 'AI NLP Model Detected Scam Indicators',
        severity: 'high',
        weight: Math.round((mlRes.data.probability_scam || 0.6) * 28),
        evidence: `NLP model estimated ${(mlRes.data.probability_scam * 100).toFixed(1)}% scam probability.`,
        source: 'python_ml_engine',
      });
    }
  }

  const containsUrduScript = /[\u0600-\u06FF]/.test(messageText);
  const detectedLanguage = containsUrduScript
    ? 'Urdu'
    : /\b(bhejen|inaam|jeeto|paisay|apka|aap ka|band ho jayega|tasdeeq|raqam|imdad|kamayen|fori|sirf)\b/i.test(messageText)
      ? 'Roman Urdu'
      : 'English';

  // Ensure credential/urgency combinations are never diluted across scripts when bilingual equivalents appear
  if (
    factors.some((f) => ['OTP_THEFT_REQUEST', 'PAKISTAN_WALLET_IMPERSONATION', 'PAKISTAN_BANK_IMPERSONATION'].includes(f.code)) &&
    factors.some((f) => ['URGENCY_THREAT', 'PAKISTAN_SCAM_URDU_PATTERNS'].includes(f.code))
  ) {
    factors.push({
      code: 'CREDENTIAL_URGENCY_COMBINATION',
      title: 'Combined Credential Solicitation and Suspension Urgency',
      severity: 'critical',
      weight: 18,
      evidence: 'Message pairs sensitive credential/OTP solicitation with account suspension or blocking urgency.',
      source: 'multilingual_scam_nlp',
    });
  }

  const mlScamProb = typeof mlRes.data?.probability_scam === 'number' ? mlRes.data.probability_scam : null;
  const mlCertainty = mlScamProb !== null ? Number(Math.max(mlScamProb, 1 - mlScamProb).toFixed(4)) : null;

  return buildExplainableReport({
    factors,
    detectionMethods: ['multilingual_scam_patterns', 'social_engineering_pattern_analysis', ...(mlRes.available ? ['ml_text_classification'] : [])],
    dataSources: ['local_message_analyzer', ...(mlRes.available ? ['python_ml_engine'] : [])],
    modelVersion,
    confidence: mlCertainty,
    rawDetails: {
      channel,
      detectedLanguage,
      extractedUrls,
      highlightedWarnings,
      mlPrediction: mlRes.data || null,
      mlScamProbability: mlScamProb,
      mlCertainty,
    },
  });
}

async function analyzeConversation({ conversationText }) {
  const base = analyzeTextWithPatterns(conversationText);
  const factors = [...base.factors];
  const highlightedWarnings = [...base.highlightedWarnings];

  const manipulationRules = [
    {
      code: 'SECRECY_ISOLATION',
      title: 'Secrecy / Isolation Request',
      severity: 'high',
      weight: 22,
      regex: /\b(do not tell anyone|keep this secret|don't tell your family|between us only)\b/i,
    },
    {
      code: 'ROMANCE_TRUST_EXPLOITATION',
      title: 'Rapid Affection / Emergency Financial Appeal',
      severity: 'high',
      weight: 24,
      regex: /\b(stuck at airport|customs fee|hospital emergency|my love.*send money|military deployment.*transfer)\b/i,
    },
    {
      code: 'INTIMIDATION_EXTORTION',
      title: 'Threatening / Extortion Language',
      severity: 'critical',
      weight: 34,
      regex: /\b(leak your photos|arrest warrant|police case|pay immediately or else|blackmail)\b/i,
    },
  ];

  for (const rule of manipulationRules) {
    if (rule.regex.test(conversationText)) {
      factors.push({
        code: rule.code,
        title: rule.title,
        severity: rule.severity,
        weight: rule.weight,
        evidence: `Detected behavioral pattern matching ${rule.title.toLowerCase()}.`,
        source: 'conversation_analyzer',
      });
      highlightedWarnings.push({ excerpt: rule.title, reason: rule.title, severity: rule.severity });
    }
  }

  return buildExplainableReport({
    factors,
    detectionMethods: ['social_engineering_pattern_analysis', 'manipulation_detection'],
    dataSources: ['local_conversation_analyzer'],
    rawDetails: {
      highlightedWarnings,
      extractedUrls: base.extractedUrls,
    },
  });
}

module.exports = {
  detectPhoneMetadata,
  analyzePhoneNumber,
  analyzeEmailSecurity,
  analyzeSmsWhatsapp,
  analyzeConversation,
};
