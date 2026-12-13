const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { checkVirusTotalFileHash } = require('../providers/threatIntelProviders');
const {
  checkEmailBreaches,
} = require('../providers/communicationProviders');
const { analyzeWebsite, detectBrandImpersonation } = require('./websiteIntelService');
const { analyzeLink } = require('./linkScannerService');
const { buildExplainableReport } = require('./riskScoringService');

async function analyzeSocialScam({ contentText = '', profileOrPostUrl = '' }, userId = null) {
  const factors = [];
  if (/\b(giveaway|send.*\d+.*get.*\d+|dm to claim|crypto airdrop|double your|blue tick verification fee)\b/i.test(contentText)) {
    factors.push({
      code: 'SOCIAL_GIVEAWAY_BAIT',
      title: 'Fake Giveaway / Double-Your-Money Bait',
      severity: 'high',
      weight: 34,
      evidence: 'Post uses classic social media giveaway or verification-fee bait language.',
      source: 'social_scam_analyzer',
    });
  }
  if (/\b(official support|helpdesk|whatsapp us for recovery|recover hacked account)\b/i.test(contentText)) {
    factors.push({
      code: 'SOCIAL_SUPPORT_IMPERSONATION',
      title: 'Fake Customer Support / Recovery Impersonation',
      severity: 'high',
      weight: 28,
      evidence: 'Text advertises unofficial account recovery or support services.',
      source: 'social_scam_analyzer',
    });
  }

  let urlReport = null;
  if (profileOrPostUrl) {
    urlReport = await analyzeLink(profileOrPostUrl, userId);
    factors.push(...urlReport.riskFactors.filter((f) => f.weight > 0).map((f) => ({ ...f, weight: Math.round(f.weight * 0.7) })));
  }

  return buildExplainableReport({
    factors,
    inconclusive: !contentText.trim() && !profileOrPostUrl,
    detectionMethods: ['social_scam_heuristics', ...(urlReport ? ['link_analysis'] : [])],
    dataSources: ['local_social_analyzer', ...(urlReport?.dataSources || [])],
    rawDetails: { profileOrPostUrl, urlSummary: urlReport?.rawDetails || null },
  });
}

async function analyzeJobScam({ jobDescription = '', companyWebsite = '', salaryOffer = '', contactEmail = '' }, userId = null) {
  const factors = [];
  const combined = `${jobDescription} ${salaryOffer} ${contactEmail}`.toLowerCase();

  if (/\b(registration fee|security deposit|training fee|visa processing fee|pay upfront|refundable fee|easypaisa|jazzcash)\b/i.test(combined)) {
    factors.push({
      code: 'JOB_UPFRONT_PAYMENT',
      title: 'Upfront Fee or Deposit Request',
      severity: 'critical',
      weight: 45,
      evidence: 'Legitimate employers never ask candidates to pay registration, training, or processing fees upfront.',
      source: 'job_scam_analyzer',
    });
  }
  if (/\b(earn \$?\d{3,5}\s*(daily|per day)|no experience needed.*high salary|work 1 hour.*earn|telegram interview|whatsapp only interview)\b/i.test(combined)) {
    factors.push({
      code: 'UNREALISTIC_JOB_CLAIMS',
      title: 'Unrealistic Salary or Messaging-Only Interview',
      severity: 'high',
      weight: 28,
      evidence: 'Offer promises disproportionate pay for minimal work or conducts hiring exclusively via chat apps.',
      source: 'job_scam_analyzer',
    });
  }
  if (contactEmail && /@(gmail\.com|yahoo\.com|hotmail\.com|outlook\.com)$/i.test(contactEmail.trim()) && companyWebsite) {
    factors.push({
      code: 'FREE_EMAIL_RECRUITER',
      title: 'Free Webmail Used Instead of Corporate Domain',
      severity: 'medium',
      weight: 16,
      evidence: `Recruiter contact "${contactEmail}" uses a free webmail provider rather than the company domain.`,
      source: 'job_scam_analyzer',
    });
  }

  let webReport = null;
  if (companyWebsite) {
    webReport = await analyzeWebsite(companyWebsite, userId);
    factors.push(...webReport.riskFactors.filter((f) => f.weight > 0).map((f) => ({ ...f, weight: Math.round(f.weight * 0.7) })));
  }

  return buildExplainableReport({
    factors,
    inconclusive: !jobDescription.trim() && !companyWebsite,
    detectionMethods: ['recruitment_fraud_nlp', ...(webReport ? ['company_website_verification'] : [])],
    dataSources: ['local_job_analyzer', ...(webReport?.dataSources || [])],
    rawDetails: { contactEmail, companyWebsite, webSummary: webReport?.rawDetails || null },
  });
}

