import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HybridBinarizer,
  InvertedLuminanceSource,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import jsQR from 'jsqr';

export const DECODER_LIBRARY_INFO = {
  zxingBrowserVersion: '0.2.1',
  zxingLibraryVersion: '0.23.0',
  jsqrVersion: '1.4.0',
};

const ZXING_FORMAT_NAMES = {
  [BarcodeFormat.QR_CODE]: 'QR_CODE',
  [BarcodeFormat.EAN_13]: 'EAN_13',
  [BarcodeFormat.EAN_8]: 'EAN_8',
  [BarcodeFormat.UPC_A]: 'UPC_A',
  [BarcodeFormat.UPC_E]: 'UPC_E',
  [BarcodeFormat.CODE_128]: 'CODE_128',
  [BarcodeFormat.CODE_93]: 'CODE_93',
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
  BarcodeFormat.CODE_93,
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
  BarcodeFormat.CODE_93,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.PDF_417,
  BarcodeFormat.DATA_MATRIX,
];

export const ALL_FORMAT_LABELS = ALL_FORMATS.map((f) => ZXING_FORMAT_NAMES[f]);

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

export function getHintsForMode(scanMode = 'all') {
  const hints = new Map();
  const formats = scanMode === 'qr' ? QR_ONLY_FORMATS : scanMode === 'barcode' ? BARCODE_ONLY_FORMATS : ALL_FORMATS;
  hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return hints;
}

export function createConfiguredCodeReader(scanMode = 'all') {
  const hints = getHintsForMode(scanMode);
  return new BrowserMultiFormatReader(hints);
}

export function createMultiFormatReader(scanMode = 'all') {
  const reader = new MultiFormatReader();
  reader.setHints(getHintsForMode(scanMode));
  return reader;
}

// Cache native BarcodeDetector capability & instance per scanMode (avoids calling getSupportedFormats every frame)
const nativeDetectorCache = {
  checked: false,
  supportedFormats: [],
  instances: new Map(),
};

export async function getNativeBarcodeDetector(scanMode = 'all') {
  if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') {
    return { available: false, detector: null, formats: [] };
  }
  try {
    if (!nativeDetectorCache.checked) {
      nativeDetectorCache.checked = true;
      const supported = await window.BarcodeDetector.getSupportedFormats();
      nativeDetectorCache.supportedFormats = Array.isArray(supported) ? supported : [];
    }
    if (!nativeDetectorCache.supportedFormats.length) {
      return { available: false, detector: null, formats: [] };
    }
    const requested =
      scanMode === 'qr'
        ? ['qr_code', 'data_matrix', 'aztec']
        : scanMode === 'barcode'
          ? ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_93', 'code_39', 'itf', 'codabar', 'pdf417', 'data_matrix']
          : ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_93', 'code_39', 'itf', 'data_matrix', 'codabar', 'pdf417', 'aztec'];
    const formats = requested.filter((f) => nativeDetectorCache.supportedFormats.includes(f));
    if (!formats.length) {
      return { available: false, detector: null, formats: [] };
    }
    const key = `${scanMode}:${formats.join(',')}`;
    if (!nativeDetectorCache.instances.has(key)) {
      nativeDetectorCache.instances.set(key, new window.BarcodeDetector({ formats }));
    }
    return { available: true, detector: nativeDetectorCache.instances.get(key), formats };
  } catch {
    return { available: false, detector: null, formats: [] };
  }
}

export async function detectWithNativeBarcodeDetector(source, scanMode = 'all') {
  const { available, detector } = await getNativeBarcodeDetector(scanMode);
  if (!available || !detector) return null;
  try {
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

export function rgbaToLuminanceBytes(rgbaData, width, height, { stretchContrast = false } = {}) {
  const len = width * height;
  const lum = new Uint8ClampedArray(len);
  let minL = 255;
  let maxL = 0;
  for (let i = 0, p = 0; i < len; i += 1, p += 4) {
    const y = Math.round(0.299 * rgbaData[p] + 0.587 * rgbaData[p + 1] + 0.114 * rgbaData[p + 2]);
    lum[i] = y;
    if (y < minL) minL = y;
    if (y > maxL) maxL = y;
  }
  if (stretchContrast && maxL - minL > 25 && maxL - minL < 220) {
    const scale = 255 / (maxL - minL);
    for (let i = 0; i < len; i += 1) {
      lum[i] = Math.max(0, Math.min(255, Math.round((lum[i] - minL) * scale)));
    }
  }
  return lum;
}

export function rotateLuminance90CW(lum, width, height) {
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dstX = height - 1 - y;
      const dstY = x;
      out[dstY * height + dstX] = lum[y * width + x];
    }
  }
  return { lum: out, width: height, height: width };
}

