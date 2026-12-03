const { analyzeBarcodeIntelligence } = require('./barcodeIntelService');
const { classifyQrContent, extractProductIdentifiersFromQr, analyzeQrEvidence } = require('./qrEvidenceService');
const { lookupManufacturerRecord } = require('./brandRegistryService');
const { classifyScannedContent } = require('./contentClassifierService');
const { analyzeUtilityBill } = require('./utilityBillService');
const { parseGs1Payload } = require('./gs1ParserService');
const { searchCatalogByQueryHint } = require('../providers/commerceAndAiProviders');

function computeAuthenticityAssessment({
  foundCatalog = false,
  riskScore = null,
  factors: _factors = [],
  authoritativeItemConfirmed = false,
  brandMismatch = false,
  replicaDetected = false,
  providerUnavailable = false,
  isUtilityBill = false,
  utilityBillFieldsCount = 0,
}) {
  if (authoritativeItemConfirmed && !brandMismatch && !replicaDetected && (riskScore === null || riskScore <= 15)) {
    return {
      classification: 'VERIFIED AUTHENTIC',
      verificationStatus: 'Verified by authoritative source',
      badgeColor: 'green',
      reason: 'Authoritative item-level manufacturer verification confirmed authenticity with zero risk anomalies.',
    };
  }
  if (replicaDetected || (typeof riskScore === 'number' && riskScore >= 75)) {
    return {
      classification: 'COUNTERFEIT CONFIRMED',
      verificationStatus: 'High-risk or potentially fraudulent',
      badgeColor: 'red',
      reason: 'Authoritative counterfeit or high-risk fraud indicators (explicit replica wording, phishing/malicious destination, or severe billing/evidence mismatch) were detected.',
    };
  }
  if (brandMismatch || (typeof riskScore === 'number' && riskScore >= 35)) {
    return {
      classification: 'SUSPICIOUS PRODUCT',
      verificationStatus: 'Suspicious',
      badgeColor: 'orange',
      reason: 'Inconsistencies or suspicious risk signals exist between identifiers, domains, pricing, bills, or labels.',
    };
  }
  if (isUtilityBill) {
    if (utilityBillFieldsCount >= 3) {
      return {
        classification: 'CONSISTENT EVIDENCE',
        verificationStatus: 'Consistent with available evidence',
        badgeColor: 'blue',
        reason: 'Extracted utility bill identifiers and arithmetic are internally consistent; verify live balance through the official utility portal.',
      };
    }
    return {
      classification: 'INCONCLUSIVE',
      verificationStatus: 'Insufficient evidence',
      badgeColor: 'yellow',
      reason: 'Verification Incomplete: insufficient utility bill fields extracted to confirm billing details.',
    };
  }
  if (foundCatalog) {
    return {
      classification: 'PRODUCT RECORD FOUND',
      verificationStatus: 'Consistent with available evidence',
      badgeColor: 'blue',
      reason: 'A matching public catalog record exists and appears consistent with submitted identifiers, though a barcode/QR alone never proves physical originality.',
    };
  }
  if (providerUnavailable) {
    return {
      classification: 'VERIFICATION UNAVAILABLE',
      verificationStatus: 'Verification unavailable',
      badgeColor: 'yellow',
      reason: 'External lookup providers were unavailable or rate-limited; deterministic format checks alone cannot verify authenticity.',
    };
  }
  return {
    classification: 'INCONCLUSIVE',
    verificationStatus: 'Insufficient evidence',
    badgeColor: 'yellow',
    reason: 'Verification Incomplete — insufficient authoritative, catalog, or photographic evidence to verify item identity or authenticity.',
  };
}

