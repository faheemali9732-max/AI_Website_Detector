import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import axios from 'axios';
import { callAiEngine } from './aiEngineClient.js';
import { assertSafeExternalUrl } from '../security/ssrfGuard.js';
import { buildExplainableReport } from './riskScoringService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/visualReferences');
const STATIC_FIXTURES_MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/visualReferences/manifest.json'), 'utf8'));
const STATIC_FIXTURE_FILES = {
  'paypal.png': path.join(__dirname, '../fixtures/visualReferences/paypal.png'),
  'google.png': path.join(__dirname, '../fixtures/visualReferences/google.png'),
  'microsoft.png': path.join(__dirname, '../fixtures/visualReferences/microsoft.png'),
  'amazon.png': path.join(__dirname, '../fixtures/visualReferences/amazon.png'),
  'easypaisa.png': path.join(__dirname, '../fixtures/visualReferences/easypaisa.png'),
  'jazzcash.png': path.join(__dirname, '../fixtures/visualReferences/jazzcash.png'),
  'hbl.png': path.join(__dirname, '../fixtures/visualReferences/hbl.png'),
  'daraz.png': path.join(__dirname, '../fixtures/visualReferences/daraz.png'),
};

function loadBrandVisualFixtures() {
  return Array.isArray(STATIC_FIXTURES_MANIFEST) ? STATIC_FIXTURES_MANIFEST : [];
}

function resolveFixturePath(fileName) {
  return STATIC_FIXTURE_FILES[fileName] || path.join(FIXTURES_DIR, fileName);
}

function getHostFromUrl(rawUrl = '') {
  if (!rawUrl) return '';
  try {
    const candidate = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    return new URL(candidate).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isOfficialBrandHost(hostname = '', officialDomains = []) {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  if (!cleanHost || !Array.isArray(officialDomains) || !officialDomains.length) return null;
  return officialDomains.some((dom) => cleanHost === dom || cleanHost.endsWith(`.${dom}`));
}

async function safeFetchImageBytes(assetUrl, { maxBytes = 256 * 1024, timeoutMs = 3500 } = {}) {
  const check = await assertSafeExternalUrl(assetUrl);
  if (check.dnsUnresolved) return { ok: false, reason: 'Asset hostname did not resolve.' };
  try {
    const res = await axios.get(check.parsed.toString(), {
      timeout: timeoutMs,
      maxContentLength: maxBytes,
      maxBodyLength: maxBytes,
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'AI-Website-Detector-VisualCheck/1.0',
        Accept: 'image/png,image/jpeg,image/webp,image/*;q=0.8',
      },
    });
    const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
    if (!contentType.startsWith('image/') && !contentType.includes('icon')) {
      return { ok: false, reason: `Unexpected content-type: ${contentType || 'unknown'}` };
    }
    return { ok: true, buffer: Buffer.from(res.data), contentType };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function captureIsolatedScreenshot(rawUrl, { timeoutMs = 6000 } = {}) {
  const ssrfCheck = await assertSafeExternalUrl(rawUrl);
  if (ssrfCheck.dnsUnresolved) {
    return { available: false, reason: 'Domain did not resolve to any public IP address.' };
  }
  const targetUrl = ssrfCheck.parsed.toString();

  const workerScript = `
    const { chromium } = require('playwright');
    const url = process.argv[1];
    (async () => {
      const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] });
      try {
        const ctx = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          javaScriptEnabled: false,
          acceptDownloads: false,
          ignoreHTTPSErrors: false,
        });
        const page = await ctx.newPage();
        await page.route('**/*', (route) => {
          try {
            const u = new URL(route.request().url());
            if (!['http:', 'https:'].includes(u.protocol)) return route.abort();
            const h = u.hostname.toLowerCase();
            if (['localhost', '127.0.0.1', '::1', '169.254.169.254'].includes(h) || /^(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.)/.test(h)) {
              return route.abort();
            }
            return route.continue();
          } catch { return route.abort(); }
        });
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 5000 });
        const buf = await page.screenshot({ type: 'png', fullPage: false });
        process.stdout.write(buf.toString('base64'));
        await ctx.close();
      } finally {
        await browser.close();
      }
    })().catch((err) => {
      process.stderr.write(err?.message || 'capture failed');
      process.exit(1);
    });
  `;

  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['--input-type=commonjs', '-e', workerScript, targetUrl],
      { timeout: timeoutMs + 2500, maxBuffer: 6 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err || !stdout) {
          return resolve({
            available: false,
            reason: (stderr || err?.message || 'Isolated browser screenshot capture unavailable').slice(0, 180),
          });
        }
        try {
          return resolve({
            available: true,
            buffer: Buffer.from(stdout.trim(), 'base64'),
            capturedUrl: targetUrl,
          });
        } catch (decodeErr) {
          return resolve({ available: false, reason: decodeErr.message });
        }
      }
    );
  });
}

