import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import jsQR from 'jsqr';

const ZXING_FORMAT_NAMES = {
  [BarcodeFormat.QR_CODE]: 'QR_CODE',
  [BarcodeFormat.EAN_13]: 'EAN_13',
  [BarcodeFormat.EAN_8]: 'EAN_8',
  [BarcodeFormat.UPC_A]: 'UPC_A',
  [BarcodeFormat.UPC_E]: 'UPC_E',
  [BarcodeFormat.CODE_128]: 'CODE_128',
  [BarcodeFormat.CODE_39]: 'CODE_39',
  [BarcodeFormat.ITF]: 'ITF',
  [BarcodeFormat.DATA_MATRIX]: 'DATA_MATRIX',
  [BarcodeFormat.CODABAR]: 'CODABAR',
  [BarcodeFormat.AZTEC]: 'AZTEC',
  [BarcodeFormat.PDF_417]: 'PDF_417',
};

const ALL_FORMATS = [
  BarcodeFormat.QR_CODE,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.CODABAR,
  BarcodeFormat.AZTEC,
  BarcodeFormat.PDF_417,
];

const QR_ONLY_FORMATS = [BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX, BarcodeFormat.AZTEC];

const BARCODE_ONLY_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.PDF_417,
  BarcodeFormat.DATA_MATRIX,
];

export function normalizeFormatName(rawFmt) {
  if (rawFmt === null || rawFmt === undefined) return 'DETECTED';
  if (typeof rawFmt === 'number' && ZXING_FORMAT_NAMES[rawFmt]) {
    return ZXING_FORMAT_NAMES[rawFmt];
  }
  const str = String(rawFmt).trim().toUpperCase();
  if (/^\d+$/.test(str) && ZXING_FORMAT_NAMES[Number(str)]) {
    return ZXING_FORMAT_NAMES[Number(str)];
  }
  return str.replace(/-/g, '_') || 'DETECTED';
}

export function createConfiguredCodeReader(scanMode = 'all') {
  const hints = new Map();
  const formats = scanMode === 'qr' ? QR_ONLY_FORMATS : scanMode === 'barcode' ? BARCODE_ONLY_FORMATS : ALL_FORMATS;
  hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

export async function detectWithNativeBarcodeDetector(source, scanMode = 'all') {
  if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') {
    return null;
  }
  try {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    if (!Array.isArray(supported) || !supported.length) return null;
    const requested =
      scanMode === 'qr'
        ? ['qr_code', 'data_matrix', 'aztec']
        : scanMode === 'barcode'
          ? ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'codabar', 'pdf417', 'data_matrix']
          : ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'data_matrix', 'codabar', 'pdf417', 'aztec'];
    const formats = requested.filter((f) => supported.includes(f));
    if (!formats.length) return null;

    const detector = new window.BarcodeDetector({ formats });
    const detected = await detector.detect(source);
    if (Array.isArray(detected) && detected.length > 0 && detected[0].rawValue) {
      const hit = detected[0];
      return {
        ok: true,
        text: hit.rawValue,
        format: normalizeFormatName(hit.format),
        bounds: hit.boundingBox
          ? {
              x: hit.boundingBox.x,
              y: hit.boundingBox.y,
              width: hit.boundingBox.width,
              height: hit.boundingBox.height,
            }
          : null,
        engine: 'native_barcode_detector',
      };
    }
  } catch {
    // Fallback cleanly when BarcodeDetector cannot inspect this source
  }
  return null;
}

