const dns = require('dns').promises;
const tls = require('tls');
const { assertSafeExternalUrl, safeFetchUrl } = require('../security/ssrfGuard');
const {
  checkGoogleSafeBrowsing,
  checkVirusTotalUrl,
  checkUrlhaus,
  checkAbuseIpDb,
  fetchRdapDomain,
} = require('../providers/threatIntelProviders');
const { callAiEngine } = require('./aiEngineClient');
const { buildExplainableReport } = require('./riskScoringService');
const { inspectWebsiteProfile, buildWebsiteAssessmentSummary } = require('./websiteTechnologyService');

const PROTECTED_BRANDS = [
  { name: 'PayPal', domain: 'paypal.com' },
  { name: 'Google', domain: 'google.com' },
  { name: 'Microsoft', domain: 'microsoft.com' },
  { name: 'Apple', domain: 'apple.com' },
  { name: 'Amazon', domain: 'amazon.com' },
  { name: 'Netflix', domain: 'netflix.com' },
  { name: 'Facebook', domain: 'facebook.com' },
  { name: 'Instagram', domain: 'instagram.com' },
  { name: 'WhatsApp', domain: 'whatsapp.com' },
  { name: 'Binance', domain: 'binance.com' },
  { name: 'Daraz', domain: 'daraz.pk' },
  { name: 'Easypaisa', domain: 'easypaisa.com.pk' },
  { name: 'JazzCash', domain: 'jazzcash.com.pk' },
  { name: 'HBL', domain: 'hbl.com' },
  { name: 'Meezan Bank', domain: 'meezanbank.com' },
];

const SUSPICIOUS_TLDS = new Set([
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'xyz',
  'top',
  'club',
  'work',
  'click',
  'loan',
  'zip',
  'mov',
  'cfd',
  'sbs',
  'rest',
]);

const PHISHING_KEYWORDS = [
  'login',
  'signin',
  'verify',
  'account',
  'secure',
  'update',
  'wallet',
  'banking',
  'password',
  'confirm',
  'suspend',
  'unlock',
  'prize',
  'claim',
  'bonus',
  'airdrop',
];

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function detectBrandImpersonation(hostname, fullUrl) {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  const parts = cleanHost.split('.');
  const sld = parts.length >= 2 ? parts[parts.length - 2] : cleanHost;
  const normalizedLookalike = sld
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/3/g, 'e')
    .replace(/5/g, 's')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w');

  for (const brand of PROTECTED_BRANDS) {
    const brandSld = brand.domain.split('.')[0];
    if (cleanHost === brand.domain || cleanHost.endsWith(`.${brand.domain}`)) {
      return { impersonatedBrand: null, officialDomain: brand.domain, matchType: 'official' };
    }
    if (cleanHost.includes(brandSld) || fullUrl.toLowerCase().includes(`${brandSld}-`) || fullUrl.toLowerCase().includes(`${brandSld}.`)) {
      return {
        impersonatedBrand: brand.name,
        officialDomain: brand.domain,
        matchType: 'keyword_embedding',
      };
    }
    const tokens = [normalizedLookalike, ...normalizedLookalike.split('-').filter((t) => t.length >= 4)];
    for (const tok of tokens) {
      if (tok === brandSld) {
        return {
          impersonatedBrand: brand.name,
          officialDomain: brand.domain,
          matchType: 'homograph_substitution',
        };
      }
      const dist = levenshtein(tok, brandSld);
      if (dist > 0 && dist <= 2 && brandSld.length >= 4) {
        return {
          impersonatedBrand: brand.name,
          officialDomain: brand.domain,
          matchType: 'typosquatting',
        };
      }
    }
  }
  return { impersonatedBrand: null, officialDomain: null, matchType: null };
}

function inspectSslCertificate(hostname) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 4500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const authError = socket.authorizationError || null;
          socket.end();

          if (!cert || !Object.keys(cert).length) {
            return done({ available: false, reason: 'No peer TLS certificate presented.' });
          }

          const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
          const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
          const daysRemaining = validTo ? Math.floor((validTo.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;

          return done({
            available: true,
            authorized,
            authError,
            subject: cert.subject?.CN || null,
            issuer: cert.issuer?.O || cert.issuer?.CN || null,
            validFrom: validFrom ? validFrom.toISOString() : null,
            validTo: validTo ? validTo.toISOString() : null,
            daysRemaining,
            expired: daysRemaining !== null ? daysRemaining < 0 : false,
          });
        } catch (err) {
          socket.destroy();
          return done({ available: false, reason: err.message });
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      done({ available: false, reason: 'TLS handshake timed out.' });
    });
    socket.on('error', (err) => {
      done({ available: false, reason: err.code || err.message });
    });
  });
}

