const crypto = require('crypto');
const {
  Scan,
  ScanResult,
  WebsiteAnalysis,
  LinkAnalysis,
  ProductVerification,
  PriceComparison,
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
  verifyProduct,
  analyzePriceIntelligence,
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
} = require('../services/specializedScannersService');
const { processEvidenceFiles, parseStructuredEntitiesFromText, parseEmlContent } = require('../services/evidenceProcessingService');
const { analyzeQrEvidence, extractProductIdentifiersFromQr } = require('../services/qrEvidenceService');
const { analyzeBarcodeIntelligence } = require('../services/barcodeIntelService');
const { verifyPhysicalBrandAndProduct } = require('../services/brandPhysicalService');
const { lookupProductFromCode, computeAuthenticityAssessment } = require('../services/productLookupService');
const { detectUtilityBillFromText } = require('../services/contentClassifierService');
const { redactUtilityBillForPublicShare } = require('../services/utilityBillService');
const { parseGs1Payload } = require('../services/gs1ParserService');
const { lookupManufacturerRecord } = require('../services/brandRegistryService');
const { generateGeminiProductIntelligence, generateGeminiScanInsight } = require('../services/aiEnrichmentService');
const { buildExplainableReport, categorizeRiskScore } = require('../services/riskScoringService');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

