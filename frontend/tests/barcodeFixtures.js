import { BarcodeFormat, DataMatrixWriter, QRCodeWriter } from '@zxing/library';

const L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const EAN13_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

const CODE128_PATTERNS = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100',
  '10001001100', '10011001000', '10011000100', '10001100100', '11001001000',
  '11001000100', '11000100100', '10110011100', '10011011100', '10011001110',
  '10111001100', '10011101100', '10011100110', '11001110010', '11001011100',
  '11001001110', '11011100100', '11001110100', '11101101110', '11101001100',
  '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000',
  '10001000110', '10110001000', '10001101000', '10001100010', '11010001000',
  '11000101000', '11000100010', '10110111000', '10110001110', '10001101110',
  '10111011000', '10111000110', '10001110110', '11101110110', '11010001110',
  '11000101110', '11011101000', '11011100010', '11011101110', '11101011000',
  '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100',
  '10010110000', '10010000110', '10000101100', '10000100110', '10110010000',
  '10110000100', '10011010000', '10011000010', '10000110100', '10000110010',
  '11000010010', '11001010000', '11110111010', '11000010100', '10001111010',
  '10100111100', '10010111100', '10010011110', '10111100100', '10011110100',
  '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110',
  '10111101000', '10111100010', '11110101000', '11110100010', '10111011110',
  '10111101110', '11101011110', '11110101110', '11010000100', '11010010000',
  '11010011100', '1100011101011',
];

export function encodeEan13Bits(code13) {
  const digits = String(code13).replace(/\D/g, '');
  if (digits.length !== 13) throw new Error('EAN-13 requires 13 digits');
  const first = Number(digits[0]);
  const parity = EAN13_PARITY[first];
  let bits = '101';
  for (let i = 0; i < 6; i += 1) {
    const d = Number(digits[i + 1]);
    bits += parity[i] === 'L' ? L_CODES[d] : G_CODES[d];
  }
  bits += '01010';
  for (let i = 7; i < 13; i += 1) {
    bits += R_CODES[Number(digits[i])];
  }
  bits += '101';
  return bits;
}

export function encodeEan8Bits(code8) {
  const digits = String(code8).replace(/\D/g, '');
  if (digits.length !== 8) throw new Error('EAN-8 requires 8 digits');
  let bits = '101';
  for (let i = 0; i < 4; i += 1) bits += L_CODES[Number(digits[i])];
  bits += '01010';
  for (let i = 4; i < 8; i += 1) bits += R_CODES[Number(digits[i])];
  bits += '101';
  return bits;
}

