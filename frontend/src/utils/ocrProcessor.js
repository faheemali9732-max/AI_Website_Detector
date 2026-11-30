import { createWorker } from 'tesseract.js';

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
  };
}

export async function extractTextWithOcr(fileOrBlob, { lang = 'eng', onProgress } = {}) {
  if (!fileOrBlob) {
    return { ok: false, text: '', error: 'No image provided for OCR.' };
  }
  let worker = null;
  try {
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
