const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');

function waitForUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve(res.status);
      } catch {
        // retry
      }
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for ${url}`));
      }
      setTimeout(attempt, 600);
    };
    attempt();
  });
}

(async () => {
  const aiProc = spawn('py', ['ai_engine/app.py'], { cwd: root, stdio: 'pipe' });
  const backendProc = spawn('node', ['backend/src/server.js'], { cwd: root, stdio: 'pipe' });
  const frontendProc = spawn('cmd', ['/c', 'npm --prefix frontend run preview -- --host 127.0.0.1 --port 5173'], { cwd: root, stdio: 'pipe' });

  const cleanup = () => {
    [aiProc, backendProc, frontendProc].forEach((p) => {
      try {
        if (process.platform === 'win32' && p.pid) {
          require('child_process').execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' });
        } else {
          p.kill();
        }
      } catch {
        // ignore
      }
    });
  };

  try {
    await waitForUrl('http://127.0.0.1:8000/health', 25000);
    await waitForUrl('http://127.0.0.1:5000/api/v1/ready', 35000);
    await waitForUrl('http://127.0.0.1:5173', 20000);
    console.log('All 3 services are LIVE and healthy.');

    const health = await (await fetch('http://127.0.0.1:5000/api/v1/health')).json();
    console.log('Backend /health:', JSON.stringify(health.data));

    const cap = await (await fetch('http://127.0.0.1:5000/api/v1/auth/captcha')).json();
    const match = cap.data.accessiblePrompt.match(/What is (\d+) \+ (\d+)\?/);
    const ans = String(Number(match[1]) + Number(match[2]));

    const email = `smoke_${Date.now()}@example.com`;
    const regRes = await (
      await fetch('http://127.0.0.1:5000/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Live',
          lastName: 'Smoke',
          authMethod: 'email',
          identifier: email,
          password: 'StrongPass@2026!',
          confirmPassword: 'StrongPass@2026!',
          captchaId: cap.data.challengeId,
          captchaAnswer: ans,
          acceptTerms: true,
        }),
      })
    ).json();

    if (!regRes.success) throw new Error(`Register failed: ${JSON.stringify(regRes)}`);

    const verifyRes = await (
      await fetch('http://127.0.0.1:5000/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email, authMethod: 'email', otp: regRes.data.devOtpPreview }),
      })
    ).json();
    if (!verifyRes.success) throw new Error(`Verify OTP failed: ${JSON.stringify(verifyRes)}`);

    const loginResp = await fetch('http://127.0.0.1:5000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: email, password: 'StrongPass@2026!' }),
    });
    const setCookies = loginResp.headers.getSetCookie ? loginResp.headers.getSetCookie() : [];
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    const loginJson = await loginResp.json();
    if (!loginJson.success) throw new Error(`Login failed: ${JSON.stringify(loginJson)}`);

    const scanJson = await (
      await fetch('http://127.0.0.1:5000/api/v1/scans/website', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': loginJson.data.csrfToken,
        },
        body: JSON.stringify({ url: 'http://paypa1-verify-account.tk/login' }),
      })
    ).json();

    if (!scanJson.success) throw new Error(`Scan failed: ${JSON.stringify(scanJson)}`);
    console.log(
      'Live Website + Python AI Scan Result:',
      JSON.stringify({
        riskScore: scanJson.data.scan.riskScore,
        riskCategory: scanJson.data.scan.riskCategory,
        modelVersion: scanJson.data.result.modelVersion,
        dataSources: scanJson.data.result.dataSources,
      })
    );
  } finally {
    cleanup();
  }
})();
