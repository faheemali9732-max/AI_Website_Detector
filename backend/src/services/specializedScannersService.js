const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { checkVirusTotalFileHash } = require('../providers/threatIntelProviders');
const {
  checkEmailBreaches,
  checkCompromisedPasswordPrefix,
  hashPasswordForKAnonymity,
} = require('../providers/communicationProviders');
const { queryFactCheck } = require('../providers/commerceAndAiProviders');
const { evaluatePasswordStrength } = require('../security/cryptoUtils');
const { analyzeWebsite, detectBrandImpersonation } = require('./websiteIntelService');
const { analyzeLink } = require('./linkScannerService');
const { callAiEngine } = require('./aiEngineClient');
const { buildExplainableReport } = require('./riskScoringService');
const AppError = require('../utils/AppError');

async function analyzeFakeNews({ claimText = '', articleUrl = '' }, userId = null) {
  const factors = [];
  const dataSources = ['local_claim_analyzer'];
  const limitations = ['Automated claim verification relies on external fact-checking registries and cannot verify novel breaking news independently.'];

  let fetchedArticle = null;
  if (articleUrl) {
    const webReport = await analyzeWebsite(articleUrl, userId);
    fetchedArticle = webReport.rawDetails;
    if (webReport.overallRiskScore >= 46) {
      factors.push({
        code: 'UNRELIABLE_SOURCE_DOMAIN',
        title: 'Submitted Article Domain Has Elevated Risk Signals',
        severity: 'high',
        weight: 22,
        evidence: `Source domain "${webReport.rawDetails.domain}" scored ${webReport.overallRiskScore}/100 on website trust checks.`,
        source: 'website_analyzer',
      });
    }
  }

  const text = (claimText || fetchedArticle?.htmlAnalysis?.title || '').trim();
  const sensationalRegex = /\b(shocking truth|100% cure|secret they hide|miracle|share before deleted|breaking leaked|banned video)\b/i;
  if (sensationalRegex.test(text)) {
    factors.push({
      code: 'SENSATIONALIST_FRAMING',
      title: 'Sensationalist or Viral Manipulation Language',
      severity: 'medium',
      weight: 18,
      evidence: 'Text contains high-arousal clickbait or urgency framing commonly seen in misinformation.',
      source: 'local_claim_analyzer',
    });
  }

  let factCheckRes = { status: 'unavailable', data: null, reason: 'No claim text provided.' };
  if (text.length >= 10) {
    factCheckRes = await queryFactCheck(text.slice(0, 200), userId);
    if (factCheckRes.status === 'ok') {
      dataSources.push('google_fact_check');
    } else {
      limitations.push(`Fact-check registry: ${factCheckRes.reason}`);
    }
  }

  let verdict = 'Insufficiently verified';
  const claims = factCheckRes.data?.claims || [];
  if (claims.length > 0) {
    const ratings = claims.flatMap((c) => c.reviews.map((r) => String(r.rating || '').toLowerCase()));
    const falseHits = ratings.filter((r) => /false|fake|misleading|incorrect|pants on fire|altered/.test(r)).length;
    const trueHits = ratings.filter((r) => /true|accurate|correct|verified/.test(r)).length;
    if (falseHits > 0 && trueHits > 0) verdict = 'Disputed';
    else if (falseHits > 0) {
      verdict = 'Contradicted';
      factors.push({
        code: 'FACT_CHECK_CONTRADICTED',
        title: 'Contradicted by Published Fact-Check Reviews',
        severity: 'critical',
        weight: 45,
        evidence: `${falseHits} fact-check review(s) rated matching claims as false or misleading.`,
        source: 'google_fact_check',
      });
    } else if (trueHits > 0) {
      verdict = 'Supported';
    }
  }

  const inconclusive = verdict === 'Insufficiently verified' && factors.length === 0;
  return buildExplainableReport({
    factors,
    inconclusive,
    detectionMethods: ['claim_extraction', 'sensationalism_nlp', 'fact_check_api_lookup'],
    dataSources,
    limitations,
    providerStatuses: { googleFactCheck: factCheckRes.status },
    rawDetails: {
      extractedClaim: text,
      verdict,
      citations: claims,
      articleSummary: fetchedArticle ? { domain: fetchedArticle.domain, title: fetchedArticle.htmlAnalysis?.title } : null,
    },
  });
}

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

