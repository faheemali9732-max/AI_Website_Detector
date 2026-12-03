const { buildExplainableReport } = require('./riskScoringService');

const PK_UTILITY_PROVIDERS = [
  { code: 'GEPCO', name: 'Gujranwala Electric Power Company (GEPCO)', kind: 'Electricity', portal: 'https://www.gepco.com.pk/' },
  { code: 'LESCO', name: 'Lahore Electric Supply Company (LESCO)', kind: 'Electricity', portal: 'https://www.lesco.gov.pk/' },
  { code: 'FESCO', name: 'Faisalabad Electric Supply Company (FESCO)', kind: 'Electricity', portal: 'https://www.fesco.com.pk/' },
  { code: 'IESCO', name: 'Islamabad Electric Supply Company (IESCO)', kind: 'Electricity', portal: 'https://www.iesco.com.pk/' },
  { code: 'MEPCO', name: 'Multan Electric Power Company (MEPCO)', kind: 'Electricity', portal: 'https://www.mepco.com.pk/' },
  { code: 'PESCO', name: 'Peshawar Electric Supply Company (PESCO)', kind: 'Electricity', portal: 'https://www.pesco.com.pk/' },
  { code: 'HESCO', name: 'Hyderabad Electric Supply Company (HESCO)', kind: 'Electricity', portal: 'https://www.hesco.gov.pk/' },
  { code: 'QESCO', name: 'Quetta Electric Supply Company (QESCO)', kind: 'Electricity', portal: 'https://www.qesco.com.pk/' },
  { code: 'SEPCO', name: 'Sukkur Electric Power Company (SEPCO)', kind: 'Electricity', portal: 'https://www.sepco.com.pk/' },
  { code: 'TESCO', name: 'Tribal Areas Electric Supply Company (TESCO)', kind: 'Electricity', portal: 'https://www.tesco.gov.pk/' },
  { code: 'K-ELECTRIC', name: 'K-Electric Limited (KE)', kind: 'Electricity', portal: 'https://www.ke.com.pk/' },
  { code: 'PITC', name: 'Power Information Technology Company (PITC Portal)', kind: 'Electricity', portal: 'https://bill.pitc.com.pk/' },
  { code: 'SNGPL', name: 'Sui Northern Gas Pipelines Limited (SNGPL)', kind: 'Gas', portal: 'https://www.sngpl.com.pk/' },
  { code: 'SSGC', name: 'Sui Southern Gas Company (SSGC)', kind: 'Gas', portal: 'https://www.ssgc.com.pk/' },
  { code: 'WASA', name: 'Water and Sanitation Agency (WASA)', kind: 'Water', portal: null },
];

