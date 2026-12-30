import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Activity, RefreshCw, Trash2, Pause, Play, ShieldCheck, Bell } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function WebsiteMonitoringPage() {
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [inAppAlerts, setInAppAlerts] = useState(true);
  const [consentGranted, setConsentGranted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingId, setCheckingId] = useState(null);

  const { data: sites = [], isLoading, refetch } = useQuery({
    queryKey: ['monitored-sites'],
    queryFn: async () => (await apiClient.get('/monitoring')).data.data.sites || [],
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!consentGranted) {
      toast.error('Please confirm consent for automated periodic website checks.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/monitoring', {
        url,
        label,
        intervalMinutes: Number(intervalMinutes),
        emailAlerts,
        inAppAlerts,
        consentGranted: true,
      });
      toast.success('Website added to scheduled monitoring');
      setUrl('');
      setLabel('');
      setConsentGranted(false);
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (site) => {
    try {
      await apiClient.patch(`/monitoring/${site._id}`, { isActive: !site.isActive });
      toast.success(site.isActive ? 'Monitoring paused' : 'Monitoring resumed');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleManualCheck = async (id) => {
    setCheckingId(id);
    try {
      await apiClient.post(`/monitoring/${id}/check`);
      toast.success('Website re-scanned cleanly');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCheckingId(null);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiClient.delete(`/monitoring/${id}`);
      toast.success('Removed from monitoring');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="w-6 h-6 text-cyan-400" /> Automatic Website Monitoring
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Schedule consent-based passive security rescans for public websites to track risk score shifts, SSL expiration, and availability changes.
          </p>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Public Website URL *</label>
              <input
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Label (Optional)</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Company Portal"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Check Interval</label>
              <select
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                <option value={1440}>Every 24 hours (Vercel Hobby Built-in Cron)</option>
                <option value={360}>Every 6 hours (Requires GitHub Actions Monitor Cron)</option>
                <option value={60}>Every 1 hour (Requires GitHub Actions Monitor Cron)</option>
                <option value={15}>Every 15 minutes (Requires External / Actions Scheduler)</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
            <strong className="text-cyan-400">Free-Plan Scheduling Disclosure:</strong> Built-in Vercel Hobby cron executes once per day (00:00 UTC). Sub-daily intervals (15m / 1h / 6h) run when the configured GitHub Actions scheduler (<code className="font-mono">monitor-cron.yml</code>) or <strong>Check Now</strong> is triggered.
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={inAppAlerts} onChange={(e) => setInAppAlerts(e.target.checked)} />
              <span>Send In-App Notifications on change or high risk</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={emailAlerts} onChange={(e) => setEmailAlerts(e.target.checked)} />
              <span>Send Email Alert via configured SMTP/HTTPS provider</span>
            </label>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            <input type="checkbox" checked={consentGranted} onChange={(e) => setConsentGranted(e.target.checked)} className="mt-0.5" />
            <span>
              <strong>Explicit Consent Required:</strong> I authorize AI Website Detector to perform periodic passive HTTP/TLS/DNS checks on this public website at my chosen interval. Private/local network hosts are blocked by SSRF protections.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? 'Scheduling & Running Baseline...' : 'Enable Website Monitoring'}
          </button>
        </form>
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Bell className="w-4 h-4 text-cyan-400" /> Monitored Websites ({sites.length})
        </h2>

        {isLoading ? (
          <div className="surface-card p-6 text-sm">Loading monitored websites...</div>
        ) : !sites.length ? (
          <div className="surface-card p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
            No websites are currently scheduled for monitoring.
          </div>
        ) : (
          sites.map((site) => (
            <div key={site._id} className="surface-card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-base break-all">{site.label || site.domain}</span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        site.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-600/30 text-slate-300'
                      }`}
                    >
                      {site.isActive ? 'Active' : 'Paused'}
                    </span>
                    {site.lastRiskCategory && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
                        {site.lastRiskScore !== null && site.lastRiskScore !== undefined ? `${site.lastRiskScore}/100` : 'Inconclusive'} • {site.lastRiskCategory}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono mt-1 break-all" style={{ color: 'var(--text-secondary)' }}>
                    {site.url} • Interval: {site.intervalMinutes}m • Last Checked:{' '}
                    {site.lastCheckedAt ? new Date(site.lastCheckedAt).toLocaleString() : 'Pending'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleManualCheck(site._id)}
                    disabled={checkingId === site._id}
                    className="px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingId === site._id ? 'animate-spin' : ''}`} />
                    Check Now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggle(site)}
                    className="px-3 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {site.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {site.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(site._id)}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                    aria-label="Delete monitor"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {site.history?.length > 0 && (
                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                    Recent Check Timeline
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto text-xs">
                    {site.history.slice(0, 6).map((h, i) => (
                      <div key={i} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg" style={{ backgroundColor: 'var(--bg-deep)' }}>
                        <span className="font-mono">
                          {new Date(h.checkedAt).toLocaleString()} — {h.riskScore !== null && h.riskScore !== undefined ? `${h.riskScore}/100` : 'Inconclusive'} ({h.riskCategory})
                        </span>
                        <span style={{ color: h.changed ? '#fbbf24' : 'var(--text-secondary)' }}>{h.changeSummary}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