async function analyzePasswordSecurity({ password, checkCompromised = true }, userId = null) {
  const strength = evaluatePasswordStrength(password);
  const factors = [];
  const limitations = [];
  let pwnedResult = null;

  if (!strength.valid) {
    factors.push({
      code: 'WEAK_PASSWORD_COMPLEXITY',
      title: 'Password Fails Complexity Standards',
      severity: 'high',
      weight: 35,
      evidence: `Password strength rated "${strength.label}" (${strength.score}/100).`,
      source: 'password_strength_analyzer',
    });
  }

  if (checkCompromised) {
    const { prefix, suffix } = hashPasswordForKAnonymity(password);
    pwnedResult = await checkCompromisedPasswordPrefix(prefix, suffix, userId);
    if (pwnedResult.status === 'ok' && pwnedResult.data?.compromised) {
      factors.push({
        code: 'COMPROMISED_PASSWORD',
        title: 'Password Appears in Public Breach Corpus',
        severity: 'critical',
        weight: 60,
        evidence: `Hash-prefix k-anonymity check matched ${pwnedResult.data.exposureCount.toLocaleString()} historical breach occurrences.`,
        source: 'hibp_pwned_passwords',
      });
    } else if (pwnedResult.status !== 'ok') {
      limitations.push(`Compromised password lookup: ${pwnedResult.reason}`);
    }
  }

  // NEVER store raw password in rawDetails!
  return buildExplainableReport({
    factors,
    detectionMethods: ['entropy_and_complexity_check', 'k_anonymity_sha1_prefix_check'],
    dataSources: ['local_password_toolkit', ...(pwnedResult?.status === 'ok' ? ['hibp_pwned_passwords'] : [])],
    limitations: ['Raw passwords are never stored, logged, or transmitted to external APIs.'],
    providerStatuses: { pwnedPasswords: pwnedResult?.status || 'skipped' },
    rawDetails: {
      strengthScore: strength.score,
      strengthLabel: strength.label,
      checks: strength.checks,
      compromisedCheck: pwnedResult?.data || null,
    },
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

async function analyzeImageOrDeepfake(file, mode = 'image') {
  const buf = await fs.promises.readFile(file.path);
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  const isVideo = mime === 'video/mp4' || mime === 'video/webm' || ['.mp4', '.webm'].includes(ext);

  if (mode === 'image' && isVideo) {
    throw new AppError('MP4/WEBM videos are not supported on /scans/image. Use /scans/deepfake for video analysis.', 400, 'INVALID_FILE_TYPE');
  }

  if (mode === 'deepfake' && isVideo) {
    const validMp4 = buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
    const validWebm = buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    if ((mime === 'video/mp4' || ext === '.mp4') && !validMp4) {
      throw new AppError('Invalid MP4 container header: missing ISO Base Media ftyp box.', 400, 'INVALID_MEDIA_FORMAT');
    }
    if ((mime === 'video/webm' || ext === '.webm') && !validWebm) {
      throw new AppError('Invalid WEBM container header: missing EBML magic signature.', 400, 'INVALID_MEDIA_FORMAT');
    }
  }

  const base64 = buf.toString('base64');
  const endpoint = mode === 'deepfake' ? '/analyze/deepfake' : '/analyze/image';
  const aiRes = await callAiEngine(endpoint, { image_base64: base64, filename: file.originalname, mime_type: file.mimetype }, 10000);

  if (aiRes.httpStatus === 400) {
    throw new AppError(aiRes.reason || 'Unsupported or malformed media file format.', 400, 'INVALID_MEDIA_FORMAT');
  }

  const factors = [];
  const limitations = [
    mode === 'deepfake'
      ? 'Synthetic media scores are probabilistic indicators only and never identify private individuals or prove intent.'
      : 'Image metadata and perceptual hashes cannot independently prove physical product authenticity.',
  ];

  if (!aiRes.available) {
    limitations.push(`Python AI Engine unavailable: ${aiRes.reason}`);
    return buildExplainableReport({
      factors: [],
      inconclusive: true,
      detectionMethods: [isVideo ? 'video_container_header_check' : 'image_metadata_inspection'],
      dataSources: [],
      limitations,
      providerStatuses: { pythonAiEngine: aiRes.status },
      rawDetails: { filename: file.originalname, mimeType: file.mimetype, sizeBytes: file.size, isVideo },
    });
  }

  const d = aiRes.data;
  if (d.opencv_used === false) {
    limitations.push('OpenCV (cv2) is not installed on the Python AI service; NumPy/Pillow fallback forensics were applied.');
  }

  if (d.video_metadata_only) {
    if (d.editor_markers?.length) {
      factors.push({
        code: 'VIDEO_ENCODER_METADATA_MARKERS',
        title: 'Video Container References Editing / Generative Software Markers',
        severity: 'info',
        weight: 0,
        evidence: `Container metadata references software/tool markers: ${d.editor_markers.join(', ')}. Frame-level deepfake inference was not run.`,
        source: 'python_cv_engine',
      });
    }
    limitations.push('MP4/WEBM frame extraction and temporal neural deepfake models are unavailable; returning inconclusive container inspection only without fabricating predictions.');
    return buildExplainableReport({
      factors,
      inconclusive: true,
      detectionMethods: ['video_container_metadata_inspection'],
      dataSources: ['python_cv_engine'],
      modelVersion: d.model_version || 'container-forensics-1.0',
      limitations,
      providerStatuses: { pythonAiEngine: 'ok' },
      rawDetails: d,
    });
  }

  if (typeof d.anomaly_score === 'number') {
    if (d.anomaly_score >= 45) {
      factors.push({
        code: mode === 'deepfake' ? 'SYNTHETIC_MEDIA_INDICATORS' : 'IMAGE_MANIPULATION_INDICATORS',
        title: mode === 'deepfake' ? 'Elevated Synthetic / Manipulation Signal' : 'Image Forensics Anomaly Detected',
        severity: d.anomaly_score >= 70 ? 'high' : 'medium',
        weight: Math.min(60, Math.round(d.anomaly_score * 0.7)),
        evidence: d.indicators?.join(' ') || d.summary || 'Image frequency/noise/EXIF analysis detected elevated manipulation indicators.',
        source: 'python_cv_engine',
      });
    } else if (d.anomaly_score >= 25) {
      factors.push({
        code: mode === 'deepfake' ? 'MODERATE_SYNTHETIC_HEURISTIC_CUES' : 'MODERATE_CV_FORENSIC_CUES',
        title: `CV Forensic Heuristic Cues (Score ${d.anomaly_score}/95)`,
        severity: 'low',
        weight: Math.round(d.anomaly_score * 0.35),
        evidence: d.indicators?.join(' ') || d.summary || 'Computer vision heuristics noted low-grade texture or metadata anomalies.',
        source: 'python_cv_engine',
      });
    } else if (d.anomaly_score > 0 && d.indicators?.length) {
      factors.push({
        code: 'IMAGE_METADATA_NOTICE',
        title: `Image Forensics Metadata Note (Score ${d.anomaly_score}/95)`,
        severity: 'info',
        weight: Math.round(d.anomaly_score * 0.25),
        evidence: d.indicators.join(' '),
        source: 'python_cv_engine',
      });
    }
  }

  return buildExplainableReport({
    factors,
    inconclusive: false,
    detectionMethods: ['exif_metadata_extraction', 'perceptual_phash', 'cv_noise_frequency_analysis'],
    dataSources: ['python_cv_engine'],
    modelVersion: d.model_version || 'cv-forensics-1.0',
    limitations,
    providerStatuses: { pythonAiEngine: 'ok' },
    rawDetails: d,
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
  analyzeFakeNews,
  analyzeSocialScam,
  analyzeJobScam,
  analyzeInvestmentScam,
  analyzePaymentSafety,
  analyzeBrandImpersonation,
  analyzeDocumentFraud,
  analyzeDataBreach,
  analyzePasswordSecurity,
  analyzeQuarantinedFile,
  analyzeImageOrDeepfake,
  analyzeQrPayload,
};
