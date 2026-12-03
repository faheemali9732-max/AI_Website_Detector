const { Scan, ScamReport } = require('../models');
const { analyzeLink } = require('./linkScannerService');
const { buildExplainableReport } = require('./riskScoringService');
const { AUTHORITATIVE_BRAND_DOMAINS } = require('./brandRegistryService');
const { parseGs1Payload, formatGs1Date } = require('./gs1ParserService');

function parseGs1Date(raw) {
  return formatGs1Date(raw);
}

function extractProductIdentifiersFromQr(rawPayload = '') {
  const payload = String(rawPayload || '');
  const out = {
    gtin: null,
    serialNumber: null,
    batchNumber: null,
    modelNumber: null,
    brandHint: null,
    manufacturingDate: null,
    expiryDate: null,
    bestBeforeDate: null,
    sscc: null,
    netWeightKg: null,
    explicitCountryOfOriginCode: null,
    gs1DigitalLink: false,
    gs1Parsed: null,
  };
  if (!payload.trim() && !payload.includes('\u001d')) return out;

  const gs1 = parseGs1Payload(payload);
  if (gs1.isGs1) {
    out.gs1Parsed = gs1;
    out.gtin = gs1.gtin;
    out.serialNumber = gs1.serialNumber;
    out.batchNumber = gs1.batchNumber;
    out.manufacturingDate = gs1.productionDate || gs1.packagingDate || null;
    out.expiryDate = gs1.expiryDate;
    out.bestBeforeDate = gs1.bestBeforeDate;
    out.sscc = gs1.sscc;
    out.netWeightKg = gs1.netWeightKg;
    out.explicitCountryOfOriginCode = gs1.explicitCountryOfOriginCode;
    return out;
  }

  const trimmed = payload.trim();
  if (/^\d{8,14}$/.test(trimmed)) {
    out.gtin = trimmed;
    return out;
  }

  if (/^https?:\/\//i.test(payload)) {
    try {
      const u = new URL(payload);
      // GS1 Digital Link path pattern: /01/<gtin>/21/<serial>/10/<lot>/11/<prodDate>/17/<expDate>
      const gtinMatch = u.pathname.match(/\/01\/(\d{8,14})(?:\/|$)/);
      const serMatch = u.pathname.match(/\/21\/([^/]+)/);
      const lotMatch = u.pathname.match(/\/10\/([^/]+)/);
      const mfgMatch = u.pathname.match(/\/11\/(\d{6})(?:\/|$)/);
      const expMatch = u.pathname.match(/\/17\/(\d{6})(?:\/|$)/);
      if (gtinMatch) {
        out.gs1DigitalLink = true;
        out.gtin = gtinMatch[1];
      }
      if (serMatch) out.serialNumber = decodeURIComponent(serMatch[1]);
      if (lotMatch) out.batchNumber = decodeURIComponent(lotMatch[1]);
      if (mfgMatch) out.manufacturingDate = parseGs1Date(mfgMatch[1]);
      if (expMatch) out.expiryDate = parseGs1Date(expMatch[1]);

      if (!out.gtin) {
        const qGtin = u.searchParams.get('gtin') || u.searchParams.get('ean') || u.searchParams.get('upc');
        if (qGtin && /^\d{8,14}$/.test(qGtin)) out.gtin = qGtin;
      }
      if (!out.serialNumber) {
        out.serialNumber = u.searchParams.get('serial') || u.searchParams.get('sn') || null;
      }
      if (!out.batchNumber) {
        out.batchNumber = u.searchParams.get('batch') || u.searchParams.get('lot') || null;
      }
      out.modelNumber = u.searchParams.get('model') || u.searchParams.get('sku') || null;
      out.brandHint = u.searchParams.get('brand') || null;
    } catch {
      // ignore invalid URL
    }
    return out;
  }

  const sn = payload.match(/(?:serial(?:\s*no)?|s\/n|sn)[:=\s#-]+([A-Z0-9-]{4,30})/i);
  const lot = payload.match(/(?:batch|lot)[:=\s#-]+([A-Z0-9-]{3,24})/i);
  const gtin = payload.match(/(?:gtin|ean|upc)[:=\s#-]+(\d{8,14})/i);
  if (sn) out.serialNumber = sn[1];
  if (lot) out.batchNumber = lot[1];
  if (gtin) out.gtin = gtin[1];
  return out;
}

function classifyQrContent(rawPayload = '') {
  const payload = String(rawPayload || '').trim();
  if (/^https?:\/\//i.test(payload)) {
    const parsed = extractProductIdentifiersFromQr(payload);
    return parsed.gs1DigitalLink ? 'gs1_digital_link' : 'url';
  }
  if (/^WIFI:/i.test(payload)) return 'wifi_config';
  if (/^(upi:|bitcoin:|ethereum:|pay:|raast:|iban:)/i.test(payload)) return 'payment_uri';
  if (/^BEGIN:VCARD/i.test(payload)) return 'contact_vcard';
  if (/^\d{8,14}$/.test(payload)) return 'product_gtin';
  if (/(serial|sn=|auth|verify|token|lot|batch)/i.test(payload) && payload.length >= 10) return 'serial_token';
  return 'plain_text';
}

function isReusableMarketingQr(urlObj) {
  if (!urlObj) return false;
  const path = urlObj.pathname || '/';
  const hasUniqueTokenParam = ['token', 'serial', 'sn', 'auth', 'code', 'uid', 'verify'].some((k) => urlObj.searchParams.has(k));
  return !hasUniqueTokenParam && (path === '/' || path.length < 28);
}

async function analyzeQrEvidence({ decodedPayload, claimedBrand = '', claimedProductId = '', productContext = false }, userId = null) {
  const payload = String(decodedPayload || '').trim();
  const contentType = classifyQrContent(payload);
  const extractedIds = extractProductIdentifiersFromQr(payload);
  const factors = [];
  const limitations = [
    'QR codes are never opened automatically.',
    'A QR code pointing to an official website is a positive indicator, not definitive proof of physical product authenticity.',
    'A QR code pointing to an unfamiliar domain requires further investigation and is not automatic proof of counterfeiting.',
  ];

  let linkReport = null;
  let destinationDomain = null;
  let finalDestination = null;
  let officialDomainMatch = 'not_applicable';
  let isUniqueToken = false;
  let clonedRiskSignal = null;

  if (contentType === 'url' || contentType === 'gs1_digital_link') {
    linkReport = await analyzeLink(payload, userId);
    factors.push(...linkReport.riskFactors);
    finalDestination = linkReport.rawDetails.expandedUrl || payload;
    try {
      const destUrl = new URL(finalDestination);
      destinationDomain = destUrl.hostname.toLowerCase().replace(/^www\./, '');
      isUniqueToken = !isReusableMarketingQr(destUrl);

      if (claimedBrand) {
        const brandKey = claimedBrand.toLowerCase().trim();
        const officialList = AUTHORITATIVE_BRAND_DOMAINS[brandKey] || [];
        if (officialList.length > 0) {
          const matchesOfficial = officialList.some((d) => destinationDomain === d || destinationDomain.endsWith(`.${d}`));
          officialDomainMatch = matchesOfficial ? 'matched_official_domain' : 'mismatch_with_known_brand_domain';
          if (!matchesOfficial) {
            factors.push({
              code: 'QR_BRAND_DOMAIN_MISMATCH',
              title: `QR Destination Does Not Match Official ${claimedBrand} Domain`,
              severity: 'high',
              weight: 30,
              evidence: `QR resolves to "${destinationDomain}", whereas official ${claimedBrand} domain(s) are ${officialList.join(', ')}.`,
              source: 'qr_brand_verifier',
            });
          } else {
            factors.push({
              code: 'QR_OFFICIAL_DOMAIN_MATCH',
              title: `QR Resolves to Official ${claimedBrand} Domain (Positive Indicator Only)`,
              severity: 'info',
              weight: 0,
              evidence: `Destination "${destinationDomain}" matches official brand domain. Note: Packaging QR codes can still be copied onto counterfeit goods.`,
              source: 'qr_brand_verifier',
            });
          }
        } else {
          officialDomainMatch = 'no_authoritative_record_configured';
          limitations.push(`No authoritative brand domain record configured for "${claimedBrand}".`);
        }
      }
    } catch {
      // ignore malformed URL
    }
  } else if (contentType === 'payment_uri') {
    factors.push({
      code: 'PAYMENT_QR_URI',
      title: 'Direct Payment Transfer URI Encoded in QR',
      severity: 'medium',
      weight: 26,
      evidence: `QR encodes a direct payment request (${payload.slice(0, 80)}). Confirm payee identity independently.`,
      source: 'qr_evidence_analyzer',
    });
  } else if (contentType === 'serial_token') {
    isUniqueToken = true;
  }

  // Check community reports for reported fraudulent QR payloads
  const reportedScams = await ScamReport.countDocuments({
    normalizedTarget: payload.toLowerCase(),
    moderationStatus: 'confirmed',
  });
  if (reportedScams > 0) {
    factors.push({
      code: 'REPORTED_FRAUDULENT_QR',
      title: 'QR Payload Matches Confirmed Community Scam Report',
      severity: 'critical',
      weight: 45,
      evidence: `${reportedScams} moderator-confirmed scam report(s) reference this exact QR payload.`,
      source: 'community_scam_reports',
    });
  }

  // Cloned unique authentication token check (strictly skips ordinary reusable marketing QR codes)
  if (isUniqueToken && userId) {
    const priorScans = await Scan.find({
      normalizedTarget: payload,
      scanType: { $in: ['qr', 'product'] },
    })
      .limit(10)
      .lean();

    if (priorScans.length > 0 && claimedProductId) {
      const conflicting = priorScans.some((s) => s.target && !s.target.includes(claimedProductId));
      if (conflicting) {
        clonedRiskSignal = 'conflicting_identifiers_observed';
        factors.push({
          code: 'SUSPECTED_REUSED_AUTH_QR',
          title: 'Unique QR Verification Token Seen Across Conflicting Identifiers',
          severity: 'high',
          weight: 28,
          evidence: 'Unique authentication token appeared in prior scans with differing product identifiers. Further manufacturer check required.',
          source: 'cloned_qr_analyzer',
        });
      }
    }
  }

  const isInconclusive = factors.length === 0 && (contentType === 'plain_text' || contentType === 'contact_vcard' || contentType === 'product_gtin');

  return buildExplainableReport({
    factors,
    inconclusive: isInconclusive,
    detectionMethods: [
      'qr_content_classification',
      ...(linkReport ? linkReport.detectionMethods : []),
      ...(productContext || claimedBrand ? ['manufacturer_domain_matching', 'unique_token_vs_reusable_qr_check'] : []),
    ],
    dataSources: [...new Set(['local_qr_evidence_analyzer', ...(linkReport?.dataSources || []), ...(reportedScams > 0 ? ['mongodb_scam_reports'] : [])])],
    modelVersion: linkReport?.modelVersion || null,
    confidence: linkReport?.confidence ?? null,
    limitations,
    providerStatuses: linkReport?.providerStatuses || {},
    rawDetails: {
      decodedPayload: payload,
      qrContentType: contentType,
      destinationDomain,
      finalDestination,
      redirectChain: linkReport?.rawDetails?.redirectChain || [],
      isReusableMarketingQr: (contentType === 'url' || contentType === 'gs1_digital_link') ? !isUniqueToken : false,
      officialDomainMatch,
      claimedBrand: claimedBrand || extractedIds.brandHint || null,
      claimedProductId: claimedProductId || extractedIds.serialNumber || extractedIds.gtin || null,
      extractedIdentifiers: extractedIds,
      clonedRiskSignal: clonedRiskSignal || (isUniqueToken ? 'no_conflict_observed_locally' : 'reusable_qr_not_flagged_as_cloned'),
      manufacturerInfoStatus: claimedBrand && AUTHORITATIVE_BRAND_DOMAINS[claimedBrand.toLowerCase()] ? 'official_domain_reference_available' : 'external_manufacturer_portal_required',
    },
  });
}

module.exports = {
  AUTHORITATIVE_BRAND_DOMAINS,
  extractProductIdentifiersFromQr,
  classifyQrContent,
  analyzeQrEvidence,
};
