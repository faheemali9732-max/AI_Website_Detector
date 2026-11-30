const { test, expect } = require('@playwright/test');

test.describe('AI Website Detector — End-to-End User Journey', () => {
  test('Registration -> OTP -> Login -> Dashboard -> Scan -> History -> Logout', async ({ page, request }) => {
    const email = `e2e_${Date.now()}@example.com`;

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'AI Website Detector' })).toBeVisible();
    await expect(page.getByText('Detect. Verify. Protect.')).toBeVisible();

    await page.getByRole('link', { name: /Register/i }).first().click();
    await expect(page).toHaveURL(/\/register/);

    await page.fill('#reg-first', 'Zara');
    await page.fill('#reg-last', 'Malik');
    await page.fill('#reg-identifier', email);
    await page.fill('#reg-password', 'StrongPass@2026!');
    await page.fill('#reg-confirm', 'StrongPass@2026!');

    // Solve accessible math prompt from page text
    const promptText = await page.getByText(/Accessible audio\/text alternative/i).textContent();
    const match = promptText.match(/What is (\d+) \+ (\d+)\?/);
    const ans = String(Number(match[1]) + Number(match[2]));
    await page.fill('input[placeholder*="math answer"]', ans);
    await page.check('input[type="checkbox"]');
    await page.getByRole('button', { name: 'Register' }).click();

    // OTP verification step
    await expect(page.getByText('Verify Your Account (OTP)')).toBeVisible();
    const devOtpText = await page.locator('text=/\\d{6}/').last().textContent();
    await page.fill('#otp-code', devOtpText.trim());
    await page.getByRole('button', { name: /Verify & Activate Account/i }).click();

    // Redirected to login
    await expect(page).toHaveURL(/\/login/);
    await page.fill('#login-username', email);
    await page.fill('#login-password', 'StrongPass@2026!');
    await page.getByRole('button', { name: 'Login' }).click();

    // Dashboard
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Personal Security Overview')).toBeVisible();

    // Navigate to Website Detector and scan
    await page.goto('/dashboard/website');
    await page.fill('input[placeholder*="https://example.com"]', 'http://paypa1-verify.tk/login');
    await page.getByRole('button', { name: /Analyze Now/i }).click();
    await expect(page.getByText(/Explainable Risk Score/i)).toBeVisible({ timeout: 20000 });

    // History check
    await page.goto('/dashboard/history');
    await expect(page.getByText(/paypa1-verify\.tk/i)).toBeVisible();

    // Logout
    await page.getByRole('button', { name: /Logout/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