export function encodeCode128BBits(text) {
  const startB = 104;
  let checksum = startB;
  const codes = [startB];
  for (let i = 0; i < text.length; i += 1) {
    const val = text.charCodeAt(i) - 32;
    if (val < 0 || val > 95) throw new Error(`Unsupported Code 128B char: ${text[i]}`);
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // STOP
  return codes.map((c) => CODE128_PATTERNS[c]).join('');
}

export function render1DBarcodeToImageData(
  bits,
  {
    frameWidth = 640,
    frameHeight = 480,
    modulePx = 3,
    barHeight = 90,
    offsetX = null,
    offsetY = null,
    fg = 0,
    bg = 255,
  } = {}
) {
  const data = new Uint8ClampedArray(frameWidth * frameHeight * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg;
    data[i + 1] = bg;
    data[i + 2] = bg;
    data[i + 3] = 255;
  }

  const barcodeW = bits.length * modulePx;
  const startX = offsetX !== null ? offsetX : Math.floor((frameWidth - barcodeW) / 2);
  const startY = offsetY !== null ? offsetY : Math.floor((frameHeight - barHeight) / 2);

  for (let i = 0; i < bits.length; i += 1) {
    if (bits[i] !== '1') continue;
    for (let dx = 0; dx < modulePx; dx += 1) {
      const px = startX + i * modulePx + dx;
      if (px < 0 || px >= frameWidth) continue;
      for (let dy = 0; dy < barHeight; dy += 1) {
        const py = startY + dy;
        if (py < 0 || py >= frameHeight) continue;
        const p = (py * frameWidth + px) * 4;
        data[p] = fg;
        data[p + 1] = fg;
        data[p + 2] = fg;
      }
    }
  }
  return { data, width: frameWidth, height: frameHeight };
}

export function renderQrToImageData(
  text,
  {
    frameWidth = 480,
    frameHeight = 480,
    qrSize = 220,
    offsetX = null,
    offsetY = null,
    fg = 0,
    bg = 255,
  } = {}
) {
  const writer = new QRCodeWriter();
  const matrix = writer.encode(text, BarcodeFormat.QR_CODE, qrSize, qrSize, new Map());
  const mw = matrix.getWidth();
  const mh = matrix.getHeight();
  const data = new Uint8ClampedArray(frameWidth * frameHeight * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg;
    data[i + 1] = bg;
    data[i + 2] = bg;
    data[i + 3] = 255;
  }
  const startX = offsetX !== null ? offsetX : Math.floor((frameWidth - mw) / 2);
  const startY = offsetY !== null ? offsetY : Math.floor((frameHeight - mh) / 2);

  for (let y = 0; y < mh; y += 1) {
    for (let x = 0; x < mw; x += 1) {
      if (!matrix.get(x, y)) continue;
      const px = startX + x;
      const py = startY + y;
      if (px < 0 || px >= frameWidth || py < 0 || py >= frameHeight) continue;
      const p = (py * frameWidth + px) * 4;
      data[p] = fg;
      data[p + 1] = fg;
      data[p + 2] = fg;
    }
  }
  return { data, width: frameWidth, height: frameHeight };
}

export function renderDataMatrixToImageData(
  text,
  { frameWidth = 480, frameHeight = 480, modulePx = 8, fg = 0, bg = 255 } = {}
) {
  const writer = new DataMatrixWriter();
  const matrix = writer.encode(text, BarcodeFormat.DATA_MATRIX, 0, 0);
  const mw = matrix.getWidth();
  const mh = matrix.getHeight();
  const scaledW = mw * modulePx;
  const scaledH = mh * modulePx;
  const data = new Uint8ClampedArray(frameWidth * frameHeight * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg;
    data[i + 1] = bg;
    data[i + 2] = bg;
    data[i + 3] = 255;
  }
  const startX = Math.floor((frameWidth - scaledW) / 2);
  const startY = Math.floor((frameHeight - scaledH) / 2);

  for (let my = 0; my < mh; my += 1) {
    for (let mx = 0; mx < mw; mx += 1) {
      if (!matrix.get(mx, my)) continue;
      for (let dy = 0; dy < modulePx; dy += 1) {
        const py = startY + my * modulePx + dy;
        if (py < 0 || py >= frameHeight) continue;
        for (let dx = 0; dx < modulePx; dx += 1) {
          const px = startX + mx * modulePx + dx;
          if (px < 0 || px >= frameWidth) continue;
          const p = (py * frameWidth + px) * 4;
          data[p] = fg;
          data[p + 1] = fg;
          data[p + 2] = fg;
        }
      }
    }
  }
  return { data, width: frameWidth, height: frameHeight };
}

export function rotateImageData90(imageData) {
  const { width, height, data } = imageData;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dstX = height - 1 - y;
      const dstY = x;
      const srcIdx = (y * width + x) * 4;
      const dstIdx = (dstY * height + dstX) * 4;
      out[dstIdx] = data[srcIdx];
      out[dstIdx + 1] = data[srcIdx + 1];
      out[dstIdx + 2] = data[srcIdx + 2];
      out[dstIdx + 3] = data[srcIdx + 3];
    }
  }
  return { data: out, width: height, height: width };
}
