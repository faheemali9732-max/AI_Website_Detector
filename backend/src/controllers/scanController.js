const crypto = require('crypto');
const {
  Scan,
  ScanResult,
  WebsiteAnalysis,
  LinkAnalysis,
  Notification,
  UserSettings,
} = require('../models');
const fs = require('fs');
const { sha256 } = require('../security/cryptoUtils');
const { cleanupUploadedFile, cleanupUploadedFiles } = require('../middleware/uploadMiddleware');
const { emitToUser } = require('../sockets/socketManager');
const { analyzeWebsite } = require('../services/websiteIntelService');
const { analyzeLink } = require('../services/linkScannerService');
const {
  analyzeShoppingScam,
  analyzeFakeReviews,
} = require('../services/shoppingIntelService');
const {
  analyzePhoneNumber,
  analyzeEmailSecurity,
  analyzeSmsWhatsapp,
  analyzeConversation,
} = require('../services/communicationsIntelService');
const {
  analyzeSocialScam,
  analyzeJobScam,
  analyzeInvestmentScam,
  analyzePaymentSafety,
  analyzeBrandImpersonation,
  analyzeDocumentFraud,
  analyzeDataBreach,
  analyzeQuarantinedFile,
} = require('../services/specializedScannersService');
const { processEvidenceFiles, parseStructuredEntitiesFromText, parseEmlContent } = require('../services/evidenceProcessingService');
const { analyzeQrEvidence } = require('../services/qrEvidenceService');
const { verifyPhysicalBrandAndProduct } = require('../services/brandPhysicalService');
const { generateGeminiScanInsight } = require('../services/aiEnrichmentService');
const { inspectWebsiteHistory } = require('../services/historicalIntelService');
const { lookupWebsiteGeoLocation } = require('../services/geoLocationService');
const { analyzeVisualClone } = require('../services/visualCloneService');
const { buildExplainableReport, categorizeRiskScore } = require('../services/riskScoringService');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

async function persistScanResult(userId, { scanType, target, normalizedTarget = '', summary = '', durationMs = 0, report, files = [], externalAiConsent = true }) {
  const settings = await UserSettings.findOne({ userId }).lean();
  const saveHistory = settings?.privacy?.saveScanHistory !== false;

  if (!report.aiInsights) {
    try {
      const effectiveConsent = externalAiConsent !== false && externalAiConsent !== 'false' && settings?.privacy?.allowExternalAiAnalysis !== false;
      const aiFiles = files.length ? files : report._uploadedFilesForAi || [];
      report.aiInsights = await generateGeminiScanInsight({
        scanType,
        target,
        report,
        files: aiFiles,
        userId,
        externalAiConsent: effectiveConsent,
      });
    } catch {
      report.aiInsights = { available: false, isAiGenerated: false, provider: 'deterministic_only', reason: 'AI enrichment unavailable.' };
    }
  }

  const scan = await Scan.create({
    userId,
    scanType,
    target: String(target).slice(0, 4000),
    normalizedTarget: String(normalizedTarget || target).slice(0, 500),
    status: 'completed',
    riskScore: report.overallRiskScore,
    riskCategory: report.riskCategory,
    summary: summary || `${scanType} analysis classified as ${report.riskCategory}`,
    isSaved: saveHistory,
    durationMs,
  });

  const result = await ScanResult.create({
    scanId: scan._id,
    userId,
    overallRiskScore: report.overallRiskScore,
    riskCategory: report.riskCategory,
    confidence: report.confidence,
    detectionMethods: report.detectionMethods,
    dataSources: report.dataSources,
    modelVersion: report.modelVersion,
    riskFactors: report.riskFactors,
    limitations: report.limitations,
    recommendedActions: report.recommendedActions,
    providerStatuses: report.providerStatuses,
    rawDetails: report.rawDetails,
    ...(report.evidenceMetadata ? { evidenceMetadata: report.evidenceMetadata } : {}),
    ...(report.ocrExtracted ? { ocrExtracted: report.ocrExtracted } : {}),
    ...(report.qrVerification ? { qrVerification: report.qrVerification } : {}),
    ...(report.barcodeVerification ? { barcodeVerification: report.barcodeVerification } : {}),
    ...(report.manufacturerVerification ? { manufacturerVerification: report.manufacturerVerification } : {}),
    ...(report.productDetails ? { productDetails: report.productDetails } : {}),
    ...(report.detectedCategory ? { detectedCategory: report.detectedCategory } : {}),
    ...(report.classification ? { classification: report.classification } : {}),
    ...(report.utilityBillDetails ? { utilityBillDetails: report.utilityBillDetails } : {}),
    ...(report.verificationBreakdown ? { verificationBreakdown: report.verificationBreakdown } : {}),
    ...(report.authenticityAssessment ? { authenticityAssessment: report.authenticityAssessment } : {}),
    ...(report.aiInsights ? { aiInsights: report.aiInsights } : {}),
    ...(report.imageComparison ? { imageComparison: report.imageComparison } : {}),
  });

  scan.resultId = result._id;
  await scan.save();

  if (report.overallRiskScore !== null && report.overallRiskScore >= 71) {
    const notif = await Notification.create({
      userId,
      type: 'high_risk_alert',
      title: `High-Risk ${scanType.toUpperCase()} Detected (${report.overallRiskScore}/100)`,
      message: `Target "${String(target).slice(0, 80)}" triggered high-risk indicators.`,
      severity: 'danger',
      link: `/dashboard/history/${scan._id}`,
      metadata: { scanId: scan._id.toString(), riskScore: report.overallRiskScore },
    });
    emitToUser(userId, 'notification:new', notif);
  }

  emitToUser(userId, 'scan:completed', {
    scanId: scan._id.toString(),
    scanType,
    riskScore: report.overallRiskScore,
    riskCategory: report.riskCategory,
  });

  return { scan, result };
}

