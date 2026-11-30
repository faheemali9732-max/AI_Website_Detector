const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { callAiEngine } = require('./aiEngineClient');
const { ScanResult } = require('../models');

const KNOWN_CONSUMER_BRANDS = [
  'Nike', 'Adidas', 'Puma', 'Apple', 'Samsung', 'Sony', 'Logitech', 'Rolex',
  'Omega', 'Casio', 'Dyson', 'Gucci', 'Chanel', 'Dior', 'Loreal', 'Daraz',
  'PayPal', 'Microsoft', 'Google', 'Amazon', 'Easypaisa', 'JazzCash', 'HBL', 'Meezan',
];

function parseStructuredEntitiesFromText(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      hasText: false,
      brandsDetected: [],
      modelNumbers: [],
      serialNumbers: [],
      batchNumbers: [],
      prices: [],
      urls: [],
      emails: [],
      companyNames: [],
      receiptTotals: [],
    };
  }

  const lower = text.toLowerCase();
  const brandsDetected = KNOWN_CONSUMER_BRANDS.filter((b) => lower.includes(b.toLowerCase()));
  const modelNumbers = [...new Set((text.match(/\b(?:model|mod|sku|art)[:#\s-]*([A-Z0-9-]{3,20})/gi) || []).map((m) => m.replace(/^(?:model|mod|sku|art)[:#\s-]*/i, '').trim()))];
  const serialNumbers = [...new Set((text.match(/\b(?:s\/n|serial(?:\s*no\.?)?)[:#\s-]*([A-Z0-9-]{5,24})/gi) || []).map((m) => m.replace(/^(?:s\/n|serial(?:\s*no\.?)?)[:#\s-]*/i, '').trim()))];
  const batchNumbers = [...new Set((text.match(/\b(?:batch|lot)[:#\s-]*([A-Z0-9-]{3,20})/gi) || []).map((m) => m.replace(/^(?:batch|lot)[:#\s-]*/i, '').trim()))];
  const prices = [...new Set(text.match(/(?:PKR|Rs\.?|USD|\$|EUR|€|GBP|£)\s*[\d,]+(?:\.\d{1,2})?/gi) || [])].slice(0, 12);
  const urls = [...new Set(text.match(/https?:\/\/[^\s<>"')]+/gi) || [])].slice(0, 12);
  const emails = [...new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])].slice(0, 10);
  const companyNames = [...new Set(text.match(/\b[A-Z][A-Za-z0-9&\s]{2,35}(?:Ltd\.?|LLC|Inc\.?|Pvt\.?\s*Ltd\.?|Corp\.?|GmbH)\b/g) || [])].slice(0, 8);
  const receiptTotals = [...new Set(text.match(/\b(?:total|amount\s*due|grand\s*total|subtotal)[:\s]*(?:PKR|Rs\.?|USD|\$|EUR|GBP)?\s*[\d,]+(?:\.\d{1,2})?/gi) || [])].slice(0, 6);

  return {
    hasText: true,
    charCount: text.length,
    brandsDetected,
    modelNumbers,
    serialNumbers,
    batchNumbers,
    prices,
    urls,
    emails,
    companyNames,
    receiptTotals,
  };
}

function parseEmlContent(rawEml = '') {
  const normalized = String(rawEml || '');
  const splitIdx = normalized.search(/\r?\n\r?\n/);
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  const bodyBlock = splitIdx >= 0 ? normalized.slice(splitIdx).trim() : '';

  const fromMatch = headerBlock.match(/^From:\s*(.+)$/im);
  const replyMatch = headerBlock.match(/^Reply-To:\s*(.+)$/im);
  const subjectMatch = headerBlock.match(/^Subject:\s*(.+)$/im);
  const extractEmailAddr = (line) => (line ? (line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '') : '');

  return {
    senderEmail: extractEmailAddr(fromMatch?.[1]),
    replyToEmail: extractEmailAddr(replyMatch?.[1]),
    subject: subjectMatch ? subjectMatch[1].trim() : '',
    rawHeaders: headerBlock,
    body: bodyBlock.slice(0, 15000),
  };
}

function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return null;
  let dist = 0;
  for (let i = 0; i < hexA.length; i += 1) {
    const xor = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    dist += xor.toString(2).replace(/0/g, '').length;
  }
  return dist;
}

async function processEvidenceFiles(files = [], categories = [], userId = null) {
  const metadataList = [];
  const factors = [];
  let aiVisionUsed = false;

  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    const category = categories[i] || 'Supporting evidence';
    const buf = await fs.promises.readFile(f.path);
    const sha256Hash = crypto.createHash('sha256').update(buf).digest('hex');
    const ext = path.extname(f.originalname || '').toLowerCase();
    const isImage = (f.mimetype || '').startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);

    let forensics = null;
    if (isImage) {
      const aiRes = await callAiEngine('/analyze/image', {
        image_base64: buf.toString('base64'),
        filename: f.originalname,
        mime_type: f.mimetype,
      }, 8000);
      if (aiRes.available && aiRes.data) {
        aiVisionUsed = true;
        forensics = aiRes.data;
        if (forensics.anomaly_score >= 55) {
          factors.push({
            code: 'EVIDENCE_IMAGE_MANIPULATION',
            title: `Manipulation / Recompression Signal in "${category}"`,
            severity: 'medium',
            weight: 16,
            evidence: `${f.originalname}: ${forensics.summary}`,
            source: 'python_cv_engine',
          });
        }
      }
    }

    let duplicateCount = 0;
    if (userId) {
      duplicateCount = await ScanResult.countDocuments({
        userId,
        'evidenceMetadata.sha256': sha256Hash,
      });
    }

    metadataList.push({
      fileName: f.originalname,
      mimeType: f.mimetype,
      sizeBytes: f.size,
      category,
      sha256: sha256Hash,
      duplicateInUserHistory: duplicateCount > 0,
      dimensions: forensics ? { width: forensics.width, height: forensics.height } : null,
      phash: forensics?.phash || null,
      dhash: forensics?.dhash || null,
      elaMean: forensics?.ela_mean ?? null,
      exifKeys: forensics?.exif ? Object.keys(forensics.exif).slice(0, 12) : [],
      editorMarkers: forensics?.editor_markers || [],
    });
  }

  let imageComparison = null;
  const imagesWithHashes = metadataList.filter((m) => m.phash);
  if (imagesWithHashes.length >= 2) {
    const pairs = [];
    for (let i = 0; i < imagesWithHashes.length; i += 1) {
      for (let j = i + 1; j < imagesWithHashes.length; j += 1) {
        const dist = hammingDistanceHex(imagesWithHashes[i].phash, imagesWithHashes[j].phash);
        if (dist !== null) {
          const similarity = Number((1 - dist / (imagesWithHashes[i].phash.length * 4)).toFixed(3));
          pairs.push({
            fileA: imagesWithHashes[i].fileName,
            fileB: imagesWithHashes[j].fileName,
            hammingDistance: dist,
            similarityScore: similarity,
          });
        }
      }
    }
    imageComparison = { pairCount: pairs.length, pairs };
  }

  return {
    metadataList,
    factors,
    aiVisionUsed,
    imageComparison,
  };
}

module.exports = {
  parseStructuredEntitiesFromText,
  parseEmlContent,
  processEvidenceFiles,
  hammingDistanceHex,
};
