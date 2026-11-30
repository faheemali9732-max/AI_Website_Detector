const { analyzeWebsite } = require('./websiteIntelService');
const { analyzeBarcodeIntelligence } = require('./barcodeIntelService');
const { analyzeQrEvidence } = require('./qrEvidenceService');
const { lookupManufacturerRecord } = require('./brandRegistryService');
const { processEvidenceFiles, parseStructuredEntitiesFromText } = require('./evidenceProcessingService');
const { buildExplainableReport } = require('./riskScoringService');

async function verifyPhysicalBrandAndProduct(payload, files = [], userId = null) {
  const {
    brandName = '',
    productName = '',
    modelNumber = '',
    manufacturerId = '',
    barcode = '',
    qrPayload = '',
    targetDomainOrUrl = '',
    ocrText = '',
    evidenceCategories = [],
  } = payload;

  const factors = [];
  const detectionMethods = ['brand_spelling_and_consistency', 'physical_brand_evidence_audit'];
  const dataSources = ['local_brand_verifier'];
  const limitations = [
    'Official manufacturer reference images and private serial registries are not invented; authoritative confirmation requires official manufacturer portals.',
  ];

  const mfrRecord = lookupManufacturerRecord(brandName);
  const officialDomains = mfrRecord.officialDomains;

  if (brandName && productName && ocrText) {
    const parsedOcr = parseStructuredEntitiesFromText(ocrText);
    if (parsedOcr.brandsDetected.length > 0 && !parsedOcr.brandsDetected.some((b) => b.toLowerCase() === brandName.toLowerCase().trim())) {
      factors.push({
        code: 'OCR_BRAND_MISMATCH',
        title: 'OCR Extracted Brand Differs from Claimed Brand',
        severity: 'high',
        weight: 28,
        evidence: `Claimed brand "${brandName}", while label/packaging OCR extracted: ${parsedOcr.brandsDetected.join(', ')}.`,
        source: 'ocr_consistency_check',
      });
    }
  }

  let webReport = null;
  if (targetDomainOrUrl) {
    webReport = await analyzeWebsite(targetDomainOrUrl, userId);
    factors.push(...webReport.riskFactors);
    detectionMethods.push(...webReport.detectionMethods);
    dataSources.push(...webReport.dataSources);
  }

  let barcodeInfo = null;
  if (barcode) {
    barcodeInfo = await analyzeBarcodeIntelligence({ barcode, claimedBrand: brandName, claimedModel: modelNumber }, userId);
    factors.push(...barcodeInfo.factors);
    detectionMethods.push('barcode_intelligence');
  }

  let qrReport = null;
  if (qrPayload) {
    qrReport = await analyzeQrEvidence({ decodedPayload: qrPayload, claimedBrand: brandName, claimedProductId: manufacturerId || barcode, productContext: true }, userId);
    factors.push(...qrReport.riskFactors);
    detectionMethods.push('qr_brand_verification');
  }

  const evidenceResult = await processEvidenceFiles(files, evidenceCategories, userId);
  factors.push(...evidenceResult.factors);
  if (evidenceResult.aiVisionUsed) {
    detectionMethods.push('cv_image_forensics');
    dataSources.push('python_cv_engine');
  }

  const hasAnyEvidence = Boolean(brandName || productName || targetDomainOrUrl || barcode || qrPayload || files.length || ocrText);
  const report = buildExplainableReport({
    factors,
    inconclusive: !hasAnyEvidence || (factors.length === 0 && !officialDomains.length && !barcodeInfo?.registry),
    detectionMethods,
    dataSources,
    limitations,
    rawDetails: {
      brandName,
      productName,
      modelNumber,
      manufacturerId,
      officialBrandDomains: officialDomains,
      manufacturerRecordAvailable: officialDomains.length > 0,
      websiteSummary: webReport?.rawDetails || null,
      barcodeVerification: barcodeInfo || null,
      qrVerification: qrReport?.rawDetails || null,
    },
  });

  report.evidenceMetadata = evidenceResult.metadataList;
  report.imageComparison = evidenceResult.imageComparison;
  report.ocrExtracted = ocrText ? parseStructuredEntitiesFromText(ocrText) : null;
  report.manufacturerVerification = mfrRecord;

  return report;
}

module.exports = {
  verifyPhysicalBrandAndProduct,
};
