const { test, expect } = require('@playwright/test');

test.describe('AI Website Detector — End-to-End User Journey', () => {
  test('Registration -> OTP -> Login -> Dashboard -> Scan -> History -> Logout', async ({ page }) => {
    test.setTimeout(90000);
    const manualOtpEmail = process.env.E2E_TEST_EMAIL ? process.env.E2E_TEST_EMAIL.trim() : '';
    const email = manualOtpEmail || `e2e_${Date.now()}@example.com`;
    const password = process.env.E2E_TEST_PASSWORD || 'StrongPass@2026!';

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'AI Website Detector' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Detect. Verify. Protect.', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Login', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Register', exact: true }).first()).toBeVisible();

    await page.getByRole('link', { name: /Register/i }).first().click();
    await expect(page).toHaveURL(/\/register/);

    await page.fill('#reg-first', 'Zara');
    await page.fill('#reg-last', 'Malik');
    await page.fill('#reg-identifier', email);
    await page.fill('#reg-password', password);
    await page.fill('#reg-confirm', password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(page.locator('#otp-code')).toBeVisible({ timeout: 30000 });

    if (manualOtpEmail) {
      // Allow manual Gmail OTP entry in headed/inspector runs; support both manual submit or resuming with filled OTP
      await page.pause();
      if (!/\/login/.test(page.url())) {
        await expect(page.locator('#otp-code')).toHaveValue(/^\d{6}$/, { timeout: 60000 });
        await page.getByRole('button', { name: /Verify & Activate Account/i }).click();
      }
    } else {
      const devOtpCode = await page.getByTestId('dev-otp-code').textContent();
      await page.fill('#otp-code', String(devOtpCode || '').trim());
      await page.getByRole('button', { name: /Verify & Activate Account/i }).click();
    }

    // Automatic redirection to login page after OTP verification
    await expect(page).toHaveURL(/\/login/, { timeout: 20000 });

    // Explicitly fill registered email & password (independent of Chrome Password Manager)
    await expect(page.locator('#login-username')).toBeVisible();
    await page.fill('#login-username', email);
    await page.fill('#login-password', password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();

    // Dashboard + page refresh session persistence
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    await expect(page.getByText('Personal Security Overview')).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    await expect(page.getByText('Personal Security Overview')).toBeVisible();

    // Navigate to Website Detector and scan
    await page.goto('/dashboard/website');
    await page.fill('input[placeholder*="https://example.com"]', 'http://paypa1-verify.tk/login');
    await page.getByRole('button', { name: /Analyze Now/i }).click();
    await expect(page.getByText(/Explainable Risk Score/i)).toBeVisible({ timeout: 35000 });

    // History check
    await page.goto('/dashboard/history');
    await expect(page.getByText(/paypa1-verify\.tk/i).first()).toBeVisible({ timeout: 15000 });

    // Logout -> login & public landing page restores Login/Register buttons
    await page.getByRole('button', { name: /Logout/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Login', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Register', exact: true }).first()).toBeVisible();
  });

  test('Exposes Chrome Password Manager attributes and Show/Hide password toggles', async ({ page }) => {
    await page.goto('/register');
    await expect(page.locator('#reg-first')).toHaveAttribute('autocomplete', 'given-name');
    await expect(page.locator('#reg-last')).toHaveAttribute('autocomplete', 'family-name');
    await expect(page.locator('#reg-identifier')).toHaveAttribute('name', 'username');
    await expect(page.locator('#reg-identifier')).toHaveAttribute('autocomplete', 'username');
    await expect(page.locator('#reg-password')).toHaveAttribute('autocomplete', 'new-password');
    await expect(page.locator('#reg-confirm')).toHaveAttribute('autocomplete', 'new-password');

    await page.getByRole('button', { name: 'Show password', exact: true }).click();
    await expect(page.locator('#reg-password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password', exact: true }).click();
    await expect(page.locator('#reg-password')).toHaveAttribute('type', 'password');

    await page.goto('/login');
    await expect(page.locator('#login-username')).toHaveAttribute('name', 'username');
    await expect(page.locator('#login-username')).toHaveAttribute('autocomplete', 'username');
    await expect(page.locator('#login-password')).toHaveAttribute('name', 'password');
    await expect(page.locator('#login-password')).toHaveAttribute('autocomplete', 'current-password');

    await page.getByRole('button', { name: 'Show password', exact: true }).click();
    await expect(page.locator('#login-password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password', exact: true }).click();
    await expect(page.locator('#login-password')).toHaveAttribute('type', 'password');
  });
});
