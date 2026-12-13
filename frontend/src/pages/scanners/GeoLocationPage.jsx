import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { MapPin, Server, Globe, Shield, Loader2, Info } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function GeoLocationPage() {
  const [target, setTarget] = useState('');
  const [claimedCountry, setClaimedCountry] = useState('');
  const [loading, setLoading] = useState(false);
  const [geoReport, setGeoReport] = useState(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!target.trim()) {
      toast.error('Enter a public website URL, domain, or IP address.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.post('/scans/geolocation', {
        target: target.trim(),
        claimedCountry: claimedCountry.trim() || undefined,
      });
      setGeoReport(res.data.data.geoReport);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Server IP geo-location lookup failed.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MapPin className="w-6 h-6 text-cyan-400" /> Website IP &amp; Geo-Location Intelligence
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Inspect public server IPv4/IPv6 DNS resolution, PTR reverse DNS, CDN/proxy presence, ASN ownership, and datacenter country/region cleanly.
          </p>
        </div>

        <div className="p-3 rounded-xl border text-xs flex items-start gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
          <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            <strong>Privacy &amp; Neutrality Guarantee:</strong> Never requests browser GPS/device location, blocks private/internal IPs via SSRF policy, and never modifies Website/Domain risk scores just because a server is hosted abroad.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-1">
            <label className="block text-xs font-medium mb-1">Website URL, Domain, or Public IP *</label>
            <input
              type="text"
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="example.com or 1.1.1.1"
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Claimed Business Country (Optional Comparison)</label>
            <input
              type="text"
              value={claimedCountry}
              onChange={(e) => setClaimedCountry(e.target.value)}
              placeholder="e.g. Pakistan, United States"
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            {loading ? 'Resolving...' : 'Inspect Server Location'}
          </button>
        </form>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
            {error}
          </div>
        )}
      </div>

      {geoReport && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="surface-card p-5 space-y-2 text-xs">
            <div className="font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
              <Server className="w-4 h-4" /> Public DNS &amp; Network Identity
            </div>
            <div><strong>Target:</strong> <span className="font-mono break-all">{geoReport.hostname || geoReport.input}</span></div>
            <div><strong>Primary Public IP:</strong> <span className="font-mono">{geoReport.primaryIp || 'Unresolved'}</span></div>
            <div><strong>IPv4 Addresses:</strong> <span className="font-mono">{geoReport.ipv4Addresses?.join(', ') || 'None'}</span></div>
            <div><strong>IPv6 Addresses:</strong> <span className="font-mono break-all">{geoReport.ipv6Addresses?.join(', ') || 'None'}</span></div>
            <div><strong>PTR Reverse DNS:</strong> <span className="font-mono break-all">{geoReport.ptrRecords?.join(', ') || 'None'}</span></div>
            <div><strong>ASN / Organization:</strong> {geoReport.network?.asn} • {geoReport.network?.organization}</div>
            <div><strong>ISP:</strong> {geoReport.network?.isp}</div>
            {geoReport.network?.rdapRange && (
              <div><strong>RDAP Netblock:</strong> <span className="font-mono">{geoReport.network.rdapNetName || geoReport.network.rdapHandle} ({geoReport.network.rdapRange})</span></div>
            )}
          </div>

          <div className="surface-card p-5 space-y-2 text-xs">
            <div className="font-bold text-purple-400 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-4 h-4" /> Observed Server Geo-Location (Approximate)
            </div>
            <div><strong>Country:</strong> {geoReport.location?.country} {geoReport.location?.countryCode ? `(${geoReport.location.countryCode})` : ''}</div>
            <div><strong>Region / City:</strong> {geoReport.location?.region} / {geoReport.location?.city}</div>
            <div><strong>Timezone:</strong> {geoReport.location?.timezone}</div>
            {geoReport.location?.latitude !== null && geoReport.location?.longitude !== null && (
              <div>
                <strong>Approx. Coordinates:</strong>{' '}
                <span className="font-mono">{geoReport.location.latitude}, {geoReport.location.longitude}</span>
              </div>
            )}
            <div className="p-2.5 rounded-lg border mt-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
              <strong>CDN / Shared Hosting Context:</strong> {geoReport.cdnAssessment?.note}
            </div>
          </div>

          {geoReport.claimedComparison && (
            <div className="surface-card p-5 space-y-1.5 text-xs md:col-span-2">
              <div className="font-bold text-amber-400 uppercase tracking-wider">Claimed vs. Observed Location Comparison (Non-Penalizing)</div>
              <div><strong>Claimed Location:</strong> {geoReport.claimedComparison.claimedLocation}</div>
              <div><strong>Observed Server Location:</strong> {geoReport.claimedComparison.observedLocation}</div>
              <div style={{ color: 'var(--text-secondary)' }}>{geoReport.claimedComparison.interpretation}</div>
            </div>
          )}

          <div className="surface-card p-5 space-y-1.5 text-xs md:col-span-2">
            <div className="font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Info className="w-4 h-4 text-cyan-400" /> Provider Status &amp; Scope Limitations
            </div>
            <div className="font-mono" style={{ color: 'var(--text-secondary)' }}>
              DNS: {geoReport.providerStatuses?.dnsLookup} | ipwho.is: {geoReport.providerStatuses?.ipwhoIs} | RDAP IP: {geoReport.providerStatuses?.rdapIpRegistry}
            </div>
            <ul className="list-disc list-inside space-y-1" style={{ color: 'var(--text-secondary)' }}>
              {(geoReport.limitations || []).map((l, idx) => (
                <li key={idx}>{l}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