async function compareVisualCloneBuffers({
  suspectBuffer,
  referenceBuffer,
  referenceMeta = null,
  targetUrl = '',
}) {
  if (!suspectBuffer || !referenceBuffer) {
    return { available: false, reason: 'Missing suspect or reference image buffer.' };
  }

  const aiRes = await callAiEngine(
    '/analyze/visual-compare',
    {
      suspect_base64: suspectBuffer.toString('base64'),
      reference_base64: referenceBuffer.toString('base64'),
      label: referenceMeta?.key || 'custom_reference',
    },
    8000
  );

  if (!aiRes.available || !aiRes.data) {
    return {
      available: false,
      reason: aiRes.reason || 'Python CV visual comparison endpoint unavailable.',
      limitations: [
        'Genuine visual similarity requires the Python AI Engine (/analyze/visual-compare); falling back without inventing visual percentages.',
      ],
    };
  }

  const metrics = aiRes.data;
  const targetHost = getHostFromUrl(targetUrl);
  const officialDomains = referenceMeta?.officialDomains || [];
  const hostIsOfficial = isOfficialBrandHost(targetHost, officialDomains);
  const domainMismatch = Boolean(targetHost && officialDomains.length > 0 && hostIsOfficial === false);

  const highSimilarity = metrics.overall_similarity >= 0.72 || (metrics.layout_similarity >= 0.8 && metrics.palette_similarity >= 0.75);
  const moderateSimilarity = !highSimilarity && metrics.overall_similarity >= 0.58;

  const factors = [];
  if (domainMismatch && highSimilarity) {
    factors.push({
      code: 'VISUAL_CLONE_SIMILARITY_HIGH',
      title: `High Visual & Layout Similarity to ${referenceMeta?.brand || 'Reference'} on Unrelated Domain`,
      severity: 'high',
      weight: 26,
      evidence: `Visual similarity ${(metrics.overall_similarity * 100).toFixed(1)}% (layout ${(metrics.layout_similarity * 100).toFixed(1)}%, logo region ${(metrics.logo_region_similarity * 100).toFixed(1)}%, palette ${(metrics.palette_similarity * 100).toFixed(1)}%) against "${referenceMeta?.brand}" reference while hosted on "${targetHost}" rather than ${officialDomains.join(', ')}.`,
      source: 'python_cv_visual_clone',
    });
  } else if (domainMismatch && moderateSimilarity) {
    factors.push({
      code: 'VISUAL_CLONE_SIMILARITY_MODERATE',
      title: `Moderate Visual Layout Similarity to ${referenceMeta?.brand || 'Reference'} on Unrelated Domain`,
      severity: 'medium',
      weight: 14,
      evidence: `Moderate visual similarity ${(metrics.overall_similarity * 100).toFixed(1)}% observed on non-official domain "${targetHost}".`,
      source: 'python_cv_visual_clone',
    });
  } else if (highSimilarity && !targetHost) {
    factors.push({
      code: 'VISUAL_SIMILARITY_OBSERVED',
      title: `Screenshot Closely Matches ${referenceMeta?.brand || 'Reference Template'} Layout`,
      severity: 'info',
      weight: 0,
      evidence: `Visual similarity measured at ${(metrics.overall_similarity * 100).toFixed(1)}% without an external domain mismatch; verify destination URL directly before judging intent.`,
      source: 'python_cv_visual_clone',
    });
  }

  return {
    available: true,
    comparedAgainst: referenceMeta
      ? { brand: referenceMeta.brand, key: referenceMeta.key, officialDomains, source: 'curated_reference_fixture' }
      : { brand: 'User-Supplied Reference', key: 'custom_reference', officialDomains: [], source: 'user_reference_image' },
    metrics: {
      phashSimilarity: metrics.phash_similarity,
      dhashSimilarity: metrics.dhash_similarity,
      layoutSimilarity: metrics.layout_similarity,
      logoRegionSimilarity: metrics.logo_region_similarity,
      paletteSimilarity: metrics.palette_similarity,
      overallSimilarity: metrics.overall_similarity,
    },
    targetHost: targetHost || null,
    domainMatchesOfficial: hostIsOfficial,
    domainMismatch,
    verdict: domainMismatch && highSimilarity
      ? 'Strong Visual Clone Indicator (Domain Mismatch)'
      : domainMismatch && moderateSimilarity
        ? 'Moderate Visual Similarity (Verify Domain)'
        : hostIsOfficial === true
          ? 'Matches Official Brand Domain'
          : highSimilarity
            ? 'High Visual Match (No Domain Context)'
            : 'Low Visual Clone Similarity',
    methods: metrics.methods || ['perceptual_phash', 'gradient_dhash', 'spatial_luminance_layout', 'header_logo_region', 'rgb_bhattacharyya_palette'],
    nonFraudDisclaimer: 'Visual layout or color similarity alone is never proof of fraud without domain mismatch or malicious indicators.',
    factors,
  };
}