function parseEvidenceCategories(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return raw.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return [];
}

function getRequestFiles(req) {
  if (Array.isArray(req.files) && req.files.length) return req.files;
  if (req.file) return [req.file];
  return [];
}

async function attachEvidenceToReport(report, req, userId) {
  const files = getRequestFiles(req);
  const ocrText = req.body?.ocrText || '';
  const categories = parseEvidenceCategories(req.body?.evidenceCategories);

  if (!files.length && !ocrText.trim()) {
    return report;
  }

  const evidenceResult = files.length ? await processEvidenceFiles(files, categories, userId) : { metadataList: [], factors: [], aiVisionUsed: false, imageComparison: null };
  const ocrParsed = ocrText.trim() ? parseStructuredEntitiesFromText(ocrText) : null;

  const mergedFactors = [...(report.riskFactors || []), ...evidenceResult.factors];
  const hadInconclusive = report.riskCategory === 'Inconclusive' && mergedFactors.length === 0 && !files.length && !ocrParsed;
  const totalWeight = mergedFactors.reduce((acc, f) => acc + (Number(f.weight) || 0), 0);
  const newScore = hadInconclusive ? null : Math.max(0, Math.min(100, Math.round(totalWeight)));

  return {
    ...report,
    overallRiskScore: newScore,
    riskCategory: categorizeRiskScore(newScore, hadInconclusive),
    riskFactors: mergedFactors,
    detectionMethods: Array.from(new Set([...(report.detectionMethods || []), ...(files.length ? ['proof_photo_forensics'] : []), ...(ocrParsed ? ['ocr_text_extraction'] : [])])),
    dataSources: Array.from(new Set([...(report.dataSources || []), ...(evidenceResult.aiVisionUsed ? ['python_cv_engine'] : []), ...(ocrParsed ? ['ocr_entity_parser'] : [])])),
    ...(evidenceResult.metadataList.length ? { evidenceMetadata: evidenceResult.metadataList } : {}),
    ...(evidenceResult.imageComparison ? { imageComparison: evidenceResult.imageComparison } : {}),
    ...(ocrParsed ? { ocrExtracted: { rawText: ocrText.trim().slice(0, 8000), ...ocrParsed } } : {}),
    ...(files.length ? { _uploadedFilesForAi: files } : {}),
  };
}

function detectUniversalInputType(input = '') {
  const raw = String(input || '');
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed) || (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed) && !trimmed.includes('@'))) {
    if (/(bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|is\.gd)/i.test(trimmed)) return { detectedType: 'link', confidence: 0.92 };
    if (/(\/product|\/dp\/|\/item\/|daraz\.pk|amazon\.|ebay\.|aliexpress\.)/i.test(trimmed)) return { detectedType: 'shopping', confidence: 0.85 };
    return { detectedType: 'website', confidence: 0.9 };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return { detectedType: 'breach', confidence: 0.9 };
  if (/^\+?\d[\d\s-]{6,16}\d$/.test(trimmed)) {
    return { detectedType: 'phone', confidence: 0.88 };
  }
  if (/(otp|lottery|jeeto|inaam|account block|urgent|easypaisa|jazzcash|click link)/i.test(trimmed)) {
    return { detectedType: 'message', confidence: 0.86 };
  }
  if (/(guaranteed return|daily roi|crypto|invest|ponzi)/i.test(trimmed)) {
    return { detectedType: 'investment', confidence: 0.82 };
  }
  if (/(registration fee|salary|hiring|interview|job offer)/i.test(trimmed)) {
    return { detectedType: 'job', confidence: 0.82 };
  }
  return { detectedType: 'message', confidence: 0.6 };
}