function buildVerificationBreakdown({
  identifierValidation = null,
  foundCatalog = false,
  matchedProvider = null,
  manufacturerVerified = false,
  authenticityAssessment = null,
  overallRiskScore = null,
  riskCategory = 'Inconclusive',
  hasOcr = false,
  isUtilityBill = false,
  utilityBillAnalysis = null,
  providerUnavailable = false,
}) {
  const idValid = identifierValidation
    ? identifierValidation.valid
      ? `Valid (${identifierValidation.format})`
      : `Invalid (${identifierValidation.format || 'Format error'})`
    : 'Not Applicable';

  const itemIdentification = isUtilityBill
    ? utilityBillAnalysis?.providerKey
      ? `Identified (${utilityBillAnalysis.providerKey} utility bill)`
      : 'Partial utility slip'
    : foundCatalog
      ? `Identified via ${matchedProvider || 'public catalog'}`
      : 'Unidentified (no matching public record)';

  const sourceVerification = manufacturerVerified
    ? 'Official manufacturer domain reference matched'
    : foundCatalog
      ? `Catalog metadata retrieved (${matchedProvider || 'public database'})`
      : providerUnavailable
        ? 'External source unavailable / rate-limited'
        : 'Unverified — no authoritative source match';

  const authOutcome = authenticityAssessment?.verificationStatus || 'Insufficient evidence';
  const observedRisk =
    overallRiskScore === null || overallRiskScore === undefined
      ? `Verification Incomplete (${riskCategory})`
      : `${overallRiskScore}/100 (${riskCategory})`;

  let evidenceScore = 0;
  if (identifierValidation?.valid) evidenceScore += 25;
  if (foundCatalog) evidenceScore += 45;
  if (manufacturerVerified) evidenceScore += 15;
  if (hasOcr) evidenceScore += 15;
  if (isUtilityBill && (utilityBillAnalysis?.extractedFieldsCount || 0) >= 3) evidenceScore = Math.max(evidenceScore, 65);

  const evidenceCompleteness =
    evidenceScore >= 75 ? 'High' : evidenceScore >= 45 ? 'Moderate' : 'Insufficient';

  return {
    identifierValidity: idValid,
    itemIdentification,
    sourceVerification,
    authenticityAssessment: authOutcome,
    observedRisk,
    evidenceCompleteness,
    evidenceCompletenessPercent: Math.min(100, evidenceScore),
  };
}