async function analyzeVisualClone({
  suspectBuffer = null,
  referenceBuffer = null,
  claimedBrand = '',
  targetUrl = '',
  captureTargetScreenshot = false,
  userId = null,
} = {}) {
  const detectionMethods = ['cv_visual_clone_comparison', 'domain_brand_consistency_audit'];
  const dataSources = ['local_visual_reference_library'];
  const limitations = [
    'High visual similarity alone is not proof of fraud; domain ownership, credential forms, and threat feeds must be weighed together.',
  ];
  const factors = [];

  let effectiveSuspectBuffer = suspectBuffer;
  let captureStatus = 'uploaded_image';

  if (!effectiveSuspectBuffer && targetUrl && captureTargetScreenshot) {
    const captured = await captureIsolatedScreenshot(targetUrl);
    if (captured.available && captured.buffer) {
      effectiveSuspectBuffer = captured.buffer;
      captureStatus = 'isolated_browser_capture';
      detectionMethods.push('isolated_headless_capture');
    } else {
      captureStatus = `capture_unavailable: ${captured.reason}`;
      limitations.push(`Isolated screenshot capture unavailable: ${captured.reason}`);
    }
  }

  let comparisonResult = null;
  if (effectiveSuspectBuffer && referenceBuffer) {
    comparisonResult = await compareVisualCloneBuffers({
      suspectBuffer: effectiveSuspectBuffer,
      referenceBuffer,
      targetUrl,
    });
    if (comparisonResult.available) {
      dataSources.push('python_cv_engine');
      factors.push(...(comparisonResult.factors || []));
    } else if (comparisonResult.limitations) {
      limitations.push(...comparisonResult.limitations);
    }
  } else if (effectiveSuspectBuffer) {
    const fixtures = loadBrandVisualFixtures();
    const cleanBrand = String(claimedBrand || '').trim().toLowerCase();
    const candidates = cleanBrand
      ? fixtures.filter((f) => f.key === cleanBrand || f.brand.toLowerCase().includes(cleanBrand))
      : fixtures;
    const pool = candidates.length ? candidates : fixtures;

    let bestMatch = null;
    for (const meta of pool) {
      const refPath = resolveFixturePath(meta.referenceFile);
      if (!fs.existsSync(refPath)) continue;
      const refBuf = await fs.promises.readFile(refPath);
      const res = await compareVisualCloneBuffers({
        suspectBuffer: effectiveSuspectBuffer,
        referenceBuffer: refBuf,
        referenceMeta: meta,
        targetUrl,
      });
      if (res.available && (!bestMatch || res.metrics.overallSimilarity > bestMatch.metrics.overallSimilarity)) {
        bestMatch = res;
      } else if (!res.available && !comparisonResult) {
        comparisonResult = res;
      }
    }
    if (bestMatch) {
      comparisonResult = bestMatch;
      dataSources.push('python_cv_engine');
      factors.push(...(bestMatch.factors || []));
    }
  }

  // Fallback / passive asset check if targetUrl was provided without an uploaded screenshot
  let passiveLogoCheck = null;
  if (!comparisonResult?.available && targetUrl) {
    const ssrf = await assertSafeExternalUrl(targetUrl);
    if (!ssrf.dnsUnresolved) {
      try {
        const htmlRes = await axios.get(ssrf.parsed.toString(), {
          timeout: 4000,
          maxContentLength: 256 * 1024,
          responseType: 'text',
          validateStatus: () => true,
        });
        const html = typeof htmlRes.data === 'string' ? htmlRes.data : '';
        const assetMatch = html.match(/(?:property\s*=\s*["']og:image["'][^>]*content|rel\s*=\s*["'](?:apple-touch-icon|icon|shortcut icon)["'][^>]*href)\s*=\s*["']([^"']+)["']/i);
        if (assetMatch?.[1]) {
          const resolvedAssetUrl = new URL(assetMatch[1], ssrf.parsed.toString()).toString();
          const imgRes = await safeFetchImageBytes(resolvedAssetUrl);
          if (imgRes.ok) {
            const fixtures = loadBrandVisualFixtures();
            const cleanBrand = String(claimedBrand || '').trim().toLowerCase();
            const pool = cleanBrand
              ? fixtures.filter((f) => f.key === cleanBrand || f.brand.toLowerCase().includes(cleanBrand))
              : fixtures;
            for (const meta of pool.slice(0, 4)) {
              const refPath = path.join(FIXTURES_DIR, meta.referenceFile);
              if (!fs.existsSync(refPath)) continue;
              const refBuf = await fs.promises.readFile(refPath);
              const res = await compareVisualCloneBuffers({
                suspectBuffer: imgRes.buffer,
                referenceBuffer: refBuf,
                referenceMeta: meta,
                targetUrl,
              });
              if (res.available && (!passiveLogoCheck || res.metrics.overallSimilarity > passiveLogoCheck.metrics.overallSimilarity)) {
                passiveLogoCheck = { ...res, inspectedAssetUrl: resolvedAssetUrl };
              }
            }
            if (passiveLogoCheck) {
              comparisonResult = passiveLogoCheck;
              dataSources.push('python_cv_engine', 'passive_logo_fetch');
              factors.push(...(passiveLogoCheck.factors || []));
            }
          }
        }
      } catch {
        // ignore unreachable external asset
      }
    }
  }

  return buildExplainableReport({
    factors,
    inconclusive: !comparisonResult?.available && factors.length === 0,
    detectionMethods,
    dataSources,
    limitations,
    rawDetails: {
      targetUrl: targetUrl || null,
      claimedBrand: claimedBrand || null,
      captureStatus,
      visualComparison: comparisonResult,
      userId: userId ? String(userId) : null,
    },
  });
}

export {
  loadBrandVisualFixtures,
  isOfficialBrandHost,
  safeFetchImageBytes,
  captureIsolatedScreenshot,
  compareVisualCloneBuffers,
  analyzeVisualClone,
};