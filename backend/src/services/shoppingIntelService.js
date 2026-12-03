const { PriceHistory } = require('../models');
const { lookupBarcode, fetchExchangeRates } = require('../providers/commerceAndAiProviders');
const { analyzeWebsite } = require('./websiteIntelService');
const { callAiEngine } = require('./aiEngineClient');
const { buildExplainableReport } = require('./riskScoringService');
const { parseGs1Payload } = require('./gs1ParserService');

function validateGtinCheckDigit(code) {
  const digits = String(code || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length)) {
    return { validFormat: false, reason: 'Barcode must be 8, 12 (UPC-A), 13 (EAN-13), or 14 (GTIN-14) digits.' };
  }
  const arr = digits.split('').map(Number);
  const checkDigit = arr[arr.length - 1];
  let sum = 0;
  for (let i = arr.length - 2, pos = 1; i >= 0; i -= 1, pos += 1) {
    sum += arr[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const computed = (10 - (sum % 10)) % 10;
  return {
    validFormat: computed === checkDigit,
    length: digits.length,
    reason: computed === checkDigit ? 'GS1 check digit is mathematically valid.' : 'GS1 check digit mismatch.',
  };
}

async function verifyProduct(payload, userId = null) {
  const {
    productName = '',
    brandName = '',
    modelNumber = '',
    productUrl = '',
    barcode = '',
    serialNumber = '',
    sellerName = '',
    listedPrice = null,
    referencePrice = null,
    currency = 'USD',
    description = '',
  } = payload;

  const factors = [];
  const detectionMethods = ['identifier_validation', 'counterfeit_heuristic_analysis'];
  const dataSources = ['local_product_verifier'];
  const limitations = [
    'AI, barcodes, or images alone cannot guarantee physical product authenticity.',
  ];
  const providerStatuses = {};

  let barcodeValidation = null;
  let barcodeRegistry = null;

  if (barcode) {
    const gs1 = parseGs1Payload(barcode);
    const effectiveBarcode = gs1.isGs1 && gs1.gtin ? gs1.gtin : barcode;
    barcodeValidation = validateGtinCheckDigit(effectiveBarcode);
    if (!barcodeValidation.validFormat) {
      factors.push({
        code: 'INVALID_BARCODE_CHECKDIGIT',
        title: 'Invalid GTIN/UPC/EAN Barcode Check Digit',
        severity: 'high',
        weight: 28,
        evidence: barcodeValidation.reason,
        source: 'identifier_validation',
      });
    } else {
      factors.push({
        code: 'VALID_BARCODE_FORMAT',
        title: 'Valid GS1 Barcode Check Digit (Format Only)',
        severity: 'info',
        weight: 0,
        evidence: `${barcodeValidation.reason} Note: Counterfeiters can copy valid barcodes.`,
        source: 'identifier_validation',
      });
      barcodeRegistry = await lookupBarcode(effectiveBarcode, userId, {
        additionalCodes: gs1.lookupCandidates || [],
        isPharmaceuticalCandidate: Boolean(gs1.hasPharmaceuticalPackagingIndicators),
      });
      providerStatuses.barcodeLookup = barcodeRegistry.status;
      if (barcodeRegistry.status === 'ok' && barcodeRegistry.data?.found) {
        dataSources.push(barcodeRegistry.provider);
        if (
          brandName &&
          barcodeRegistry.data.brand &&
          !barcodeRegistry.data.brand.toLowerCase().includes(brandName.toLowerCase()) &&
          !brandName.toLowerCase().includes(barcodeRegistry.data.brand.toLowerCase())
        ) {
          factors.push({
            code: 'BRAND_REGISTRY_MISMATCH',
            title: 'Brand Name Differs from Barcode Registry Record',
            severity: 'high',
            weight: 30,
            evidence: `Submitted brand "${brandName}" does not match barcode registry brand "${barcodeRegistry.data.brand}".`,
            source: barcodeRegistry.provider,
          });
        }
      } else {
        limitations.push(`Barcode registry: ${barcodeRegistry.reason}`);
      }
    }
  }

  const combinedText = `${productName} ${description} ${sellerName}`.toLowerCase();
  const replicaTerms = ['first copy', '1:1 copy', 'master copy', 'replica', 'aaa quality', 'superclone', 'mirror quality', 'no box oem'];
  const matchedReplica = replicaTerms.filter((t) => combinedText.includes(t));
  if (matchedReplica.length > 0) {
    factors.push({
      code: 'REPLICA_KEYWORDS',
      title: 'Counterfeit/Replica Terminology Detected',
      severity: 'critical',
      weight: 45,
      evidence: `Listing contains counterfeit indicators: ${matchedReplica.join(', ')}.`,
      source: 'counterfeit_heuristic_analysis',
    });
  }

  if (listedPrice !== null && referencePrice !== null && referencePrice > 0) {
    const ratio = listedPrice / referencePrice;
    if (ratio < 0.45) {
      factors.push({
        code: 'UNREALISTIC_LOW_PRICE',
        title: 'Suspiciously Low Price Compared to Reference Price',
        severity: 'high',
        weight: 32,
        evidence: `Listed price (${listedPrice} ${currency}) is ${(100 - ratio * 100).toFixed(0)}% below reference price (${referencePrice} ${currency}).`,
        source: 'price_anomaly_check',
      });
    }
  }

  let websiteAnalysis = null;
  if (productUrl) {
    websiteAnalysis = await analyzeWebsite(productUrl, userId);
    detectionMethods.push(...websiteAnalysis.detectionMethods);
    dataSources.push(...websiteAnalysis.dataSources);
    for (const f of websiteAnalysis.riskFactors.filter((rf) => rf.weight > 0)) {
      factors.push({ ...f, weight: Math.round(f.weight * 0.7) });
    }
  }

  const hasSufficientData = Boolean(barcode || productUrl || (productName && (brandName || listedPrice !== null || description)));
  const report = buildExplainableReport({
    factors,
    inconclusive: !hasSufficientData,
    detectionMethods,
    dataSources,
    limitations,
    providerStatuses,
    rawDetails: {
      productName,
      brandName,
      modelNumber,
      serialNumber,
      sellerName,
      barcode,
      barcodeValidation,
      barcodeRegistry: barcodeRegistry?.data || null,
      websiteSummary: websiteAnalysis ? { riskScore: websiteAnalysis.overallRiskScore, riskCategory: websiteAnalysis.riskCategory } : null,
    },
  });

  let verdict = 'Insufficient information';
  if (hasSufficientData) {
    if (report.overallRiskScore >= 65) verdict = 'High counterfeit risk';
    else if (report.overallRiskScore >= 35) verdict = 'Suspicious';
    else if (barcodeRegistry?.data?.found && report.overallRiskScore <= 15) verdict = 'Authoritatively verified';
    else verdict = 'Low observed counterfeit risk';
  }

  report.rawDetails.verdict = verdict;
  return report;
}

async function analyzePriceIntelligence(payload, userId = null) {
  const {
    query,
    listedPrice = null,
    originalClaimedPrice = null,
    referencePrice = null,
    currency = 'USD',
    retailer = '',
    shippingCost = 0,
    sourceUrl = '',
    recordObservation = false,
  } = payload;

  const normalizedKey = query.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 120);
  const factors = [];
  const anomalies = [];
  const limitations = [];

  const fxRes = await fetchExchangeRates(currency, userId);
  const rates = fxRes.status === 'ok' ? fxRes.data.rates : null;
  if (fxRes.status !== 'ok') {
    limitations.push(`Live currency conversion unavailable: ${fxRes.reason}`);
  }

  if (recordObservation && listedPrice !== null && retailer) {
    await PriceHistory.create({
      productKey: normalizedKey,
      productName: query.trim(),
      retailer: retailer.trim(),
      price: Number(listedPrice),
      currency,
      sourceUrl,
      observedAt: new Date(),
    });
  }

  const historyDocs = await PriceHistory.find({ productKey: normalizedKey, currency }).sort({ observedAt: 1 }).limit(60).lean();
  const observedPrices = historyDocs.map((h) => h.price);
  if (listedPrice !== null && !recordObservation) {
    observedPrices.push(Number(listedPrice));
  }

  const observedAverage = observedPrices.length
    ? Number((observedPrices.reduce((a, b) => a + b, 0) / observedPrices.length).toFixed(2))
    : null;
  const observedLowest = observedPrices.length ? Math.min(...observedPrices) : null;
  const observedHighest = observedPrices.length ? Math.max(...observedPrices) : null;

  let discountPercent = null;
  let fakeDiscountFlag = false;

  if (listedPrice !== null && originalClaimedPrice !== null && originalClaimedPrice > listedPrice) {
    discountPercent = Number((((originalClaimedPrice - listedPrice) / originalClaimedPrice) * 100).toFixed(1));
    if (discountPercent >= 75) {
      fakeDiscountFlag = true;
      anomalies.push(`Extreme claimed discount (${discountPercent}% off) may be artificially inflated.`);
      factors.push({
        code: 'EXTREME_DISCOUNT_CLAIM',
        title: 'Potentially Inflated Discount Percentage',
        severity: 'high',
        weight: 28,
        evidence: `Claimed discount is ${discountPercent}% (${originalClaimedPrice} -> ${listedPrice} ${currency}).`,
        source: 'price_intelligence',
      });
    }
    if (referencePrice && originalClaimedPrice > referencePrice * 1.45) {
      fakeDiscountFlag = true;
      anomalies.push('Claimed original price is significantly above reference market price (anchored fake discount).');
      factors.push({
        code: 'ANCHORED_FAKE_DISCOUNT',
        title: 'Fake Reference Price Anchoring Detected',
        severity: 'high',
        weight: 30,
        evidence: `Claimed "was" price (${originalClaimedPrice} ${currency}) exceeds reference price (${referencePrice} ${currency}) by >45%.`,
        source: 'price_intelligence',
      });
    }
  }

  const benchmark = referencePrice || (historyDocs.length >= 2 ? observedAverage : null);
  if (listedPrice !== null && benchmark) {
    const ratio = listedPrice / benchmark;
    if (ratio < 0.5) {
      anomalies.push('Suspiciously low price compared to observed/reference market pricing.');
      factors.push({
        code: 'BELOW_MARKET_THRESHOLD',
        title: 'Suspiciously Low Listing Price',
        severity: 'high',
        weight: 30,
        evidence: `Price (${listedPrice} ${currency}) is ${((1 - ratio) * 100).toFixed(1)}% below benchmark (${benchmark} ${currency}).`,
        source: 'price_intelligence',
      });
    } else if (ratio > 1.4) {
      anomalies.push('Listing appears overpriced relative to market benchmark.');
      factors.push({
        code: 'OVERPRICED_LISTING',
        title: 'Overpricing Indicator',
        severity: 'medium',
        weight: 14,
        evidence: `Price (${listedPrice} ${currency}) is ${((ratio - 1) * 100).toFixed(1)}% above benchmark (${benchmark} ${currency}).`,
        source: 'price_intelligence',
      });
    }
  } else {
    limitations.push('No external retailer price feeds or sufficient historical observations are present to compute an automated market benchmark.');
  }

  let pricePrediction = null;
  if (historyDocs.length >= 4) {
    // Simple linear trend over observed timestamps
    const n = historyDocs.length;
    const xs = historyDocs.map((_, idx) => idx);
    const ys = historyDocs.map((d) => d.price);
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    const num = xs.reduce((acc, x, i) => acc + (x - meanX) * (ys[i] - meanY), 0);
    const den = xs.reduce((acc, x) => acc + (x - meanX) ** 2, 0) || 1;
    const slope = num / den;
    pricePrediction = {
      nextEstimatedPrice: Number(Math.max(0, meanY + slope * (n - meanX)).toFixed(2)),
      trend: slope > 0.5 ? 'rising' : slope < -0.5 ? 'falling' : 'stable',
      basedOnObservations: n,
    };
  }

  const convertedPrices =
    listedPrice !== null && rates
      ? {
          USD: rates.USD ? Number((listedPrice * rates.USD).toFixed(2)) : null,
          PKR: rates.PKR ? Number((listedPrice * rates.PKR).toFixed(2)) : null,
          EUR: rates.EUR ? Number((listedPrice * rates.EUR).toFixed(2)) : null,
          GBP: rates.GBP ? Number((listedPrice * rates.GBP).toFixed(2)) : null,
        }
      : null;

  return buildExplainableReport({
    factors,
    inconclusive: listedPrice === null && historyDocs.length === 0,
    detectionMethods: ['price_anomaly_detection', 'discount_verification', 'historical_observation_lookup'],
    dataSources: [
      ...(historyDocs.length ? ['mongodb_price_history'] : []),
      ...(fxRes.status === 'ok' ? ['exchange_rates_api'] : []),
    ],
    limitations,
    providerStatuses: { exchangeRates: fxRes.status },
    rawDetails: {
      query,
      currency,
      listedPrice,
      shippingCost,
      totalWithShipping: listedPrice !== null ? Number(listedPrice) + Number(shippingCost || 0) : null,
      originalClaimedPrice,
      referencePrice,
      discountPercent,
      fakeDiscountFlag,
      observedAverage,
      observedLowest,
      observedHighest,
      historyPoints: historyDocs.map((h) => ({
        retailer: h.retailer,
        price: h.price,
        currency: h.currency,
        observedAt: h.observedAt,
        sourceUrl: h.sourceUrl,
      })),
      pricePrediction,
      convertedPrices,
      anomalies,
    },
  });
}