async function universalScan(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const {
      input = '',
      preferredType,
      ocrText = '',
      qrPayload = '',
    } = req.body;
    const effectiveInput = String(input || qrPayload || ocrText || (files[0]?.originalname || '')).trim();
    if (!effectiveInput && !files.length) {
      throw new AppError('Input, file, screenshot, or QR code is required for Universal AI Scanner.', 400, 'VALIDATION_ERROR');
    }

    const detection = preferredType ? { detectedType: preferredType, confidence: 1 } : detectUniversalInputType(ocrText || effectiveInput);
    let report;
    const type = detection.detectedType;

    if (qrPayload || (preferredType === 'qr' && effectiveInput)) {
      const qrInput = qrPayload || effectiveInput;
      report = await analyzeQrEvidence(
        { decodedPayload: qrInput, productContext: Boolean(req.body.claimedBrand) },
        req.user._id
      );
      report.qrVerification = report.rawDetails;
    } else if (preferredType === 'payment') {
      report = await analyzePaymentSafety({ paymentUrl: /^https?:\/\//i.test(effectiveInput) ? effectiveInput : '', instructionText: ocrText || effectiveInput }, req.user._id);
    } else if (preferredType === 'document') {
      report = await analyzeDocumentFraud({ documentText: [input, ocrText].filter(Boolean).join('\n') }, files[0] || null);
    } else if (preferredType === 'brand') {
      report = await verifyPhysicalBrandAndProduct({ brandName: input, ocrText, evidenceCategories: parseEvidenceCategories(req.body.evidenceCategories) }, files, req.user._id);
    } else if (preferredType === 'screenshot') {
      const parsed = parseStructuredEntitiesFromText(ocrText || effectiveInput);
      const factors = [];
      if (parsed.urls.length > 0) {
        try {
          const linkRep = await analyzeLink(parsed.urls[0], req.user._id);
          factors.push(...linkRep.riskFactors);
        } catch {
          // ignore
        }
      }
      if (/\b(password|verify account|otp|suspended|login|sign in|urgent payment|won a prize)\b/i.test(`${input} ${ocrText}`)) {
        factors.push({
          code: 'SCREENSHOT_PHISHING_WORDING',
          title: 'Suspicious Credential / Urgency Wording in Screenshot',
          severity: 'high',
          weight: 26,
          evidence: 'Visible screenshot text contains credential, login, or urgency phrasing.',
          source: 'screenshot_ocr_analyzer',
        });
      }
      report = buildExplainableReport({
        factors,
        inconclusive: factors.length === 0 && !files.length && !ocrText.trim(),
        detectionMethods: ['screenshot_ocr_analysis', ...(files.length ? ['cv_image_forensics'] : [])],
        dataSources: ['local_screenshot_analyzer'],
        rawDetails: { visibleUrls: parsed.urls, brandsDetected: parsed.brandsDetected, pricesDetected: parsed.prices },
      });
    } else if (files.length && !input.trim() && !ocrText.trim() && (preferredType === 'file' || !preferredType)) {
      report = await analyzeQuarantinedFile(files[0], {}, req.user._id);
    } else if (type === 'website' || type === 'domain') {
      report = await analyzeWebsite(effectiveInput, req.user._id);
    } else if (type === 'shopping') {
      report = await analyzeShoppingScam({ storeUrl: /^https?:\/\//i.test(effectiveInput) ? effectiveInput : '', storeName: effectiveInput }, req.user._id);
    } else if (type === 'link') {
      report = await analyzeLink(effectiveInput, req.user._id);
    } else if (type === 'phone') {
      report = await analyzePhoneNumber({ phoneNumber: effectiveInput });
    } else if (type === 'breach') {
      report = await analyzeDataBreach({ email: effectiveInput }, req.user._id);
    } else if (type === 'investment') {
      report = await analyzeInvestmentScam({ pitchText: effectiveInput }, req.user._id);
    } else if (type === 'job') {
      report = await analyzeJobScam({ jobDescription: effectiveInput }, req.user._id);
    } else {
      report = await analyzeSmsWhatsapp({ messageText: effectiveInput, channel: 'universal' });
    }

    report = await attachEvidenceToReport(report, req, req.user._id);

    const isSensitiveDoc = type === 'document';
    const rawConsent = req.body.externalAiConsent;
    const effectiveAiConsent =
      rawConsent === 'true' || rawConsent === true
        ? true
        : rawConsent === 'false' || rawConsent === false
          ? false
          : !isSensitiveDoc;

    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'universal',
      target: effectiveInput || files[0]?.originalname || 'Evidence Upload',
      durationMs: Date.now() - start,
      externalAiConsent: effectiveAiConsent,
      report: {
        ...report,
        rawDetails: { ...report.rawDetails, detectedInputType: type, detectionConfidence: detection.confidence },
      },
    });

    await cleanupUploadedFiles(files);
    return sendSuccess(res, {
      message: 'Universal AI scan completed.',
      data: { scan, result, detectedType: type, detectionConfidence: detection.confidence },
    });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanWebsite(req, res, next) {
  try {
    const start = Date.now();
    const { url } = req.body;
    if (!url) throw new AppError('Website URL is required.', 400, 'VALIDATION_ERROR');

    const report = await analyzeWebsite(url, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'website',
      target: url,
      normalizedTarget: report.rawDetails.domain,
      durationMs: Date.now() - start,
      report,
    });

    await WebsiteAnalysis.create({
      scanId: scan._id,
      userId: req.user._id,
      url: report.rawDetails.url,
      domain: report.rawDetails.domain,
      httpsEnabled: report.rawDetails.httpsEnabled,
      sslDetails: report.rawDetails.sslDetails,
      dnsRecords: report.rawDetails.dnsRecords,
      rdapSummary: report.rawDetails.rdapSummary,
      securityHeaders: report.rawDetails.securityHeaders,
      homographDetected: report.rawDetails.homographDetected,
      impersonatedBrand: report.rawDetails.impersonatedBrand,
      redirectChain: report.rawDetails.redirectChain,
      mlPrediction: report.rawDetails.mlPrediction,
    });

    return sendSuccess(res, { message: 'Website analysis completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  }
}

async function scanLink(req, res, next) {
  try {
    const start = Date.now();
    const { url, urls } = req.body;

    if (Array.isArray(urls) && urls.length > 0) {
      const limited = urls.slice(0, 15);
      const bulkResults = [];
      for (const item of limited) {
        try {
          const r = await analyzeLink(item, req.user._id);
          const persisted = await persistScanResult(req.user._id, {
            scanType: 'link',
            target: item,
            normalizedTarget: r.rawDetails.expandedUrl,
            durationMs: Date.now() - start,
            report: r,
          });
          bulkResults.push({ url: item, status: 'ok', scan: persisted.scan, result: persisted.result });
        } catch (err) {
          bulkResults.push({ url: item, status: 'error', error: err.message });
        }
      }
      return sendSuccess(res, { message: 'Bulk link scan completed.', data: { bulkResults } });
    }

    if (!url) throw new AppError('Link URL is required.', 400, 'VALIDATION_ERROR');
    const report = await analyzeLink(url, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'link',
      target: url,
      normalizedTarget: report.rawDetails.expandedUrl,
      durationMs: Date.now() - start,
      report,
    });

    await LinkAnalysis.create({
      scanId: scan._id,
      userId: req.user._id,
      submittedUrl: report.rawDetails.submittedUrl,
      expandedUrl: report.rawDetails.expandedUrl,
      isShortened: report.rawDetails.isShortened,
      redirectCount: report.rawDetails.redirectCount,
      redirectChain: report.rawDetails.redirectChain,
      trackingParams: report.rawDetails.trackingParams,
      suspiciousParams: report.rawDetails.suspiciousParams,
    });

    return sendSuccess(res, { message: 'Link analysis completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  }
}

function coerceNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function createEvidenceCapableHandler(scanType, analyzerFn, extractTarget) {
  return async (req, res, next) => {
    const files = getRequestFiles(req);
    try {
      const start = Date.now();
      let report = await analyzerFn(req.body, req.user._id, files);
      report = await attachEvidenceToReport(report, req, req.user._id);
      const target = extractTarget(req.body, files) || `${scanType} verification`;
      const { scan, result } = await persistScanResult(req.user._id, {
        scanType,
        target,
        durationMs: Date.now() - start,
        report,
      });
      await cleanupUploadedFiles(files);
      return sendSuccess(res, { message: `${scanType} analysis completed.`, data: { scan, result } });
    } catch (err) {
      return next(err);
    } finally {
      await cleanupUploadedFiles(files);
    }
  };
}

const scanShopping = createEvidenceCapableHandler(
  'shopping',
  async (b, uid) => {
    const payload = {
      ...b,
      discountClaimPercent: coerceNumberOrNull(b.discountClaimPercent),
      listedPrice: coerceNumberOrNull(b.listedPrice),
    };
    return analyzeShoppingScam(payload, uid);
  },
  (b, files) => b.storeUrl || b.storeName || files[0]?.originalname || 'Shopping Store'
);

const scanReviews = createEvidenceCapableHandler(
  'reviews',
  async (b) => {
    let reviews = b.reviews;
    if (typeof reviews === 'string') {
      try {
        reviews = JSON.parse(reviews);
      } catch {
        reviews = [];
      }
    }
    if ((!Array.isArray(reviews) || !reviews.length) && b.ocrText) {
      reviews = b.ocrText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 5)
        .map((text) => ({ rating: 5, text }));
    }
    return analyzeFakeReviews({ ...b, reviews: reviews || [] });
  },
  (b, files) => b.productName || files[0]?.originalname || 'Review Batch Analysis'
);

const scanPhone = createEvidenceCapableHandler('phone', analyzePhoneNumber, (b) => b.phoneNumber || 'Phone Number');

const scanEmail = createEvidenceCapableHandler(
  'email',
  async (b, _uid, files) => {
    let bodyInput = { ...b };
    const emlFile = files.find((f) => f.originalname?.toLowerCase().endsWith('.eml'));
    if (emlFile) {
      const rawEml = await fs.promises.readFile(emlFile.path, 'utf8');
      const parsedEml = parseEmlContent(rawEml);
      bodyInput = {
        ...bodyInput,
        senderEmail: bodyInput.senderEmail || parsedEml.senderEmail,
        replyToEmail: bodyInput.replyToEmail || parsedEml.replyToEmail,
        subject: bodyInput.subject || parsedEml.subject,
        rawHeaders: bodyInput.rawHeaders || parsedEml.rawHeaders,
        body: bodyInput.body || parsedEml.body,
      };
    } else if (!bodyInput.body && bodyInput.ocrText) {
      bodyInput.body = bodyInput.ocrText;
    }
    return analyzeEmailSecurity(bodyInput);
  },
  (b, files) => b.subject || b.senderEmail || files[0]?.originalname || 'Email Security Scan'
);

const scanMessage = createEvidenceCapableHandler(
  'message',
  (b) => analyzeSmsWhatsapp({ ...b, messageText: b.messageText || b.ocrText || '' }),
  (b, files) => (b.messageText || b.ocrText || files[0]?.originalname || 'Message Scan').slice(0, 120)
);

const scanSocial = createEvidenceCapableHandler(
  'social',
  (b, uid) => analyzeSocialScam({ ...b, contentText: b.contentText || b.ocrText || '' }, uid),
  (b, files) => b.profileOrPostUrl || (b.contentText || b.ocrText || files[0]?.originalname || '').slice(0, 120)
);

const scanJob = createEvidenceCapableHandler(
  'job',
  (b, uid) => analyzeJobScam({ ...b, jobDescription: [b.jobDescription, b.companyName, b.jobTitle, b.ocrText].filter(Boolean).join('\n') }, uid),
  (b, files) => b.companyWebsite || b.companyName || (b.jobDescription || b.ocrText || files[0]?.originalname || '').slice(0, 120)
);

const scanInvestment = createEvidenceCapableHandler(
  'investment',
  (b, uid) => analyzeInvestmentScam({ ...b, pitchText: [b.pitchText, b.platformName, b.promisedReturns, b.ocrText].filter(Boolean).join('\n') }, uid),
  (b, files) => b.platformUrl || b.platformName || (b.pitchText || b.ocrText || files[0]?.originalname || '').slice(0, 120)
);

const scanPayment = createEvidenceCapableHandler(
  'payment',
  async (b, uid) => {
    if (b.qrPayload && !b.paymentUrl) {
      return analyzeQrEvidence({ decodedPayload: b.qrPayload }, uid);
    }
    return analyzePaymentSafety({ ...b, instructionText: [b.instructionText, b.ocrText].filter(Boolean).join('\n') }, uid);
  },
  (b, files) => b.paymentUrl || b.qrPayload || (b.instructionText || b.ocrText || files[0]?.originalname || '').slice(0, 120)
);

const scanDomain = createEvidenceCapableHandler('domain', (b, uid) => analyzeWebsite(b.domain || b.url, uid), (b) => b.domain || b.url);
const scanBreach = createEvidenceCapableHandler('breach', analyzeDataBreach, (b) => b.email);
const scanConversation = createEvidenceCapableHandler('conversation', analyzeConversation, (b) => (b.conversationText || '').slice(0, 120));

const scanBrand = createEvidenceCapableHandler(
  'brand',
  async (b, uid, files) => {
    const mode = b.mode || (b.targetDomainOrUrl && !files.length && !b.productName && !b.qrPayload ? 'website' : 'physical');
    if (mode === 'website' && b.targetDomainOrUrl) {
      return analyzeBrandImpersonation(b, uid);
    }
    return verifyPhysicalBrandAndProduct(
      { ...b, evidenceCategories: parseEvidenceCategories(b.evidenceCategories) },
      files,
      uid
    );
  },
  (b, files) => b.targetDomainOrUrl || `${b.brandName || ''} ${b.productName || ''}`.trim() || files[0]?.originalname || 'Brand Verification'
);

const scanScreenshot = createEvidenceCapableHandler(
  'screenshot',
  async (b, uid, files) => {
    if (b.url && !files.length && !b.ocrText && !b.captureTargetScreenshot) {
      return analyzeWebsite(b.url, uid);
    }
    const text = b.ocrText || '';
    const parsed = parseStructuredEntitiesFromText(text);
    const factors = [];
    const detectionMethods = ['screenshot_ocr_analysis', 'visible_url_extraction', ...(files.length ? ['cv_image_forensics'] : [])];
    const dataSources = ['local_screenshot_analyzer'];
    const limitations = ['Screenshot inspection analyzes visible wording, extracted URLs, visual layout similarity, and image forensics; visual similarity alone does not prove fraud.'];

    if (parsed.urls.length > 0) {
      try {
        const linkRep = await analyzeLink(parsed.urls[0], uid);
        factors.push(...linkRep.riskFactors);
      } catch {
        // invalid or blocked URL extracted from OCR
      }
    }
    const lower = text.toLowerCase();
    if (/\b(password|verify account|otp|suspended|login|sign in|urgent payment|won a prize)\b/i.test(lower)) {
      factors.push({
        code: 'SCREENSHOT_PHISHING_WORDING',
        title: 'Suspicious Credential / Urgency Wording in Screenshot',
        severity: 'high',
        weight: 26,
        evidence: 'OCR text from screenshot contains login/verification/urgency wording commonly found in phishing or scam pages.',
        source: 'screenshot_ocr_analyzer',
      });
    }
    if (b.url) {
      const webRep = await analyzeWebsite(b.url, uid);
      factors.push(...webRep.riskFactors);
    }

    let visualComparison = null;
    const imageFiles = (files || []).filter((f) => (f.mimetype || '').startsWith('image/') && f.path);
    const inferredBrand = b.claimedBrand || parsed.brandsDetected?.[0] || '';
    if (imageFiles.length >= 1) {
      const suspectBuf = await fs.promises.readFile(imageFiles[0].path);
      const refBuf = imageFiles.length >= 2 ? await fs.promises.readFile(imageFiles[1].path) : null;
      const visualRep = await analyzeVisualClone({
        suspectBuffer: suspectBuf,
        referenceBuffer: refBuf,
        claimedBrand: inferredBrand,
        targetUrl: b.url || parsed.urls?.[0] || '',
        userId: uid,
      });
      visualComparison = visualRep.rawDetails?.visualComparison || null;
      if (visualRep.riskFactors?.length) factors.push(...visualRep.riskFactors);
      if (visualComparison?.available) {
        detectionMethods.push('cv_visual_clone_comparison');
        dataSources.push('python_cv_engine');
      }
    }

    const inconclusive = factors.length === 0 && !files.length && !text.trim();
    return buildExplainableReport({
      factors,
      inconclusive,
      detectionMethods,
      dataSources,
      limitations,
      rawDetails: {
        screenshotContext: b.screenshotContext || 'general',
        claimedBrand: inferredBrand || null,
        visibleUrls: parsed.urls,
        brandsDetected: parsed.brandsDetected,
        pricesDetected: parsed.prices,
        visualComparison,
      },
    });
  },
  (b, files) => b.url || files[0]?.originalname || `Screenshot (${b.screenshotContext || 'upload'})`
);

async function scanVisualClone(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const targetUrl = req.body?.targetUrl || req.body?.url || '';
    const claimedBrand = req.body?.claimedBrand || '';
    const captureTargetScreenshot = req.body?.captureTargetScreenshot === true || req.body?.captureTargetScreenshot === 'true';

    const imageFiles = files.filter((f) => (f.mimetype || '').startsWith('image/') && f.path);
    const suspectBuf = imageFiles[0] ? await fs.promises.readFile(imageFiles[0].path) : null;
    const refBuf = imageFiles[1] ? await fs.promises.readFile(imageFiles[1].path) : null;

    if (!suspectBuf && !targetUrl) {
      throw new AppError('Upload a screenshot image or provide a website URL for visual clone inspection.', 400, 'VALIDATION_ERROR');
    }

    let report = await analyzeVisualClone({
      suspectBuffer: suspectBuf,
      referenceBuffer: refBuf,
      claimedBrand,
      targetUrl,
      captureTargetScreenshot,
      userId: req.user._id,
    });
    report = await attachEvidenceToReport(report, req, req.user._id);

    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'screenshot',
      target: targetUrl || imageFiles[0]?.originalname || 'Visual Clone Analysis',
      normalizedTarget: targetUrl || imageFiles[0]?.originalname || '',
      durationMs: Date.now() - start,
      report,
    });

    await cleanupUploadedFiles(files);
    return sendSuccess(res, {
      message: 'Website visual clone similarity analysis completed.',
      data: { scan, result },
    });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanQr(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const { decodedPayload, claimedBrand = '', claimedProductId = '', productContext = false } = req.body;
    if (!decodedPayload) throw new AppError('Decoded QR payload is required.', 400, 'VALIDATION_ERROR');
    let report = await analyzeQrEvidence(
      {
        decodedPayload,
        claimedBrand,
        claimedProductId,
        productContext: productContext === true || productContext === 'true',
      },
      req.user._id
    );
    report.qrVerification = report.rawDetails;
    report = await attachEvidenceToReport(report, req, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'qr',
      target: decodedPayload,
      normalizedTarget: decodedPayload.trim(),
      durationMs: Date.now() - start,
      report,
    });
    await cleanupUploadedFiles(files);
    return sendSuccess(res, { message: 'QR security scan completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanFile(req, res, next) {
  try {
    if (!req.file) throw new AppError('A file must be uploaded for scanning.', 400, 'VALIDATION_ERROR');
    const start = Date.now();
    const externalConsent = req.body.externalLookupConsent === 'true' || req.body.externalLookupConsent === true;
    const report = await analyzeQuarantinedFile(req.file, { externalLookupConsent: externalConsent }, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'file',
      target: req.file.originalname,
      normalizedTarget: report.rawDetails.sha256,
      durationMs: Date.now() - start,
      report,
    });
    await cleanupUploadedFile(req.file?.path);
    return sendSuccess(res, { message: 'File security scan completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFile(req.file?.path);
  }
}

async function scanDocument(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const docText = [req.body.documentText, req.body.ocrText].filter(Boolean).join('\n');
    let report = await analyzeDocumentFraud({ ...req.body, documentText: docText }, files[0] || null);
    report = await attachEvidenceToReport(report, req, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'document',
      target: files[0]?.originalname || req.body.claimedCompany || 'Document Fraud Check',
      durationMs: Date.now() - start,
      report,
    });
    await cleanupUploadedFiles(files);
    return sendSuccess(res, { message: 'Document analysis completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function getScanHistory(req, res, next) {
  try {
    const { page = 1, limit = 15, scanType, riskCategory, search, favoriteOnly, sort = '-createdAt' } = req.query;
    const filter = { userId: req.user._id };
    if (scanType) filter.scanType = scanType;
    if (riskCategory) filter.riskCategory = riskCategory;
    if (favoriteOnly === 'true') filter.isFavorite = true;
    if (search) {
      filter.target = { $regex: String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(50, Math.max(1, Number(limit) || 15));
    const allowedSort = ['createdAt', '-createdAt', 'riskScore', '-riskScore'].includes(sort) ? sort : '-createdAt';

    const [items, total] = await Promise.all([
      Scan.find(filter)
        .sort(allowedSort)
        .skip((numericPage - 1) * numericLimit)
        .limit(numericLimit)
        .lean(),
      Scan.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Scan history retrieved.',
      data: {
        items,
        pagination: {
          page: numericPage,
          limit: numericLimit,
          total,
          totalPages: Math.ceil(total / numericLimit),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getScanById(req, res, next) {
  try {
    const scan = await Scan.findById(req.params.id).lean();
    if (!scan) throw new AppError('Scan report not found.', 404, 'NOT_FOUND');
    if (scan.userId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      throw new AppError('Access denied. You do not own this scan report.', 403, 'FORBIDDEN');
    }
    const result = await ScanResult.findOne({ scanId: scan._id }).lean();
    return sendSuccess(res, { message: 'Scan report retrieved.', data: { scan, result } });
  } catch (err) {
    return next(err);
  }
}

async function toggleFavoriteScan(req, res, next) {
  try {
    const scan = await Scan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!scan) throw new AppError('Scan report not found.', 404, 'NOT_FOUND');
    scan.isFavorite = !scan.isFavorite;
    await scan.save();
    return sendSuccess(res, { message: 'Favorite status updated.', data: { scan } });
  } catch (err) {
    return next(err);
  }
}

async function deleteScan(req, res, next) {
  try {
    const scan = await Scan.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!scan) throw new AppError('Scan report not found.', 404, 'NOT_FOUND');
    await ScanResult.deleteOne({ scanId: scan._id });
    return sendSuccess(res, { message: 'Scan report deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function createShareLink(req, res, next) {
  try {
    const scan = await Scan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!scan) throw new AppError('Scan report not found.', 404, 'NOT_FOUND');
    const rawToken = crypto.randomBytes(24).toString('hex');
    scan.shareTokenHash = sha256(rawToken);
    await scan.save();
    return sendSuccess(res, {
      message: 'Secure share token generated.',
      data: { shareToken: rawToken },
    });
  } catch (err) {
    return next(err);
  }
}

async function getSharedScan(req, res, next) {
  try {
    const { token } = req.params;
    const scan = await Scan.findOne({ shareTokenHash: sha256(token) }).lean();
    if (!scan) throw new AppError('Shared report not found or link expired.', 404, 'NOT_FOUND');
    const result = await ScanResult.findOne({ scanId: scan._id }).lean();
    const safeResult = result ? { ...result } : null;
    return sendSuccess(res, {
      message: 'Shared report retrieved.',
      data: {
        brand: 'AI Website Detector',
        tagline: 'Detect. Verify. Protect.',
        scan: {
          scanType: scan.scanType,
          target: scan.target,
          riskScore: scan.riskScore,
          riskCategory: scan.riskCategory,
          summary: scan.summary,
          createdAt: scan.createdAt,
        },
        result: safeResult,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function exportReport(req, res, next) {
  try {
    const format = String(req.query.format || 'json').toLowerCase();
    const scan = await Scan.findById(req.params.id).lean();
    if (!scan) throw new AppError('Report not found.', 404, 'NOT_FOUND');
    if (scan.userId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      throw new AppError('Access denied.', 403, 'FORBIDDEN');
    }
    const result = await ScanResult.findOne({ scanId: scan._id }).lean();

    if (format === 'csv') {
      const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const header = [
        'Platform',
        'ScanID',
        'Type',
        'DetectedCategory',
        'Target',
        'RiskScore',
        'RiskCategory',
        'VerificationStatus',
        'EvidenceCompleteness',
        'ProductName',
        'BrandName',
        'MatchedProvider',
        'UtilityProvider',
        'BillingMonth',
        'FactorCode',
        'FactorTitle',
        'Severity',
        'Evidence',
        'Timestamp',
      ].join(',');
      const rows = (result?.riskFactors?.length ? result.riskFactors : [{ code: 'NONE', title: 'No Risk Factors', severity: 'info', evidence: 'N/A' }]).map((f) =>
        [
          'AI Website Detector',
          scan._id,
          scan.scanType,
          result?.detectedCategory || 'general',
          scan.target,
          scan.riskScore ?? 'Inconclusive',
          scan.riskCategory,
          result?.authenticityAssessment?.verificationStatus || result?.authenticityAssessment?.classification || 'N/A',
          result?.verificationBreakdown?.evidenceCompleteness || 'N/A',
          result?.productDetails?.productName || 'Not Available',
          result?.productDetails?.brandName || 'Not Available',
          result?.productDetails?.matchedProvider || 'Not Available',
          result?.utilityBillDetails?.providerName || 'Not Available',
          result?.utilityBillDetails?.billingMonth || 'Not Available',
          f.code,
          f.title,
          f.severity,
          f.evidence,
          scan.createdAt,
        ]
          .map(escapeCsv)
          .join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ai-website-detector-report-${scan._id}.csv"`);
      return res.status(200).send([header, ...rows].join('\n'));
    }

    res.setHeader('Content-Disposition', `attachment; filename="ai-website-detector-report-${scan._id}.json"`);
    return sendSuccess(res, {
      message: 'Report exported.',
      data: {
        application: 'AI Website Detector',
        tagline: 'Detect. Verify. Protect.',
        exportedAt: new Date().toISOString(),
        scan,
        result,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function scanWebsiteHistory(req, res, next) {
  try {
    const targetUrl = req.body?.url || req.body?.domain || req.body?.target || '';
    const historyIntel = await inspectWebsiteHistory({ targetUrl, userId: req.user._id });
    return sendSuccess(res, { message: 'Website historical intelligence retrieved.', data: { historyIntel } });
  } catch (err) {
    return next(err);
  }
}

async function scanWebsiteGeoLocation(req, res, next) {
  try {
    const target = req.body?.target || req.body?.url || req.body?.domain || req.body?.ip || '';
    const claimedCountry = req.body?.claimedCountry || '';
    const geoReport = await lookupWebsiteGeoLocation({ target, claimedCountry });
    return sendSuccess(res, { message: 'Website IP & geo-location intelligence completed.', data: { geoReport } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  universalScan,
  scanWebsite,
  scanLink,
  scanShopping,
  scanReviews,
  scanPhone,
  scanEmail,
  scanMessage,
  scanQr,
  scanFile,
  scanSocial,
  scanJob,
  scanInvestment,
  scanPayment,
  scanDomain,
  scanBreach,
  scanConversation,
  scanDocument,
  scanBrand,
  scanScreenshot,
  scanVisualClone,
  scanWebsiteHistory,
  scanWebsiteGeoLocation,
  getScanHistory,
  getScanById,
  toggleFavoriteScan,
  deleteScan,
  createShareLink,
  getSharedScan,
  exportReport,
};