function maskSensitiveId(raw) {
  const s = String(raw || '').trim();
  if (!s || s === 'Not Available') return 'Not Available';
  if (s.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`;
}

function parseNumericAmount(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/,/g, '').match(/\d+(?:\.\d{1,2})?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  return Number.isNaN(num) ? null : num;
}

function analyzeUtilityBill({ ocrText = '', barcode = '', decodedCode = '', qrPayload = '', formatHint = '', providerHint = '' } = {}) {
  const effectiveBarcode = barcode || decodedCode || '';
  const combined = `${ocrText || ''}\n${qrPayload || ''}\n${providerHint || ''}`;
  const upper = combined.toUpperCase();

  let matched = PK_UTILITY_PROVIDERS.find((p) => upper.includes(p.code)) || null;
  if (!matched && /\bKE\b/.test(upper) && /ELECTRIC|BILL|KWH/i.test(combined)) {
    matched = PK_UTILITY_PROVIDERS.find((p) => p.code === 'K-ELECTRIC');
  }

  const refMatch =
    combined.match(/(?:reference\s*(?:no|number|#)|ref\s*(?:no|#))[:\s#-]*([0-9][0-9\s-]{9,22}[0-9])/i) ||
    combined.match(/\b(\d{14})\b/);
  const consumerMatch = combined.match(/(?:consumer\s*(?:no|number|id)|account\s*(?:no|id))[:\s#-]*([A-Z0-9-]{6,20})/i);
  const meterMatch = combined.match(/(?:meter\s*(?:no|number|#))[:\s#-]*([A-Z0-9-]{5,18})/i);
  const monthMatch = combined.match(/(?:billing\s*month|bill\s*month|month)[:\s-]*([A-Za-z]{3,9}[\s-]*(?:20\d{2}|\d{2}))/i) ||
    combined.match(/\b((?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[-\s]+20\d{2})\b/i);
  const unitsMatch = combined.match(/(?:units\s*consumed|units|consumed)[:\s]*([0-9,]+)\s*(?:kwh|hm3)?/i) ||
    combined.match(/\b(\d{1,5})\s*kWh\b/i);
  const dueAmountMatch = combined.match(/(?:payable\s*within\s*due\s*date|current\s*bill|amount\s*payable|total\s*payable)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i);
  const afterDueMatch = combined.match(/(?:payable\s*after\s*due\s*date|after\s*due\s*date)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i);
  const surchargeMatch = combined.match(/(?:l\.?p\.?\s*surcharge|late\s*payment\s*surcharge)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i);
  const dueDateMatch = combined.match(/(?:due\s*date)[:\s]*([0-9]{1,2}[-\/\s](?:[A-Za-z]{3,9}|\d{1,2})[-\/\s]\d{2,4})/i);

  const charges = [];
  for (const [label, re] of [
    ['Fuel Price Adjustment (FPA)', /(?:fpa|fuel\s*price\s*adjustment)[:\s]*(?:rs\.?|pkr)?\s*(-?[0-9,]+(?:\.\d{1,2})?)/i],
    ['GST / Sales Tax', /(?:gst|general\s*sales\s*tax)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i],
    ['TV Fee', /(?:tv\s*fee)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i],
    ['Arrears', /(?:arrears)[:\s]*(?:rs\.?|pkr)?\s*([0-9,]+(?:\.\d{1,2})?)/i],
  ]) {
    const m = combined.match(re);
    if (m) charges.push(`${label}: PKR ${m[1]}`);
  }

  const refNumber = refMatch ? refMatch[1].replace(/\s+/g, '') : null;
  const consumerNumber = consumerMatch ? consumerMatch[1].trim() : null;
  const meterNumber = meterMatch ? meterMatch[1].trim() : null;
  const amountWithinDue = parseNumericAmount(dueAmountMatch?.[1]);
  const amountAfterDue = parseNumericAmount(afterDueMatch?.[1]);
  const surcharge = parseNumericAmount(surchargeMatch?.[1]);

  const factors = [];
  const limitations = [
    'Public automated DISCO/SNGPL/SSGC portals use authenticated sessions or anti-bot protections; live billing history cannot be fetched without official authorized API integration.',
    'Sensitive reference, consumer, and meter numbers are automatically masked in public/shared reports.',
  ];

  const cleanBarcode = String(effectiveBarcode || '').replace(/\D/g, '');
  if (cleanBarcode && cleanBarcode.length <= 8) {
    limitations.push(
      ocrText.trim()
        ? 'Note: The 8-digit EAN-8 slip barcode alone does not contain consumer account or billing charges; extracted fields above rely on OCR text from the bill.'
        : 'An 8-digit EAN-8 or short barcode on a utility bill only represents a limited internal reference/slip code and does not contain full charges, consumer ID, or due date. Upload/capture the full bill photo or paste bill text.'
    );
  }

  // Billing arithmetic consistency check when all 3 numbers are present
  if (amountWithinDue !== null && surcharge !== null && amountAfterDue !== null) {
    const expectedAfter = Number((amountWithinDue + surcharge).toFixed(2));
    if (Math.abs(expectedAfter - amountAfterDue) > 5) {
      factors.push({
        code: 'BILL_ARITHMETIC_INCONSISTENCY',
        title: 'Bill Payable Amount & Late Surcharge Mismatch',
        severity: 'high',
        weight: 30,
        evidence: `Payable within due date (PKR ${amountWithinDue}) + L.P. surcharge (PKR ${surcharge}) = PKR ${expectedAfter}, which differs from stated after-due total (PKR ${amountAfterDue}).`,
        source: 'utility_bill_consistency_check',
      });
    } else {
      factors.push({
        code: 'BILL_ARITHMETIC_CONSISTENT',
        title: 'Bill Surcharge Arithmetic Consistent',
        severity: 'info',
        weight: 0,
        evidence: `After-due payable (PKR ${amountAfterDue}) matches within-due amount + surcharge.`,
        source: 'utility_bill_consistency_check',
      });
    }
  }

  // Payment fraud / personal wallet diversion check
  if (/(send\s*to\s*personal|easypaisa\s*personal|jazzcash\s*personal|whatsapp\s*for\s*bill|pay\s*to\s*agent|disconnection\s*today\s*unless)/i.test(combined)) {
    factors.push({
      code: 'BILL_PAYMENT_FRAUD_INDICATOR',
      title: 'Potential Utility Bill Payment Fraud / Personal Account Solicitation',
      severity: 'critical',
      weight: 48,
      evidence: 'Bill or accompanying instructions solicit transfer to a personal mobile wallet/agent or issue urgent disconnection threats outside official 1Link/bank bill channels.',
      source: 'utility_bill_fraud_analyzer',
    });
  }

  const extractedFieldsCount = [matched, refNumber, consumerNumber, meterNumber, monthMatch, amountWithinDue, dueDateMatch].filter(Boolean).length;
  const inconclusive = factors.filter((f) => f.weight > 0).length === 0 && extractedFieldsCount < 2;

  const verificationSummary =
    extractedFieldsCount < 2
      ? 'Verification Incomplete — insufficient bill fields extracted. Upload a clearer full bill photo or paste the 14-digit reference number.'
      : `Extracted ${extractedFieldsCount} structured utility bill fields${matched ? ` for ${matched.code}` : ''}. Confirm current payable balance directly via official provider portal.`;

  const utilityBillDetails = {
    utilityProvider: matched ? matched.name : 'Not Available',
    providerName: matched ? matched.name : 'Not Available',
    providerCode: matched?.code || null,
    providerKey: matched?.code || null,
    utilityType: matched?.kind || 'Electricity / Gas / Water',
    officialVerificationPortal: matched?.portal || 'Not Available',
    officialPortal: matched?.portal || null,
    referenceNumber: refNumber || 'Not Available',
    consumerNumber: consumerNumber || 'Not Available',
    meterNumber: meterNumber || 'Not Available',
    billingMonth: monthMatch ? monthMatch[1].trim() : 'Not Available',
    unitsConsumed: unitsMatch ? unitsMatch[1].trim() : 'Not Available',
    amountPayable: amountWithinDue !== null ? `PKR ${amountWithinDue.toLocaleString()}` : 'Not Available',
    payableWithinDueDate: amountWithinDue !== null ? `PKR ${amountWithinDue.toLocaleString()}` : 'Not Available',
    amountAfterDueDate: amountAfterDue !== null ? `PKR ${amountAfterDue.toLocaleString()}` : 'Not Available',
    payableAfterDueDate: amountAfterDue !== null ? `PKR ${amountAfterDue.toLocaleString()}` : 'Not Available',
    dueDate: dueDateMatch ? dueDateMatch[1].trim() : 'Not Available',
    applicableCharges: charges.length ? charges : ['Not Available'],
    paymentChannels: matched?.portal ? 'Official 1Link / Scheduled Bank / Official Utility App' : 'Not Available',
    barcodeReference: effectiveBarcode || 'Not Available',
    barcodeFormatHint: formatHint || null,
    verificationSummary,
    sensitiveFieldsRedactedInShare: true,
    verifiedViaOfficialPortal: false,
  };

  const report = buildExplainableReport({
    factors,
    inconclusive,
    detectionMethods: ['utility_bill_ocr_extraction', 'bill_arithmetic_check', 'payment_channel_fraud_audit'],
    dataSources: ['local_pk_utility_bill_parser'],
    limitations,
    rawDetails: {
      extractedFieldsCount,
      utilityBillDetails,
    },
  });

  Object.assign(report, utilityBillDetails);
  report.factors = factors;
  report.extractedFieldsCount = extractedFieldsCount;
  report.utilityBillDetails = utilityBillDetails;
  report.authenticityAssessment = {
    classification:
      factors.some((f) => f.weight >= 40)
        ? 'High-risk or potentially fraudulent'
        : factors.some((f) => f.weight > 0)
          ? 'Suspicious'
          : extractedFieldsCount >= 3
            ? 'Consistent with available evidence'
            : 'Insufficient evidence',
    badgeColor: factors.some((f) => f.weight >= 40)
      ? 'red'
      : factors.some((f) => f.weight > 0)
        ? 'orange'
        : extractedFieldsCount >= 3
          ? 'blue'
          : 'yellow',
    reason: verificationSummary,
  };

  return report;
}

function redactUtilityBillForPublicShare(bill) {
  if (!bill || typeof bill !== 'object') return bill;
  return {
    ...bill,
    referenceNumber: maskSensitiveId(bill.referenceNumber),
    consumerNumber: maskSensitiveId(bill.consumerNumber),
    meterNumber: maskSensitiveId(bill.meterNumber),
    barcodeReference: bill.barcodeReference && bill.barcodeReference !== 'Not Available' ? maskSensitiveId(bill.barcodeReference) : 'Not Available',
  };
}

module.exports = {
  analyzeUtilityBill,
  redactUtilityBillForPublicShare,
  maskSensitiveId,
};
