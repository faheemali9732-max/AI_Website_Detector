const GS_CHAR = '\u001d';

const FIXED_LENGTH_AIS = {
  '00': { name: 'SSCC', length: 18, numeric: true },
  '01': { name: 'GTIN', length: 14, numeric: true },
  '02': { name: 'CONTENT_GTIN', length: 14, numeric: true },
  '11': { name: 'PROD_DATE', length: 6, date: true },
  '12': { name: 'DUE_DATE', length: 6, date: true },
  '13': { name: 'PACK_DATE', length: 6, date: true },
  '15': { name: 'BEST_BEFORE_DATE', length: 6, date: true },
  '16': { name: 'SELL_BY_DATE', length: 6, date: true },
  '17': { name: 'EXPIRY_DATE', length: 6, date: true },
  '20': { name: 'VARIANT', length: 2, numeric: true },
  '414': { name: 'PHYSICAL_LOCATION_GLN', length: 13, numeric: true },
  '422': { name: 'ORIGIN_COUNTRY_ISO', length: 3, numeric: true },
};

const VARIABLE_LENGTH_AIS = {
  '10': { name: 'BATCH_LOT', maxLength: 20 },
  '21': { name: 'SERIAL', maxLength: 20 },
  '22': { name: 'CPV', maxLength: 20 },
  '30': { name: 'VAR_COUNT', maxLength: 8 },
  '240': { name: 'ADDITIONAL_ID', maxLength: 30 },
  '241': { name: 'CUSTOMER_PART_NO', maxLength: 30 },
  '250': { name: 'SECONDARY_SERIAL', maxLength: 30 },
  '251': { name: 'REF_TO_SOURCE_ENTITY', maxLength: 30 },
  '400': { name: 'ORDER_NUMBER', maxLength: 30 },
  '415': { name: 'INVOICING_PARTY_GLN', maxLength: 13 },
  '710': { name: 'NHRN_GERMANY_PZN', maxLength: 20 },
  '711': { name: 'NHRN_FRANCE_CIP', maxLength: 20 },
  '712': { name: 'NHRN_SPAIN_CN', maxLength: 20 },
  '713': { name: 'NHRN_BRAZIL_DRN', maxLength: 20 },
  '714': { name: 'NHRN_PORTUGAL_AIM', maxLength: 20 },
  '715': { name: 'NHRN_USA_NDC', maxLength: 20 },
};

