const { analyzeWebsite } = require('./websiteIntelService');
const { callAiEngine } = require('./aiEngineClient');
const { buildExplainableReport } = require('./riskScoringService');

async function analyzeShoppingScam(payload, userId = null) {
  const { storeUrl = '', storeName = '', paymentMethodsText = '', returnPolicyText = '', discountClaimPercent = null } = payload;
  const websiteReport = storeUrl ? await analyzeWebsite(storeUrl, userId) : null;
  const factors = websiteReport ? [...websiteReport.riskFactors] : [];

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
    inconclusive: !storeUrl && !paymentMethodsText.trim() && !returnPolicyText.trim(),
    detectionMethods: [...(websiteReport?.detectionMethods || []), 'ecommerce_policy_inspection'],
    dataSources: websiteReport?.dataSources || ['shopping_scam_analyzer'],
    modelVersion: websiteReport?.modelVersion,
    confidence: websiteReport?.confidence,
    limitations: websiteReport?.limitations || ['Website URL was not provided; only payment and return-policy text heuristics ran.'],
    providerStatuses: websiteReport?.providerStatuses || {},
    rawDetails: {
      ...(websiteReport?.rawDetails || {}),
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
  analyzeShoppingScam,
  analyzeFakeReviews,
};