async function lookupDnsRecords(hostname) {
  const results = { a: [], aaaa: [], mx: [], txt: [], ns: [] };
  const safeCall = async (fn) => {
    try {
      return await fn();
    } catch {
      return [];
    }
  };
  const [a, aaaa, mx, txt, ns] = await Promise.all([
    safeCall(() => dns.resolve4(hostname)),
    safeCall(() => dns.resolve6(hostname)),
    safeCall(() => dns.resolveMx(hostname)),
    safeCall(() => dns.resolveTxt(hostname)),
    safeCall(() => dns.resolveNs(hostname)),
  ]);
  results.a = a;
  results.aaaa = aaaa;
  results.mx = mx;
  results.txt = txt.map((t) => t.join('')).slice(0, 10);
  results.ns = ns;
  return results;
}

function analyzeSecurityHeaders(headers = {}) {
  const normalized = {};
  for (const [k, v] of Object.entries(headers)) {
    normalized[k.toLowerCase()] = v;
  }
  const checked = {
    strictTransportSecurity: Boolean(normalized['strict-transport-security']),
    contentSecurityPolicy: Boolean(normalized['content-security-policy']),
    xFrameOptions: Boolean(normalized['x-frame-options']),
    xContentTypeOptions: Boolean(normalized['x-content-type-options']),
    referrerPolicy: Boolean(normalized['referrer-policy']),
  };
  const presentCount = Object.values(checked).filter(Boolean).length;
  return { ...checked, presentCount, totalChecked: 5 };
}

