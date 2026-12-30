const config = require('../config/env');
const { executeProviderRequest, unavailableProvider } = require('./baseProvider');

async function checkGoogleSafeBrowsing(url, userId = null) {
  const apiKey = config.providers.googleSafeBrowsingApiKey;
  if (!apiKey) {
    return unavailableProvider('google_safe_browsing', 'GOOGLE_SAFE_BROWSING_API_KEY is not configured.');
  }

  const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    client: { clientId: 'ai-website-detector', clientVersion: '1.0.0' },
    threatInfo: {
      threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
      platformTypes: ['ANY_PLATFORM'],
      threatEntryTypes: ['URL'],
      threatEntries: [{ url }],
    },
  };

  const res = await executeProviderRequest({
    provider: 'google_safe_browsing',
    endpoint,
    method: 'POST',
    data: payload,
    cacheKey: `gsb:${url}`,
    userId,
  });

  if (res.status !== 'ok') return res;
  const matches = res.data?.matches || [];
  return {
    ...res,
    data: {
      flagged: matches.length > 0,
      matches: matches.map((m) => ({ threatType: m.threatType, platformType: m.platformType })),
    },
  };
}

async function checkVirusTotalUrl(url, userId = null) {
  const apiKey = config.providers.virusTotalApiKey;
  if (!apiKey) {
    return unavailableProvider('virustotal', 'VIRUSTOTAL_API_KEY is not configured.');
  }

  const urlId = Buffer.from(url).toString('base64').replace(/=+$/, '');
  const res = await executeProviderRequest({
    provider: 'virustotal',
    endpoint: `https://www.virustotal.com/api/v3/urls/${urlId}`,
    headers: { 'x-apikey': apiKey },
    treat404AsNotFound: true,
    cacheKey: `vt:url:${urlId}`,
    userId,
  });

  if (res.status === 'not_found') {
    return {
      ...res,
      data: {
        knownRecord: false,
        malicious: 0,
        suspicious: 0,
        harmless: 0,
        undetected: 0,
        note: 'URL has no prior analysis record in VirusTotal (HTTP 404).',
      },
    };
  }
  if (res.status !== 'ok') return res;
  const stats = res.data?.data?.attributes?.last_analysis_stats || null;
  return {
    ...res,
    data: stats
      ? {
          knownRecord: true,
          malicious: stats.malicious || 0,
          suspicious: stats.suspicious || 0,
          harmless: stats.harmless || 0,
          undetected: stats.undetected || 0,
        }
      : null,
  };
}

async function checkVirusTotalFileHash(sha256Hash, userId = null) {
  const apiKey = config.providers.virusTotalApiKey;
  if (!apiKey) {
    return unavailableProvider('virustotal_file', 'VIRUSTOTAL_API_KEY is not configured.');
  }

  const res = await executeProviderRequest({
    provider: 'virustotal_file',
    endpoint: `https://www.virustotal.com/api/v3/files/${sha256Hash}`,
    headers: { 'x-apikey': apiKey },
    treat404AsNotFound: true,
    cacheKey: `vt:file:${sha256Hash}`,
    userId,
  });

  if (res.status === 'not_found') {
    return {
      ...res,
      data: {
        knownRecord: false,
        malicious: 0,
        suspicious: 0,
        harmless: 0,
        undetected: 0,
      },
    };
  }
  if (res.status !== 'ok') return res;
  const stats = res.data?.data?.attributes?.last_analysis_stats || null;
  return {
    ...res,
    data: stats
      ? {
          knownRecord: true,
          malicious: stats.malicious || 0,
          suspicious: stats.suspicious || 0,
          harmless: stats.harmless || 0,
          undetected: stats.undetected || 0,
          typeDescription: res.data?.data?.attributes?.type_description || null,
        }
      : null,
  };
}

