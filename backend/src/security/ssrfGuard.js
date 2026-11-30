const dns = require('dns').promises;
const net = require('net');
const axios = require('axios');
const AppError = require('../utils/AppError');

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
]);

const ALLOWED_PORTS = new Set(['', '80', '443']);

function isPrivateOrReservedIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // Private 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 168) return true; // Private 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIPv6(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const v4Part = normalized.replace('::ffff:', '');
    if (net.isIPv4(v4Part)) return isPrivateOrReservedIPv4(v4Part);
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('ff')) return true; // Multicast
  return false;
}

function isBlockedIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIPv4(ip);
  if (version === 6) return isPrivateOrReservedIPv6(ip);
  return true;
}

async function assertSafeExternalUrl(rawUrl) {
  let parsed;
  try {
    const candidate = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    parsed = new URL(candidate);
  } catch {
    throw new AppError('Invalid URL format provided.', 400, 'INVALID_URL');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError('Only HTTP and HTTPS protocols are permitted.', 400, 'UNSAFE_PROTOCOL');
  }

  if (parsed.username || parsed.password) {
    throw new AppError('URLs containing embedded credentials are rejected for security.', 400, 'UNSAFE_URL_CREDENTIALS');
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new AppError('Non-standard network ports are blocked by SSRF policy.', 400, 'BLOCKED_PORT');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new AppError('Target hostname is blocked by SSRF protection.', 400, 'SSRF_BLOCKED_HOST');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new AppError('Private or reserved IP addresses cannot be scanned.', 400, 'SSRF_BLOCKED_IP');
    }
    return { parsed, resolvedIp: hostname, allIps: [hostname] };
  }

  let records = [];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    return { parsed, resolvedIp: null, allIps: [], dnsUnresolved: true };
  }

  if (!records.length) {
    return { parsed, resolvedIp: null, allIps: [], dnsUnresolved: true };
  }

  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new AppError('Domain resolves to a blocked private/internal IP address.', 400, 'SSRF_DNS_REBINDING_BLOCKED');
    }
  }

  return {
    parsed,
    resolvedIp: records[0].address,
    allIps: records.map((r) => r.address),
    dnsUnresolved: false,
  };
}

async function safeFetchUrl(rawUrl, { maxRedirects = 4, timeoutMs = 6000, maxBytes = 512 * 1024 } = {}) {
  let currentUrl = rawUrl;
  const redirectChain = [];
  let lastDns = null;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = await assertSafeExternalUrl(currentUrl);
    lastDns = check;
    if (check.dnsUnresolved) {
      return {
        finalUrl: check.parsed.toString(),
        redirectChain,
        status: null,
        headers: {},
        body: '',
        resolvedIp: null,
        dnsUnresolved: true,
        error: 'Domain DNS resolution failed',
      };
    }

    try {
      const response = await axios.get(check.parsed.toString(), {
        timeout: timeoutMs,
        maxRedirects: 0,
        maxContentLength: maxBytes,
        maxBodyLength: maxBytes,
        responseType: 'text',
        validateStatus: () => true,
        headers: {
          'User-Agent': 'AI-Website-Detector-PassiveScanner/1.0 (+security-analysis)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        },
      });

      const isRedirect = response.status >= 300 && response.status < 400 && response.headers.location;
      if (isRedirect) {
        const nextUrl = new URL(response.headers.location, check.parsed.toString()).toString();
        redirectChain.push({
          from: check.parsed.toString(),
          to: nextUrl,
          status: response.status,
        });
        currentUrl = nextUrl;
        continue;
      }

      const body = typeof response.data === 'string' ? response.data.slice(0, maxBytes) : '';
      return {
        finalUrl: check.parsed.toString(),
        redirectChain,
        status: response.status,
        headers: response.headers || {},
        body,
        resolvedIp: check.resolvedIp,
        allIps: check.allIps,
        dnsUnresolved: false,
      };
    } catch (err) {
      return {
        finalUrl: check.parsed.toString(),
        redirectChain,
        status: null,
        headers: {},
        body: '',
        resolvedIp: check.resolvedIp,
        allIps: check.allIps,
        dnsUnresolved: false,
        error: err.code || err.message,
      };
    }
  }

  return {
    finalUrl: currentUrl,
    redirectChain,
    status: null,
    headers: {},
    body: '',
    resolvedIp: lastDns?.resolvedIp || null,
    dnsUnresolved: false,
    error: `Exceeded maximum redirect limit (${maxRedirects})`,
  };
}

module.exports = {
  isBlockedIp,
  assertSafeExternalUrl,
  safeFetchUrl,
};
