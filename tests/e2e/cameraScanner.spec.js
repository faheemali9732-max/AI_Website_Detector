const { test, expect } = require('@playwright/test');
const { QRCodeWriter, BarcodeFormat } = require('../../frontend/node_modules/@zxing/library');

test.describe('Live Camera QR Code Stream Scanning E2E (Real Chromium Bundle + CaptureStream)', () => {
  test('automatically decodes a live QR code video stream without clicking Capture Photo or Analyze Now', async ({ page }) => {
    test.setTimeout(90000);
    const email = `cam_e2e_${Date.now()}@example.com`;
    const password = 'StrongPass@2026!';

    const qrPayload = 'https://example.com/verify';
    const writer = new QRCodeWriter();
    const matrix = writer.encode(qrPayload, BarcodeFormat.QR_CODE, 220, 220, new Map());
    const qrSize = matrix.getWidth();
    const qrBits = [];
    for (let y = 0; y < matrix.getHeight(); y += 1) {
      const row = [];
      for (let x = 0; x < qrSize; x += 1) {
        row.push(matrix.get(x, y) ? 1 : 0);
      }
      qrBits.push(row);
    }

    // 1. Pre-register + verify OTP + login
    await page.goto('/register');
    await page.fill('#reg-first', 'Amina');
    await page.fill('#reg-last', 'Khan');
    await page.fill('#reg-identifier', email);
    await page.fill('#reg-password', password);
    await page.fill('#reg-confirm', password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(page.locator('#otp-code')).toBeVisible({ timeout: 25000 });
    const devOtpCode = await page.getByTestId('dev-otp-code').textContent();
    await page.fill('#otp-code', String(devOtpCode || '').trim());
    await page.getByRole('button', { name: /Verify & Activate Account/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 20000 });
    await expect(page.locator('#login-username')).toBeVisible();
    await page.fill('#login-username', email);
    await page.fill('#login-password', password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });

    // 2. Inject real HTMLCanvasElement.captureStream(12) virtual camera rendering a genuine QR code matrix
    await page.addInitScript(({ bits, size }) => {
      const camCanvas = document.createElement('canvas');
      camCanvas.width = 640;
      camCanvas.height = 480;
      const ctx = camCanvas.getContext('2d');

      const drawFrame = () => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, camCanvas.width, camCanvas.height);
        const modPx = 1;
        const drawW = size * modPx;
        const x0 = Math.floor((camCanvas.width - drawW) / 2);
        const y0 = Math.floor((camCanvas.height - drawW) / 2);
        ctx.fillStyle = '#000000';
        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            if (bits[y][x]) ctx.fillRect(x0 + x * modPx, y0 + y * modPx, modPx, modPx);
          }
        }
      };
      drawFrame();
      setInterval(drawFrame, 120);

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          enumerateDevices: async () => [{ deviceId: 'virt-cam-qr', kind: 'videoinput', label: 'Virtual QR Test Cam' }],
          getUserMedia: async () => {
            drawFrame();
            return camCanvas.captureStream(12);
          },
        },
      });
    }, { bits: qrBits, size: qrSize });

    await page.goto('/dashboard/qr');
    await expect(page.getByText(/QR Code Security Scanner/i)).toBeVisible();

    await page.getByRole('button', { name: /Live Camera QR Scan/i }).click();
    await page.getByRole('button', { name: /Start Camera/i }).click();

    // Verify automatic live stream decoding & backend QR analysis WITHOUT clicking Capture Photo or Analyze Now
    await expect(page.getByText(/Explainable Risk Score/i)).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/QR Verification Details/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/https:\/\/example\.com\/verify/).first()).toBeVisible({ timeout: 15000 });
  });
});
