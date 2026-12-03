const { parseGs1Payload } = require('./gs1ParserService');

function detectUtilityBillFromText(rawText = '') {
  const text = String(rawText || '');
  const upper = text.toUpperCase();
  const providerPatterns = [
    { key: 'GEPCO', name: 'Gujranwala Electric Power Company (GEPCO)', portal: 'https://www.gepco.com.pk/' },
    { key: 'LESCO', name: 'Lahore Electric Supply Company (LESCO)', portal: 'https://www.lesco.gov.pk/' },
    { key: 'FESCO', name: 'Faisalabad Electric Supply Company (FESCO)', portal: 'https://www.fesco.com.pk/' },
    { key: 'IESCO', name: 'Islamabad Electric Supply Company (IESCO)', portal: 'https://www.iesco.com.pk/' },
    { key: 'MEPCO', name: 'Multan Electric Power Company (MEPCO)', portal: 'https://www.mepco.com.pk/' },
    { key: 'PESCO', name: 'Peshawar Electric Supply Company (PESCO)', portal: 'https://www.pesco.com.pk/' },
    { key: 'HESCO', name: 'Hyderabad Electric Supply Company (HESCO)', portal: 'https://www.hesco.gov.pk/' },
    { key: 'QESCO', name: 'Quetta Electric Supply Company (QESCO)', portal: 'https://www.qesco.com.pk/' },
    { key: 'SEPCO', name: 'Sukkur Electric Power Company (SEPCO)', portal: 'https://www.sepco.com.pk/' },
    { key: 'K-ELECTRIC', name: 'K-Electric Limited (KE)', portal: 'https://www.ke.com.pk/' },
    { key: 'SNGPL', name: 'Sui Northern Gas Pipelines Limited (SNGPL)', portal: 'https://www.sngpl.com.pk/' },
    { key: 'SSGC', name: 'Sui Southern Gas Company (SSGC)', portal: 'https://www.ssgc.com.pk/' },
    { key: 'WASA', name: 'Water and Sanitation Agency (WASA)', portal: null },
  ];

  const matchedProvider = providerPatterns.find((p) => upper.includes(p.key));
  const hasBillKeywords =
    /\b(electricity\s*bill|electric\s*bill|utility\s*bill|gas\s*bill|water\s*bill|energy\s*statement|reference\s*no|consumer\s*id|meter\s*no|meter\s*reading|units\s*consumed|payable\s*within\s*due\s*date|billing\s*(?:month|period)|kwh|pitc|1link)\b/i.test(
      text
    );

  return {
    isUtilityBill: Boolean(matchedProvider || hasBillKeywords),
    providerKey: matchedProvider?.key || null,
    providerName: matchedProvider?.name || null,
    officialPortal: matchedProvider?.portal || null,
  };
}

function isIsbnCode(code = '') {
  const clean = String(code || '').replace(/[^0-9X]/gi, '').toUpperCase();
  if (clean.length === 13 && (clean.startsWith('978') || clean.startsWith('979'))) return true;
  if (clean.length === 10) {
    let sum = 0;
    for (let i = 0; i < 10; i += 1) {
      const ch = clean[i];
      const val = i === 9 && ch === 'X' ? 10 : Number(ch);
      if (Number.isNaN(val)) return false;
      sum += val * (10 - i);
    }
    return sum % 11 === 0;
  }
  return false;
}