async function analyzeShoppingScam(payload, userId = null) {
  const { storeUrl, storeName = '', paymentMethodsText = '', returnPolicyText = '', discountClaimPercent = null } = payload;
  const websiteReport = await analyzeWebsite(storeUrl, userId);
  const factors = [...websiteReport.riskFactors];

  if (!returnPolicyText || returnPolicyText.trim().length < 20) {
    factors.push({
      code: 'MISSING_RETURN_POLICY',
      title: 'Missing or Minimal Return/Refund Policy',
      severity: 'medium',
      weight: 14,
      evidence: 'No verifiable return or refund policy text was provided or found.',
      source: 'shopping_scam_analyzer',
    });
  }

  const lowerPay = paymentMethodsText.toLowerCase();
  if (/western union|crypto only|usdt only|advance bank transfer|gift card|jazzcash personal|easypaisa personal/.test(lowerPay)) {
    factors.push({
      code: 'UNPROTECTED_PAYMENT_ONLY',
      title: 'Irreversible Advance Payment Instruction',
      severity: 'high',
      weight: 28,
      evidence: 'Store requests irreversible payment methods (crypto/gift card/personal wallet transfer) without buyer protection.',
      source: 'shopping_scam_analyzer',
    });
  }

  if (discountClaimPercent !== null && discountClaimPercent >= 75) {
    factors.push({
      code: 'UNREALISTIC_STORE_DISCOUNT',
      title: 'Unrealistic Site-Wide Discount',
      severity: 'high',
      weight: 22,
      evidence: `Store advertises ${discountClaimPercent}% discount, a common bait tactic in fake e-commerce sites.`,
      source: 'shopping_scam_analyzer',
    });
  }

  return buildExplainableReport({
    factors,
    detectionMethods: [...websiteReport.detectionMethods, 'ecommerce_policy_inspection'],
    dataSources: websiteReport.dataSources,
    modelVersion: websiteReport.modelVersion,
    confidence: websiteReport.confidence,
    limitations: websiteReport.limitations,
    providerStatuses: websiteReport.providerStatuses,
    rawDetails: {
      ...websiteReport.rawDetails,
      storeName,
      discountClaimPercent,
    },
  });
}