async function analyzeInvestmentScam({ pitchText = '', platformUrl = '' }, userId = null) {
  const factors = [];
  if (/\b(guaranteed return|risk[- ]?free profit|100% profit|daily roi|\d{2,3}%\s*(daily|weekly|monthly)|double your money|ponzi|refer and earn)\b/i.test(pitchText)) {
    factors.push({
      code: 'GUARANTEED_ROI_CLAIM',
      title: 'Guaranteed / Unrealistic Return Promise',
      severity: 'critical',
      weight: 42,
      evidence: 'Pitch promises guaranteed or abnormally high returns, a hallmark of Ponzi and investment fraud schemes.',
      source: 'investment_scam_analyzer',
    });
  }
  if (/\b(invest now before slots close|limited slots|deposit usdt|send btc|whatsapp group signal)\b/i.test(pitchText)) {
    factors.push({
      code: 'INVESTMENT_PRESSURE_TACTICS',
      title: 'High-Pressure Crypto/Deposit Solicitation',
      severity: 'high',
      weight: 28,
      evidence: 'Uses urgency and irreversible crypto transfer instructions.',
      source: 'investment_scam_analyzer',
    });
  }

  let webReport = null;
  if (platformUrl) {
    webReport = await analyzeWebsite(platformUrl, userId);
    factors.push(...webReport.riskFactors.filter((f) => f.weight > 0).map((f) => ({ ...f, weight: Math.round(f.weight * 0.7) })));
  }

  return buildExplainableReport({
    factors,
    inconclusive: !pitchText.trim() && !platformUrl,
    detectionMethods: ['investment_fraud_nlp', ...(webReport ? ['platform_domain_analysis'] : [])],
    dataSources: ['local_investment_analyzer', ...(webReport?.dataSources || [])],
    limitations: ['Educational risk assessment only; not regulated financial or legal advice.'],
    rawDetails: { platformUrl, webSummary: webReport?.rawDetails || null },
  });
}

async function analyzePaymentSafety({ paymentUrl = '', instructionText = '' }, userId = null) {
  const factors = [];
  let linkReport = null;

  if (paymentUrl) {
    linkReport = await analyzeLink(paymentUrl, userId);
    factors.push(...linkReport.riskFactors.filter((f) => f.weight > 0));
  }

  if (/\b(send to personal account|friends and family|crypto only|gift card|western union|share otp|cvv)\b/i.test(instructionText)) {
    factors.push({
      code: 'UNSAFE_PAYMENT_INSTRUCTION',
      title: 'Unprotected Payment Method or Credential Request',
      severity: 'critical',
      weight: 40,
      evidence: 'Payment instructions request irreversible transfers or sensitive OTP/CVV details.',
      source: 'payment_safety_analyzer',
    });
  }

  return buildExplainableReport({
    factors,
    inconclusive: !paymentUrl && !instructionText.trim(),
    detectionMethods: ['payment_link_verification', 'payment_instruction_audit'],
    dataSources: ['local_payment_analyzer', ...(linkReport?.dataSources || [])],
    limitations: ['This platform never collects or stores card numbers, CVVs, banking passwords, or financial OTPs.'],
    rawDetails: { paymentUrl, linkSummary: linkReport?.rawDetails || null },
  });
}

