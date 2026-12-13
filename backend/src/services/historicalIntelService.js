const axios = require('axios');
const { Scan } = require('../models');
const { assertSafeExternalUrl } = require('../security/ssrfGuard');
const { fetchRdapDomain } = require('../providers/threatIntelProviders');
const AppError = require('../utils/AppError');

async function fetchCrtShHistory(domain) {
  try {
    const res = await axios.get(`https://crt.sh/?q=${encodeURIComponent(domain)}&output=json`, {
      timeout: 5500,
      headers: { Accept: 'application/json', 'User-Agent': 'AI-Website-Detector/1.0' },
    });
    const list = Array.isArray(res.data) ? res.data : [];
    const seen = new Set();
    const entries = [];
    for (const row of list) {
      const key = `${row.issuer_name || ''}|${row.not_before || ''}|${row.common_name || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({
        commonName: row.common_name || domain,
        issuer: row.issuer_name || 'Unknown CA',
        notBefore: row.not_before || null,
        notAfter: row.not_after || null,
      });
      if (entries.length >= 12) break;
    }
    return { status: 'ok', count: list.length, entries };
  } catch (err) {
    return { status: 'unavailable', reason: err.message, count: 0, entries: [] };
  }
}

async function fetchWaybackArchiveSummary(domain) {
  try {
    const res = await axios.get('https://web.archive.org/cdx/search/cdx', {
      params: {
        url: domain,
        output: 'json',
        fl: 'timestamp,statuscode,original',
        collapse: 'timestamp:6',
        limit: 12,
      },
      timeout: 5500,
      headers: { 'User-Agent': 'AI-Website-Detector/1.0' },
    });
    const rows = Array.isArray(res.data) && res.data.length > 1 ? res.data.slice(1) : [];
    const snapshots = rows.map(([ts, statuscode, original]) => ({
      timestamp: ts,
      dateIso:
        ts && ts.length >= 8 ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}` : null,
      statusCode: statuscode,
      originalUrl: original,
    }));
    return {
      status: 'ok',
      snapshotCount: snapshots.length,
      earliestSnapshot: snapshots[0]?.dateIso || null,
      latestSnapshot: snapshots[snapshots.length - 1]?.dateIso || null,
      snapshots,
    };
  } catch (err) {
    return { status: 'unavailable', reason: err.message, snapshotCount: 0, snapshots: [] };
  }
}

async function inspectWebsiteHistory({ targetUrl, userId = null }) {
  if (!targetUrl) throw new AppError('Website URL or domain is required.', 400, 'VALIDATION_ERROR');
  const ssrf = await assertSafeExternalUrl(targetUrl);
  const domain = ssrf.parsed.hostname.toLowerCase().replace(/^www\./, '');

  const scanFilter = {
    scanType: { $in: ['website', 'domain', 'link', 'universal'] },
    $or: [{ normalizedTarget: domain }, { target: new RegExp(domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }],
  };
  if (userId) scanFilter.userId = userId;

  const [localScans, rdapRes, crtRes, waybackRes] = await Promise.all([
    Scan.find(scanFilter).sort({ createdAt: -1 }).limit(20).select('scanType riskScore riskCategory createdAt target').lean(),
    fetchRdapDomain(domain, userId),
    fetchCrtShHistory(domain),
    fetchWaybackArchiveSummary(domain),
  ]);

  const sourcesAvailable = [
    ...(localScans.length ? ['mongodb_scan_history'] : []),
    ...(rdapRes.status === 'ok' ? ['rdap_registry'] : []),
    ...(crtRes.status === 'ok' ? ['crt_sh_ct_logs'] : []),
    ...(waybackRes.status === 'ok' ? ['wayback_cdx_archive'] : []),
  ];

  const timeline = [];
  if (rdapRes.data?.registrationDate) {
    timeline.push({ date: rdapRes.data.registrationDate, event: `Domain registered via RDAP (${rdapRes.data.registrar || 'Registrar N/A'})`, source: 'rdap' });
  }
  if (waybackRes.earliestSnapshot) {
    timeline.push({ date: waybackRes.earliestSnapshot, event: `Earliest public archive snapshot found (${waybackRes.snapshotCount} sampled)`, source: 'wayback' });
  }
  if (crtRes.entries?.[0]?.notBefore) {
    timeline.push({ date: crtRes.entries[0].notBefore, event: `Certificate log entry (${crtRes.entries[0].issuer})`, source: 'crt.sh' });
  }
  localScans.slice(0, 5).forEach((s) => {
    timeline.push({
      date: s.createdAt,
      event: `Platform ${s.scanType} scan: ${s.riskScore !== null ? `${s.riskScore}/100` : 'Inconclusive'} (${s.riskCategory})`,
      source: 'local_history',
    });
  });
  timeline.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  return {
    domain,
    normalizedUrl: ssrf.parsed.toString(),
    localHistoryCount: localScans.length,
    localRiskTrend: localScans.map((s) => ({
      scanId: s._id,
      scanType: s.scanType,
      riskScore: s.riskScore,
      riskCategory: s.riskCategory,
      scannedAt: s.createdAt,
    })),
    rdapSummary: rdapRes.data || null,
    certificateLogs: crtRes,
    waybackArchive: waybackRes,
    timeline,
    sourcesAvailable,
    limitations: [
      ...(rdapRes.status !== 'ok' ? [`RDAP: ${rdapRes.reason}`] : []),
      ...(crtRes.status !== 'ok' ? [`Certificate Transparency (crt.sh): ${crtRes.reason}`] : []),
      ...(waybackRes.status !== 'ok' ? [`Archive CDX: ${waybackRes.reason}`] : []),
      'Historical snapshots and CT logs do not guarantee continuous safety if domain ownership changes.',
    ],
  };
}

module.exports = {
  inspectWebsiteHistory,
  fetchCrtShHistory,
  fetchWaybackArchiveSummary,
};