const HEALTHCARE_RE = /\b(tablet|capsule|syrup|mg\b|mcg\b|pharma|medicine|drug|supplement|vitamin|antibiotic|paracetamol|ibuprofen|dosage|rx\b|ointment)\b/i;
const COSMETICS_RE = /\b(shampoo|conditioner|lotion|serum|cream|moisturizer|sunscreen|spf|cleanser|lipstick|perfume|cosmetic|skincare|skin\s*care|face\s*wash)\b/i;
const FOOD_RE = /\b(ingredients|nutrition|kcal|calories|allergen|milk|sugar|cocoa|beverage|drink|snack|biscuit|chocolate|juice|halal)\b/i;
const ELECTRONICS_RE = /\b(imei|mac\s*address|bluetooth|usb-c|hdmi|voltage|watt|mah|laptop|smartphone|headphone|charger|adapter|electronics)\b/i;
const CLOTHING_RE = /\b(cotton|polyester|apparel|footwear|sneaker|garment|size\s*(?:s|m|l|xl|xxl|eu|uk))\b/i;
const AUTO_INDUSTRIAL_RE = /\b(oem|part\s*no|automotive|brake\s*pad|oil\s*filter|industrial|spark\s*plug|torque)\b/i;
const SHIPPING_RE = /\b(1Z[0-9A-Z]{16}|[A-Z]{2}\d{9}[A-Z]{2}|tracking\s*(?:no|number|#)|waybill|awb|dhl|fedex|ups|usps|tcs|leopards)\b/i;
const SOCIAL_URL_RE = /^https?:\/\/(?:www\.|m\.)?(instagram\.com|facebook\.com|fb\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|youtu\.be|t\.me|wa\.me)\//i;
const DOCUMENT_RE = /\b(invoice|receipt|ticket|boarding\s*pass|pnr|subtotal|tax|cnic|passport|certificate|statement)\b/i;

function classifyScannedContent({
  decodedPayload = '',
  formatHint = '',
  ocrText = '',
  catalogProduct = null,
  preferredCategory = '',
}) {
  if (preferredCategory) {
    return {
      category: preferredCategory,
      label: formatCategoryLabel(preferredCategory),
      confidence: 1,
      uncertain: false,
      candidateCategories: [],
      reasoning: 'User-confirmed category.',
    };
  }

  const raw = String(decodedPayload || '').trim();
  const fmt = String(formatHint || '').toUpperCase();
  const combinedText = `${raw} ${ocrText || ''} ${catalogProduct?.productCategory || ''} ${catalogProduct?.productName || ''}`.trim();

  if (!raw && !ocrText.trim()) {
    return {
      category: 'unknown',
      label: 'Unknown or Unsupported Content',
      confidence: 0,
      uncertain: true,
      candidateCategories: ['retail_product', 'utility_bill_pk', 'website_url', 'document_ticket'],
      reasoning: 'No decoded identifier or text provided.',
    };
  }

  const billCheck = detectUtilityBillFromText(ocrText || raw);
  if (billCheck.isUtilityBill) {
    return {
      category: 'utility_bill_pk',
      label: 'Utility Bill (Electricity / Gas / Water)',
      confidence: 0.92,
      uncertain: false,
      candidateCategories: ['utility_bill_pk', 'document_ticket', 'payment_qr'],
      reasoning: `Matched Pakistan utility bill indicators${billCheck.providerKey ? ` (${billCheck.providerKey})` : ''}.`,
    };
  }

  if (/^(upi:|bitcoin:|ethereum:|pay:|raast:|iban:|000201)/i.test(raw)) {
    return {
      category: 'payment_qr',
      label: 'Payment QR Code / Transfer URI',
      confidence: 0.95,
      uncertain: false,
      candidateCategories: ['payment_qr', 'website_url'],
      reasoning: 'Matches structured payment URI or EMVCo QR payment payload.',
    };
  }

  if (/^WIFI:/i.test(raw)) {
    return {
      category: 'wifi_config',
      label: 'Wi-Fi Configuration QR',
      confidence: 0.98,
      uncertain: false,
      candidateCategories: [],
      reasoning: 'Standard WIFI: credential payload.',
    };
  }

  if (/^(BEGIN:VCARD|MECARD:)/i.test(raw)) {
    return {
      category: 'contact_info',
      label: 'Contact Card (vCard / MeCard)',
      confidence: 0.98,
      uncertain: false,
      candidateCategories: [],
      reasoning: 'Standard contact exchange format.',
    };
  }

  if (/^https?:\/\//i.test(raw)) {
    const isGs1 = /\/01\/\d{8,14}/.test(raw);
    if (isGs1) {
      return {
        category: 'retail_product',
        label: 'GS1 Product Digital Link',
        confidence: 0.9,
        uncertain: false,
        candidateCategories: ['retail_product', 'medicine_healthcare', 'food_beverage'],
        reasoning: 'Contains GS1 /01/ GTIN path identifier.',
      };
    }
    if (SOCIAL_URL_RE.test(raw)) {
      return {
        category: 'social_media_qr',
        label: 'Social Media / Messaging Link',
        confidence: 0.92,
        uncertain: false,
        candidateCategories: ['social_media_qr', 'website_url'],
        reasoning: 'Points to a major social or messaging platform URL.',
      };
    }
    return {
      category: 'website_url',
      label: 'Website URL',
      confidence: 0.9,
      uncertain: false,
      candidateCategories: ['website_url', 'payment_qr', 'retail_product'],
      reasoning: 'HTTP(S) destination URL.',
    };
  }

  if (SHIPPING_RE.test(combinedText)) {
    return {
      category: 'shipping_logistics',
      label: 'Shipping & Courier Tracking',
      confidence: 0.88,
      uncertain: false,
      candidateCategories: ['shipping_logistics', 'serial_internal', 'document_ticket'],
      reasoning: 'Matches international courier tracking or airwaybill identifier pattern.',
    };
  }

  const digits = raw.replace(/\D/g, '');
  if (isIsbnCode(raw)) {
    return {
      category: 'book_isbn',
      label: 'Books & ISBN Identifier',
      confidence: 0.94,
      uncertain: false,
      candidateCategories: ['book_isbn', 'retail_product'],
      reasoning: 'Matches ISBN-10 or ISBN-13 (978/979) book prefix.',
    };
  }

  // Parse GS1 structured payloads (GS1 Data Matrix, GS1-128, GS1 QR, HRI parenthesized AIs) before generic format fallback
  const gs1 = parseGs1Payload(decodedPayload);
  if (gs1.isGs1) {
    if (catalogProduct?.found) {
      const catLower = `${catalogProduct.productCategory || ''} ${catalogProduct.productName || ''} ${catalogProduct.ingredients || ''}`.toLowerCase();
      if (HEALTHCARE_RE.test(catLower)) {
        return { category: 'medicine_healthcare', label: 'Medicines & Healthcare (GS1)', confidence: 0.94, uncertain: false, candidateCategories: [], reasoning: 'Matched GS1 GTIN healthcare/pharmaceutical catalog record.' };
      }
      if (FOOD_RE.test(catLower) || catalogProduct.matchedProvider === 'open_food_facts') {
        return { category: 'food_beverage', label: 'Food & Beverages (GS1)', confidence: 0.92, uncertain: false, candidateCategories: [], reasoning: 'Matched GS1 GTIN food/beverage catalog record.' };
      }
      if (COSMETICS_RE.test(catLower) || catalogProduct.matchedProvider === 'open_beauty_facts') {
        return { category: 'cosmetics_care', label: 'Cosmetics & Personal Care (GS1)', confidence: 0.92, uncertain: false, candidateCategories: [], reasoning: 'Matched GS1 GTIN cosmetics catalog record.' };
      }
      return { category: 'retail_product', label: 'Branded Product (GS1 Tracked)', confidence: 0.92, uncertain: false, candidateCategories: [], reasoning: 'Matched GS1 GTIN catalog record.' };
    }
    if (gs1.hasPharmaceuticalPackagingIndicators) {
      return {
        category: 'medicine_healthcare',
        label: 'Medicines & Healthcare (GS1 Tracked Packaging)',
        confidence: 0.82,
        uncertain: true,
        candidateCategories: ['medicine_healthcare', 'food_beverage', 'cosmetics_care', 'retail_product'],
        reasoning: 'GS1 payload encodes GTIN + expiry date + batch/serial packaging indicators typical of serialized pharmaceutical or regulated healthcare packaging.',
      };
    }
    if (gs1.sscc && !gs1.gtin) {
      return {
        category: 'shipping_logistics',
        label: 'Shipping & Logistics Unit (GS1 SSCC)',
        confidence: 0.9,
        uncertain: false,
        candidateCategories: ['shipping_logistics', 'serial_internal'],
        reasoning: 'GS1 AI 00 Serial Shipping Container Code.',
      };
    }
    if (gs1.gtin) {
      return {
        category: 'retail_product',
        label: 'GS1 Packaged Item (GTIN Encoded)',
        confidence: 0.78,
        uncertain: true,
        candidateCategories: ['retail_product', 'medicine_healthcare', 'food_beverage', 'cosmetics_care'],
        reasoning: 'GS1 payload contains valid GTIN field routing to worldwide catalog lookup.',
      };
    }
  }

  if (catalogProduct?.found) {
    const catLower = `${catalogProduct.productCategory || ''} ${catalogProduct.productName || ''} ${catalogProduct.ingredients || ''}`.toLowerCase();
    if (catalogProduct.matchedProvider === 'google_books' || catalogProduct.matchedProvider === 'open_library') {
      return { category: 'book_isbn', label: 'Books & ISBN Identifier', confidence: 0.96, uncertain: false, candidateCategories: [], reasoning: 'Matched book registry record.' };
    }
    if (catalogProduct.matchedProvider === 'open_food_facts' || FOOD_RE.test(catLower)) {
      return { category: 'food_beverage', label: 'Food & Beverages', confidence: 0.92, uncertain: false, candidateCategories: [], reasoning: 'Matched food/nutrition product registry.' };
    }
    if (catalogProduct.matchedProvider === 'open_beauty_facts' || COSMETICS_RE.test(catLower)) {
      return { category: 'cosmetics_care', label: 'Cosmetics & Personal Care', confidence: 0.9, uncertain: false, candidateCategories: [], reasoning: 'Matched cosmetics/personal care catalog.' };
    }
    if (HEALTHCARE_RE.test(catLower)) {
      return { category: 'medicine_healthcare', label: 'Medicines & Healthcare', confidence: 0.85, uncertain: false, candidateCategories: ['medicine_healthcare', 'cosmetics_care'], reasoning: 'Matched healthcare/supplement terminology.' };
    }
    return { category: 'retail_product', label: 'Retail Product', confidence: 0.9, uncertain: false, candidateCategories: [], reasoning: 'Matched public retail product catalog.' };
  }

  if (DOCUMENT_RE.test(combinedText)) {
    return {
      category: 'document_ticket',
      label: 'Document / Receipt / Ticket',
      confidence: 0.84,
      uncertain: false,
      candidateCategories: ['document_ticket', 'utility_bill_pk'],
      reasoning: 'Detected invoice, receipt, or ticket keywords.',
    };
  }

  if (HEALTHCARE_RE.test(combinedText)) {
    return { category: 'medicine_healthcare', label: 'Medicines & Healthcare', confidence: 0.78, uncertain: true, candidateCategories: ['medicine_healthcare', 'cosmetics_care', 'food_beverage'], reasoning: 'OCR/text contains healthcare or dosage terms.' };
  }
  if (COSMETICS_RE.test(combinedText)) {
    return { category: 'cosmetics_care', label: 'Cosmetics & Personal Care', confidence: 0.78, uncertain: true, candidateCategories: ['cosmetics_care', 'retail_product'], reasoning: 'OCR/text contains personal care terms.' };
  }
  if (FOOD_RE.test(combinedText)) {
    return { category: 'food_beverage', label: 'Food & Beverages', confidence: 0.78, uncertain: true, candidateCategories: ['food_beverage', 'retail_product'], reasoning: 'OCR/text contains food or ingredient terms.' };
  }
  if (ELECTRONICS_RE.test(combinedText)) {
    return { category: 'electronics_device', label: 'Electronics & Devices', confidence: 0.78, uncertain: true, candidateCategories: ['electronics_device', 'retail_product', 'serial_internal'], reasoning: 'OCR/text contains electronics specifications.' };
  }
  if (CLOTHING_RE.test(combinedText)) {
    return { category: 'clothing_footwear', label: 'Clothing & Footwear', confidence: 0.76, uncertain: true, candidateCategories: ['clothing_footwear', 'retail_product'], reasoning: 'OCR/text contains apparel/size terms.' };
  }
  if (AUTO_INDUSTRIAL_RE.test(combinedText)) {
    return { category: 'automotive_industrial', label: 'Automotive & Industrial Parts', confidence: 0.76, uncertain: true, candidateCategories: ['automotive_industrial', 'serial_internal', 'retail_product'], reasoning: 'OCR/text contains industrial or automotive part terms.' };
  }

  // Never assume every numeric barcode / EAN-8 / Code 128 is a retail product when database didn't match!
  if (/CODE_128|CODE_93|CODE_39|ITF|DATA_MATRIX|PDF_417/i.test(fmt) || (/[A-Za-z-]/.test(raw) && raw.length >= 5)) {
    return {
      category: 'serial_internal',
      label: 'Serial / Internal Reference Code',
      confidence: 0.55,
      uncertain: true,
      candidateCategories: ['serial_internal', 'utility_bill_pk', 'document_ticket', 'retail_product'],
      reasoning: 'Alphanumeric or logistics barcode may be a serial number, voucher, or internal bill reference.',
    };
  }

  if (digits.length === 8) {
    return {
      category: 'unknown',
      label: 'Short Numeric Identifier (EAN-8 / Internal Reference)',
      confidence: 0.4,
      uncertain: true,
      candidateCategories: ['retail_product', 'utility_bill_pk', 'serial_internal', 'food_beverage', 'medicine_healthcare'],
      reasoning: '8-digit barcodes are frequently used on both small retail packaging and internal utility bill/voucher slips.',
    };
  }

  if ([12, 13, 14].includes(digits.length)) {
    return {
      category: 'retail_product',
      label: 'Unverified Numeric Identifier (GTIN / EAN / UPC)',
      confidence: 0.6,
      uncertain: true,
      candidateCategories: ['retail_product', 'food_beverage', 'cosmetics_care', 'medicine_healthcare', 'serial_internal'],
      reasoning: 'Valid numeric barcode length, but category is unconfirmed without catalog match or packaging photo.',
    };
  }

  return {
    category: 'unknown',
    label: 'Unknown or Unsupported Content',
    confidence: 0.3,
    uncertain: true,
    candidateCategories: ['serial_internal', 'document_ticket', 'utility_bill_pk', 'retail_product'],
    reasoning: 'Payload does not match a known URL, ISBN, payment URI, or verified catalog item.',
  };
}

function formatCategoryLabel(key) {
  const map = {
    retail_product: 'Retail Products',
    food_beverage: 'Food & Beverages',
    cosmetics_care: 'Cosmetics & Personal Care',
    medicine_healthcare: 'Medicines & Healthcare',
    electronics_device: 'Electronics & Devices',
    clothing_footwear: 'Clothing & Footwear',
    automotive_industrial: 'Automotive & Industrial Parts',
    book_isbn: 'Books & Publications (ISBN)',
    utility_bill_pk: 'Utility Bill (Electricity / Gas / Water)',
    shipping_logistics: 'Shipping & Courier Tracking',
    payment_qr: 'Payment QR Code / Digital Wallet',
    website_url: 'Website URL',
    social_media_qr: 'Social Media QR / Profile',
    document_ticket: 'Documents & Tickets',
    contact_info: 'Contact Information',
    wifi_config: 'Wi-Fi Configuration',
    serial_internal: 'Serial Numbers & Internal Codes',
    unknown: 'Unknown / Unverified Content',
  };
  return map[key] || key;
}

module.exports = {
  detectUtilityBillFromText,
  isIsbnCode,
  classifyScannedContent,
  formatCategoryLabel,
};