async function lookupProductFromCode(
  { code = '', formatHint = '', claimedBrand = '', claimedModel = '', kind = 'auto', ocrText = '', preferredCategory = '' },
  userId = null
) {
  const raw = String(code || '');
  const trimmed = raw.trim();
  const compactIsbnCheck = trimmed.replace(/[-\s]/g, '');
  if (!trimmed && !raw.includes('\u001d') && !String(ocrText || '').trim()) {
    return {
      found: false,
      detectedKind: 'none',
      detectedCategory: preferredCategory || 'unknown',
      status: 'No code provided',
      productInfo: null,
      manufacturerVerification: lookupManufacturerRecord(claimedBrand),
    };
  }

  const preClassification = classifyScannedContent({
    decodedPayload: raw,
    formatHint,
    ocrText,
    preferredCategory,
  });

  const qrContentType = trimmed || raw.includes('\u001d') ? classifyQrContent(raw) : 'text';
  const extractedIds = raw ? extractProductIdentifiersFromQr(raw) : {};
  const gs1Top = parseGs1Payload(raw);
  const isPureBarcode =
    Boolean(trimmed || raw.includes('\u001d')) &&
    (kind === 'barcode' ||
      (kind === 'auto' &&
        !['url', 'gs1_digital_link', 'payment_uri', 'contact_vcard', 'wifi_config'].includes(qrContentType) &&
        (/^\d{8,14}$/.test(trimmed) ||
          /^\d{9}[\dX]$/i.test(compactIsbnCheck) ||
          gs1Top.isGs1 ||
          /CODE_128|CODE_93|UPC|EAN|ITF|CODE_39|PDF_417|CODABAR|AZTEC|DATA_MATRIX|GS1|ISBN/i.test(formatHint))));

  let barcodeIntel = null;
  let qrReport = null;

  if (isPureBarcode || extractedIds.gtin || gs1Top.isGs1) {
    const codeToCheck = gs1Top.isGs1 ? raw : (extractedIds.gtin || trimmed);
    barcodeIntel = await analyzeBarcodeIntelligence(
      {
        barcode: codeToCheck,
        formatHint,
        claimedBrand: claimedBrand || extractedIds.brandHint || '',
        claimedModel: claimedModel || extractedIds.modelNumber || '',
      },
      userId
    );
  }

  if (trimmed && !isPureBarcode) {
    qrReport = await analyzeQrEvidence(
      {
        decodedPayload: trimmed,
        claimedBrand: claimedBrand || extractedIds.brandHint || '',
        claimedProductId: claimedModel || extractedIds.serialNumber || extractedIds.gtin || '',
        productContext: true,
      },
      userId
    );
  }

  const reg = barcodeIntel?.registry || null;
  let queryHintResult = null;
  const preliminaryBill = preClassification.category === 'utility_bill_pk';

  if (!reg?.found && !preliminaryBill && (claimedBrand || claimedModel || (ocrText && ocrText.trim().length >= 6))) {
    const queryStr = [claimedBrand, claimedModel, (!claimedBrand && !claimedModel ? String(ocrText || '').slice(0, 80) : '')]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (queryStr.length >= 3) {
      const hintRes = await searchCatalogByQueryHint(queryStr, userId).catch(() => null);
      if (hintRes?.found && hintRes.product) {
        queryHintResult = hintRes.product;
      }
    }
  }

  const effectiveReg = reg?.found ? reg : null;
  const resolvedBrand = claimedBrand || effectiveReg?.brandName || effectiveReg?.brand || extractedIds.brandHint || '';
  const manufacturerVerification = lookupManufacturerRecord(resolvedBrand);

  const finalClassification = classifyScannedContent({
    decodedPayload: raw,
    formatHint,
    ocrText,
    catalogProduct: effectiveReg,
    preferredCategory,
  });

  const utilityBillDetails =
    finalClassification.category === 'utility_bill_pk'
      ? analyzeUtilityBill({ ocrText: ocrText || '', barcode: raw, decodedCode: raw, formatHint })
      : null;

  const gs1Data = barcodeIntel?.gs1Parsed || extractedIds.gs1Parsed || (gs1Top.isGs1 ? gs1Top : null);
  const regStatus = barcodeIntel?.registryStatus || 'skipped';
  const sourceType = effectiveReg?.sourceType || (effectiveReg?.matchedProvider === 'admin_catalog' ? 'admin_entered' : 'external_verified');
  const productDetails = {
    found: Boolean(effectiveReg?.found),
    sourceType: effectiveReg?.found ? sourceType : null,
    statusLabel: effectiveReg?.found
      ? sourceType === 'admin_entered'
        ? 'Administrator-Entered Catalog Record (Internal Reference)'
        : 'Product Record Found'
      : barcodeIntel?.validation && !barcodeIntel.validation.valid
        ? 'Unsupported or invalid identifier'
        : finalClassification.category === 'utility_bill_pk'
          ? 'Utility bill classification (not a retail catalog product)'
          : regStatus === 'skipped'
            ? 'Catalog lookup skipped (non-GTIN identifier)'
            : 'Product not found in queried public databases',
    registryStatus: regStatus,
    matchedProvider: effectiveReg?.matchedProvider || null,
    sourcesTried: effectiveReg?.sourcesTried || barcodeIntel?.registry?.sourcesTried || [],
    productName: effectiveReg?.productName || effectiveReg?.title || 'Not available from source',
    brandName: effectiveReg?.brandName || effectiveReg?.brand || (resolvedBrand || 'Not available from source'),
    manufacturerName: effectiveReg?.manufacturerName || manufacturerVerification.officialName || 'Not available from source',
    productCategory: effectiveReg?.productCategory || effectiveReg?.category || finalClassification.label || 'Not available from source',
    modelNumber: effectiveReg?.modelNumber || extractedIds.modelNumber || 'Not available from source',
    variant: effectiveReg?.packageQuantity || effectiveReg?.specifications?.size || effectiveReg?.specifications?.color || 'Not available from source',
    description: effectiveReg?.description || 'Not available from source',
    ingredients: effectiveReg?.ingredients || 'Not available from source',
    allergens: Array.isArray(effectiveReg?.allergens) ? effectiveReg.allergens : [],
    nutritionalInfo: effectiveReg?.nutritionalInfo || null,
    materials: effectiveReg?.materials || 'Not available from source',
    storageInstructions: effectiveReg?.storageInstructions || 'Not available from source',
    usageInstructions: effectiveReg?.usageInstructions || 'Not available from source',
    barcode: barcodeIntel?.validation?.normalizedCode || extractedIds.gtin || gs1Data?.gtin || (isPureBarcode ? trimmed : null),
    barcodeFormat: barcodeIntel?.validation?.format || null,
    gtin: effectiveReg?.gtin || gs1Data?.gtin || extractedIds.gtin || null,
    upc: effectiveReg?.upc || null,
    ean: effectiveReg?.ean || (gs1Data?.lookupCandidates?.find((c) => c.length === 13) || null),
    isbn10: effectiveReg?.isbn10 || (barcodeIntel?.validation?.format === 'ISBN-10' ? barcodeIntel.validation.normalizedCode : null),
    isbn13: effectiveReg?.isbn13 || (effectiveReg?.isbn && String(effectiveReg.isbn).length === 13 ? effectiveReg.isbn : null),
    authors: effectiveReg?.authors || effectiveReg?.specifications?.authors || null,
    publisher: effectiveReg?.publisher || effectiveReg?.specifications?.publisher || null,
    publishedDate: effectiveReg?.publishedDate || effectiveReg?.specifications?.publishedDate || null,
    pageCount: effectiveReg?.pageCount || effectiveReg?.specifications?.pageCount || null,
    sscc: gs1Data?.sscc || null,
    netWeightKg: gs1Data?.netWeightKg ?? null,
    serialNumber: gs1Data?.serialNumber || extractedIds.serialNumber || null,
    batchNumber: gs1Data?.batchNumber || extractedIds.batchNumber || null,
    manufacturingDate: gs1Data?.productionDate || gs1Data?.packagingDate || extractedIds.manufacturingDate || null,
    expiryDate: gs1Data?.expiryDate || gs1Data?.bestBeforeDate || extractedIds.expiryDate || null,
    bestBeforeDate: gs1Data?.bestBeforeDate || extractedIds.bestBeforeDate || null,
    gs1ApplicationIdentifiers: gs1Data?.applicationIdentifiers || null,
    isExpired: Boolean(gs1Data?.isExpired),
    imageUrl: effectiveReg?.imageUrl || null,
    referenceImages: effectiveReg?.referenceImages || (effectiveReg?.imageUrl ? { front: effectiveReg.imageUrl } : {}),
    packageQuantity: effectiveReg?.packageQuantity || 'Not available from source',
    specifications: effectiveReg?.specifications || {},
    countryOfManufacture:
      effectiveReg?.countryOfManufacture ||
      (gs1Data?.explicitCountryOfOriginCode ? `ISO 3166-1 numeric ${gs1Data.explicitCountryOfOriginCode} (encoded in AI 422)` : 'Not available from source (never inferred from barcode prefix)'),
    officialWebsite:
      effectiveReg?.officialWebsite ||
      (manufacturerVerification.officialDomains?.length ? `https://${manufacturerVerification.officialDomains[0]}` : 'Not available from source'),
    publicAddress: manufacturerVerification.publicAddress || 'Manufacturer verification unavailable',
    customerSupport: manufacturerVerification.verificationPortalHint || 'Manufacturer verification unavailable',
    pricing: effectiveReg?.pricing || null,
    pricingStatus: effectiveReg?.pricing ? 'Reference pricing retrieved' : 'External provider or retailer price unavailable',
    queryHintMatch: queryHintResult
      ? {
          note: 'Possible catalog match via text/label hint only (not matched by exact barcode/GTIN).',
          productName: queryHintResult.productName,
          brandName: queryHintResult.brandName,
          barcode: queryHintResult.barcode,
          matchedProvider: queryHintResult.matchedProvider,
        }
      : null,
    retrievedAt: new Date().toISOString(),
  };

  const billFactors = utilityBillDetails?.factors || [];
  const combinedFactors = [...(barcodeIntel?.factors || []), ...(qrReport?.riskFactors || []), ...billFactors];
  const combinedScore = combinedFactors.reduce((acc, f) => acc + (Number(f.weight) || 0), 0);
  const providerUnavailable =
    barcodeIntel?.registryStatus === 'unavailable' ||
    barcodeIntel?.registryStatus === 'rate_limited' ||
    qrReport?.providerStatuses && Object.values(qrReport.providerStatuses).some((p) => p?.status === 'unavailable');

  const authenticityAssessment = computeAuthenticityAssessment({
    foundCatalog: productDetails.found,
    riskScore: combinedFactors.length ? combinedScore : null,
    factors: combinedFactors,
    brandMismatch: combinedFactors.some((f) => /MISMATCH/i.test(f.code || '')),
    providerUnavailable: Boolean(providerUnavailable),
    isUtilityBill: finalClassification.category === 'utility_bill_pk',
    utilityBillFieldsCount: utilityBillDetails?.extractedFieldsCount || 0,
  });

  const isInconclusiveResult =
    !productDetails.found &&
    combinedScore < 35 &&
    !(finalClassification.category === 'utility_bill_pk' && (utilityBillDetails?.extractedFieldsCount || 0) >= 3);

  const verificationBreakdown = buildVerificationBreakdown({
    identifierValidation: barcodeIntel?.validation || null,
    foundCatalog: productDetails.found,
    matchedProvider: productDetails.matchedProvider,
    manufacturerVerified: Boolean(manufacturerVerification.verifiedReference),
    authenticityAssessment,
    overallRiskScore: isInconclusiveResult ? null : Math.min(100, combinedScore),
    riskCategory: isInconclusiveResult ? 'Inconclusive' : combinedScore >= 70 ? 'High Risk' : combinedScore >= 35 ? 'Medium Risk' : 'Low Risk',
    hasOcr: Boolean(ocrText && ocrText.trim()),
    isUtilityBill: finalClassification.category === 'utility_bill_pk',
    utilityBillAnalysis: utilityBillDetails,
    providerUnavailable: Boolean(providerUnavailable),
  });

  return {
    code: trimmed || raw,
    rawPayload: raw,
    detectedKind: isPureBarcode ? 'barcode' : qrContentType,
    detectedCategory: finalClassification.category,
    classification: finalClassification,
    gs1Data,
    identifierValidation: barcodeIntel?.validation || null,
    extractedIdentifiers: extractedIds,
    productDetails,
    utilityBillDetails,
    manufacturerVerification,
    authenticityAssessment,
    verificationBreakdown,
    qrVerification: qrReport?.rawDetails || null,
    qrRiskScore: qrReport?.overallRiskScore ?? null,
    qrRiskCategory: qrReport?.riskCategory || null,
    qrFactors: qrReport?.riskFactors || [],
    barcodeFactors: barcodeIntel?.factors || [],
    barcodeIntelligence: barcodeIntel,
    limitations: Array.from(
      new Set([
        'A valid barcode checksum or matching product catalog entry does not prove physical authenticity.',
        'A QR code pointing to an official manufacturer domain does not prove physical originality.',
        ...(utilityBillDetails?.limitations || []),
        ...(qrReport?.limitations || []),
      ])
    ),
  };
}

module.exports = {
  lookupProductFromCode,
  computeAuthenticityAssessment,
  buildVerificationBreakdown,
};
