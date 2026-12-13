const KNOWN_BRANDS = [
  'Sony', 'Apple', 'Samsung', 'Nike', 'Adidas', 'Puma', 'Dyson', 'Rolex',
  'Omega', 'Casio', 'Gucci', 'Chanel', 'Dior', 'Logitech', 'Nestle',
  'Unilever', 'Loreal', 'Daraz', 'PayPal', 'Microsoft', 'Google', 'Amazon',
  'Easypaisa', 'JazzCash', 'HBL', 'Meezan',
];

export function parseQuickEntities(text = '') {
  const s = String(text || '');
  const lower = s.toLowerCase();

  const urls = [...new Set(s.match(/https?:\/\/[^\s<>"')]+/gi) || [])].slice(0, 6);
  const rawPrices = [...new Set(s.match(/(?:PKR|Rs\.?|USD|\$|EUR|€|GBP|£)\s*[\d,]+(?:\.\d{1,2})?/gi) || [])].slice(0, 6);
  const priceItems = rawPrices.map((raw) => {
    let currency = 'USD';
    if (/pkr|rs/i.test(raw)) currency = 'PKR';
    else if (/eur|€/i.test(raw)) currency = 'EUR';
    else if (/gbp|£/i.test(raw)) currency = 'GBP';
    const num = Number(raw.replace(/[^\d.]/g, ''));
    return { raw, currency, amount: Number.isNaN(num) ? null : num };
  });

  const barcodes = [...new Set(s.match(/\b\d{8,14}\b/g) || [])].slice(0, 4);
  const brandsDetected = KNOWN_BRANDS.filter((b) => lower.includes(b.toLowerCase()));
  const modelNumbers = [...new Set((s.match(/\b(?:model|mod|sku|art)[:#\s-]*([A-Z0-9-]{3,20})/gi) || []).map((m) => m.replace(/^(?:model|mod|sku|art)[:#\s-]*/i, '').trim()))];
  const serialNumbers = [...new Set((s.match(/\b(?:s\/n|serial(?:\s*no\.?)?|sn)[:#\s-]*([A-Z0-9-]{4,24})/gi) || []).map((m) => m.replace(/^(?:s\/n|serial(?:\s*no\.?)?|sn)[:#\s-]*/i, '').trim()))];
  const batchNumbers = [...new Set((s.match(/\b(?:batch|lot)[:#\s-]*([A-Z0-9-]{3,20})/gi) || []).map((m) => m.replace(/^(?:batch|lot)[:#\s-]*/i, '').trim()))];
  const companyNames = [...new Set(s.match(/\b[A-Z][A-Za-z0-9&\s]{2,35}(?:Ltd\.?|LLC|Inc\.?|Pvt\.?\s*Ltd\.?|Corp\.?|GmbH)\b/g) || [])].slice(0, 5);
  const productMatch = s.match(/(?:product|item)[:\s-]+([^\n]{3,60})/i);

  const billProviderMatch = s.match(/\b(GEPCO|LESCO|FESCO|IESCO|MEPCO|PESCO|HESCO|QESCO|SEPCO|TESCO|K-ELECTRIC|SNGPL|SSGC|WASA)\b/i);
  const refMatch = s.match(/(?:reference\s*(?:no|#|number)|ref\s*(?:no|#))[:\s-]*([0-9-\s]{8,20})/i);
  const consumerMatch = s.match(/(?:consumer\s*(?:no|#|id|number)|account\s*(?:no|#|id))[:\s-]*([A-Z0-9-]{6,20})/i);
  const meterMatch = s.match(/(?:meter\s*(?:no|#|number))[:\s-]*([A-Z0-9-]{5,18})/i);
  const billingMonthMatch = s.match(/(?:billing\s*month|bill\s*month)[:\s-]*([A-Za-z]{3,9}[\s/-]*20\d{2}|20\d{2}[-/]\d{2})/i);
  const unitsMatch = s.match(/(?:units\s*consumed|units\s*\(kwh\)|units)[:\s-]*([\d,]{1,7})/i);
  const dueDateMatch = s.match(/(?:due\s*date)[:\s-]*(\d{1,2}[\s/-][A-Za-z0-9]{2,9}[\s/-]20\d{2})/i);
  const payableDueMatch = s.match(/(?:payable\s*within\s*due\s*date|current\s*bill|net\s*payable)[:\s-]*(?:PKR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const payableAfterMatch = s.match(/(?:payable\s*after\s*due\s*date|after\s*due\s*date)[:\s-]*(?:PKR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i);

  const isUtilityBillText = Boolean(
    billProviderMatch ||
      /\b(electricity\s*bill|gas\s*bill|water\s*bill|payable\s*within\s*due\s*date|units\s*consumed|pitc)\b/i.test(s)
  );

  return {
    urls,
    prices: rawPrices,
    priceItems,
    barcodes,
    brandsDetected,
    brandName: brandsDetected[0] || '',
    productName: productMatch ? productMatch[1].trim() : '',
    modelNumber: modelNumbers[0] || '',
    serialNumber: serialNumbers[0] || '',
    batchNumber: batchNumbers[0] || '',
    companyName: companyNames[0] || '',
    isUtilityBillText,
    utilityBill: isUtilityBillText
      ? {
          providerKey: billProviderMatch ? billProviderMatch[1].toUpperCase() : '',
          referenceNumber: refMatch ? refMatch[1].replace(/\s+/g, '') : '',
          consumerNumber: consumerMatch ? consumerMatch[1].trim() : '',
          meterNumber: meterMatch ? meterMatch[1].trim() : '',
          billingMonth: billingMonthMatch ? billingMonthMatch[1].trim() : '',
          unitsConsumed: unitsMatch ? unitsMatch[1].replace(/,/g, '') : '',
          dueDate: dueDateMatch ? dueDateMatch[1].trim() : '',
          payableWithinDueDate: payableDueMatch ? payableDueMatch[1].replace(/,/g, '') : '',
          payableAfterDueDate: payableAfterMatch ? payableAfterMatch[1].replace(/,/g, '') : '',
        }
      : null,
  };
}

export async function computeFileSha256Hex(fileOrBlob) {
  if (!fileOrBlob) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof fileOrBlob.arrayBuffer === 'function') {
      const buf = await fileOrBlob.arrayBuffer();
      const hashBuf = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below for restricted DOM test contexts
  }
  return `${fileOrBlob.name || 'blob'}:${fileOrBlob.size || 0}:${fileOrBlob.lastModified || 0}`;
}

export async function extractTextWithOcr(fileOrBlob, { lang = 'eng', onProgress } = {}) {
  if (!fileOrBlob) {
    return { ok: false, text: '', error: 'No image provided for OCR.' };
  }
  let worker = null;
  try {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker(lang, 1, {
      logger: (m) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number' && onProgress) {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });
    const { data } = await worker.recognize(fileOrBlob);
    const extracted = (data?.text || '').trim();
    if (!extracted) {
      return {
        ok: false,
        text: '',
        error: 'No readable text detected by OCR. You may type or paste text manually.',
      };
    }
    return {
      ok: true,
      text: extracted,
      confidence: data?.confidence ?? null,
      entities: parseQuickEntities(extracted),
    };
  } catch (err) {
    return {
      ok: false,
      text: '',
      error: `OCR unavailable (${err?.message || 'worker/language pack load failed'}). You can enter text manually.`,
    };
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // ignore cleanup
      }
    }
  }
}
