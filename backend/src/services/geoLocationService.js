const dns = require('dns').promises;
const net = require('net');
const axios = require('axios');
const { assertSafeExternalUrl, isBlockedIp } = require('../security/ssrfGuard');
const AppError = require('../utils/AppError');

const GEO_CACHE_TTL_MS = 15 * 60 * 1000;
const geoCache = new Map();

const CDN_PROXY_PATTERNS = [
  { name: 'Cloudflare', regex: /cloudflare/i },
  { name: 'Amazon CloudFront / AWS', regex: /cloudfront|amazonaws|amazon\.com/i },
  { name: 'Akamai', regex: /akamai|akamaitechnologies/i },
  { name: 'Fastly', regex: /fastly/i },
  { name: 'Google Cloud / Google LLC', regex: /google|googleusercontent|1e100\.net/i },
  { name: 'Microsoft Azure', regex: /azure|microsoft/i },
  { name: 'Vercel', regex: /vercel|vercel-dns/i },
  { name: 'Netlify', regex: /netlify/i },
  { name: 'DigitalOcean', regex: /digitalocean/i },
  { name: 'Incapsula / Imperva', regex: /incapsula|imperva/i },
  { name: 'Sucuri', regex: /sucuri/i },
];

function detectCdnOrProxy({ org = '', isp = '', ptrRecords = [], domain = '' }) {
  const haystack = `${org} ${isp} ${ptrRecords.join(' ')} ${domain}`;
  const matched = CDN_PROXY_PATTERNS.filter((p) => p.regex.test(haystack)).map((p) => p.name);
  return {
    isCdnOrSharedProxy: matched.length > 0,
    matchedInfrastructure: matched,
    note:
      matched.length > 0
        ? `Traffic routes through shared cloud/CDN infrastructure (${matched.join(', ')}); IP geo-location reflects the edge or datacenter node rather than a private business office.`
        : 'Direct hosting IP resolved without an obvious major CDN signature; geo-location remains approximate to ISP/datacenter PoP.',
  };
}

async function fetchIpWhoIs(ip) {
  try {
    const res = await axios.get(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      timeout: 4500,
      headers: { Accept: 'application/json', 'User-Agent': 'AI-Website-Detector/1.0' },
    });
    const d = res.data || {};
    if (d.success === false) {
      return { status: 'unavailable', reason: d.message || 'Provider rejected IP lookup', data: null };
    }
    return {
      status: 'ok',
      data: {
        country: d.country || null,
        countryCode: d.country_code || null,
        region: d.region || null,
        city: d.city || null,
        latitude: typeof d.latitude === 'number' ? d.latitude : null,
        longitude: typeof d.longitude === 'number' ? d.longitude : null,
        timezone: d.timezone?.id || null,
        asn: d.connection?.asn ? `AS${d.connection.asn}` : null,
        org: d.connection?.org || null,
        isp: d.connection?.isp || null,
        connectionDomain: d.connection?.domain || null,
      },
    };
  } catch (err) {
    return { status: 'unavailable', reason: err.message, data: null };
  }
}

async function fetchRdapIpRegistry(ip) {
  try {
    const res = await axios.get(`https://rdap.org/ip/${encodeURIComponent(ip)}`, {
      timeout: 4500,
      headers: { Accept: 'application/rdap+json, application/json', 'User-Agent': 'AI-Website-Detector/1.0' },
    });
    const d = res.data || {};
    return {
      status: 'ok',
      data: {
        handle: d.handle || null,
        name: d.name || null,
        country: d.country || null,
        type: d.type || null,
        startAddress: d.startAddress || null,
        endAddress: d.endAddress || null,
        cidr: Array.isArray(d.cidr0_cidrs)
          ? d.cidr0_cidrs.map((c) => `${c.v4prefix || c.v6prefix}/${c.length}`).join(', ')
          : null,
      },
    };
  } catch (err) {
    return { status: 'unavailable', reason: err.message, data: null };
  }
}