async function analyzeBrandImpersonation({ targetDomainOrUrl, claimedBrand = '' }, userId = null) {
  const webReport = await analyzeWebsite(targetDomainOrUrl, userId);
  const hostname = webReport.rawDetails.domain;
  const check = detectBrandImpersonation(hostname, webReport.rawDetails.url);
  const factors = [...webReport.riskFactors];

  if (claimedBrand && !hostname.includes(claimedBrand.toLowerCase().replace(/\s+/g, ''))) {
    factors.push({
      code: 'CLAIMED_BRAND_DOMAIN_MISMATCH',
      title: `Domain Does Not Match Claimed Brand "${claimedBrand}"`,
      severity: 'high',
      weight: 26,
      evidence: `Domain "${hostname}" does not contain the claimed brand identifier "${claimedBrand}".`,
      source: 'brand_impersonation_analyzer',
    });
  }

  return buildExplainableReport({
    factors,
    detectionMethods: [...webReport.detectionMethods, 'homograph_and_typosquatting_check'],
    dataSources: webReport.dataSources,
    limitations: webReport.limitations,
    rawDetails: {
      ...webReport.rawDetails,
      claimedBrand,
      brandMatch: check,
    },
  });
}

async function analyzeDocumentFraud({ documentText = '', claimedCompany = '', invoiceAmount = '' }, file = null) {
  const factors = [];
  const lower = documentText.toLowerCase();

  if (/\b(updated bank details|new beneficiary|urgent wire|overdue penalty|bitcoin wallet)\b/i.test(lower)) {
    factors.push({
      code: 'INVOICE_BEC_PATTERN',
      title: 'Suspicious Beneficiary Change or Urgent Wire Instruction',
      severity: 'high',
      weight: 34,
      evidence: 'Document contains Business Email Compromise (BEC) / invoice diversion payment language.',
      source: 'document_fraud_analyzer',
    });
  }

  if (claimedCompany && documentText && !lower.includes(claimedCompany.toLowerCase())) {
    factors.push({
      code: 'INVOICE_COMPANY_MISMATCH',
      title: 'Claimed Company Name Absent in Document Text',
      severity: 'medium',
      weight: 18,
      evidence: `Claimed company "${claimedCompany}" was not found in the submitted document text.`,
      source: 'document_fraud_analyzer',
    });
  }

  let fileHash = null;
  if (file) {
    const buf = await fs.promises.readFile(file.path);
    fileHash = crypto.createHash('sha256').update(buf).digest('hex');
  }

  return buildExplainableReport({
    factors,
    inconclusive: !documentText.trim() && !file,
    detectionMethods: ['invoice_bec_heuristics', ...(file ? ['document_metadata_hashing'] : [])],
    dataSources: ['local_document_analyzer'],
    limitations: ['Automated document inspection cannot certify legal authenticity without authoritative issuer verification.'],
    rawDetails: {
      claimedCompany,
      invoiceAmount,
      fileName: file?.originalname || null,
      fileHashSha256: fileHash,
    },
  });
}

async function analyzeDataBreach({ email }, userId = null) {
  const res = await checkEmailBreaches(email, userId);
  const factors = [];
  const limitations = [];

  if (res.status !== 'ok') {
    limitations.push(res.reason);
    return buildExplainableReport({
      factors: [],
      inconclusive: true,
      detectionMethods: ['breach_intelligence_lookup'],
      dataSources: [],
      limitations,
      providerStatuses: { hibp: res.status },
      rawDetails: { email, available: false, reason: res.reason },
    });
  }

  if (res.data.breached) {
    factors.push({
      code: 'EMAIL_BREACH_EXPOSURE',
      title: `Found in ${res.data.breachCount} Known Data Breach(es)`,
      severity: res.data.breachCount >= 3 ? 'high' : 'medium',
      weight: Math.min(60, res.data.breachCount * 18),
      evidence: `Email appeared in ${res.data.breachCount} breach dataset(s): ${res.data.breaches.map((b) => b.title).slice(0, 5).join(', ')}.`,
      source: 'hibp_breach',
    });
  }

  return buildExplainableReport({
    factors,
    detectionMethods: ['breach_intelligence_lookup'],
    dataSources: ['hibp_breach'],
    providerStatuses: { hibp: 'ok' },
    limitations: ['Leaked passwords or private stolen data are never displayed.'],
    rawDetails: { email, ...res.data },
  });
}

