const { lookupBarcode } = require('../providers/commerceAndAiProviders');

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
  const trimmed = String(rawCode || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  const upperHint = String(formatHint || '').toUpperCase();

  if (!trimmed) {
    return { valid: false, format: 'NONE', reason: 'No barcode provided.' };
  }

  if (upperHint === 'CODE_128' || (/[A-Za-z-]/.test(trimmed) && !['CODE_39', 'DATA_MATRIX'].includes(upperHint))) {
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

  if (!validation.valid) {
    factors.push({
      code: 'INVALID_BARCODE',
      title: 'Invalid Barcode Format or Checksum',
      severity: 'high',
      weight: 28,
      evidence: validation.reason,
      source: 'barcode_intelligence',
    });
  } else {
    factors.push({
      code: 'VALID_BARCODE_CHECKSUM',
      title: `Valid ${validation.format} Identifier (Format Only)`,
      severity: 'info',
      weight: 0,
      evidence: validation.reason,
      source: 'barcode_intelligence',
    });

    if (validation.normalizedCode && /^\d{8,14}$/.test(validation.normalizedCode)) {
      registry = await lookupBarcode(validation.normalizedCode, userId);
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