function tryJsQrOnCanvas(canvas) {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
    if (code?.data) {
      const loc = code.location;
      const bounds = loc
        ? {
            x: Math.min(loc.topLeftCorner.x, loc.bottomLeftCorner.x),
            y: Math.min(loc.topLeftCorner.y, loc.topRightCorner.y),
            width: Math.max(loc.topRightCorner.x, loc.bottomRightCorner.x) - Math.min(loc.topLeftCorner.x, loc.bottomLeftCorner.x),
            height: Math.max(loc.bottomLeftCorner.y, loc.bottomRightCorner.y) - Math.min(loc.topLeftCorner.y, loc.topRightCorner.y),
          }
        : null;
      return { ok: true, text: code.data, format: 'QR_CODE', bounds, engine: 'jsqr' };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function decodeCanvasFrame(canvas, { scanMode = 'all', reader = null } = {}) {
  if (!canvas || !canvas.width || !canvas.height) return { ok: false, error: 'Empty frame buffer.' };

  // 1. Hardware-accelerated native BarcodeDetector where available
  const nativeHit = await detectWithNativeBarcodeDetector(canvas, scanMode);
  if (nativeHit?.ok) return nativeHit;

  // 2. ZXing multi-format TRY_HARDER pass
  const zxingReader = reader || createConfiguredCodeReader(scanMode);
  try {
    const zRes = zxingReader.decodeFromCanvas(canvas);
    if (zRes?.getText()) {
      return {
        ok: true,
        text: zRes.getText(),
        format: normalizeFormatName(zRes.getBarcodeFormat?.()),
        bounds: null,
        engine: 'zxing',
      };
    }
  } catch {
    // Continue to jsQR fallback
  }

  // 3. jsQR fast fallback (supports normal & inverted QR codes on displays/printouts)
  if (scanMode !== 'barcode') {
    const qrHit = tryJsQrOnCanvas(canvas);
    if (qrHit?.ok) return qrHit;
  }

  return { ok: false, error: 'No readable QR code or barcode detected in frame.' };
}

function drawEnhancedCanvas(img, { scale = 1, contrast = false, rotateDeg = 0, centerCrop = false } = {}) {
  const srcW = centerCrop ? Math.round(img.width * 0.72) : img.width;
  const srcH = centerCrop ? Math.round(img.height * 0.72) : img.height;
  const srcX = centerCrop ? Math.round((img.width - srcW) / 2) : 0;
  const srcY = centerCrop ? Math.round((img.height - srcH) / 2) : 0;

  const targetW = Math.max(120, Math.min(1600, Math.round(srcW * scale)));
  const targetH = Math.max(120, Math.min(1600, Math.round(srcH * scale)));

  const canvas = document.createElement('canvas');
  canvas.width = rotateDeg === 90 || rotateDeg === 270 ? targetH : targetW;
  canvas.height = rotateDeg === 90 || rotateDeg === 270 ? targetW : targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.save();
  if (contrast) ctx.filter = 'grayscale(1) contrast(1.45)';
  if (rotateDeg === 90) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, targetW, targetH);
  ctx.restore();
  return canvas;
}

export async function decodeBarcodeOrQrFromImage(file, { scanMode = 'all' } = {}) {
  if (!file) return { ok: false, error: 'No image file provided.' };
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid or unreadable image file.'));
      el.src = objectUrl;
    });

    const reader = createConfiguredCodeReader(scanMode);
    const minSide = Math.min(img.width, img.height);
    const upScale = minSide < 400 ? Math.min(3, 600 / Math.max(1, minSide)) : 1;

    const passes = [
      { scale: upScale, contrast: false, rotateDeg: 0, centerCrop: false },
      { scale: upScale, contrast: true, rotateDeg: 0, centerCrop: false },
      { scale: upScale, contrast: true, rotateDeg: 0, centerCrop: true },
      { scale: upScale, contrast: false, rotateDeg: 90, centerCrop: false },
    ];

    for (const opts of passes) {
      const canvas = drawEnhancedCanvas(img, opts);
      const res = await decodeCanvasFrame(canvas, { scanMode, reader });
      if (res.ok) return res;
    }

    return { ok: false, error: 'No readable QR code or barcode found in image. Ensure good lighting, sharp focus, and clear framing.' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to decode uploaded image.' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