function validateGs1GtinChecksum(rawDigits) {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length)) {
    return { valid: false, expected: null, actual: null };
  }
  const arr = digits.split('').map(Number);
  const checkDigit = arr[arr.length - 1];
  let sum = 0;
  for (let i = arr.length - 2, pos = 1; i >= 0; i -= 1, pos += 1) {
    sum += arr[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const computed = (10 - (sum % 10)) % 10;
  return { valid: computed === checkDigit, expected: computed, actual: checkDigit };
}

function formatGs1Date(yymmdd) {
  const m = String(yymmdd || '').match(/^(\d{2})(\d{2})(\d{2})$/);
  if (!m) return null;
  const yy = Number(m[1]);
  const mm = Number(m[2]);
  const dd = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 0 || dd > 31) return null;
  const fullYear = 2000 + yy;
  let day = dd;
  if (dd === 0) {
    // GS1 rule: DD=00 denotes the last day of the stated month
    day = new Date(Date.UTC(fullYear, mm, 0)).getUTCDate();
  }
  return `${fullYear}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getGs1LookupCandidates(gtin) {
  const raw = String(gtin || '').trim();
  if (!/^\d{8,14}$/.test(raw)) return [];
  const candidates = [raw];
  // GS1 normalization rule: GTIN-14 with leading indicator '0' represents an equivalent GTIN-13 (EAN-13)
  if (raw.length === 14 && raw.startsWith('0')) {
    candidates.push(raw.slice(1));
  }
  return Array.from(new Set(candidates));
}

function normalizeControlTokens(input) {
  let s = String(input || '');
  // Convert escaped sequences like "\\u001d", "<GS>", "{GS}" only when present cleanly
  s = s.replace(/\\u001d|<GS>|\{GS\}/gi, GS_CHAR);
  let symbologyIdentifier = null;
  const symMatch = s.match(/^\](d2|C1|Q3|e0)/);
  if (symMatch) {
    symbologyIdentifier = symMatch[0];
    s = s.slice(symMatch[0].length);
  }
  return { normalized: s, symbologyIdentifier };
}

function parseParenthesizedGs1(str, symbologyIdentifier) {
  const matches = [...str.matchAll(/\((\d{2,4})\)([^()]*)/g)];
  if (!matches.length) return null;
  const applicationIdentifiers = {};
  for (const [, ai, val] of matches) {
    applicationIdentifiers[ai] = String(val || '').replace(/\u001d/g, '');
  }
  return buildGs1Summary(applicationIdentifiers, str, symbologyIdentifier, 'parenthesized_hri');
}

function parseElementStringGs1(str, symbologyIdentifier) {
  let s = str;
  const hadLeadingGs = s.startsWith(GS_CHAR);
  if (hadLeadingGs) {
    s = s.replace(/^\u001d+/, '');
  }

  // Must start with a valid known GS1 AI and either had FNC1/GS/Symbology OR contain multiple valid GS1 segments
  if (!s || !/^\d{2}/.test(s)) return null;

  const applicationIdentifiers = {};
  let pos = 0;
  let steps = 0;

  while (pos < s.length && steps < 25) {
    steps += 1;
    if (s[pos] === GS_CHAR) {
      pos += 1;
      continue;
    }

    const ai4 = s.slice(pos, pos + 4);
    const ai3 = s.slice(pos, pos + 3);
    const ai2 = s.slice(pos, pos + 2);

    // 4-digit fixed AI: 310n Net weight (kg) + 6 numeric digits
    if (/^310[0-9]$/.test(ai4)) {
      const val = s.slice(pos + 4, pos + 10);
      if (val.length !== 6 || !/^\d{6}$/.test(val)) return null;
      applicationIdentifiers[ai4] = val;
      pos += 10;
      continue;
    }

    if (FIXED_LENGTH_AIS[ai3]) {
      const spec = FIXED_LENGTH_AIS[ai3];
      const val = s.slice(pos + 3, pos + 3 + spec.length);
      if (val.length !== spec.length) return null;
      applicationIdentifiers[ai3] = val;
      pos += 3 + spec.length;
      continue;
    }

    if (FIXED_LENGTH_AIS[ai2]) {
      const spec = FIXED_LENGTH_AIS[ai2];
      const val = s.slice(pos + 2, pos + 2 + spec.length);
      if (val.length !== spec.length || (spec.numeric && !/^\d+$/.test(val)) || (spec.date && !/^\d{6}$/.test(val))) {
        return null;
      }
      applicationIdentifiers[ai2] = val;
      pos += 2 + spec.length;
      continue;
    }

    if (VARIABLE_LENGTH_AIS[ai3]) {
      const spec = VARIABLE_LENGTH_AIS[ai3];
      const gsIdx = s.indexOf(GS_CHAR, pos + 3);
      const endIdx = gsIdx !== -1 ? gsIdx : s.length;
      const val = s.slice(pos + 3, endIdx);
      if (!val || val.length > spec.maxLength) return null;
      applicationIdentifiers[ai3] = val;
      pos = gsIdx !== -1 ? gsIdx + 1 : endIdx;
      continue;
    }

    if (VARIABLE_LENGTH_AIS[ai2]) {
      const spec = VARIABLE_LENGTH_AIS[ai2];
      const gsIdx = s.indexOf(GS_CHAR, pos + 2);
      const endIdx = gsIdx !== -1 ? gsIdx : s.length;
      const val = s.slice(pos + 2, endIdx);
      if (!val || val.length > spec.maxLength) return null;
      applicationIdentifiers[ai2] = val;
      pos = gsIdx !== -1 ? gsIdx + 1 : endIdx;
      continue;
    }

    return null;
  }

  const aiCount = Object.keys(applicationIdentifiers).length;
  if (aiCount === 0) return null;
  // Require strong GS1 signal: leading FNC1/GS/Symbology OR >= 2 recognized GS1 AIs OR exact AI 01 GTIN
  if (!hadLeadingGs && !symbologyIdentifier && aiCount < 2 && !applicationIdentifiers['01'] && !applicationIdentifiers['00']) {
    return null;
  }

  return buildGs1Summary(applicationIdentifiers, str, symbologyIdentifier, hadLeadingGs ? 'fnc1_gs_element_string' : 'gs1_element_string');
}

function buildGs1Summary(applicationIdentifiers, rawPayload, symbologyIdentifier, encodingMode) {
  const gtin = applicationIdentifiers['01'] || applicationIdentifiers['02'] || null;
  const gtinValidation = gtin ? validateGs1GtinChecksum(gtin) : null;
  const expiryDate = applicationIdentifiers['17'] ? formatGs1Date(applicationIdentifiers['17']) : null;
  const bestBeforeDate = applicationIdentifiers['15'] ? formatGs1Date(applicationIdentifiers['15']) : null;
  const productionDate = applicationIdentifiers['11'] ? formatGs1Date(applicationIdentifiers['11']) : null;
  const packagingDate = applicationIdentifiers['13'] ? formatGs1Date(applicationIdentifiers['13']) : null;

  let netWeightKg = null;
  const weightAi = Object.keys(applicationIdentifiers).find((k) => /^310[0-9]$/.test(k));
  if (weightAi) {
    const decimals = Number(weightAi[3]);
    const rawInt = Number(applicationIdentifiers[weightAi]);
    if (!Number.isNaN(rawInt)) {
      netWeightKg = Number((rawInt / 10 ** decimals).toFixed(decimals));
    }
  }

  const gs1Format =
    symbologyIdentifier === ']d2'
      ? 'GS1_DATA_MATRIX'
      : symbologyIdentifier === ']C1'
        ? 'GS1_128'
        : symbologyIdentifier === ']Q3'
          ? 'GS1_QR'
          : 'GS1_ELEMENT_STRING';

  const lookupCandidates = gtin ? getGs1LookupCandidates(gtin) : [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveExpiry = expiryDate || bestBeforeDate;

  return {
    isGs1: true,
    encodingMode,
    symbologyIdentifier: symbologyIdentifier || null,
    gs1Format,
    rawPayload,
    applicationIdentifiers,
    sscc: applicationIdentifiers['00'] || null,
    gtin,
    containedGtin: applicationIdentifiers['02'] || null,
    gtinChecksumValid: gtinValidation ? gtinValidation.valid : null,
    gtin13Equivalent: lookupCandidates.length > 1 ? lookupCandidates[1] : null,
    lookupCandidates,
    batchNumber: applicationIdentifiers['10'] || null,
    serialNumber: applicationIdentifiers['21'] || null,
    productionDate,
    packagingDate,
    bestBeforeDate,
    expiryDate,
    isExpired: Boolean(effectiveExpiry && effectiveExpiry < todayIso),
    variableCount: applicationIdentifiers['30'] || null,
    netWeightKg,
    physicalLocationGln: applicationIdentifiers['414'] || null,
    explicitCountryOfOriginCode: applicationIdentifiers['422'] || null,
    hasPharmaceuticalPackagingIndicators: Boolean(gtin && (expiryDate || bestBeforeDate) && (applicationIdentifiers['10'] || applicationIdentifiers['21'])),
    encodedOnlyNote: 'Decoded values represent GS1 data encoded in the barcode symbol, not independent manufacturer verification.',
  };
}

function parseGs1Payload(rawInput = '') {
  const empty = {
    isGs1: false,
    gtin: null,
    lookupCandidates: [],
    applicationIdentifiers: {},
    sscc: null,
    batchNumber: null,
    serialNumber: null,
    productionDate: null,
    packagingDate: null,
    bestBeforeDate: null,
    expiryDate: null,
    isExpired: false,
    netWeightKg: null,
    explicitCountryOfOriginCode: null,
    hasPharmaceuticalPackagingIndicators: false,
  };
  const raw = String(rawInput || '');
  if (!raw.trim() && !raw.includes(GS_CHAR)) return empty;

  const { normalized, symbologyIdentifier } = normalizeControlTokens(raw.trimEnd());
  if (!normalized) return empty;

  if (/\(\d{2,4}\)/.test(normalized)) {
    const hriParsed = parseParenthesizedGs1(normalized, symbologyIdentifier);
    if (hriParsed) return hriParsed;
  }

  const binParsed = parseElementStringGs1(normalized, symbologyIdentifier);
  if (binParsed) return binParsed;

  return empty;
}

module.exports = {
  parseGs1Payload,
  validateGs1GtinChecksum,
  getGs1LookupCandidates,
  formatGs1Date,
};
