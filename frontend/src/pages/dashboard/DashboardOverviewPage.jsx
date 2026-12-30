import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import {
  Activity,
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  HelpCircle,
  TrendingUp,
  Sparkles,
  Globe,
  Link2,
  MessageSquareWarning,
  ArrowRight,
  Bell,
  QrCode,
} from 'lucide-react';
import apiClient from '../../services/apiClient';
import RiskBadge from '../../components/common/RiskBadge';

const PIE_COLORS = ['#22C55E', '#06B6D4', '#F59E0B', '#EF4444', '#64748B'];

export default function DashboardOverviewPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => {
      const res = await apiClient.get('/dashboard/stats');
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-800/40" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-800/40" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="surface-card p-8 text-center space-y-3">
        <p className="text-red-300 text-sm">Failed to load dashboard statistics from MongoDB.</p>
        <button type="button" onClick={() => refetch()} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  const { totals, threatDistribution, weeklyActivity, monthlyTrends, recentScans, latestNotifications, recommendations } = data;

  const statCards = [
    { label: 'Total Scans', value: totals.totalScans, icon: Activity, color: 'text-blue-400' },
    { label: 'Low-Risk Scans', value: totals.lowRiskScans, icon: ShieldCheck, color: 'text-emerald-400' },
    { label: 'Moderate Risk', value: totals.moderateRiskScans ?? 0, icon: AlertTriangle, color: 'text-yellow-400' },
    { label: 'Suspicious Scans', value: totals.suspiciousScans, icon: AlertTriangle, color: 'text-amber-400' },
    { label: 'High-Risk Scans', value: totals.highRiskScans, icon: ShieldAlert, color: 'text-red-400' },
    { label: 'Inconclusive', value: totals.inconclusiveScans, icon: HelpCircle, color: 'text-slate-400' },
    { label: 'Web & Link Scans', value: totals.webAndLinkScans ?? 0, icon: TrendingUp, color: 'text-cyan-400' },
    { label: 'QR & Brand Checks', value: totals.qrAndBrandScans ?? 0, icon: QrCode, color: 'text-purple-400' },
  ];

  const nonZeroPie = threatDistribution.filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="surface-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Personal Security Overview</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Live metrics computed directly from your verified MongoDB scan records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/dashboard/universal" className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" /> Universal Scanner
          </Link>
          <Link to="/dashboard/website" className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40" style={{ borderColor: 'var(--border-subtle)' }}>
            <Globe className="w-4 h-4 text-cyan-400" /> Website
          </Link>
          <Link to="/dashboard/link" className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40" style={{ borderColor: 'var(--border-subtle)' }}>
            <Link2 className="w-4 h-4 text-purple-400" /> Link
          </Link>
          <Link to="/dashboard/message" className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40" style={{ borderColor: 'var(--border-subtle)' }}>
            <MessageSquareWarning className="w-4 h-4 text-amber-400" /> SMS/WhatsApp
          </Link>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="surface-card p-4 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium leading-tight" style={{ color: 'var(--text-secondary)' }}>
                  {c.label}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${c.color}`} />
              </div>
              <div className="text-2xl font-extrabold font-mono">{c.value}</div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        <div className="surface-card p-5 space-y-3 min-w-0 overflow-hidden">
          <h2 className="text-sm font-bold">Threat Distribution</h2>
          <div className="h-56">
            {nonZeroPie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                No scans recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={nonZeroPie} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                    {nonZeroPie.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="surface-card p-5 space-y-3 min-w-0 overflow-hidden">
          <h2 className="text-sm font-bold">Weekly Scan Activity</h2>
          <div className="h-56">
            {weeklyActivity.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                No activity in the past 7 days.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="scans" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="highRisk" fill="#EF4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="surface-card p-5 space-y-3 min-w-0 overflow-hidden md:col-span-2 xl:col-span-1">
          <h2 className="text-sm font-bold">Monthly Risk Trend</h2>
          <div className="h-56">
            {monthlyTrends.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                No 30-day trend data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="avgRisk" stroke="#06B6D4" fill="rgba(6,182,212,0.2)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Scans, Notifications & Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Recent Scans</h2>
            <Link to="/dashboard/history" className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1">
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {recentScans.length === 0 ? (
            <div className="p-6 text-center text-xs rounded-xl border" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
              You haven&apos;t run any scans yet. Launch the Universal AI Scanner to begin.
            </div>
          ) : (
            <div className="space-y-2">
              {recentScans.map((s) => (
                <Link
                  key={s._id}
                  to={`/dashboard/history/${s._id}`}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 rounded-xl border hover:border-cyan-500/40 transition"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold uppercase text-cyan-400">{s.scanType}</div>
                    <div className="text-sm font-medium truncate">{s.target}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {new Date(s.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <RiskBadge category={s.riskCategory} score={s.riskScore} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6 min-w-0">
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Bell className="w-4 h-4 text-cyan-400" /> Latest Notifications
            </h2>
            {latestNotifications.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                No notifications yet.
              </p>
            ) : (
              <div className="space-y-2">
                {latestNotifications.slice(0, 4).map((n) => (
                  <div key={n._id} className="p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                    <div className="font-semibold">{n.title}</div>
                    <div className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>{n.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-bold">Security Recommendations</h2>
            <ul className="space-y-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