async function persistScanResult(userId, { scanType, target, normalizedTarget = '', summary = '', durationMs = 0, report, files = [], externalAiConsent = true }) {
  const settings = await UserSettings.findOne({ userId }).lean();
  const saveHistory = settings?.privacy?.saveScanHistory !== false;

  if ((report.productDetails || scanType === 'product' || scanType === 'brand') && !report.authenticityAssessment) {
    report.authenticityAssessment = computeAuthenticityAssessment({
      foundCatalog: Boolean(report.productDetails?.found),
      riskScore: report.overallRiskScore,
      factors: report.riskFactors || [],
      brandMismatch: (report.riskFactors || []).some((f) => /MISMATCH/i.test(f.code || '')),
      replicaDetected: (report.riskFactors || []).some((f) => f.code === 'REPLICA_KEYWORDS'),
    });
  }

  if (!report.aiInsights) {
    try {
      const effectiveConsent = externalAiConsent !== false && externalAiConsent !== 'false' && settings?.privacy?.allowExternalAiAnalysis !== false;
      const aiFiles = files.length ? files : report._uploadedFilesForAi || [];
      report.aiInsights =
        report.productDetails || report.utilityBillDetails
          ? await generateGeminiProductIntelligence({
              productDetails: report.productDetails || {},
              authenticityAssessment: report.authenticityAssessment,
              detectedCategory: report.detectedCategory || null,
              utilityBillDetails: report.utilityBillDetails || null,
              ocrText: report.ocrExtracted?.rawText || '',
              files: aiFiles,
              userId,
              externalAiConsent: effectiveConsent,
            })
          : await generateGeminiScanInsight({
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
  const compactIsbn = trimmed.replace(/[-\s]/g, '');
  if (parseGs1Payload(raw).isGs1) {
    return { detectedType: 'barcode', confidence: 0.95 };
  }
  if (detectUtilityBillFromText(trimmed).isUtilityBill) {
    return { detectedType: 'utility_bill', confidence: 0.92 };
  }
  if (/^https?:\/\//i.test(trimmed) || (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed) && !trimmed.includes('@'))) {
    if (/(bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|is\.gd)/i.test(trimmed)) return { detectedType: 'link', confidence: 0.92 };
    if (/(\/product|\/dp\/|\/item\/|daraz\.pk|amazon\.|ebay\.|aliexpress\.)/i.test(trimmed)) return { detectedType: 'product', confidence: 0.85 };
    return { detectedType: 'website', confidence: 0.9 };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return { detectedType: 'breach', confidence: 0.9 };
  if (/^\d{9}[\dX]$/i.test(compactIsbn)) {
    return { detectedType: 'barcode', confidence: 0.85 };
  }
  if (/^\+?\d[\d\s-]{6,16}\d$/.test(trimmed)) {
    const digitsOnly = trimmed.replace(/\D/g, '');
    if ([8, 12, 13, 14].includes(digitsOnly.length) && !trimmed.startsWith('+')) {
      return { detectedType: 'product', confidence: 0.78 };
    }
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
      preferredCategory = '',
      formatHint = '',
      ocrText = '',
      qrPayload = '',
      barcode = '',
    } = req.body;
    const effectiveInput = String(input || qrPayload || barcode || ocrText || (files[0]?.originalname || '')).trim();
    if (!effectiveInput && !files.length) {
      throw new AppError('Input, file, screenshot, QR code, or barcode is required for Universal AI Scanner.', 400, 'VALIDATION_ERROR');
    }

    const detection = preferredType ? { detectedType: preferredType, confidence: 1 } : detectUniversalInputType(ocrText || effectiveInput);
    let report;
    const type = detection.detectedType;

    if (qrPayload || (preferredType === 'qr' && effectiveInput)) {
      const qrInput = qrPayload || effectiveInput;
      const lookup = await lookupProductFromCode(
        { code: qrInput, formatHint, ocrText, preferredCategory, kind: 'qr' },
        req.user._id
      );
      report = await analyzeQrEvidence(
        { decodedPayload: qrInput, productContext: Boolean(lookup.extractedIdentifiers?.gtin) },
        req.user._id
      );
      report.qrVerification = report.rawDetails;
      report.detectedCategory = lookup.detectedCategory;
      report.classification = lookup.classification;
      report.authenticityAssessment = lookup.authenticityAssessment;
      report.verificationBreakdown = lookup.verificationBreakdown;
      report.manufacturerVerification = lookup.manufacturerVerification;
      if (lookup.utilityBillDetails) report.utilityBillDetails = lookup.utilityBillDetails;
      if (lookup.productDetails?.found || lookup.productDetails) report.productDetails = lookup.productDetails;
    } else if (barcode || preferredType === 'barcode' || preferredType === 'utility_bill' || type === 'utility_bill' || type === 'barcode') {
      const bcInput = barcode || effectiveInput;
      const effectiveCategoryPref =
        preferredCategory || (preferredType === 'utility_bill' || type === 'utility_bill' ? 'utility_bill_pk' : '');
      const lookup = await lookupProductFromCode(
        {
          code: bcInput,
          formatHint,
          ocrText,
          preferredCategory: effectiveCategoryPref,
          kind: barcode || preferredType === 'barcode' || type === 'barcode' ? 'barcode' : 'auto',
        },
        req.user._id
      );
      const bc =
        lookup.barcodeIntelligence ||
        (lookup.identifierValidation || lookup.barcodeFactors?.length
          ? await analyzeBarcodeIntelligence({ barcode: bcInput, formatHint }, req.user._id)
          : null);
      const billFactors = lookup.utilityBillDetails?.factors || [];
      const mergedFactors = [...(bc?.factors || []), ...billFactors];
      const maxWeight = mergedFactors.reduce((acc, f) => Math.max(acc, Number(f.weight) || 0), 0);
      const isUtilityConfirmed =
        lookup.detectedCategory === 'utility_bill_pk' && (lookup.utilityBillDetails?.extractedFieldsCount || 0) >= 3;
      const isInconclusive = !bc?.registry?.found && !isUtilityConfirmed && maxWeight < 35;

      report = buildExplainableReport({
        factors: mergedFactors,
        inconclusive: isInconclusive,
        detectionMethods: [
          ...(bc ? ['barcode_intelligence'] : []),
          'content_classification',
          'product_database_lookup',
          ...(lookup.utilityBillDetails ? ['pakistan_utility_bill_analyzer'] : []),
        ],
        dataSources: [
          ...(bc ? ['local_barcode_validator'] : []),
          ...(bc?.registry?.found ? [bc.registry.matchedProvider || 'barcode_registry'] : []),
          ...(lookup.utilityBillDetails?.providerKey ? [`utility_bill_${lookup.utilityBillDetails.providerKey.toLowerCase()}`] : []),
        ],
        limitations: lookup.limitations,
        rawDetails: {
          ...(bc || {}),
          detectedCategory: lookup.detectedCategory,
          classification: lookup.classification,
          utilityBillDetails: lookup.utilityBillDetails || undefined,
        },
      });
      if (bc) report.barcodeVerification = bc;
      report.detectedCategory = lookup.detectedCategory;
      report.classification = lookup.classification;
      if (lookup.utilityBillDetails) report.utilityBillDetails = lookup.utilityBillDetails;
      report.productDetails = lookup.productDetails;
      report.authenticityAssessment = lookup.authenticityAssessment;
      report.verificationBreakdown = lookup.verificationBreakdown;
      report.manufacturerVerification = lookup.manufacturerVerification;
    } else if (preferredType === 'payment') {
      report = await analyzePaymentSafety({ paymentUrl: /^https?:\/\//i.test(effectiveInput) ? effectiveInput : '', instructionText: ocrText || effectiveInput }, req.user._id);
    } else if (preferredType === 'price') {
      const ocrParsed = ocrText ? parseStructuredEntitiesFromText(ocrText) : null;
      const firstPrice = ocrParsed?.prices?.[0] ? coerceNumberOrNull(String(ocrParsed.prices[0]).replace(/[^\d.]/g, '')) : null;
      report = await analyzePriceIntelligence({ query: input || ocrParsed?.brandsDetected?.[0] || 'Price Tag Check', listedPrice: firstPrice, ocrText }, req.user._id);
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
    } else if (files.length && !input.trim() && !ocrText.trim() && (preferredType === 'image' || preferredType === 'file' || !preferredType)) {
      const first = files[0];
      const isImg = (first.mimetype || '').startsWith('image/');
      report = isImg ? await analyzeImageOrDeepfake(first, 'image') : await analyzeQuarantinedFile(first, {}, req.user._id);
    } else if (type === 'website' || type === 'domain') {
      report = await analyzeWebsite(effectiveInput, req.user._id);
    } else if (type === 'link') {
      report = await analyzeLink(effectiveInput, req.user._id);
    } else if (type === 'phone') {
      report = await analyzePhoneNumber({ phoneNumber: effectiveInput });
    } else if (type === 'breach') {
      report = await analyzeDataBreach({ email: effectiveInput }, req.user._id);
    } else if (type === 'product') {
      const isUrl = /^https?:\/\//i.test(effectiveInput) || (effectiveInput.includes('.') && !effectiveInput.includes(' '));
      const isBarcode =
        /^\d{8,14}$|^\d{9}[\dX]$/i.test(effectiveInput.replace(/[-\s]/g, '')) || parseGs1Payload(effectiveInput).isGs1;
      const lookup = isBarcode
        ? await lookupProductFromCode({ code: effectiveInput, formatHint, ocrText, preferredCategory, kind: 'barcode' }, req.user._id)
        : null;
      report = await verifyProduct(
        {
          productUrl: isUrl ? effectiveInput : '',
          barcode: isBarcode ? effectiveInput : '',
          productName: !isUrl && !isBarcode ? effectiveInput : (lookup?.productDetails?.found ? lookup.productDetails.productName : ''),
          brandName: lookup?.productDetails?.found ? lookup.productDetails.brandName : '',
        },
        req.user._id
      );
      if (lookup) {
        report.detectedCategory = lookup.detectedCategory;
        report.classification = lookup.classification;
        if (lookup.utilityBillDetails) report.utilityBillDetails = lookup.utilityBillDetails;
        if (lookup.productDetails) report.productDetails = lookup.productDetails;
        if (lookup.authenticityAssessment) report.authenticityAssessment = lookup.authenticityAssessment;
        if (lookup.verificationBreakdown) report.verificationBreakdown = lookup.verificationBreakdown;
        if (lookup.manufacturerVerification) report.manufacturerVerification = lookup.manufacturerVerification;
        if (isBarcode && !lookup.productDetails?.found && (report.overallRiskScore === 0 || report.overallRiskScore === null)) {
          report.overallRiskScore = null;
          report.riskCategory = 'Inconclusive';
        }
      }
    } else if (type === 'investment') {
      report = await analyzeInvestmentScam({ pitchText: effectiveInput }, req.user._id);
    } else if (type === 'job') {
      report = await analyzeJobScam({ jobDescription: effectiveInput }, req.user._id);
    } else {
      report = await analyzeSmsWhatsapp({ messageText: effectiveInput, channel: 'universal' });
    }

    report = await attachEvidenceToReport(report, req, req.user._id);

    const isSensitiveDoc = ['utility_bill_pk', 'document_ticket'].includes(report.detectedCategory) || type === 'document' || type === 'utility_bill';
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

async function scanProduct(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const payload = {
      ...req.body,
      listedPrice: coerceNumberOrNull(req.body.listedPrice),
      referencePrice: coerceNumberOrNull(req.body.referencePrice),
      description: [req.body.description, req.body.ocrText].filter(Boolean).join('\n'),
    };
    let report = await verifyProduct(payload, req.user._id);

    if (req.body.barcode) {
      const bc = await analyzeBarcodeIntelligence(
        {
          barcode: req.body.barcode,
          formatHint: req.body.barcodeFormat || '',
          claimedBrand: req.body.brandName || '',
          claimedModel: req.body.modelNumber || '',
        },
        req.user._id
      );
      report.barcodeVerification = bc;
      if (bc.gs1Parsed?.isGs1 && !report.detectedCategory) {
        report.detectedCategory = bc.gs1Parsed.hasPharmaceuticalPackagingIndicators ? 'medicine_healthcare' : 'retail_product';
      }
    }

    if (req.body.qrPayload) {
      const qr = await analyzeQrEvidence(
        {
          decodedPayload: req.body.qrPayload,
          claimedBrand: req.body.brandName || '',
          claimedProductId: req.body.serialNumber || req.body.barcode || req.body.modelNumber || '',
          productContext: true,
        },
        req.user._id
      );
      report.qrVerification = qr.rawDetails;
      report.riskFactors = [...report.riskFactors, ...qr.riskFactors];
    }

    report = await attachEvidenceToReport(report, req, req.user._id);

    const extractedQrIds = req.body.qrPayload ? extractProductIdentifiersFromQr(req.body.qrPayload) : null;
    const effectiveBrand = String(req.body.brandName || extractedQrIds?.brandHint || report.rawDetails?.barcodeRegistry?.brand || '').trim();
    const mfrRecord = lookupManufacturerRecord(effectiveBrand);
    const officialDomains = mfrRecord.officialDomains;

    if (effectiveBrand && report.ocrExtracted?.brandsDetected?.length > 0) {
      const matchedOcrBrand = report.ocrExtracted.brandsDetected.some((b) => b.toLowerCase() === effectiveBrand.toLowerCase());
      if (!matchedOcrBrand) {
        report.riskFactors = [
          ...(report.riskFactors || []),
          {
            code: 'OCR_BRAND_MISMATCH',
            title: 'Label OCR Brand Differs from Claimed Manufacturer',
            severity: 'high',
            weight: 28,
            evidence: `Claimed brand "${effectiveBrand}", while label/packaging OCR extracted: ${report.ocrExtracted.brandsDetected.join(', ')}.`,
            source: 'ocr_consistency_check',
          },
        ];
      }
    }

    const barcodeMatched = Boolean(report.barcodeVerification?.registry?.found || report.rawDetails?.barcodeRegistry?.found);
    const qrOfficialMatched = report.qrVerification?.officialDomainMatch === 'matched_official_domain';
    const hasAuthoritativeRecord = barcodeMatched || officialDomains.length > 0;

    report.manufacturerVerification = {
      ...mfrRecord,
      barcodeRegistryMatched: barcodeMatched,
      qrOfficialDomainMatch: report.qrVerification?.officialDomainMatch || 'not_applicable',
    };

    const bcReg = report.barcodeVerification?.registry || report.rawDetails?.barcodeRegistry || null;
    if (bcReg || req.body.barcode || extractedQrIds?.gtin) {
      report.productDetails = {
        found: Boolean(bcReg?.found),
        statusLabel: bcReg?.found ? 'Product Record Found' : 'Product not found in configured databases',
        matchedProvider: bcReg?.matchedProvider || null,
        sourcesTried: bcReg?.sourcesTried || [],
        productName: bcReg?.productName || bcReg?.title || req.body.productName || 'Not available from source',
        brandName: bcReg?.brandName || bcReg?.brand || effectiveBrand || 'Not available from source',
        manufacturerName: bcReg?.manufacturerName || mfrRecord.officialName || 'Not available from source',
        productCategory: bcReg?.productCategory || bcReg?.category || req.body.productCategory || 'Not available from source',
        modelNumber: bcReg?.modelNumber || req.body.modelNumber || extractedQrIds?.modelNumber || 'Not available from source',
        variant: bcReg?.packageQuantity || bcReg?.specifications?.size || bcReg?.specifications?.color || 'Not available from source',
        description: bcReg?.description || 'Not available from source',
        ingredients: bcReg?.ingredients || 'Not available from source',
        allergens: Array.isArray(bcReg?.allergens) ? bcReg.allergens : [],
        nutritionalInfo: bcReg?.nutritionalInfo || null,
        materials: bcReg?.materials || 'Not available from source',
        storageInstructions: bcReg?.storageInstructions || 'Not available from source',
        usageInstructions: bcReg?.usageInstructions || 'Not available from source',
        barcode: report.barcodeVerification?.validation?.normalizedCode || req.body.barcode || extractedQrIds?.gtin || null,
        barcodeFormat: report.barcodeVerification?.validation?.format || null,
        serialNumber: req.body.serialNumber || extractedQrIds?.serialNumber || null,
        batchNumber: req.body.batchNumber || extractedQrIds?.batchNumber || null,
        manufacturingDate: extractedQrIds?.manufacturingDate || null,
        expiryDate: extractedQrIds?.expiryDate || null,
        imageUrl: bcReg?.imageUrl || null,
        referenceImages: bcReg?.referenceImages || (bcReg?.imageUrl ? { front: bcReg.imageUrl } : {}),
        packageQuantity: bcReg?.packageQuantity || 'Not available from source',
        specifications: bcReg?.specifications || {},
        countryOfManufacture: bcReg?.countryOfManufacture || 'Not available from source (never inferred from barcode prefix)',
        officialWebsite: bcReg?.officialWebsite || (officialDomains.length ? `https://${officialDomains[0]}` : 'Not available from source'),
        publicAddress: mfrRecord.publicAddress || 'Manufacturer verification unavailable',
        customerSupport: mfrRecord.verificationPortalHint || 'Manufacturer verification unavailable',
        pricing: bcReg?.pricing || null,
        pricingStatus: bcReg?.pricing ? 'Reference pricing retrieved' : 'External provider or retailer price unavailable',
        retrievedAt: new Date().toISOString(),
      };
    }

    report.detectionMethods = Array.from(new Set([...(report.detectionMethods || []), 'manufacturer_reference_lookup']));

    const extraLimitations = [...(report.limitations || [])];
    if (req.body.serialNumber || req.body.batchNumber) {
      extraLimitations.push('Private manufacturer serial/batch verification portals are not connected; serial/batch numbers are logged as evidence only.');
    }
    if (qrOfficialMatched) {
      extraLimitations.push('QR code resolving to an official brand website does not verify physical product originality.');
    }
    if (!officialDomains.length && effectiveBrand) {
      extraLimitations.push(`No authoritative brand domain or manufacturer registry record is configured for "${effectiveBrand}".`);
    }
    report.limitations = Array.from(new Set(extraLimitations));

    const totalWeight = (report.riskFactors || []).reduce((acc, f) => acc + (Number(f.weight) || 0), 0);
    const positiveRiskCount = (report.riskFactors || []).filter((f) => (Number(f.weight) || 0) > 0).length;
    const forceInconclusive = positiveRiskCount === 0 && !hasAuthoritativeRecord;
    const recomputedScore = forceInconclusive ? null : Math.max(0, Math.min(100, Math.round(totalWeight)));
    report.overallRiskScore = recomputedScore;
    report.riskCategory = categorizeRiskScore(recomputedScore, forceInconclusive);

    if (forceInconclusive) {
      report.rawDetails = { ...(report.rawDetails || {}), verdict: 'Insufficient information' };
    } else if (recomputedScore >= 65) {
      report.rawDetails = { ...(report.rawDetails || {}), verdict: 'High counterfeit risk' };
    } else if (recomputedScore >= 35) {
      report.rawDetails = { ...(report.rawDetails || {}), verdict: 'Suspicious' };
    } else if (!barcodeMatched && report.rawDetails?.verdict === 'Authoritatively verified') {
      report.rawDetails = { ...(report.rawDetails || {}), verdict: 'Insufficient information' };
    }

    const targetLabel = req.body.productName || req.body.barcode || req.body.qrPayload || req.body.productUrl || files[0]?.originalname || 'Product Verification';
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'product',
      target: targetLabel,
      durationMs: Date.now() - start,
      report,
    });

    await ProductVerification.create({
      scanId: scan._id,
      userId: req.user._id,
      productName: req.body.productName || '',
      brandName: req.body.brandName || '',
      modelNumber: req.body.modelNumber || '',
      barcode: req.body.barcode || '',
      barcodeValid: report.rawDetails.barcodeValidation?.validFormat ?? report.barcodeVerification?.validation?.valid ?? null,
      sellerName: req.body.sellerName || '',
      productUrl: req.body.productUrl || '',
      listedPrice: payload.listedPrice,
      currency: req.body.currency || 'USD',
      productCategory: req.body.productCategory || '',
      serialNumber: req.body.serialNumber || '',
      batchNumber: req.body.batchNumber || '',
      qrPayload: req.body.qrPayload || '',
      evidenceCount: files.length,
      verdict: report.rawDetails.verdict,
      evidenceList: report.riskFactors.map((f) => f.evidence),
    });

    return sendSuccess(res, { message: 'Product verification completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanPrice(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const query = (req.body.query || req.body.productName || req.body.barcode || '').trim();
    if (!query && !req.body.ocrText && !files.length) {
      throw new AppError('Product query, barcode, or price-tag photo is required.', 400, 'VALIDATION_ERROR');
    }

    const ocrParsed = req.body.ocrText ? parseStructuredEntitiesFromText(req.body.ocrText) : null;
    let listedPrice = coerceNumberOrNull(req.body.listedPrice);
    if (listedPrice === null && ocrParsed?.prices?.length) {
      const firstNum = Number(String(ocrParsed.prices[0]).replace(/[^\d.]/g, ''));
      if (!Number.isNaN(firstNum) && firstNum > 0) listedPrice = firstNum;
    }

    const effectiveQuery = query || ocrParsed?.brandsDetected?.[0] || files[0]?.originalname || 'Price Check';
    let report = await analyzePriceIntelligence(
      {
        ...req.body,
        query: effectiveQuery,
        listedPrice,
        originalClaimedPrice: coerceNumberOrNull(req.body.originalClaimedPrice),
        referencePrice: coerceNumberOrNull(req.body.referencePrice),
        shippingCost: coerceNumberOrNull(req.body.shippingCost) || 0,
        recordObservation: req.body.recordObservation === true || req.body.recordObservation === 'true',
      },
      req.user._id
    );
    report = await attachEvidenceToReport(report, req, req.user._id);

    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'price',
      target: effectiveQuery,
      durationMs: Date.now() - start,
      report,
    });

    await PriceComparison.create({
      scanId: scan._id,
      userId: req.user._id,
      query: effectiveQuery,
      currency: req.body.currency || 'USD',
      listedPrice,
      originalClaimedPrice: coerceNumberOrNull(req.body.originalClaimedPrice),
      referencePrice: coerceNumberOrNull(req.body.referencePrice),
      observedAverage: report.rawDetails.observedAverage,
      observedLowest: report.rawDetails.observedLowest,
      observedHighest: report.rawDetails.observedHighest,
      fakeDiscountFlag: report.rawDetails.fakeDiscountFlag,
      anomalies: report.rawDetails.anomalies,
    });

    return sendSuccess(res, { message: 'Price intelligence analysis completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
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
    if (b.storeUrl) return analyzeShoppingScam(payload, uid);
    // Support alternative non-URL product/seller verification
    return verifyProduct(
      {
        productName: b.productName || b.storeName || '',
        sellerName: b.sellerName || b.storeName || '',
        listedPrice: payload.listedPrice,
        currency: b.currency || 'USD',
        barcode: b.barcode || '',
        description: [b.paymentMethodsText, b.ocrText].filter(Boolean).join('\n'),
      },
      uid
    );
  },
  (b, files) => b.storeUrl || b.productName || b.storeName || files[0]?.originalname || 'Shopping Store'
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

const scanFakeNews = createEvidenceCapableHandler(
  'fakenews',
  (b, uid) => analyzeFakeNews({ ...b, claimText: b.claimText || b.ocrText || '' }, uid),
  (b, files) => b.articleUrl || (b.claimText || b.ocrText || files[0]?.originalname || '').slice(0, 120)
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
const scanPassword = createEvidenceCapableHandler('password', analyzePasswordSecurity, () => 'Password Security Check (masked)');
const scanConversation = createEvidenceCapableHandler('conversation', analyzeConversation, (b) => (b.conversationText || '').slice(0, 120));

const scanBrand = createEvidenceCapableHandler(
  'brand',
  async (b, uid, files) => {
    const mode = b.mode || (b.targetDomainOrUrl && !files.length && !b.productName && !b.barcode && !b.qrPayload ? 'website' : 'physical');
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
    if (b.url && !files.length && !b.ocrText) {
      return analyzeWebsite(b.url, uid);
    }
    const text = b.ocrText || '';
    const parsed = parseStructuredEntitiesFromText(text);
    const factors = [];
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
    const inconclusive = factors.length === 0 && !files.length && !text.trim();
    return buildExplainableReport({
      factors,
      inconclusive,
      detectionMethods: ['screenshot_ocr_analysis', 'visible_url_extraction', ...(files.length ? ['cv_image_forensics'] : [])],
      dataSources: ['local_screenshot_analyzer'],
      limitations: ['Screenshot inspection analyzes visible wording, extracted URLs, and image forensics; missing visual anomalies do not prove authenticity.'],
      rawDetails: {
        screenshotContext: b.screenshotContext || 'general',
        visibleUrls: parsed.urls,
        brandsDetected: parsed.brandsDetected,
        pricesDetected: parsed.prices,
      },
    });
  },
  (b, files) => b.url || files[0]?.originalname || `Screenshot (${b.screenshotContext || 'upload'})`
);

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
    const lookup = await lookupProductFromCode(
      {
        code: report.rawDetails?.extractedIdentifiers?.gtin || decodedPayload,
        claimedBrand: claimedBrand || report.rawDetails?.extractedIdentifiers?.brandHint || '',
        ocrText: req.body.ocrText || '',
        preferredCategory: req.body.preferredCategory || '',
        kind: report.rawDetails?.extractedIdentifiers?.gtin ? 'barcode' : 'qr',
      },
      req.user._id
    );
    report.detectedCategory = lookup.detectedCategory;
    report.classification = lookup.classification;
    if (lookup.utilityBillDetails) report.utilityBillDetails = lookup.utilityBillDetails;
    if (lookup.productDetails?.found || lookup.productDetails) report.productDetails = lookup.productDetails;
    if (lookup.authenticityAssessment) report.authenticityAssessment = lookup.authenticityAssessment;
    if (lookup.verificationBreakdown) report.verificationBreakdown = lookup.verificationBreakdown;
    report.manufacturerVerification = lookup.manufacturerVerification;
    report = await attachEvidenceToReport(report, req, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'qr',
      target: decodedPayload,
      normalizedTarget: decodedPayload.trim(),
      durationMs: Date.now() - start,
      report,
    });
    return sendSuccess(res, { message: 'QR security scan completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanBarcode(req, res, next) {
  const files = getRequestFiles(req);
  try {
    const start = Date.now();
    const {
      barcode,
      formatHint = '',
      claimedBrand = '',
      claimedModel = '',
      ocrText = '',
      preferredCategory = '',
      skipDuplicateWithinSeconds = 0,
      forceRescan = false,
    } = req.body;
    if (!barcode) throw new AppError('Barcode identifier is required.', 400, 'VALIDATION_ERROR');

    const normalizedInput = String(barcode).trim();
    const dedupeSec = Number(skipDuplicateWithinSeconds) || 0;
    if (dedupeSec > 0 && !forceRescan) {
      const cutoff = new Date(Date.now() - dedupeSec * 1000);
      const existingScan = await Scan.findOne({
        userId: req.user._id,
        scanType: 'product',
        normalizedTarget: { $in: [normalizedInput, normalizedInput.replace(/\D/g, '')] },
        createdAt: { $gte: cutoff },
      })
        .sort({ createdAt: -1 })
        .lean();
      if (existingScan) {
        const existingResult = await ScanResult.findOne({ scanId: existingScan._id }).lean();
        if (existingResult) {
          return sendSuccess(res, {
            message: 'Duplicate continuous scan deduplicated (recent scan reused).',
            data: { scan: existingScan, result: existingResult, deduplicated: true },
          });
        }
      }
    }

    const lookup = await lookupProductFromCode(
      { code: barcode, formatHint, claimedBrand, claimedModel, ocrText, preferredCategory, kind: 'barcode' },
      req.user._id
    );
    const bc = lookup.barcodeIntelligence || (await analyzeBarcodeIntelligence({ barcode, formatHint, claimedBrand, claimedModel }, req.user._id));
    const billFactors = lookup.utilityBillDetails?.factors || [];
    const mergedFactors = [...bc.factors, ...billFactors];
    const maxWeight = mergedFactors.reduce((acc, f) => Math.max(acc, Number(f.weight) || 0), 0);
    const isUtilityConfirmed =
      lookup.detectedCategory === 'utility_bill_pk' && (lookup.utilityBillDetails?.extractedFieldsCount || 0) >= 3;
    const isInconclusive = !bc.registry?.found && !isUtilityConfirmed && maxWeight < 35;

    let report = buildExplainableReport({
      factors: mergedFactors,
      inconclusive: isInconclusive,
      detectionMethods: [
        'barcode_format_and_checksum',
        'content_classification',
        'product_database_lookup',
        'manufacturer_reference_lookup',
        ...(lookup.utilityBillDetails ? ['pakistan_utility_bill_analyzer'] : []),
      ],
      dataSources: [
        'local_barcode_validator',
        ...(bc.registry?.found ? [bc.registry.matchedProvider || 'barcode_registry'] : []),
        ...(lookup.utilityBillDetails?.providerKey ? [`utility_bill_${lookup.utilityBillDetails.providerKey.toLowerCase()}`] : []),
      ],
      limitations: [
        'Valid barcode checksums or catalog entries never prove product originality, and GS1 prefixes do not prove manufacturing country.',
        ...(bc.registryReason ? [`Barcode Registry: ${bc.registryReason}`] : []),
        ...(lookup.limitations || []),
      ],
      providerStatuses: { barcodeRegistry: bc.registryStatus },
      rawDetails: {
        ...bc,
        detectedCategory: lookup.detectedCategory,
        classification: lookup.classification,
        utilityBillDetails: lookup.utilityBillDetails || undefined,
      },
    });
    report.barcodeVerification = bc;
    report.detectedCategory = lookup.detectedCategory;
    report.classification = lookup.classification;
    if (lookup.utilityBillDetails) report.utilityBillDetails = lookup.utilityBillDetails;
    report.productDetails = lookup.productDetails;
    report.authenticityAssessment = lookup.authenticityAssessment;
    report.verificationBreakdown = lookup.verificationBreakdown;
    report.manufacturerVerification = lookup.manufacturerVerification;
    report = await attachEvidenceToReport(report, req, req.user._id);
    const isSensitiveDoc = ['utility_bill_pk', 'document_ticket'].includes(report.detectedCategory);
    const rawConsent = req.body.externalAiConsent;
    const effectiveAiConsent =
      rawConsent === 'true' || rawConsent === true
        ? true
        : rawConsent === 'false' || rawConsent === false
          ? false
          : !isSensitiveDoc;
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'product',
      target: `Barcode: ${barcode}`,
      normalizedTarget: bc.validation.normalizedCode || barcode,
      durationMs: Date.now() - start,
      externalAiConsent: effectiveAiConsent,
      report,
    });
    return sendSuccess(res, { message: 'Barcode intelligence scan completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function lookupProduct(req, res, next) {
  try {
    const { code = '', formatHint = '', claimedBrand = '', claimedModel = '', kind = 'auto', ocrText = '', preferredCategory = '' } = req.body;
    if (!code && !ocrText) throw new AppError('Barcode, QR payload "code", or "ocrText" is required.', 400, 'VALIDATION_ERROR');
    const lookup = await lookupProductFromCode({ code, formatHint, claimedBrand, claimedModel, kind, ocrText, preferredCategory }, req.user._id);
    return sendSuccess(res, { message: 'Product lookup completed.', data: lookup });
  } catch (err) {
    return next(err);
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
    return sendSuccess(res, { message: 'File security scan completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFile(req.file?.path);
  }
}

async function scanImage(req, res, next) {
  const files = getRequestFiles(req);
  try {
    if (!files.length) throw new AppError('An image file must be uploaded.', 400, 'VALIDATION_ERROR');
    const start = Date.now();
    let report = await analyzeImageOrDeepfake(files[0], 'image');
    report = await attachEvidenceToReport(report, req, req.user._id);
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'image',
      target: files.length > 1 ? `${files[0].originalname} (+${files.length - 1} more)` : files[0].originalname,
      durationMs: Date.now() - start,
      report,
    });
    return sendSuccess(res, { message: 'Image verification completed.', data: { scan, result } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function scanDeepfake(req, res, next) {
  try {
    if (!req.file) throw new AppError('A media file must be uploaded.', 400, 'VALIDATION_ERROR');
    const start = Date.now();
    const report = await analyzeImageOrDeepfake(req.file, 'deepfake');
    const { scan, result } = await persistScanResult(req.user._id, {
      scanType: 'deepfake',
      target: req.file.originalname,
      durationMs: Date.now() - start,
      report,
    });
    return sendSuccess(res, { message: 'Deepfake analysis completed.', data: { scan, result } });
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
    if (safeResult?.utilityBillDetails) {
      safeResult.utilityBillDetails = redactUtilityBillForPublicShare(safeResult.utilityBillDetails);
    }
    if (safeResult?.rawDetails?.utilityBillDetails) {
      safeResult.rawDetails = {
        ...safeResult.rawDetails,
        utilityBillDetails: redactUtilityBillForPublicShare(safeResult.rawDetails.utilityBillDetails),
      };
    }
    if (safeResult?.ocrExtracted?.rawText && safeResult?.utilityBillDetails) {
      safeResult.ocrExtracted = {
        ...safeResult.ocrExtracted,
        rawText: '[Redacted bill OCR excerpt in public view — sensitive account/reference numbers hidden]',
      };
    }
    return sendSuccess(res, {
      message: 'Shared report retrieved.',
      data: {
        brand: 'AI Website Detector',
        tagline: 'Detect. Verify. Protect.',
        scan: {
          scanType: scan.scanType,
          target: safeResult?.utilityBillDetails ? `Utility Bill (${safeResult.utilityBillDetails.providerKey || 'Redacted'})` : scan.target,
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

module.exports = {
  universalScan,
  scanWebsite,
  scanLink,
  scanProduct,
  scanPrice,
  scanShopping,
  scanReviews,
  scanPhone,
  scanEmail,
  scanMessage,
  scanQr,
  scanBarcode,
  lookupProduct,
  scanFile,
  scanImage,
  scanDeepfake,
  scanFakeNews,
  scanSocial,
  scanJob,
  scanInvestment,
  scanPayment,
  scanDomain,
  scanBreach,
  scanPassword,
  scanConversation,
  scanDocument,
  scanBrand,
  scanScreenshot,
  getScanHistory,
  getScanById,
  toggleFavoriteScan,
  deleteScan,
  createShareLink,
  getSharedScan,
  exportReport,
};