async function checkUrlhaus(urlOrHost, userId = null) {
  const apiKey = config.providers.urlhausApiKey;
  if (!apiKey) {
    return unavailableProvider('urlhaus', 'URLHAUS_API_KEY is not configured.');
  }
  const res = await executeProviderRequest({
    provider: 'urlhaus',
    endpoint: 'https://urlhaus-api.abuse.ch/v1/url/',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Auth-Key': apiKey,
    },
    data: `url=${encodeURIComponent(urlOrHost)}`,
    timeoutMs: 4500,
    retries: 0,
    cacheKey: `urlhaus:${urlOrHost}`,
    userId,
  });

  if (res.status !== 'ok') return res;
  return {
    ...res,
    data: {
      queryStatus: res.data?.query_status || 'unknown',
      listed: res.data?.query_status === 'ok',
      threat: res.data?.threat || null,
      tags: res.data?.tags || [],
    },
  };
}

async function checkAbuseIpDb(ipAddress, userId = null) {
  const apiKey = config.providers.abuseIpDbApiKey;
  if (!apiKey) {
    return unavailableProvider('abuseipdb', 'ABUSEIPDB_API_KEY is not configured.');
  }
  if (!ipAddress) {
    return unavailableProvider('abuseipdb', 'No resolved public IP address available.');
  }

  const res = await executeProviderRequest({
    provider: 'abuseipdb',
    endpoint: `https://api.abuseipdb.com/api/v2/check?ipAddress=${encodeURIComponent(ipAddress)}&maxAgeInDays=90`,
    headers: { Key: apiKey, Accept: 'application/json' },
    cacheKey: `abuseip:${ipAddress}`,
    userId,
  });

  if (res.status !== 'ok') return res;
  const d = res.data?.data || {};
  return {
    ...res,
    data: {
      abuseConfidenceScore: d.abuseConfidenceScore ?? 0,
      totalReports: d.totalReports ?? 0,
      isp: d.isp || null,
      countryCode: d.countryCode || null,
      usageType: d.usageType || null,
    },
  };
}

async function fetchRdapDomain(domain, userId = null) {
  if (config.isTest) {
    return unavailableProvider('rdap', 'External RDAP lookup skipped in offline test mode.');
  }
  const cleanDomain = domain.replace(/^www\./i, '').toLowerCase();
  const res = await executeProviderRequest({
    provider: 'rdap',
    endpoint: `https://rdap.org/domain/${encodeURIComponent(cleanDomain)}`,
    timeoutMs: 5000,
    retries: 0,
    cacheKey: `rdap:${cleanDomain}`,
    cacheTtlMs: 30 * 60 * 1000,
    userId,
  });

  if (res.status !== 'ok') return res;
  const events = Array.isArray(res.data?.events) ? res.data.events : [];
  const registration = events.find((e) => e.eventAction === 'registration')?.eventDate || null;
  const expiration = events.find((e) => e.eventAction === 'expiration')?.eventDate || null;
  const lastChanged = events.find((e) => e.eventAction === 'last changed')?.eventDate || null;

  let ageDays = null;
  if (registration) {
    ageDays = Math.max(0, Math.floor((Date.now() - new Date(registration).getTime()) / (1000 * 60 * 60 * 24)));
  }

  const entities = Array.isArray(res.data?.entities) ? res.data.entities : [];
  const registrarEntity = entities.find((e) => Array.isArray(e.roles) && e.roles.includes('registrar'));
  const registrarName = registrarEntity?.vcardArray?.[1]?.find((f) => f[0] === 'fn')?.[3] || null;

  return {
    ...res,
    data: {
      domain: cleanDomain,
      registrationDate: registration,
      expirationDate: expiration,
      lastChangedDate: lastChanged,
      ageDays,
      registrar: registrarName,
      status: res.data?.status || [],
    },
  };
}

module.exports = {
  checkGoogleSafeBrowsing,
  checkVirusTotalUrl,
  checkVirusTotalFileHash,
  checkUrlhaus,
  checkAbuseIpDb,
  fetchRdapDomain,
};