export function decodeLuminanceBufferWithZxing(
  lum,
  width,
  height,
  { scanMode = 'all', zxingReader = null, tryInverted = false, tryGlobalHistogram = true } = {}
) {
  const reader = zxingReader || createMultiFormatReader(scanMode);
  const hints = getHintsForMode(scanMode);
  const source = new RGBLuminanceSource(lum, width, height);

  let lastErr = '';
  try {
    const res = reader.decode(new BinaryBitmap(new HybridBinarizer(source)), hints);
    if (res?.getText()) {
      return {
        ok: true,
        text: res.getText(),
        format: normalizeFormatName(res.getBarcodeFormat?.()),
        bounds: null,
        engine: 'zxing_hybrid',
      };
    }
  } catch (err) {
    lastErr = err?.name || err?.message || 'Hybrid decode miss';
  }

  if (tryGlobalHistogram) {
    try {
      const res = reader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(source)), hints);
      if (res?.getText()) {
        return {
          ok: true,
          text: res.getText(),
          format: normalizeFormatName(res.getBarcodeFormat?.()),
          bounds: null,
          engine: 'zxing_global',
        };
      }
    } catch (err) {
      lastErr = err?.name || err?.message || lastErr;
    }
  }

  if (tryInverted) {
    try {
      const invSource = new InvertedLuminanceSource(source);
      const res = reader.decode(new BinaryBitmap(new HybridBinarizer(invSource)), hints);
      if (res?.getText()) {
        return {
          ok: true,
          text: res.getText(),
          format: normalizeFormatName(res.getBarcodeFormat?.()),
          bounds: null,
          engine: 'zxing_inverted',
        };
      }
    } catch (err) {
      lastErr = err?.name || err?.message || lastErr;
    }
  }

  return { ok: false, error: lastErr || 'NotFoundException' };
}

export function decodeImageDataFrame(imageData, { scanMode = 'all', zxingReader = null, includeRotated = true, tryInverted = false } = {}) {
  if (!imageData?.data || !imageData.width || !imageData.height) {
    return { ok: false, error: 'Invalid ImageData frame buffer.' };
  }
  const { width, height, data } = imageData;

  if (scanMode !== 'barcode') {
    const qrHit = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
    if (qrHit?.data) {
      const loc = qrHit.location;
      const bounds = loc
        ? {
            x: Math.min(loc.topLeftCorner.x, loc.bottomLeftCorner.x),
            y: Math.min(loc.topLeftCorner.y, loc.topRightCorner.y),
            width: Math.max(loc.topRightCorner.x, loc.bottomRightCorner.x) - Math.min(loc.topLeftCorner.x, loc.bottomLeftCorner.x),
            height: Math.max(loc.bottomLeftCorner.y, loc.bottomRightCorner.y) - Math.min(loc.topLeftCorner.y, loc.topRightCorner.y),
          }
        : null;
      return { ok: true, text: qrHit.data, format: 'QR_CODE', bounds, engine: 'jsqr' };
    }
  }

  const reader = zxingReader || createMultiFormatReader(scanMode);
  const lum = rgbaToLuminanceBytes(data, width, height, { stretchContrast: false });
  const directRes = decodeLuminanceBufferWithZxing(lum, width, height, { scanMode, zxingReader: reader, tryInverted });
  if (directRes.ok) return directRes;

  if (includeRotated) {
    const rotated = rotateLuminance90CW(lum, width, height);
    const rotRes = decodeLuminanceBufferWithZxing(rotated.lum, rotated.width, rotated.height, {
      scanMode,
      zxingReader: reader,
      tryInverted: false,
      tryGlobalHistogram: true,
    });
    if (rotRes.ok) return { ...rotRes, engine: `${rotRes.engine}_90deg` };
  }

  return { ok: false, error: directRes.error || 'No readable QR code or barcode detected in frame.' };
}

export function extractCenterRoiFromImageData(imageData, cropFracW = 0.72, cropFracH = 0.56) {
  const { width, height, data } = imageData;
  const roiW = Math.max(80, Math.round(width * cropFracW));
  const roiH = Math.max(80, Math.round(height * cropFracH));
  const startX = Math.max(0, Math.floor((width - roiW) / 2));
  const startY = Math.max(0, Math.floor((height - roiH) / 2));
  const out = new Uint8ClampedArray(roiW * roiH * 4);
  for (let y = 0; y < roiH; y += 1) {
    const srcOffset = ((startY + y) * width + startX) * 4;
    const dstOffset = y * roiW * 4;
    out.set(data.subarray(srcOffset, srcOffset + roiW * 4), dstOffset);
  }
  return { data: out, width: roiW, height: roiH };
}

