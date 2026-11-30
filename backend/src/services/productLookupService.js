const { analyzeBarcodeIntelligence } = require('./barcodeIntelService');
const { classifyQrContent, extractProductIdentifiersFromQr, analyzeQrEvidence } = require('./qrEvidenceService');
const { lookupManufacturerRecord } = require('./brandRegistryService');

function computeAuthenticityAssessment({
  foundCatalog = false,
  riskScore = null,
  factors = [],
  authoritativeItemConfirmed = false,
  brandMismatch = false,
  replicaDetected = false,
}) {
  if (authoritativeItemConfirmed && !brandMismatch && !replicaDetected && (riskScore === null || riskScore <= 15)) {
    return {
      classification: 'VERIFIED AUTHENTIC',
      badgeColor: 'green',
      reason: 'Authoritative item-level manufacturer verification confirmed authenticity with zero risk anomalies.',
    };
  }
  if (replicaDetected || (typeof riskScore === 'number' && riskScore >= 75)) {
    return {
      classification: 'COUNTERFEIT CONFIRMED',
      badgeColor: 'red',
      reason: 'Authoritative counterfeit indicators (explicit replica wording or severe brand/evidence fraud) were detected.',
    };
  }
  if (brandMismatch || (typeof riskScore === 'number' && riskScore >= 35)) {
    return {
      classification: 'SUSPICIOUS PRODUCT',
      badgeColor: 'orange',
      reason: 'Inconsistencies or suspicious risk signals exist between identifiers, domains, pricing, or labels.',
    };
  }
  if (foundCatalog) {
    return {
      classification: 'PRODUCT RECORD FOUND',
      badgeColor: 'blue',
      reason: 'A matching product catalog record exists, though physical originality cannot be proven from barcode or QR alone.',
    };
  }
  if (typeof riskScore === 'number' && riskScore <= 25 && factors.some((f) => f.severity === 'info' || f.weight === 0)) {
    return {
      classification: 'LOW OBSERVED RISK',
      badgeColor: 'green',
      reason: 'No significant counterfeit risk indicators were observed in submitted evidence; physical confirmation still requires official channels.',
    };
  }
  return {
    classification: 'INCONCLUSIVE',
    badgeColor: 'yellow',
    reason: 'Insufficient authoritative or matching product database evidence to confirm authenticity or fraud.',
  };
}

