const SUSPICIOUS_TLDS = new Set(['tk', 'ml', 'ga', 'cf', 'gq', 'xyz', 'top', 'club', 'click', 'loan', 'zip']);
const BRAND_HINTS = ['paypal', 'google', 'microsoft', 'apple', 'amazon', 'jazzcash', 'easypaisa', 'hbl', 'meezan'];

function analyzeUrlLocally(rawUrl) {
  const notes = [];
  let score = 0;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { supported: false, score: null, level: 'neutral', summary: 'Non-web tab (internal browser page).', notes: [] };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { supported: false, score: null, level: 'neutral', summary: `Unsupported protocol (${parsed.protocol})`, notes: [] };
  }

  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:') {
    score += 24;
    notes.push('Unencrypted HTTP connection (no TLS).');
  } else {
    notes.push('HTTPS transport active.');
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    score += 25;
    notes.push('Raw IPv4 host instead of a registered domain.');
  }
  if (/xn--/i.test(host)) {
    score += 25;
    notes.push('Punycode IDN hostname detected (inspect spelling carefully).');
  }
  const tld = host.split('.').pop();
  if (SUSPICIOUS_TLDS.has(tld)) {
    score += 20;
    notes.push(`High-abuse top-level domain (.${tld}).`);
  }

  const normalizedBrandHost = host.replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's');
  const matchedBrand = BRAND_HINTS.find(
    (b) => normalizedBrandHost.includes(b) && !host.endsWith(`${b}.com`) && !host.endsWith(`${b}.com.pk`)
  );
  if (matchedBrand) {
    score += 30;
    notes.push(`Hostname references brand "${matchedBrand}" outside common primary domain.`);
  }
  if (/\/(login|signin|verify|account|password|otp)\b/i.test(parsed.pathname)) {
    score += 12;
    notes.push('Path requests login or credential verification.');
  }

  const clamped = Math.min(100, score);
  const level = clamped >= 50 ? 'high' : clamped >= 20 ? 'warn' : 'low';
  const summary =
    clamped >= 50
      ? `Elevated local risk (${clamped}/100) — exercise caution`
      : clamped >= 20
        ? `Moderate caution signals (${clamped}/100)`
        : 'Low local structural risk signals (run deep scan for full check)';

  return { supported: true, score: clamped, level, summary, notes };
}

function validateSecureEndpointUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:') return { valid: true, normalized: parsed.toString().replace(/\/+$/, '') };
    if (parsed.protocol === 'http:' && isLocal) return { valid: true, normalized: parsed.toString().replace(/\/+$/, '') };
    return { valid: false, reason: 'Only HTTPS or localhost/127.0.0.1 HTTP URLs are permitted.' };
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }
}

async function initPopup() {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;
  const tabUrlEl = document.getElementById('tab-url');
  const verdictEl = document.getElementById('local-verdict');
  const notesEl = document.getElementById('local-notes');
  const consentEl = document.getElementById('consent-checkbox');
  const scanBtn = document.getElementById('scan-btn');
  const openDashBtn = document.getElementById('open-dashboard-btn');
  const openReportBtn = document.getElementById('open-report-btn');
  const statusEl = document.getElementById('backend-status');
  const apiInput = document.getElementById('api-base-input');
  const appInput = document.getElementById('app-base-input');
  const saveSettingsBtn = document.getElementById('save-settings-btn');
  const settingsMsg = document.getElementById('settings-msg');

  const cfg = await chrome.storage.local.get(['apiBaseUrl', 'appBaseUrl', 'remoteScanConsent']);
  let apiBaseUrl = cfg.apiBaseUrl || 'http://localhost:5000/api/v1';
  let appBaseUrl = cfg.appBaseUrl || 'http://localhost:5173';
  if (apiInput) apiInput.value = apiBaseUrl;
  if (appInput) appInput.value = appBaseUrl;
  consentEl.checked = Boolean(cfg.remoteScanConsent);

  consentEl.addEventListener('change', () => {
    chrome.storage.local.set({ remoteScanConsent: consentEl.checked });
  });

  if (saveSettingsBtn) {
    saveSettingsBtn.addEventListener('click', () => {
      const apiCheck = validateSecureEndpointUrl(apiInput?.value);
      const appCheck = validateSecureEndpointUrl(appInput?.value);
      if (!apiCheck.valid || !appCheck.valid) {
        if (settingsMsg) settingsMsg.textContent = apiCheck.reason || appCheck.reason;
        return;
      }
      apiBaseUrl = apiCheck.normalized;
      appBaseUrl = appCheck.normalized;
      chrome.storage.local.set({ apiBaseUrl, appBaseUrl });
      if (settingsMsg) settingsMsg.textContent = 'Secure endpoints saved.';
    });
  }

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeUrl = tabs?.[0]?.url || '';
  tabUrlEl.textContent = activeUrl || 'No active URL available.';

  const localRes = analyzeUrlLocally(activeUrl);
  verdictEl.className = `verdict ${localRes.level}`;
  verdictEl.textContent = localRes.summary;
  notesEl.innerHTML = '';
  localRes.notes.forEach((n) => {
    const li = document.createElement('li');
    li.textContent = n;
    notesEl.appendChild(li);
  });

  openDashBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: `${appBaseUrl}/dashboard/website` });
  });

  let latestReportUrl = '';
  if (openReportBtn) {
    openReportBtn.addEventListener('click', () => {
      if (latestReportUrl) chrome.tabs.create({ url: latestReportUrl });
    });
  }

  scanBtn.addEventListener('click', async () => {
    if (!localRes.supported) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = 'Only public http:// or https:// URLs can be scanned.';
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = 'Offline mode: local structural heuristic results remain available above; reconnect for deep cloud scans.';
      return;
    }
    if (!consentEl.checked) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = 'Please tick the consent box above before sending URLs to the backend API.';
      return;
    }
    statusEl.classList.remove('hidden');
    statusEl.textContent = 'Running deep website scan via AI Website Detector API...';
    if (openReportBtn) openReportBtn.classList.add('hidden');
    scanBtn.disabled = true;
    const origText = scanBtn.textContent;
    scanBtn.textContent = 'Scanning...';
    try {
      const meRes = await fetch(`${apiBaseUrl}/auth/me`, { credentials: 'include' });
      const meJson = await meRes.json().catch(() => ({}));
      const csrfToken = meJson?.data?.csrfToken || '';
      const scanRes = await fetch(`${apiBaseUrl}/scans/website`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: JSON.stringify({ url: activeUrl }),
      });
      if (scanRes.status === 401) {
        statusEl.textContent = 'Sign in at the AI Website Detector web app first to authorize deep cloud scans.';
        return;
      }
      const data = await scanRes.json();
      if (!scanRes.ok) {
        statusEl.textContent = data?.error?.message || `Scan failed (HTTP ${scanRes.status}).`;
        return;
      }
      const scan = data.data.scan;
      latestReportUrl = `${appBaseUrl}/dashboard/history/${scan._id}`;
      statusEl.textContent = `Result: ${scan.riskScore ?? 'Inconclusive'}/100 (${scan.riskCategory}).`;
      if (openReportBtn) openReportBtn.classList.remove('hidden');
    } catch (err) {
      statusEl.textContent = `Could not reach backend (${apiBaseUrl}): ${err.message}`;
    } finally {
      scanBtn.disabled = false;
      scanBtn.textContent = origText;
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', initPopup);
}

if (typeof module !== 'undefined') {
  module.exports = { analyzeUrlLocally, validateSecureEndpointUrl };
}
