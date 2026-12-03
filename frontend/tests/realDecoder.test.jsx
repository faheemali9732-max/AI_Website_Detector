import { describe, it, expect } from 'vitest';
import {
  decodeCanvasFrame,
  decodeImageDataFrame,
  decodeLuminanceBufferWithZxing,
  extractCenterRoiFromImageData,
  rgbaToLuminanceBytes,
} from '../src/utils/codeDecoder';
import {
  encodeCode128BBits,
  encodeEan13Bits,
  encodeEan8Bits,
  render1DBarcodeToImageData,
  renderDataMatrixToImageData,
  renderQrToImageData,
  rotateImageData90,
} from './barcodeFixtures';

function createMockCanvasFromImageData(imageData) {
  return {
    width: imageData.width,
    height: imageData.height,
    getContext: () => ({
      getImageData: () => imageData,
    }),
  };
}

describe('Real Machine-Readable QR & Barcode Decoding Verification (Zero Decoder Mocks)', () => {
  it('decodes real generated QR Code cleanly in full frame and low-resolution 240x240 frame', async () => {
    const payload = 'https://verify.sony.com/01/036000291452';

    const fullFrame = renderQrToImageData(payload, { frameWidth: 640, frameHeight: 480, qrSize: 220, offsetX: 380, offsetY: 20 });
    const fullRes = decodeImageDataFrame(fullFrame, { scanMode: 'all', includeRotated: false });
    expect(fullRes.ok).toBe(true);
    expect(fullRes.text).toBe(payload);
    expect(fullRes.format).toBe('QR_CODE');

    const lowResCanvas = createMockCanvasFromImageData(
      renderQrToImageData(payload, { frameWidth: 240, frameHeight: 240, qrSize: 160 })
    );
    const lowResOut = await decodeCanvasFrame(lowResCanvas, { scanMode: 'all' });
    expect(lowResOut.ok).toBe(true);
    expect(lowResOut.text).toBe(payload);
  });

  it('decodes real EAN-13 retail barcode and real 978 ISBN-13 book barcode', async () => {
    const retailEan = '4006381333931';
    const eanFrame = render1DBarcodeToImageData(encodeEan13Bits(retailEan), {
      frameWidth: 640,
      frameHeight: 480,
      modulePx: 3,
      barHeight: 110,
    });
    const eanRes = await decodeCanvasFrame(createMockCanvasFromImageData(eanFrame), { scanMode: 'all' });
    expect(eanRes.ok).toBe(true);
    expect(eanRes.text).toBe(retailEan);
    expect(eanRes.format).toBe('EAN_13');

    const isbn13 = '9780132350884';
    const isbnFrame = render1DBarcodeToImageData(encodeEan13Bits(isbn13), {
      frameWidth: 640,
      frameHeight: 480,
      modulePx: 3,
      barHeight: 110,
    });
    const isbnRes = await decodeCanvasFrame(createMockCanvasFromImageData(isbnFrame), { scanMode: 'barcode' });
    expect(isbnRes.ok).toBe(true);
    expect(isbnRes.text).toBe(isbn13);
    expect(isbnRes.format).toBe('EAN_13');
  });

  it('decodes real EAN-8 slip barcode and Code 128 utility/serial barcode cleanly', async () => {
    const ean8 = '12345670';
    const ean8Canvas = createMockCanvasFromImageData(
      render1DBarcodeToImageData(encodeEan8Bits(ean8), { frameWidth: 480, frameHeight: 320, modulePx: 3, barHeight: 80 })
    );
    const ean8Res = await decodeCanvasFrame(ean8Canvas, { scanMode: 'all' });
    expect(ean8Res.ok).toBe(true);
    expect(ean8Res.text).toBe(ean8);
    expect(ean8Res.format).toBe('EAN_8');

    const code128Val = 'GEPCO-12142310';
    const c128Canvas = createMockCanvasFromImageData(
      render1DBarcodeToImageData(encodeCode128BBits(code128Val), { frameWidth: 800, frameHeight: 320, modulePx: 3, barHeight: 90 })
    );
    const c128Res = await decodeCanvasFrame(c128Canvas, { scanMode: 'all' });
    expect(c128Res.ok).toBe(true);
    expect(c128Res.text).toBe(code128Val);
    expect(c128Res.format).toBe('CODE_128');
  });

  it('decodes 90-degree rotated vertical book/bill barcodes and low-contrast center ROI frames', async () => {
    const isbn13 = '9780132350884';
    const verticalIsbn = rotateImageData90(
      render1DBarcodeToImageData(encodeEan13Bits(isbn13), { frameWidth: 480, frameHeight: 640, modulePx: 3, barHeight: 100 })
    );
    const rotatedRes = await decodeCanvasFrame(createMockCanvasFromImageData(verticalIsbn), {
      scanMode: 'all',
      includeRotated: true,
    });
    expect(rotatedRes.ok).toBe(true);
    expect(rotatedRes.text).toBe(isbn13);
    expect(rotatedRes.engine).toContain('90deg');

    // Low contrast frame (fg=115, bg=165) recovered cleanly by center ROI contrast stretching
    const lowContrastFrame = render1DBarcodeToImageData(encodeEan13Bits('4006381333931'), {
      frameWidth: 640,
      frameHeight: 480,
      modulePx: 3,
      barHeight: 100,
      fg: 115,
      bg: 165,
    });
    const roi = extractCenterRoiFromImageData(lowContrastFrame);
    const stretched = rgbaToLuminanceBytes(roi.data, roi.width, roi.height, { stretchContrast: true });
    const stretchedRes = decodeLuminanceBufferWithZxing(stretched, roi.width, roi.height, { scanMode: 'barcode' });
    expect(stretchedRes.ok).toBe(true);
    expect(stretchedRes.text).toBe('4006381333931');
  });

  it('decodes real GS1 Data Matrix barcode payload accurately using zero decoder mocks', async () => {
    const gs1Text = '01080026600231311727093010892200XV';
    const dmCanvas = createMockCanvasFromImageData(
      renderDataMatrixToImageData(gs1Text, { frameWidth: 480, frameHeight: 480, modulePx: 8 })
    );
    const dmRes = await decodeCanvasFrame(dmCanvas, { scanMode: 'barcode' });
    expect(dmRes.ok).toBe(true);
    expect(dmRes.format).toBe('DATA_MATRIX');
    expect(dmRes.text).toBe(gs1Text);
  });
});