export async function decodeCanvasFrame(
  canvas,
  { scanMode = 'all', reader = null, skipRoiPass = false, includeRotated = true, tryInverted = false } = {}
) {
  if (!canvas || !canvas.width || !canvas.height) {
    return { ok: false, error: 'Empty frame buffer.' };
  }

  // 1. Hardware-accelerated native BarcodeDetector where supported (cached per scanMode)
  const nativeHit = await detectWithNativeBarcodeDetector(canvas, scanMode);
  if (nativeHit?.ok) return nativeHit;

  // 2. Read RGBA buffer once for jsQR + MultiFormatReader (Hybrid + GlobalHistogram) — no brittle internal canvas clones
  let fullImageData = null;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      fullImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed reading canvas ImageData.' };
  }

  const zxingMulti = createMultiFormatReader(scanMode);

  if (fullImageData) {
    const fullRes = decodeImageDataFrame(fullImageData, {
      scanMode,
      zxingReader: zxingMulti,
      includeRotated,
      tryInverted,
    });
    if (fullRes.ok) return fullRes;

    // 3. Center ROI pass with contrast stretching (covers small/dim book ISBN, retail EAN/UPC, and utility bill barcodes)
    if (!skipRoiPass && canvas.width >= 200 && canvas.height >= 140) {
      const roi = extractCenterRoiFromImageData(fullImageData);
      if (scanMode !== 'barcode') {
        const roiQr = jsQR(roi.data, roi.width, roi.height, { inversionAttempts: 'attemptBoth' });
        if (roiQr?.data) {
          return { ok: true, text: roiQr.data, format: 'QR_CODE', bounds: null, engine: 'jsqr_roi' };
        }
      }
      const roiLum = rgbaToLuminanceBytes(roi.data, roi.width, roi.height, { stretchContrast: true });
      const roiHit = decodeLuminanceBufferWithZxing(roiLum, roi.width, roi.height, {
        scanMode,
        zxingReader: zxingMulti,
        tryInverted: true,
        tryGlobalHistogram: true,
      });
      if (roiHit.ok) return { ...roiHit, engine: `${roiHit.engine}_roi` };

      if (includeRotated) {
        const roiRot = rotateLuminance90CW(roiLum, roi.width, roi.height);
        const roiRotHit = decodeLuminanceBufferWithZxing(roiRot.lum, roiRot.width, roiRot.height, {
          scanMode,
          zxingReader: zxingMulti,
          tryInverted: false,
          tryGlobalHistogram: true,
        });
        if (roiRotHit.ok) return { ...roiRotHit, engine: `${roiRotHit.engine}_roi_90deg` };
      }
    }

    return { ok: false, error: fullRes.error || 'No readable QR code or barcode detected in frame.' };
  }

  // Fallback for mocked BrowserMultiFormatReader instances in restricted test environments
  const browserReader = reader || createConfiguredCodeReader(scanMode);
  try {
    const zRes = browserReader.decodeFromCanvas(canvas);
    if (zRes?.getText()) {
      return {
        ok: true,
        text: zRes.getText(),
        format: normalizeFormatName(zRes.getBarcodeFormat?.()),
        bounds: null,
        engine: 'zxing_canvas',
      };
    }
  } catch (err) {
    return { ok: false, error: err?.name || err?.message || 'No readable QR code or barcode detected in frame.' };
  }

  return { ok: false, error: 'No readable QR code or barcode detected in frame.' };
}

export function analyzeFrameQuality(canvas) {
  if (!canvas || !canvas.width || !canvas.height) {
    return { isDark: false, isBlurry: false, avgLuma: 128, edgeScore: 20 };
  }
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { isDark: false, isBlurry: false, avgLuma: 128, edgeScore: 20 };
    const sampleW = Math.min(160, canvas.width);
    const sampleH = Math.min(90, canvas.height);
    const startX = Math.max(0, Math.floor((canvas.width - sampleW) / 2));
    const startY = Math.max(0, Math.floor((canvas.height - sampleH) / 2));
    const data = ctx.getImageData(startX, startY, sampleW, sampleH).data;
    let sumLuma = 0;
    let edgeSum = 0;
    let count = 0;
    let prevLuma = 0;
    for (let i = 0; i < data.length; i += 16) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sumLuma += luma;
      if (count > 0) edgeSum += Math.abs(luma - prevLuma);
      prevLuma = luma;
      count += 1;
    }
    const avgLuma = count ? sumLuma / count : 128;
    const edgeScore = count > 1 ? edgeSum / (count - 1) : 20;
    return {
      isDark: avgLuma < 40,
      isBlurry: avgLuma >= 40 && edgeScore < 4.0,
      avgLuma: Math.round(avgLuma),
      edgeScore: Number(edgeScore.toFixed(1)),
    };
  } catch {
    return { isDark: false, isBlurry: false, avgLuma: 128, edgeScore: 20 };
  }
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
      const res = await decodeCanvasFrame(canvas, { scanMode, skipRoiPass: opts.centerCrop, includeRotated: opts.rotateDeg === 0, tryInverted: true });
      if (res.ok) return res;
    }

    return { ok: false, error: 'No readable QR code or barcode found in image. Ensure good lighting, sharp focus, and clear framing.' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to decode uploaded image.' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
