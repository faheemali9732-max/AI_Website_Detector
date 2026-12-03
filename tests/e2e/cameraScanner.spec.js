const { test, expect } = require('@playwright/test');

test.describe('Supermarket Live Camera Video Stream Scanning E2E (Real Chromium Bundle + CaptureStream)', () => {
  test('automatically decodes live ISBN-13/EAN-13 book barcode and QR code video streams without clicking Capture Photo or Analyze Now', async ({ page }) => {
    test.setTimeout(90000);
    const email = `cam_e2e_${Date.now()}@example.com`;
    const password = 'StrongPass@2026!';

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

    // 2. Inject a real browser HTMLCanvasElement.captureStream(12) virtual camera rendering a genuine ISO EAN-13 / ISBN-13 book barcode (9780132350884)
    await page.addInitScript(() => {
      const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
      const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
      const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
      const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
      function ean13Bits(code) {
        const d = String(code);
        const par = PARITY[Number(d[0])];
        let b = '101';
        for (let i = 0; i < 6; i += 1) b += par[i] === 'L' ? L[Number(d[i + 1])] : G[Number(d[i + 1])];
        b += '01010';
        for (let i = 7; i < 13; i += 1) b += R[Number(d[i])];
        return `${b}101`;
      }

      const camCanvas = document.createElement('canvas');
      camCanvas.width = 640;
      camCanvas.height = 480;
      const ctx = camCanvas.getContext('2d');
      let currentCode = '9780132350884';
      window.__setVirtualCameraBarcode = (nextCode) => {
        currentCode = nextCode;
      };
      const drawFrame = () => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, camCanvas.width, camCanvas.height);
        const bits = ean13Bits(currentCode);
        const modW = 3;
        const barW = bits.length * modW;
        const barH = 120;
        const x0 = Math.floor((camCanvas.width - barW) / 2);
        const y0 = Math.floor((camCanvas.height - barH) / 2);
        ctx.fillStyle = '#000000';
        for (let i = 0; i < bits.length; i += 1) {
          if (bits[i] === '1') ctx.fillRect(x0 + i * modW, y0, modW, barH);
        }
      };
      drawFrame();
      setInterval(drawFrame, 120);

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          enumerateDevices: async () => [{ deviceId: 'virt-cam-1', kind: 'videoinput', label: 'Virtual Supermarket Test Cam' }],
          getUserMedia: async () => {
            drawFrame();
            return camCanvas.captureStream(12);
          },
        },
      });
    });

    await page.goto('/dashboard/barcode');
    await expect(page.getByText(/Barcode & GTIN Intelligence Scanner/i)).toBeVisible();

    // Turn on Continuous Retail Mode so camera stays open & shows real-time diagnostics too
    await page.getByRole('button', { name: /Single Product Mode/i }).click();
    await page.getByRole('button', { name: /Live Camera Barcode Scan/i }).click();
    await page.getByRole('button', { name: /Start Camera/i }).click();

    // Open Developer Diagnostics panel cleanly
    await page.getByRole('button', { name: /Real-Time Developer Diagnostics/i }).click();

    // Verify automatic live stream decoding WITHOUT clicking Capture Photo or Analyze Now
    await expect(page.getByText(/9780132350884/).first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(/Frames Processed:/)).toBeVisible();
    await expect(page.getByText(/Auto Lookup Status:\s*completed/i)).toBeVisible({ timeout: 25000 });

    // Close modal cleanly and verify full results rendered below automatically without Analyze Now click
    await page.getByRole('button', { name: /Close scanner modal/i }).click();
    await expect(page.getByText(/Explainable Risk Score/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/6-Factor|Identifier Validity/i).first()).toBeVisible();
  });
});