function inspectHtmlPassive(html = '', finalUrl = '') {
  if (!html) return { inspected: false };
  const lower = html.toLowerCase();
  const hasPasswordInput = /type\s*=\s*["']password["']/i.test(html);
  const credentialInputs = [
    ...html.matchAll(/<input[^>]+(?:name|id|placeholder)\s*=\s*["']([^"']*(?:password|passcode|pin|mpin|otp|cvv|cardnumber|seed|mnemonic)[^"']*)["']/gi),
  ].map((m) => m[1]);
  const formActionMatches = [...html.matchAll(/<form[^>]*action\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const hasMetaRefresh = /<meta[^>]*http-equiv\s*=\s*["']refresh["']/i.test(html);
  const mixedContentCount = (html.match(/(?:src|href)\s*=\s*["']http:\/\//gi) || []).length;
  const suspiciousScripts = (lower.match(/eval\s*\(|document\.write\s*\(|string\.fromcharcode|atob\s*\(|unescape\s*\(|\\x[0-9a-f]{2}(?:\\x[0-9a-f]{2}){4,}/gi) || []).length;
  const hiddenIframeMatches = [
    ...html.matchAll(/<iframe[^>]*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0|width\s*=\s*["']?[01]["']?[^>]*height\s*=\s*["']?[01]["']?)[^>]*>/gi),
  ];
  const externalScriptSrcs = [...html.matchAll(/<script[^>]+src\s*=\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
  const suspiciousDownloadLinks = [
    ...html.matchAll(/(?:window\.location(?:\.href)?|location\.replace)\s*=?\s*["'][^"']*\.(?:exe|msi|bat|apk|scr|vbs|ps1)(?:\?[^"']*)?["']/gi),
  ];

  const titleMatch = html.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
  const titleText = titleMatch ? titleMatch[1].trim() : '';
  const headingText = [...html.matchAll(/<h[12][^>]*>([^<]{1,160})<\/h[12]>/gi)].map((m) => m[1].trim()).join(' ');
  const combinedHead = `${titleText} ${headingText}`.toLowerCase();
  const hasLoginHeading = /\b(sign in|log in|login|verify account|account security|webmail|unlock account|wallet connect|otp verification)\b/i.test(combinedHead);

  let hostDomain = '';
  let finalHost = '';
  let externalFormPost = false;
  const suspiciousExternalScripts = [];
  const clonedBrandAssets = [];
  let referencedBrandInTitle = null;

  try {
    const finalParsed = new URL(finalUrl || 'https://example.invalid');
    finalHost = finalParsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const action of formActionMatches) {
      if (/^https?:\/\//i.test(action)) {
        const actionHost = new URL(action).hostname.toLowerCase();
        if (actionHost && actionHost !== finalParsed.hostname.toLowerCase()) {
          externalFormPost = true;
          hostDomain = actionHost;
        }
      }
    }

    for (const src of externalScriptSrcs) {
      try {
        const sHost = new URL(src).hostname.toLowerCase();
        const tld = sHost.split('.').pop();
        if (SUSPICIOUS_TLDS.has(tld) || /^\d+\.\d+\.\d+\.\d+$/.test(sHost)) {
          suspiciousExternalScripts.push(src.slice(0, 160));
        }
      } catch {
        // ignore invalid script URI
      }
    }

    const assetUrls = [...html.matchAll(/(?:src|href|content)\s*=\s*["'](https?:\/\/[^"']+(?:\.png|\.jpg|\.jpeg|\.svg|\.ico|logo|favicon)[^"']*)["']/gi)].map((m) => m[1]);
    for (const brand of PROTECTED_BRANDS) {
      const hostMatchesBrand = finalHost === brand.domain || finalHost.endsWith(`.${brand.domain}`);
      if (!hostMatchesBrand) {
        if (combinedHead.includes(brand.name.toLowerCase())) {
          referencedBrandInTitle = brand.name;
        }
        const matchedAssets = assetUrls.filter((u) => {
          try {
            const uHost = new URL(u).hostname.toLowerCase().replace(/^www\./, '');
            return uHost === brand.domain || uHost.endsWith(`.${brand.domain}`);
          } catch {
            return false;
          }
        });
        if (matchedAssets.length > 0) {
          clonedBrandAssets.push({ brand: brand.name, officialDomain: brand.domain, assetSample: matchedAssets[0].slice(0, 160) });
        }
      }
    }
  } catch {
    // ignore malformed form action
  }

  return {
    inspected: true,
    title: titleText || null,
    hasPasswordInput,
    credentialInputCount: credentialInputs.length + (hasPasswordInput ? 1 : 0),
    hasLoginHeading,
    externalFormPost,
    externalFormHost: hostDomain || null,
    hasMetaRefresh,
    mixedContentCount,
    suspiciousScriptPatterns: suspiciousScripts,
    hiddenIframeCount: hiddenIframeMatches.length,
    suspiciousExternalScripts,
    suspiciousDownloadScriptCount: suspiciousDownloadLinks.length,
    referencedBrandInTitle,
    clonedBrandAssets,
  };
}

async function analyzeWebsite(rawUrl, userId = null, options = {}) {
  const {
    skipLiveFetch = false,
    storeName = '',
    paymentMethodsText = '',
    returnPolicyText = '',
    discountClaimPercent = null,
  } = options || {};
  const ssrfCheck = await assertSafeExternalUrl(rawUrl);
  const parsed = ssrfCheck.parsed;
  const hostname = parsed.hostname.toLowerCase();
  const fullUrl = parsed.toString();

  const factors = [];
  const detectionMethods = ['url_structural_analysis', 'brand_impersonation_check'];
  const dataSources = ['local_url_analyzer'];
  const limitations = [];

  // 1. Structural URL heuristics
  if (parsed.protocol !== 'https:') {
    factors.push({
      code: 'NO_HTTPS',
      title: 'Unencrypted HTTP Connection',
      severity: 'high',
      weight: 22,
      evidence: `Website uses ${parsed.protocol} instead of HTTPS.`,
      source: 'url_structural_analysis',
    });
  } else {
    factors.push({
      code: 'HTTPS_PRESENT',
      title: 'HTTPS Enabled (Not Proof of Safety)',
      severity: 'info',
      weight: 0,
      evidence: 'Transport encryption is enabled, though malicious sites also use HTTPS.',
      source: 'url_structural_analysis',
    });
  }

  if (fullUrl.length > 90) {
    factors.push({
      code: 'LONG_URL',
      title: 'Unusually Long URL',
      severity: 'low',
      weight: 8,
      evidence: `URL length is ${fullUrl.length} characters, which can obscure true destinations.`,
      source: 'url_structural_analysis',
    });
  }

  const hostParts = hostname.split('.');
  const tld = hostParts[hostParts.length - 1] || '';
  if (SUSPICIOUS_TLDS.has(tld)) {
    factors.push({
      code: 'HIGH_ABUSE_TLD',
      title: 'High-Abuse Top-Level Domain',
      severity: 'medium',
      weight: 14,
      evidence: `Top-level domain ".${tld}" has elevated abuse prevalence.`,
      source: 'url_structural_analysis',
    });
  }

  if (hostParts.length >= 4) {
    factors.push({
      code: 'DEEP_SUBDOMAINS',
      title: 'Excessive Subdomain Depth',
      severity: 'medium',
      weight: 12,
      evidence: `Hostname "${hostname}" contains ${hostParts.length} domain labels.`,
      source: 'url_structural_analysis',
    });
  }

  if (/xn--/i.test(hostname) || /[^\x00-\x7F]/.test(rawUrl)) {
    factors.push({
      code: 'HOMOGRAPH_PUNYCODE',
      title: 'Unicode / Punycode Homograph Indicator',
      severity: 'high',
      weight: 28,
      evidence: `Hostname "${hostname}" uses Punycode or non-ASCII characters that may mimic legitimate brands.`,
      source: 'homograph_detector',
    });
  }

  const matchedKeywords = PHISHING_KEYWORDS.filter((kw) => fullUrl.toLowerCase().includes(kw));
  if (matchedKeywords.length >= 2) {
    factors.push({
      code: 'PHISHING_URL_KEYWORDS',
      title: 'Multiple Sensitive Action Keywords in URL',
      severity: 'medium',
      weight: Math.min(20, matchedKeywords.length * 6),
      evidence: `URL contains sensitive keywords: ${matchedKeywords.slice(0, 5).join(', ')}.`,
      source: 'url_structural_analysis',
    });
  }

  if (fullUrl.includes('@')) {
    factors.push({
      code: 'AT_SYMBOL_IN_URL',
      title: 'Deceptive "@" Character in URL',
      severity: 'high',
      weight: 25,
      evidence: 'The "@" symbol in URLs can mislead users about the actual host.',
      source: 'url_structural_analysis',
    });
  }

  const brandCheck = detectBrandImpersonation(hostname, fullUrl);
  if (brandCheck.impersonatedBrand) {
    factors.push({
      code: 'BRAND_IMPERSONATION',
      title: `Potential ${brandCheck.impersonatedBrand} Impersonation`,
      severity: 'critical',
      weight: 35,
      evidence: `Domain "${hostname}" resembles protected brand ${brandCheck.impersonatedBrand} (${brandCheck.officialDomain}) via ${brandCheck.matchType}.`,
      source: 'brand_impersonation_check',
    });
  }

  // 2. Network, SSL, DNS, RDAP, Providers & ML (if not skipped)
  let fetchResult = { status: null, headers: {}, body: '', redirectChain: [], finalUrl: fullUrl };
  let sslDetails = null;
  let dnsRecords = { a: [], aaaa: [], mx: [], txt: [], ns: [] };
  let rdapRes = { available: false, status: 'unavailable', data: null };
  let gsbRes = { available: false, status: 'unavailable' };
  let vtRes = { available: false, status: 'unavailable' };
  let urlhausRes = { available: false, status: 'unavailable' };
  let abuseIpRes = { available: false, status: 'unavailable' };
  let mlRes = { available: false, status: 'unavailable', data: null };

  if (!skipLiveFetch) {
    detectionMethods.push('dns_lookup', 'ssl_tls_inspection', 'passive_html_inspection', 'threat_intelligence_feeds', 'ml_classification');
    const [fetched, ssl, dnsData, rdap, gsb, vt, uh, abuse, ml] = await Promise.all([
      safeFetchUrl(fullUrl),
      parsed.protocol === 'https:' ? inspectSslCertificate(hostname) : Promise.resolve({ available: false, reason: 'Non-HTTPS URL' }),
      lookupDnsRecords(hostname),
      fetchRdapDomain(hostname, userId),
      checkGoogleSafeBrowsing(fullUrl, userId),
      checkVirusTotalUrl(fullUrl, userId),
      checkUrlhaus(fullUrl, userId),
      checkAbuseIpDb(ssrfCheck.resolvedIp, userId),
      callAiEngine('/predict/url', { url: fullUrl }),
    ]);

    fetchResult = fetched;
    sslDetails = ssl;
    dnsRecords = dnsData;
    rdapRes = rdap;
    gsbRes = gsb;
    vtRes = vt;
    urlhausRes = uh;
    abuseIpRes = abuse;
    mlRes = ml;
  } else {
    mlRes = await callAiEngine('/predict/url', { url: fullUrl });
  }

  if (fetchResult.dnsUnresolved) {
    factors.push({
      code: 'DNS_UNRESOLVED',
      title: 'Domain Failed DNS Resolution',
      severity: 'medium',
      weight: 15,
      evidence: `Hostname "${hostname}" did not resolve to any public DNS A/AAAA records.`,
      source: 'dns_lookup',
    });
  }

  if (sslDetails?.available) {
    dataSources.push('tls_handshake');
    if (sslDetails.expired) {
      factors.push({
        code: 'SSL_EXPIRED',
        title: 'Expired SSL/TLS Certificate',
        severity: 'high',
        weight: 25,
        evidence: `SSL certificate expired on ${sslDetails.validTo}.`,
        source: 'ssl_tls_inspection',
      });
    } else if (!sslDetails.authorized) {
      factors.push({
        code: 'SSL_UNTRUSTED',
        title: 'Untrusted SSL/TLS Certificate',
        severity: 'high',
        weight: 22,
        evidence: `Certificate trust verification failed: ${sslDetails.authError || 'untrusted issuer'}.`,
        source: 'ssl_tls_inspection',
      });
    }
  }

  if (rdapRes.status === 'ok' && rdapRes.data) {
    dataSources.push('rdap');
    if (rdapRes.data.ageDays !== null && rdapRes.data.ageDays < 30) {
      factors.push({
        code: 'NEWLY_REGISTERED_DOMAIN',
        title: 'Newly Registered Domain (< 30 days)',
        severity: 'high',
        weight: 24,
        evidence: `Domain was registered ${rdapRes.data.ageDays} day(s) ago (${rdapRes.data.registrationDate}).`,
        source: 'rdap',
      });
    } else if (rdapRes.data.ageDays !== null && rdapRes.data.ageDays < 180) {
      factors.push({
        code: 'YOUNG_DOMAIN',
        title: 'Relatively Young Domain (< 6 months)',
        severity: 'low',
        weight: 8,
        evidence: `Domain age is ${rdapRes.data.ageDays} days.`,
        source: 'rdap',
      });
    }
  }

  const securityHeaders = analyzeSecurityHeaders(fetchResult.headers);
  const htmlAnalysis = inspectHtmlPassive(fetchResult.body, fetchResult.finalUrl);

  if (fetchResult.status && securityHeaders.presentCount <= 1 && parsed.protocol === 'https:') {
    factors.push({
      code: 'WEAK_SECURITY_HEADERS',
      title: 'Missing Core HTTP Security Headers',
      severity: 'low',
      weight: 6,
      evidence: `Only ${securityHeaders.presentCount} of 5 standard security headers (HSTS, CSP, XFO, XCTO, Referrer-Policy) detected.`,
      source: 'passive_http_inspection',
    });
  }

  if (htmlAnalysis.inspected) {
    dataSources.push('passive_html_fetch');
    detectionMethods.push('passive_html_script_and_login_inspection');
    if (htmlAnalysis.externalFormPost) {
      factors.push({
        code: 'EXTERNAL_FORM_ACTION',
        title: 'Form Submits Data to External Domain',
        severity: 'high',
        weight: 22,
        evidence: `An HTML form on this page posts data to a different domain${htmlAnalysis.externalFormHost ? ` (${htmlAnalysis.externalFormHost})` : ''}.`,
        source: 'passive_html_inspection',
      });
    }
    if (htmlAnalysis.hasPasswordInput && parsed.protocol !== 'https:') {
      factors.push({
        code: 'INSECURE_PASSWORD_FORM',
        title: 'Password Input Served Over Unencrypted HTTP',
        severity: 'critical',
        weight: 30,
        evidence: 'A password form was detected on an unencrypted HTTP page.',
        source: 'passive_html_inspection',
      });
    }
    if ((htmlAnalysis.credentialInputCount > 0 || htmlAnalysis.hasPasswordInput) && (htmlAnalysis.referencedBrandInTitle || brandCheck.impersonatedBrand)) {
      const targetBrand = htmlAnalysis.referencedBrandInTitle || brandCheck.impersonatedBrand;
      factors.push({
        code: 'FAKE_LOGIN_FORM',
        title: 'Potential Fake Login / Credential Harvesting Form',
        severity: 'critical',
        weight: 34,
        evidence: `Page requests credentials/OTP/password while referencing brand "${targetBrand}" on non-official domain "${hostname}".`,
        source: 'passive_login_inspector',
      });
    } else if (htmlAnalysis.hasLoginHeading && htmlAnalysis.hasPasswordInput && htmlAnalysis.externalFormPost) {
      factors.push({
        code: 'CREDENTIAL_FORM_MISMATCH_DOMAIN',
        title: 'Login Form Posts Credentials Externally',
        severity: 'high',
        weight: 26,
        evidence: `Login page posts credentials externally to "${htmlAnalysis.externalFormHost || 'external host'}".`,
        source: 'passive_login_inspector',
      });
    }
    if (htmlAnalysis.clonedBrandAssets?.length > 0 || (htmlAnalysis.referencedBrandInTitle && !brandCheck.impersonatedBrand)) {
      const assetInfo = htmlAnalysis.clonedBrandAssets?.[0];
      factors.push({
        code: 'VISUAL_CLONE_BRAND_ASSETS',
        title: 'Visual Clone Indicator: Brand Assets or Title Mirrored',
        severity: 'high',
        weight: 28,
        evidence: assetInfo
          ? `Page references/hotlinks visual assets from "${assetInfo.officialDomain}" (${assetInfo.brand}) on unrelated host "${hostname}".`
          : `Page title/heading clones brand "${htmlAnalysis.referencedBrandInTitle}" on unrelated host "${hostname}".`,
        source: 'visual_clone_detector',
      });
    }
    if (htmlAnalysis.hiddenIframeCount > 0) {
      factors.push({
        code: 'HIDDEN_IFRAME_DETECTED',
        title: 'Hidden or Zero-Dimension Iframe Detected',
        severity: 'high',
        weight: 20,
        evidence: `Detected ${htmlAnalysis.hiddenIframeCount} hidden/zero-pixel <iframe> element(s) in passive HTML.`,
        source: 'passive_script_inspector',
      });
    }
    if (htmlAnalysis.suspiciousScriptPatterns > 0) {
      factors.push({
        code: 'OBFUSCATED_SCRIPT_PATTERN',
        title: 'Obfuscated JavaScript Execution Patterns',
        severity: 'high',
        weight: Math.min(28, 12 + htmlAnalysis.suspiciousScriptPatterns * 4),
        evidence: `Detected ${htmlAnalysis.suspiciousScriptPatterns} dynamic/obfuscated JS pattern(s) (eval/document.write/atob/fromCharCode/hex).`,
        source: 'passive_script_inspector',
      });
    }
    if (htmlAnalysis.suspiciousExternalScripts?.length > 0) {
      factors.push({
        code: 'SUSPICIOUS_EXTERNAL_SCRIPT',
        title: 'External Script Loaded from High-Risk TLD or Raw IP',
        severity: 'high',
        weight: 22,
        evidence: `External script reference: ${htmlAnalysis.suspiciousExternalScripts[0]}.`,
        source: 'passive_script_inspector',
      });
    }
    if (htmlAnalysis.suspiciousDownloadScriptCount > 0) {
      factors.push({
        code: 'SUSPICIOUS_DOWNLOAD_SCRIPT',
        title: 'Automatic Executable/Archive Redirect Script',
        severity: 'high',
        weight: 24,
        evidence: 'Inline script redirects browser directly to an executable or archive download (.exe/.apk/.bat/.msi).',
        source: 'passive_script_inspector',
      });
    }
    if (htmlAnalysis.mixedContentCount > 0 && parsed.protocol === 'https:') {
      factors.push({
        code: 'MIXED_CONTENT',
        title: 'Mixed HTTP/HTTPS Resources',
        severity: 'low',
        weight: 6,
        evidence: `Detected ${htmlAnalysis.mixedContentCount} insecure http:// resource reference(s) on an HTTPS page.`,
        source: 'passive_html_inspection',
      });
    }
    if (htmlAnalysis.hasMetaRefresh) {
      factors.push({
        code: 'HIDDEN_META_REDIRECT',
        title: 'HTML Meta Refresh Redirect Detected',
        severity: 'medium',
        weight: 10,
        evidence: 'Page contains an automatic <meta http-equiv="refresh"> redirect tag.',
        source: 'passive_html_inspection',
      });
    }
  }

  if (fetchResult.redirectChain?.length >= 3) {
    factors.push({
      code: 'MULTIPLE_REDIRECTS',
      title: 'Multi-Hop Redirect Chain',
      severity: 'medium',
      weight: 12,
      evidence: `URL redirected ${fetchResult.redirectChain.length} times before reaching ${fetchResult.finalUrl}.`,
      source: 'passive_http_inspection',
    });
  }

  // Threat intel integrations
  if (gsbRes.status === 'ok') {
    dataSources.push('google_safe_browsing');
    if (gsbRes.data?.flagged) {
      factors.push({
        code: 'GSB_FLAGGED',
        title: 'Flagged by Google Safe Browsing',
        severity: 'critical',
        weight: 55,
        evidence: `Threat types reported: ${gsbRes.data.matches.map((m) => m.threatType).join(', ')}.`,
        source: 'google_safe_browsing',
      });
    }
  } else {
    limitations.push(`Google Safe Browsing: ${gsbRes.reason}`);
  }

  if (vtRes.status === 'ok' && vtRes.data) {
    dataSources.push('virustotal');
    if (vtRes.data.malicious > 0 || vtRes.data.suspicious > 1) {
      factors.push({
        code: 'VIRUSTOTAL_DETECTIONS',
        title: 'VirusTotal Security Vendor Detections',
        severity: vtRes.data.malicious >= 3 ? 'critical' : 'high',
        weight: Math.min(50, vtRes.data.malicious * 15 + vtRes.data.suspicious * 6),
        evidence: `${vtRes.data.malicious} malicious and ${vtRes.data.suspicious} suspicious vendor detections reported.`,
        source: 'virustotal',
      });
    }
  } else if (vtRes.status === 'not_found') {
    dataSources.push('virustotal');
    limitations.push('VirusTotal: URL has no prior record in the VirusTotal index (HTTP 404); this does not prove safety.');
  } else {
    limitations.push(`VirusTotal: ${vtRes.reason}`);
  }

  if (urlhausRes.status === 'ok') {
    dataSources.push('urlhaus');
    if (urlhausRes.data?.listed) {
      factors.push({
        code: 'URLHAUS_MALWARE',
        title: 'Listed in abuse.ch URLhaus Malware Database',
        severity: 'critical',
        weight: 60,
        evidence: `Threat classification: ${urlhausRes.data.threat || 'malware distribution'}.`,
        source: 'urlhaus',
      });
    }
  } else {
    limitations.push(`URLhaus: ${urlhausRes.reason}`);
  }

  if (abuseIpRes.status === 'ok' && abuseIpRes.data) {
    dataSources.push('abuseipdb');
    if (abuseIpRes.data.abuseConfidenceScore >= 25) {
      factors.push({
        code: 'ABUSEIPDB_REPUTATION',
        title: 'Elevated IP Abuse Score',
        severity: 'high',
        weight: Math.min(30, Math.round(abuseIpRes.data.abuseConfidenceScore * 0.3)),
        evidence: `Hosting IP ${ssrfCheck.resolvedIp} has an AbuseIPDB confidence score of ${abuseIpRes.data.abuseConfidenceScore}%.`,
        source: 'abuseipdb',
      });
    }
  } else {
    limitations.push(`AbuseIPDB: ${abuseIpRes.reason}`);
  }

  // Optional merged E-Commerce / Storefront indicators (Section 5A)
  const hasStoreInputs = Boolean(
    String(storeName || '').trim() ||
    String(paymentMethodsText || '').trim() ||
    String(returnPolicyText || '').trim() ||
    (discountClaimPercent !== null && discountClaimPercent !== undefined && discountClaimPercent !== '')
  );
  if (hasStoreInputs) {
    detectionMethods.push('ecommerce_storefront_audit');
    if (!returnPolicyText || String(returnPolicyText).trim().length < 20) {
      factors.push({
        code: 'MISSING_RETURN_POLICY',
        title: 'Missing or Minimal Store Return/Refund Policy',
        severity: 'medium',
        weight: 14,
        evidence: 'No verifiable store return or refund policy details were supplied.',
        source: 'website_ecommerce_audit',
      });
    }
    const lowerPay = String(paymentMethodsText || '').toLowerCase();
    if (/western union|crypto only|usdt only|advance bank transfer|gift card|jazzcash personal|easypaisa personal/.test(lowerPay)) {
      factors.push({
        code: 'UNPROTECTED_PAYMENT_ONLY',
        title: 'Irreversible Advance Payment Instruction',
        severity: 'high',
        weight: 28,
        evidence: 'Store requests irreversible payment methods (crypto/gift card/personal wallet transfer) without buyer protection.',
        source: 'website_ecommerce_audit',
      });
    }
    const numericDiscount = Number(discountClaimPercent);
    if (!Number.isNaN(numericDiscount) && numericDiscount >= 75) {
      factors.push({
        code: 'UNREALISTIC_STORE_DISCOUNT',
        title: 'Unrealistic Site-Wide Discount Bait',
        severity: 'high',
        weight: 22,
        evidence: `Website storefront advertises ${numericDiscount}% off, a common fake-shop bait pattern.`,
        source: 'website_ecommerce_audit',
      });
    }
  }

  // ML Prediction (Section 10D: distinguish malicious probability vs prediction certainty)
  let modelVersion = null;
  let mlConfidence = null;
  let mlMaliciousProb = null;
  if (mlRes.available && mlRes.data) {
    dataSources.push('python_ml_engine');
    modelVersion = mlRes.data.model_version || null;
    if (typeof mlRes.data.probability_malicious === 'number') {
      mlMaliciousProb = mlRes.data.probability_malicious;
      mlConfidence = Math.max(mlMaliciousProb, 1 - mlMaliciousProb);
    }
    if (mlRes.data.label === 'malicious' || (mlRes.data.probability_malicious || 0) >= 0.65) {
      factors.push({
        code: 'ML_URL_PHISHING_PREDICTION',
        title: 'AI Machine Learning Model Flagged URL Patterns',
        severity: mlRes.data.probability_malicious >= 0.85 ? 'high' : 'medium',
        weight: Math.round((mlRes.data.probability_malicious || 0.6) * 28),
        evidence: `Trained ${mlRes.data.algorithm || 'ML'} model estimated ${(mlRes.data.probability_malicious * 100).toFixed(1)}% malicious-class probability.`,
        source: 'python_ml_engine',
      });
    }
  } else {
    limitations.push(`Python AI Engine: ${mlRes.reason || 'Unavailable'}`);
  }

  const providerStatuses = {
    googleSafeBrowsing: gsbRes.status,
    virusTotal: vtRes.status,
    urlhaus: urlhausRes.status,
    abuseIpDb: abuseIpRes.status,
    rdap: rdapRes.status,
    pythonAiEngine: mlRes.status,
  };

  const websiteProfile = inspectWebsiteProfile({
    fullUrl,
    finalUrl: fetchResult.finalUrl,
    hostname,
    headers: fetchResult.headers,
    body: fetchResult.body,
    dnsRecords,
    sslDetails,
    rdapRes,
    htmlAnalysis,
    brandCheck,
    storeSignals: hasStoreInputs,
  });

  const preliminaryReport = buildExplainableReport({
    factors,
    inconclusive: factors.length === 0,
    detectionMethods,
    dataSources,
    modelVersion,
    confidence: mlConfidence,
    limitations,
    providerStatuses,
  });

  const verdictSummary = buildWebsiteAssessmentSummary({
    riskScore: preliminaryReport.overallRiskScore,
    riskCategory: preliminaryReport.riskCategory,
    factors,
    brandCheck,
    htmlAnalysis,
    rdapRes,
    sslDetails,
    providerStatuses,
    mlPrediction: mlRes.data || null,
  });

  const report = buildExplainableReport({
    factors,
    inconclusive: factors.length === 0,
    detectionMethods,
    dataSources,
    modelVersion,
    confidence: mlConfidence,
    limitations,
    providerStatuses,
    rawDetails: {
      url: fullUrl,
      finalUrl: fetchResult.finalUrl,
      domain: hostname,
      resolvedIp: ssrfCheck.resolvedIp,
      httpsEnabled: parsed.protocol === 'https:',
      httpStatus: fetchResult.status,
      redirectChain: fetchResult.redirectChain || [],
      sslDetails,
      dnsRecords,
      rdapSummary: rdapRes.data || null,
      securityHeaders,
      htmlAnalysis,
      homographDetected: /xn--/i.test(hostname),
      impersonatedBrand: brandCheck.impersonatedBrand,
      mlPrediction: mlRes.data || null,
      mlMaliciousProbability: mlMaliciousProb,
      mlCertainty: mlConfidence,
      websiteProfile,
      verdictSummary,
      ...(hasStoreInputs ? { storeName: storeName || null, discountClaimPercent: discountClaimPercent ?? null } : {}),
    },
  });

  return report;
}

module.exports = {
  analyzeWebsite,
  detectBrandImpersonation,
  inspectSslCertificate,
  lookupDnsRecords,
  analyzeSecurityHeaders,
  inspectHtmlPassive,
};