async function lookupWebsiteGeoLocation({ target, claimedCountry = '', skipExternalInTest = true }) {
  const raw = String(target || '').trim();
  if (!raw) throw new AppError('Website URL, domain, or public IPv4/IPv6 address is required.', 400, 'VALIDATION_ERROR');

  const isDirectIp = Boolean(net.isIP(raw));
  let hostname = raw;
  let normalizedTarget = raw;
  let ipv4Addresses = [];
  let ipv6Addresses = [];
  let primaryIp = null;

  if (isDirectIp) {
    if (isBlockedIp(raw)) {
      throw new AppError('Private, loopback, link-local, or reserved IP addresses cannot be geolocated.', 400, 'SSRF_BLOCKED_IP');
    }
    primaryIp = raw;
    if (net.isIPv4(raw)) ipv4Addresses = [raw];
    else ipv6Addresses = [raw];
  } else {
    const ssrf = await assertSafeExternalUrl(raw);
    hostname = ssrf.parsed.hostname.toLowerCase();
    normalizedTarget = ssrf.parsed.toString();

    const [v4, v6] = await Promise.all([
      dns.resolve4(hostname).catch(() => []),
      dns.resolve6(hostname).catch(() => []),
    ]);
    ipv4Addresses = (v4 || []).filter((ip) => !isBlockedIp(ip));
    ipv6Addresses = (v6 || []).filter((ip) => !isBlockedIp(ip));
    primaryIp = ipv4Addresses[0] || ipv6Addresses[0] || (ssrf.resolvedIp && !isBlockedIp(ssrf.resolvedIp) ? ssrf.resolvedIp : null);
    if (!primaryIp && (v4?.length || v6?.length || ssrf.resolvedIp)) {
      throw new AppError('Resolved IP address belongs to a private or reserved network range.', 400, 'SSRF_BLOCKED_IP');
    }
  }

  let ptrRecords = [];
  if (primaryIp) {
    ptrRecords = await dns.reverse(primaryIp).catch(() => []);
  }

  let whoIsRes = { status: 'unavailable', reason: 'No public IP resolved', data: null };
  let rdapRes = { status: 'unavailable', reason: 'No public IP resolved', data: null };

  if (primaryIp) {
    const cacheKey = primaryIp;
    const cached = geoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      whoIsRes = cached.whoIsRes;
      rdapRes = cached.rdapRes;
    } else if (process.env.NODE_ENV === 'test' && skipExternalInTest && !axios.defaults.adapter?.name?.includes('mock')) {
      whoIsRes = { status: 'skipped_test_mode', reason: 'External geo lookup disabled by default in isolated test runs.', data: null };
      rdapRes = { status: 'skipped_test_mode', reason: 'External RDAP IP lookup disabled in isolated test runs.', data: null };
    } else {
      [whoIsRes, rdapRes] = await Promise.all([fetchIpWhoIs(primaryIp), fetchRdapIpRegistry(primaryIp)]);
      if (whoIsRes.status === 'ok' || rdapRes.status === 'ok') {
        geoCache.set(cacheKey, {
          whoIsRes,
          rdapRes,
          expiresAt: Date.now() + GEO_CACHE_TTL_MS,
        });
      }
    }
  }

  const geo = whoIsRes.data || {};
  const rdap = rdapRes.data || {};
  const observedCountry = geo.country || rdap.country || null;
  const cdnAssessment = detectCdnOrProxy({
    org: geo.org || rdap.name || '',
    isp: geo.isp || '',
    ptrRecords,
    domain: isDirectIp ? '' : hostname,
  });

  let claimedComparison = null;
  const cleanClaimed = String(claimedCountry || '').trim();
  if (cleanClaimed) {
    const matchesCountry =
      observedCountry &&
      (observedCountry.toLowerCase().includes(cleanClaimed.toLowerCase()) ||
        cleanClaimed.toLowerCase().includes(observedCountry.toLowerCase()) ||
        (geo.countryCode && geo.countryCode.toLowerCase() === cleanClaimed.toLowerCase()));
    claimedComparison = {
      claimedLocation: cleanClaimed,
      observedLocation: [geo.city, geo.region, observedCountry].filter(Boolean).join(', ') || 'Unavailable',
      matches: Boolean(matchesCountry),
      fraudPenaltyApplied: false,
      interpretation: !observedCountry
        ? 'Could not compare locations because external server IP geo-location metadata is unavailable.'
        : matchesCountry
          ? `Observed server country (${observedCountry}) aligns with claimed location (${cleanClaimed}).`
          : `Observed hosting country (${observedCountry}) differs from claimed location (${cleanClaimed}). Note: International cloud hosting or global CDNs commonly host legitimate websites outside their local country; cross-border hosting is NOT treated as fraud.`,
    };
  }

  return {
    input: raw,
    normalizedTarget,
    hostname: isDirectIp ? null : hostname,
    inputType: isDirectIp ? (net.isIPv6(raw) ? 'ipv6' : 'ipv4') : 'domain_or_url',
    primaryIp,
    ipv4Addresses,
    ipv6Addresses,
    ptrRecords,
    location: {
      country: observedCountry || 'Unavailable',
      countryCode: geo.countryCode || rdap.country || null,
      region: geo.region || 'Unavailable',
      city: geo.city || 'Unavailable',
      latitude: geo.latitude ?? null,
      longitude: geo.longitude ?? null,
      timezone: geo.timezone || 'Unavailable',
      accuracyScope: 'Approximate server/datacenter network location only (not physical user or office address)',
    },
    network: {
      asn: geo.asn || 'Unavailable',
      organization: geo.org || rdap.name || 'Unavailable',
      isp: geo.isp || 'Unavailable',
      connectionDomain: geo.connectionDomain || null,
      rdapHandle: rdap.handle || null,
      rdapNetName: rdap.name || null,
      rdapRange: rdap.startAddress && rdap.endAddress ? `${rdap.startAddress} - ${rdap.endAddress}` : null,
      rdapCidr: rdap.cidr || null,
    },
    cdnAssessment,
    claimedComparison,
    providerStatuses: {
      dnsLookup: primaryIp ? 'ok' : 'unresolved',
      ipwhoIs: whoIsRes.status,
      rdapIpRegistry: rdapRes.status,
    },
    privacyGuarantee: 'Inspects public hosting/server infrastructure only. Never requests user GPS or device geolocation.',
    limitations: [
      ...(whoIsRes.status !== 'ok' ? [`IP Geo Provider (ipwho.is): ${whoIsRes.reason}`] : []),
      ...(rdapRes.status !== 'ok' ? [`IP RDAP Registry: ${rdapRes.reason}`] : []),
      'Server IP geo-location identifies the hosting datacenter or CDN PoP, never a private residential address, and does not influence Website/Domain risk scores.',
    ],
  };
}

function clearGeoCache() {
  geoCache.clear();
}

module.exports = {
  lookupWebsiteGeoLocation,
  detectCdnOrProxy,
  clearGeoCache,
};