async function lookupProductFromCode({ code = '', formatHint = '', claimedBrand = '', claimedModel = '', kind = 'auto' }, userId = null) {
  const raw = String(code || '').trim();
  if (!raw) {
    return {
      found: false,
      detectedKind: 'none',
      status: 'No code provided',
      productInfo: null,
      manufacturerVerification: lookupManufacturerRecord(claimedBrand),
    };
  }

  const qrContentType = classifyQrContent(raw);
  const extractedIds = extractProductIdentifiersFromQr(raw);
  const isPureBarcode =
    kind === 'barcode' ||
    (kind === 'auto' &&
      !['url', 'gs1_digital_link', 'payment_uri', 'contact_vcard', 'wifi_config'].includes(qrContentType) &&
      (/^\d{8,14}$/.test(raw) || /CODE_128|UPC|EAN|ITF|CODE_39/i.test(formatHint)));

  let barcodeIntel = null;
  let qrReport = null;

  if (isPureBarcode || extractedIds.gtin) {
    const codeToCheck = extractedIds.gtin || raw;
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

  if (!isPureBarcode) {
    qrReport = await analyzeQrEvidence(
      {
        decodedPayload: raw,
        claimedBrand: claimedBrand || extractedIds.brandHint || '',
        claimedProductId: claimedModel || extractedIds.serialNumber || extractedIds.gtin || '',
        productContext: true,
      },
      userId
    );
  }

  const reg = barcodeIntel?.registry || null;
  const resolvedBrand = claimedBrand || reg?.brandName || reg?.brand || extractedIds.brandHint || '';
  const manufacturerVerification = lookupManufacturerRecord(resolvedBrand);

  const productDetails = {
    found: Boolean(reg?.found),
    statusLabel: reg?.found
      ? 'Product Record Found'
      : barcodeIntel?.validation && !barcodeIntel.validation.valid
        ? 'Unsupported or invalid identifier'
        : 'Product not found in configured databases',
    matchedProvider: reg?.matchedProvider || null,
    sourcesTried: reg?.sourcesTried || [],
    productName: reg?.productName || reg?.title || 'Not available from source',
    brandName: reg?.brandName || reg?.brand || (resolvedBrand || 'Not available from source'),
    manufacturerName: reg?.manufacturerName || manufacturerVerification.officialName || 'Not available from source',
    productCategory: reg?.productCategory || reg?.category || 'Not available from source',
    modelNumber: reg?.modelNumber || extractedIds.modelNumber || 'Not available from source',
    variant: reg?.packageQuantity || reg?.specifications?.size || reg?.specifications?.color || 'Not available from source',
    description: reg?.description || 'Not available from source',
    ingredients: reg?.ingredients || 'Not available from source',
    allergens: Array.isArray(reg?.allergens) ? reg.allergens : [],
    nutritionalInfo: reg?.nutritionalInfo || null,
    materials: reg?.materials || 'Not available from source',
    storageInstructions: reg?.storageInstructions || 'Not available from source',
    usageInstructions: reg?.usageInstructions || 'Not available from source',
    barcode: barcodeIntel?.validation?.normalizedCode || extractedIds.gtin || (isPureBarcode ? raw : null),
    barcodeFormat: barcodeIntel?.validation?.format || null,
    gtin: reg?.gtin || extractedIds.gtin || null,
    upc: reg?.upc || null,
    ean: reg?.ean || null,
    serialNumber: extractedIds.serialNumber || null,
    batchNumber: extractedIds.batchNumber || null,
    manufacturingDate: extractedIds.manufacturingDate || null,
    expiryDate: extractedIds.expiryDate || null,
    imageUrl: reg?.imageUrl || null,
    referenceImages: reg?.referenceImages || (reg?.imageUrl ? { front: reg.imageUrl } : {}),
    packageQuantity: reg?.packageQuantity || 'Not available from source',
    specifications: reg?.specifications || {},
    countryOfManufacture: reg?.countryOfManufacture || 'Not available from source (never inferred from barcode prefix)',
    officialWebsite:
      reg?.officialWebsite ||
      (manufacturerVerification.officialDomains?.length ? `https://${manufacturerVerification.officialDomains[0]}` : 'Not available from source'),
    publicAddress: manufacturerVerification.publicAddress || 'Manufacturer verification unavailable',
    customerSupport: manufacturerVerification.verificationPortalHint || 'Manufacturer verification unavailable',
    pricing: reg?.pricing || null,
    pricingStatus: reg?.pricing ? 'Reference pricing retrieved' : 'External provider or retailer price unavailable',
    retrievedAt: new Date().toISOString(),
  };

  const combinedFactors = [...(barcodeIntel?.factors || []), ...(qrReport?.riskFactors || [])];
  const combinedScore = combinedFactors.reduce((acc, f) => acc + (Number(f.weight) || 0), 0);
  const authenticityAssessment = computeAuthenticityAssessment({
    foundCatalog: productDetails.found,
    riskScore: combinedFactors.length ? combinedScore : null,
    factors: combinedFactors,
    brandMismatch: combinedFactors.some((f) => /MISMATCH/i.test(f.code || '')),
  });

  return {
    code: raw,
    detectedKind: isPureBarcode ? 'barcode' : qrContentType,
    identifierValidation: barcodeIntel?.validation || null,
    extractedIdentifiers: extractedIds,
    productDetails,
    manufacturerVerification,
    authenticityAssessment,
    qrVerification: qrReport?.rawDetails || null,
    qrRiskScore: qrReport?.overallRiskScore ?? null,
    qrRiskCategory: qrReport?.riskCategory || null,
    qrFactors: qrReport?.riskFactors || [],
    barcodeFactors: barcodeIntel?.factors || [],
    limitations: Array.from(
      new Set([
        'A valid barcode checksum or matching product catalog entry does not prove physical authenticity.',
        'A QR code pointing to an official manufacturer domain does not prove physical originality.',
        ...(qrReport?.limitations || []),
      ])
    ),
  };
}

module.exports = {
  lookupProductFromCode,
  computeAuthenticityAssessment,
};