async function analyzeQuarantinedFile(file, { externalLookupConsent = false } = {}, userId = null) {
  const buf = await fs.promises.readFile(file.path);
  const sha256Hash = crypto.createHash('sha256').update(buf).digest('hex');
  const ext = path.extname(file.originalname || '').toLowerCase();
  const magicHex = buf.subarray(0, 8).toString('hex').toUpperCase();

  const factors = [];
  const limitations = [];
  const dataSources = ['local_file_inspector'];

  const isPeExecutable = magicHex.startsWith('4D5A'); // MZ
  const isElf = magicHex.startsWith('7F454C46');
  if (isPeExecutable || isElf) {
    factors.push({
      code: 'EXECUTABLE_MAGIC_BYTES',
      title: 'Binary Executable Header Detected',
      severity: 'high',
      weight: 35,
      evidence: `File magic bytes (${magicHex.slice(0, 8)}) indicate a native executable binary regardless of filename "${file.originalname}".`,
      source: 'local_file_inspector',
    });
  }

  if (ext === '.pdf' && !buf.subarray(0, 5).toString('utf8').startsWith('%PDF-')) {
    factors.push({
      code: 'MIME_EXTENSION_MISMATCH',
      title: 'File Extension Does Not Match Content Signature',
      severity: 'high',
      weight: 28,
      evidence: 'File claims .pdf extension but lacks a valid %PDF- header.',
      source: 'local_file_inspector',
    });
  }

  let vtRes = { status: 'skipped_consent_required', reason: 'External hash lookup skipped unless explicit user consent is granted.' };
  if (externalLookupConsent) {
    vtRes = await checkVirusTotalFileHash(sha256Hash, userId);
    if (vtRes.status === 'ok' && vtRes.data) {
      dataSources.push('virustotal_file');
      if (vtRes.data.malicious > 0) {
        factors.push({
          code: 'VT_MALWARE_HASH_MATCH',
          title: 'Malware Hash Match on VirusTotal',
          severity: 'critical',
          weight: Math.min(65, vtRes.data.malicious * 15),
          evidence: `${vtRes.data.malicious} antivirus engines flagged SHA-256 ${sha256Hash.slice(0, 16)}...`,
          source: 'virustotal_file',
        });
      }
    } else {
      limitations.push(`VirusTotal hash check: ${vtRes.reason}`);
    }
  } else {
    limitations.push('External hash intelligence lookup was not run (requires explicit consent toggle).');
  }

  return buildExplainableReport({
    factors,
    inconclusive: factors.length === 0 && vtRes.status !== 'ok',
    detectionMethods: ['sha256_hashing', 'magic_byte_signature_check', ...(vtRes.status === 'ok' ? ['virustotal_hash_lookup'] : [])],
    dataSources,
    limitations,
    providerStatuses: { virusTotalFile: vtRes.status },
    rawDetails: {
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      sha256: sha256Hash,
      magicHeaderHex: magicHex,
      virusTotal: vtRes.data || null,
    },
  });
}

async function analyzeQrPayload({ decodedPayload }, userId = null) {
  const trimmed = String(decodedPayload || '').trim();
  const isUrl = /^https?:\/\//i.test(trimmed);
  const isUpiOrPayment = /^(upi:|bitcoin:|ethereum:|pay:|raast:|iban:)/i.test(trimmed);

  if (isUrl) {
    const linkReport = await analyzeLink(trimmed, userId);
    return {
      ...linkReport,
      rawDetails: { ...linkReport.rawDetails, qrType: 'url', decodedPayload: trimmed },
    };
  }

  const factors = [];
  if (isUpiOrPayment) {
    factors.push({
      code: 'PAYMENT_QR_CODE',
      title: 'Direct Payment URI Encoded in QR',
      severity: 'medium',
      weight: 25,
      evidence: `QR code initiates a payment transfer (${trimmed.slice(0, 60)}). Always verify merchant identity before approving.`,
      source: 'qr_payload_inspector',
    });
  }

  return buildExplainableReport({
    factors,
    inconclusive: !isUpiOrPayment,
    detectionMethods: ['qr_payload_classification'],
    dataSources: ['local_qr_analyzer'],
    limitations: ['QR payloads are never automatically opened or navigated to.'],
    rawDetails: { qrType: isUpiOrPayment ? 'payment_uri' : 'text', decodedPayload: trimmed },
  });
}

module.exports = {
  analyzeSocialScam,
  analyzeJobScam,
  analyzeInvestmentScam,
  analyzePaymentSafety,
  analyzeBrandImpersonation,
  analyzeDocumentFraud,
  analyzeDataBreach,
  analyzeQuarantinedFile,
  analyzeQrPayload,
};
