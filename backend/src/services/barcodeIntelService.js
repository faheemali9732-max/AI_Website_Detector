const { lookupBarcode } = require('../providers/commerceAndAiProviders');
const { parseGs1Payload, validateGs1GtinChecksum } = require('./gs1ParserService');

function expandUpcEToUpcA(upce) {
  const digits = String(upce || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  const ns = digits[0];
  const d1 = digits[1];
  const d2 = digits[2];
  const d3 = digits[3];
  const d4 = digits[4];
  const d5 = digits[5];
  const d6 = digits[6];
  const check = digits[7];

  let mfg = '';
  let item = '';
  if (['0', '1', '2'].includes(d6)) {
    mfg = `${d1}${d2}${d6}00`;
    item = `00${d3}${d4}${d5}`;
  } else if (d6 === '3') {
    mfg = `${d1}${d2}${d3}00`;
    item = `000${d4}${d5}`;
  } else if (d6 === '4') {
    mfg = `${d1}${d2}${d3}${d4}0`;
    item = `0000${d5}`;
  } else {
    mfg = `${d1}${d2}${d3}${d4}${d5}`;
    item = `0000${d6}`;
  }
  return `${ns}${mfg}${item}${check}`;
}

function validateBarcodeIdentifier(rawCode, formatHint = '') {
  const rawStr = String(rawCode || '');
  const trimmed = rawStr.trim();
  const digits = trimmed.replace(/\D/g, '');
  const upperHint = String(formatHint || '').toUpperCase();

  if (!trimmed && !rawStr.includes('\u001d')) {
    return { valid: false, format: 'NONE', reason: 'No barcode provided.' };
  }

  // Parse structured GS1 Element Strings (GS1 Data Matrix, GS1-128, GS1 QR, HRI parenthesized AIs) before generic format checks
  const gs1 = parseGs1Payload(rawStr);
  if (gs1.isGs1 && gs1.gtin) {
    const check = validateGs1GtinChecksum(gs1.gtin);
    const fmt =
      upperHint === 'DATA_MATRIX' || gs1.gs1Format === 'GS1_DATA_MATRIX'
        ? 'GS1_DATA_MATRIX'
        : upperHint === 'CODE_128' || gs1.gs1Format === 'GS1_128'
          ? 'GS1_128'
          : upperHint === 'QR_CODE' || gs1.gs1Format === 'GS1_QR'
            ? 'GS1_QR'
            : gs1.gs1Format || 'GS1_ELEMENT_STRING';
    return {
      valid: check.valid,
      format: fmt,
      rawFormat: upperHint || fmt,
      normalizedCode: gs1.gtin,
      lookupCandidates: gs1.lookupCandidates,
      checksumApplicable: true,
      gs1Parsed: gs1,
      reason: check.valid
        ? `Valid GS1 ${fmt} container with GTIN ${gs1.gtin} (checksum valid). Note: Decoded AI values represent encoded barcode data, not verified manufacturer records.`
        : `GS1 ${fmt} GTIN ${gs1.gtin} checksum mismatch (expected ${check.expected}, got ${check.actual}).`,
    };
  }
  if (gs1.isGs1 && gs1.sscc) {
    return {
      valid: gs1.sscc.length === 18,
      format: 'GS1_SSCC',
      normalizedCode: gs1.sscc,
      lookupCandidates: [],
      checksumApplicable: false,
      gs1Parsed: gs1,
      reason: 'GS1 Serial Shipping Container Code (AI 00) decoded.',
    };
  }

  const compactUpper = trimmed.replace(/[-\s]/g, '').toUpperCase();
  if (
    upperHint === 'ISBN_10' ||
    upperHint === 'ISBN-10' ||
    (!['CODE_128', 'CODE_39', 'DATA_MATRIX', 'PDF_417', 'AZTEC', 'CODABAR', 'ITF'].includes(upperHint) && /^\d{9}[\dX]$/.test(compactUpper))
  ) {
    if (/^\d{9}[\dX]$/.test(compactUpper)) {
      let isbnSum = 0;
      for (let i = 0; i < 10; i += 1) {
        const val = compactUpper[i] === 'X' ? 10 : Number(compactUpper[i]);
        isbnSum += (10 - i) * val;
      }
      const validIsbn10 = isbnSum % 11 === 0;
      return {
        valid: validIsbn10,
        format: 'ISBN-10',
        normalizedCode: compactUpper,
        checksumApplicable: true,
        reason: validIsbn10
          ? 'ISBN-10 modulo-11 checksum is mathematically valid (identifies book edition record, not physical originality).'
          : 'ISBN-10 modulo-11 checksum mismatch.',
      };
    }
  }

  if (upperHint === 'CODABAR') {
    const validCodabar = /^[A-Da-d]?[0-9\-$:/.+]{2,36}[A-Da-d]?$/.test(trimmed);
    return {
      valid: validCodabar,
      format: 'CODABAR',
      normalizedCode: trimmed.toUpperCase(),
      checksumApplicable: false,
      reason: validCodabar ? 'Valid Codabar identifier structure.' : 'Invalid characters or length for Codabar.',
    };
  }

  if (upperHint === 'PDF_417' || upperHint === 'PDF417') {
    const validPdf = trimmed.length >= 4 && trimmed.length <= 1850;
    return {
      valid: validPdf,
      format: 'PDF_417',
      normalizedCode: trimmed,
      checksumApplicable: false,
      reason: validPdf ? 'Valid PDF417 2D stacked barcode payload structure.' : 'Unsupported PDF417 payload length.',
    };
  }

  if (upperHint === 'AZTEC') {
    const validAztec = trimmed.length >= 4 && trimmed.length <= 1850;
    return {
      valid: validAztec,
      format: 'AZTEC',
      normalizedCode: trimmed,
      checksumApplicable: false,
      reason: validAztec ? 'Valid Aztec 2D barcode payload structure.' : 'Unsupported Aztec payload length.',
    };
  }

  if (upperHint === 'CODE_93') {
    const valid93 = /^[0-9A-Z\-.\s$/+%]{2,48}$/.test(trimmed.toUpperCase());
    return {
      valid: valid93,
      format: 'CODE_93',
      normalizedCode: trimmed.toUpperCase(),
      checksumApplicable: false,
      reason: valid93 ? 'Valid Code 93 identifier structure.' : 'Invalid characters for Code 93.',
    };
  }

  if (upperHint === 'CODE_128' || (/[A-Za-z-]/.test(trimmed) && !['CODE_39', 'DATA_MATRIX', 'CODE_93'].includes(upperHint))) {
    const validAscii = /^[\x20-\x7E]{4,48}$/.test(trimmed);
    return {
      valid: validAscii,
      format: 'CODE_128',
      normalizedCode: trimmed,
      checksumApplicable: false,
      reason: validAscii ? 'Valid Code 128 alphanumeric identifier structure.' : 'Invalid characters for Code 128.',
    };
  }

  if (upperHint === 'CODE_39') {
    const valid39 = /^[0-9A-Z\-.\s$/+%]{2,48}$/.test(trimmed.toUpperCase());
    return {
      valid: valid39,
      format: 'CODE_39',
      normalizedCode: trimmed.toUpperCase(),
      checksumApplicable: false,
      reason: valid39 ? 'Valid Code 39 identifier structure.' : 'Invalid characters for Code 39.',
    };
  }

  if (upperHint === 'ITF') {
    const validItf = digits.length >= 6 && digits.length <= 16 && digits.length % 2 === 0;
    return {
      valid: validItf,
      format: 'ITF',
      normalizedCode: digits,
      checksumApplicable: false,
      reason: validItf ? 'Valid Interleaved 2 of 5 (ITF) even-digit structure.' : 'ITF barcodes require an even number of 6–16 digits.',
    };
  }

  if (upperHint === 'DATA_MATRIX') {
    const validDm = trimmed.length >= 4 && trimmed.length <= 256;
    return {
      valid: validDm,
      format: 'DATA_MATRIX',
      normalizedCode: trimmed,
      checksumApplicable: false,
      reason: validDm ? 'Valid Data Matrix payload structure.' : 'Unsupported Data Matrix payload length.',
    };
  }

  let checkDigitsTarget = digits;
  let detectedFormat = 'GTIN';

  if (digits.length === 8 && (upperHint === 'UPC_E' || (!upperHint && (digits.startsWith('0') || digits.startsWith('1'))))) {
    const expanded = expandUpcEToUpcA(digits);
    if (expanded) {
      checkDigitsTarget = expanded;
      detectedFormat = upperHint === 'UPC_E' ? 'UPC-E' : 'EAN-8 / UPC-E';
    }
  } else if (digits.length === 8) {
    detectedFormat = 'EAN-8';
  } else if (digits.length === 12) {
    detectedFormat = 'UPC-A';
  } else if (digits.length === 13) {
    detectedFormat = 'EAN-13';
  } else if (digits.length === 14) {
    detectedFormat = 'GTIN-14';
  } else {
    return {
      valid: false,
      format: 'UNKNOWN',
      normalizedCode: digits,
      checksumApplicable: true,
      reason: `Unsupported numeric barcode length (${digits.length}). Expected 8, 12, 13, or 14 digits, or Code 128 text.`,
    };
  }

  const arr = checkDigitsTarget.split('').map(Number);
  const checkDigit = arr[arr.length - 1];
  let sum = 0;
  for (let i = arr.length - 2, pos = 1; i >= 0; i -= 1, pos += 1) {
    sum += arr[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const computed = (10 - (sum % 10)) % 10;
  const valid = computed === checkDigit;

  return {
    valid,
    format: detectedFormat,
    normalizedCode: digits,
    expandedUpcA: detectedFormat.includes('UPC-E') ? checkDigitsTarget : null,
    checksumApplicable: true,
    reason: valid
      ? `GS1 ${detectedFormat} checksum is mathematically valid. Note: A valid barcode does not prove originality, and GS1 prefixes do not guarantee manufacturing country.`
      : `GS1 ${detectedFormat} checksum mismatch (expected check digit ${computed}, got ${checkDigit}).`,
  };
}

async function analyzeBarcodeIntelligence({ barcode, formatHint = '', claimedBrand = '', claimedModel = '' }, userId = null) {
  const validation = validateBarcodeIdentifier(barcode, formatHint);
  const factors = [];
  let registry = null;
  const gs1 = validation.gs1Parsed || null;

  const normDigits = String(validation.normalizedCode || barcode || '').replace(/\D/g, '');
  if (!validation.valid) {
    factors.push({
      code: 'INVALID_BARCODE',
      title: 'Invalid Barcode Format or Checksum',
      severity: 'high',
      weight: 28,
      evidence: validation.reason,
      source: 'barcode_intelligence',
    });
    if (normDigits.length >= 8 && /^(\d)\1{7,}$/.test(normDigits)) {
      factors.push({
        code: 'SYNTHETIC_PLACEHOLDER_BARCODE',
        title: 'Synthetic / Repeated-Digit Placeholder Barcode',
        severity: 'high',
        weight: 38,
        evidence: `Identifier "${normDigits}" consists solely of repeated identical digits — typical of placeholder test labels or fabricated packaging.`,
        source: 'fake_barcode_detector',
      });
    }
  } else {
    factors.push({
      code: 'VALID_BARCODE_CHECKSUM',
      title: `Valid ${validation.format} Identifier (Format Only)`,
      severity: 'info',
      weight: 0,
      evidence: validation.reason,
      source: 'barcode_intelligence',
    });

    if (gs1?.isGs1) {
      const encodedParts = [
        gs1.gtin && `AI 01 GTIN ${gs1.gtin}`,
        gs1.expiryDate && `AI 17 Expiry ${gs1.expiryDate}`,
        gs1.bestBeforeDate && `AI 15 Best Before ${gs1.bestBeforeDate}`,
        gs1.productionDate && `AI 11 Mfg ${gs1.productionDate}`,
        gs1.batchNumber && `AI 10 Batch ${gs1.batchNumber}`,
        gs1.serialNumber && `AI 21 Serial ${gs1.serialNumber}`,
        gs1.explicitCountryOfOriginCode && `AI 422 Origin ISO ${gs1.explicitCountryOfOriginCode}`,
      ].filter(Boolean);
      if (encodedParts.length > 0) {
        factors.push({
          code: 'GS1_STRUCTURED_ENCODED_DATA',
          title: 'GS1 Application Identifiers Decoded (Encoded Symbol Data Only)',
          severity: 'info',
          weight: 0,
          evidence: `Structured fields extracted: ${encodedParts.join(', ')}. ${gs1.encodedOnlyNote}`,
          source: 'gs1_parser',
        });
      }
      if (gs1.isExpired) {
        factors.push({
          code: 'EXPIRED_PRODUCT_INDICATOR',
          title: 'Encoded GS1 Expiry / Best-Before Date Has Passed',
          severity: 'high',
          weight: 32,
          evidence: `Encoded expiry/best-before date (${gs1.expiryDate || gs1.bestBeforeDate}) is earlier than today's UTC date.`,
          source: 'gs1_parser',
        });
      }
    }

    if (normDigits.length >= 8 && /^(\d)\1{7,}$/.test(normDigits)) {
      factors.push({
        code: 'SYNTHETIC_PLACEHOLDER_BARCODE',
        title: 'Synthetic / Repeated-Digit Placeholder Barcode',
        severity: 'high',
        weight: 38,
        evidence: `Identifier "${normDigits}" consists solely of repeated identical digits — typical of placeholder test labels or fabricated packaging.`,
        source: 'fake_barcode_detector',
      });
    } else if (normDigits.length === 13 && /^(02|2[0-9])/.test(normDigits)) {
      factors.push({
        code: 'GS1_INTERNAL_RESTRICTED_PREFIX',
        title: 'Store-Internal / Variable-Weight GS1 Prefix (02 / 20–29)',
        severity: 'low',
        weight: 10,
        evidence: `Prefix "${normDigits.slice(0, 2)}..." is reserved by GS1 for in-store / variable-weight or restricted internal use rather than global branded distribution.`,
        source: 'fake_barcode_detector',
      });
    }

    if (validation.normalizedCode && /^(\d{8,14}|\d{9}[\dX])$/i.test(validation.normalizedCode)) {
      registry = await lookupBarcode(validation.normalizedCode, userId, {
        additionalCodes: validation.lookupCandidates || [],
        isPharmaceuticalCandidate: Boolean(gs1?.hasPharmaceuticalPackagingIndicators),
      });
      if (registry.status === 'ok' && registry.data?.found) {
        const regBrand = (registry.data.brand || '').toLowerCase();
        const regTitle = (registry.data.title || '').toLowerCase();
        if (claimedBrand && regBrand && !regBrand.includes(claimedBrand.toLowerCase()) && !claimedBrand.toLowerCase().includes(regBrand)) {
          factors.push({
            code: 'BARCODE_BRAND_MISMATCH',
            title: 'Barcode Registry Brand Mismatch',
            severity: 'high',
            weight: 32,
            evidence: `Claimed brand "${claimedBrand}" conflicts with registry brand "${registry.data.brand}".`,
            source: registry.provider,
          });
        }
        if (claimedModel && regTitle && !regTitle.includes(claimedModel.toLowerCase())) {
          factors.push({
            code: 'BARCODE_MODEL_NOTE',
            title: 'Model Identifier Not Matched in Registry Title',
            severity: 'low',
            weight: 8,
            evidence: `Registry title "${registry.data.title}" does not explicitly mention model "${claimedModel}".`,
            source: registry.provider,
          });
        }
      }
    }
  }

  return {
    validation,
    gs1Parsed: gs1,
    registry: registry?.data || null,
    registryStatus: registry?.status || 'skipped',
    registryReason: registry?.reason || null,
    factors,
  };
}

module.exports = {
  expandUpcEToUpcA,
  validateBarcodeIdentifier,
  analyzeBarcodeIntelligence,
};
