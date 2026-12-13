const { assertSafeExternalUrl, safeFetchUrl } = require('../security/ssrfGuard');
const { analyzeWebsite } = require('./websiteIntelService');
const { buildExplainableReport } = require('./riskScoringService');

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'tiny.cc',
  'rebrand.ly',
]);

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
]);

const SUSPICIOUS_QUERY_PARAMS = new Set(['redirect', 'next', 'url', 'target', 'dest', 'cmd', 'exec', 'token', 'session', 'auth']);
const EXECUTABLE_EXTENSIONS = ['.exe', '.msi', '.bat', '.cmd', '.ps1', '.vbs', '.scr', '.apk', '.dmg', '.zip', '.rar'];

async function analyzeLink(rawUrl, userId = null, options = {}) {
  const { parsed } = await assertSafeExternalUrl(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const isShortened = SHORTENER_DOMAINS.has(host);

  const trackingParams = [];
  const suspiciousParams = [];
  for (const key of parsed.searchParams.keys()) {
    const lk = key.toLowerCase();
    if (TRACKING_PARAMS.has(lk)) trackingParams.push(key);
    if (SUSPICIOUS_QUERY_PARAMS.has(lk)) suspiciousParams.push(key);
  }

  let redirectChain = [];
  let expandedUrl = parsed.toString();

  if (!options.skipLiveFetch) {
    const fetched = await safeFetchUrl(parsed.toString(), { maxRedirects: 5, timeoutMs: 5000 });
    redirectChain = fetched.redirectChain || [];
    expandedUrl = fetched.finalUrl || parsed.toString();
  }

  const websiteReport = await analyzeWebsite(expandedUrl, userId, options);
  const factors = [...websiteReport.riskFactors];

  if (isShortened) {
    factors.push({
      code: 'SHORTENED_URL',
      title: 'Shortened Link Obfuscation',
      severity: 'medium',
      weight: 12,
      evidence: `Link uses URL shortener "${host}", masking the real destination (${expandedUrl}).`,
      source: 'link_analyzer',
    });
  }

  if (suspiciousParams.length > 0) {
    factors.push({
      code: 'SUSPICIOUS_QUERY_PARAMS',
      title: 'Suspicious Redirect or Token Query Parameters',
      severity: 'medium',
      weight: 12,
      evidence: `Found sensitive query parameters: ${suspiciousParams.join(', ')}.`,
      source: 'link_analyzer',
    });
  }

  const lowerExpanded = expandedUrl.toLowerCase();
  const redirectDomains = Array.from(
    new Set(
      [parsed.toString(), ...redirectChain.map((r) => r.from || r.url || r.to || r.location).filter(Boolean), expandedUrl]
        .map((u) => {
          try {
            return new URL(u).hostname.toLowerCase().replace(/^www\./, '');
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    )
  );
  const hasCrossDomainRedirect = redirectDomains.length > 1;
  if (hasCrossDomainRedirect && !isShortened) {
    factors.push({
      code: 'CROSS_DOMAIN_REDIRECT',
      title: 'Cross-Domain Redirect Detected',
      severity: 'medium',
      weight: 16,
      evidence: `Link redirects across different domains (${redirectDomains.join(' -> ')}).`,
      source: 'link_analyzer',
    });
  }

  const matchedDownloadExt = EXECUTABLE_EXTENSIONS.find((ext) => lowerExpanded.split('?')[0].endsWith(ext));
  if (matchedDownloadExt) {
    factors.push({
      code: 'DIRECT_DOWNLOAD_LINK',
      title: `Direct Archive/Executable Download (${matchedDownloadExt})`,
      severity: 'high',
      weight: 24,
      evidence: `Expanded URL points directly to a "${matchedDownloadExt}" file download.`,
      source: 'link_analyzer',
    });
  }

  if (trackingParams.length > 0) {
    factors.push({
      code: 'TRACKING_PARAMS_PRESENT',
      title: 'Marketing/Tracking Parameters Detected',
      severity: 'info',
      weight: 0,
      evidence: `Tracking parameters present: ${trackingParams.join(', ')}.`,
      source: 'link_analyzer',
    });
  }

  return buildExplainableReport({
    factors,
    detectionMethods: [...websiteReport.detectionMethods, 'redirect_chain_expansion', 'query_parameter_inspection'],
    dataSources: websiteReport.dataSources,
    modelVersion: websiteReport.modelVersion,
    confidence: websiteReport.confidence,
    limitations: websiteReport.limitations,
    providerStatuses: websiteReport.providerStatuses,
    rawDetails: {
      ...websiteReport.rawDetails,
      submittedUrl: parsed.toString(),
      expandedUrl,
      isShortened,
      redirectCount: redirectChain.length,
      redirectChain,
      redirectDomains,
      hasCrossDomainRedirect,
      trackingParams,
      suspiciousParams,
    },
  });
}

module.exports = {
  analyzeLink,
  SHORTENER_DOMAINS,
};