async function analyzeFakeReviews(payload) {
  const { reviews = [], productName = '' } = payload;
  const factors = [];
  const suspiciousReviews = [];

  if (!reviews.length) {
    return buildExplainableReport({
      factors: [],
      inconclusive: true,
      detectionMethods: ['nlp_review_analysis'],
      dataSources: ['local_nlp'],
      limitations: ['No reviews were provided for analysis.'],
      rawDetails: { productName, reviewCount: 0, suspiciousReviews: [] },
    });
  }

  // Check duplicates / high Jaccard similarity
  const tokenized = reviews.map((r) => {
    const words = String(r.text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
    return new Set(words);
  });

  let duplicatePairs = 0;
  for (let i = 0; i < tokenized.length; i += 1) {
    for (let j = i + 1; j < tokenized.length; j += 1) {
      const a = tokenized[i];
      const b = tokenized[j];
      if (!a.size || !b.size) continue;
      const intersection = [...a].filter((w) => b.has(w)).length;
      const union = new Set([...a, ...b]).size;
      const jaccard = intersection / union;
      if (jaccard >= 0.72) {
        duplicatePairs += 1;
        suspiciousReviews.push({
          index: j,
          reason: `High text similarity (${(jaccard * 100).toFixed(0)}%) with review #${i + 1}`,
        });
      }
    }
  }

  if (duplicatePairs > 0) {
    factors.push({
      code: 'REPEATED_REVIEW_PATTERNS',
      title: 'Repeated or Near-Duplicate Review Text',
      severity: 'high',
      weight: Math.min(35, duplicatePairs * 14),
      evidence: `Detected ${duplicatePairs} pair(s) of highly similar or duplicated reviews.`,
      source: 'nlp_review_analysis',
    });
  }

  const promoRegex = /(best product ever|100% genuine|buy now|must buy|life changing|superb amazing|trusted seller)/i;
  let promoCount = 0;
  let ratingMismatchCount = 0;
  const negativeWords = /(broken|fake|scam|worst|terrible|waste|defective|never arrived)/i;

  reviews.forEach((r, idx) => {
    const text = String(r.text || '');
    if (promoRegex.test(text) && text.length < 140) {
      promoCount += 1;
      suspiciousReviews.push({ index: idx, reason: 'Short, generic promotional phrasing.' });
    }
    if (r.rating >= 4 && negativeWords.test(text)) {
      ratingMismatchCount += 1;
      suspiciousReviews.push({ index: idx, reason: 'High star rating conflicts with negative review text.' });
    }
  });

  if (promoCount >= Math.max(2, Math.ceil(reviews.length * 0.4))) {
    factors.push({
      code: 'EXCESSIVE_PROMOTIONAL_WORDING',
      title: 'Excessive Generic Promotional Phrasing',
      severity: 'medium',
      weight: 18,
      evidence: `${promoCount} of ${reviews.length} reviews use short generic promotional templates.`,
      source: 'nlp_review_analysis',
    });
  }

  if (ratingMismatchCount > 0) {
    factors.push({
      code: 'RATING_TEXT_INCONSISTENCY',
      title: 'Rating and Sentiment Mismatch',
      severity: 'medium',
      weight: 16,
      evidence: `${ratingMismatchCount} review(s) show high star ratings alongside strongly negative wording.`,
      source: 'nlp_review_analysis',
    });
  }

  const mlRes = await callAiEngine('/predict/review', { reviews: reviews.map((r) => r.text) });
  let modelVersion = null;
  if (mlRes.available && mlRes.data) {
    modelVersion = mlRes.data.model_version || null;
    if (mlRes.data.suspicious_ratio >= 0.4) {
      factors.push({
        code: 'ML_REVIEW_ANOMALY',
        title: 'AI NLP Model Flagged Coordinated/Synthetic Patterns',
        severity: 'medium',
        weight: Math.round(mlRes.data.suspicious_ratio * 25),
        evidence: `ML model flagged ${(mlRes.data.suspicious_ratio * 100).toFixed(0)}% of submitted reviews as elevated risk.`,
        source: 'python_ml_engine',
      });
    }
  }

  return buildExplainableReport({
    factors,
    detectionMethods: ['nlp_review_similarity', 'sentiment_rating_consistency', ...(mlRes.available ? ['ml_nlp_classifier'] : [])],
    dataSources: ['local_nlp_analyzer', ...(mlRes.available ? ['python_ml_engine'] : [])],
    modelVersion,
    limitations: [
      'A review is never proven fake solely from writing style; look for verified-purchase context and independent reviews.',
      ...(!mlRes.available ? [`Python AI Engine: ${mlRes.reason}`] : []),
    ],
    rawDetails: {
      productName,
      reviewCount: reviews.length,
      duplicatePairs,
      promoCount,
      ratingMismatchCount,
      suspiciousReviews,
      mlPrediction: mlRes.data || null,
    },
  });
}

module.exports = {
  validateGtinCheckDigit,
  verifyProduct,
  analyzePriceIntelligence,
  analyzeShoppingScam,
  analyzeFakeReviews,
};
