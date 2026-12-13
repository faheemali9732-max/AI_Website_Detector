import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Shield, Users, Flag, Activity, Cpu, Megaphone } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function AdminPanelPage() {
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');

  const { data: analytics } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: async () => (await apiClient.get('/admin/analytics')).data.data,
  });

  const { data: usersData, refetch: refetchUsers } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await apiClient.get('/admin/users')).data.data.users,
  });

  const { data: reportsData, refetch: refetchReports } = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => (await apiClient.get('/admin/reports')).data.data.reports,
  });

  const { data: healthData } = useQuery({
    queryKey: ['admin-health'],
    queryFn: async () => (await apiClient.get('/admin/health')).data.data,
  });

  const { data: modelData } = useQuery({
    queryKey: ['admin-models'],
    queryFn: async () => (await apiClient.get('/admin/models')).data.data,
  });

  const { data: logsData } = useQuery({
    queryKey: ['admin-logs'],
    queryFn: async () => (await apiClient.get('/admin/logs')).data.data.logs,
  });

  const handleUserUpdate = async (id, patch) => {
    try {
      await apiClient.patch(`/admin/users/${id}`, patch);
      toast.success('User updated');
      refetchUsers();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleModerateReport = async (id, moderationStatus) => {
    try {
      await apiClient.patch(`/admin/reports/${id}`, { moderationStatus });
      toast.success(`Report marked ${moderationStatus}`);
      refetchReports();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleAnnouncement = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/admin/announcements', { title: annTitle, message: annMsg, severity: 'info' });
      toast.success(res.data.message);
      setAnnTitle('');
      setAnnMsg('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 text-purple-300">
            <Shield className="w-6 h-6" /> AI Website Detector — Admin Control Center
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Server-side RBAC enforced. Manage users, moderate scam reports, inspect AI models, and monitor system health.
          </p>
        </div>
      </div>

      {/* KPIs */}
      {analytics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Total Users</div>
            <div className="text-2xl font-bold font-mono mt-1">{analytics.totalUsers}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Active Users</div>
            <div className="text-2xl font-bold font-mono mt-1 text-emerald-400">{analytics.activeUsers}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Total Platform Scans</div>
            <div className="text-2xl font-bold font-mono mt-1 text-cyan-400">{analytics.totalScans}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Pending Moderation</div>
            <div className="text-2xl font-bold font-mono mt-1 text-amber-400">{analytics.pendingReports}</div>
          </div>
        </div>
      )}

      {/* System Health & AI Models */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-5 space-y-3 min-w-0">
          <h2 className="text-sm font-bold flex items-center gap-2"><Activity className="w-4 h-4 text-cyan-400" /> System Health & Queue</h2>
          <pre className="text-xs font-mono p-3 rounded-xl overflow-x-auto" style={{ backgroundColor: 'var(--bg-deep)' }}>
            {JSON.stringify(healthData || {}, null, 2)}
          </pre>
        </div>

        <div className="surface-card p-5 space-y-3 min-w-0">
          <h2 className="text-sm font-bold flex items-center gap-2"><Cpu className="w-4 h-4 text-purple-400" /> AI Model Versions & API Telemetry</h2>
          <pre className="text-xs font-mono p-3 rounded-xl overflow-x-auto max-h-64" style={{ backgroundColor: 'var(--bg-deep)' }}>
            {JSON.stringify(modelData || {}, null, 2)}
          </pre>
        </div>
      </div>

      {/* Broadcast Announcement */}
      <div className="surface-card p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2"><Megaphone className="w-4 h-4 text-cyan-400" /> Send Security Announcement</h2>
        <form onSubmit={handleAnnouncement} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="text" required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement Title" className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <input type="text" required value={annMsg} onChange={(e) => setAnnMsg(e.target.value)} placeholder="Broadcast message..." className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <button type="submit" className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer">
            Broadcast to Users
          </button>
        </form>
      </div>

      {/* User Management */}
      <div className="surface-card p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2"><Users className="w-4 h-4 text-cyan-400" /> User Management</h2>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {(usersData || []).map((u) => (
            <div key={u._id} className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold break-all">{u.fullName} ({u.email || u.phone})</div>
                <div style={{ color: 'var(--text-secondary)' }}>Role: {u.role} • Status: {u.status}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleUserUpdate(u._id, { status: u.status === 'suspended' ? 'active' : 'suspended' })}
                  className="px-2.5 py-1 rounded border hover:bg-slate-800/50 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                </button>
                <select
                  value={u.role}
                  onChange={(e) => handleUserUpdate(u._id, { role: e.target.value })}
                  className="px-2 py-1 rounded border text-xs"
                  style={{ backgroundColor: 'var(--bg-midnight)', borderColor: 'var(--border-subtle)' }}
                >
                  <option value="user">user</option>
                  <option value="moderator">moderator</option>
                  <option value="admin">admin</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Report Moderation */}
      <div className="surface-card p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2"><Flag className="w-4 h-4 text-amber-400" /> Community Report Moderation</h2>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {(reportsData || []).map((r) => (
            <div key={r._id} className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.title} [{r.moderationStatus}]</div>
                <div className="font-mono text-cyan-400 break-all">{r.target}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleModerateReport(r._id, 'confirmed')} className="px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300 cursor-pointer">
                  Confirm
                </button>
                <button type="button" onClick={() => handleModerateReport(r._id, 'rejected')} className="px-2.5 py-1 rounded bg-red-600/20 text-red-300 cursor-pointer">
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Logs */}
      <div className="surface-card p-5 space-y-3">
        <h2 className="text-sm font-bold">Recent Security Audit Logs</h2>
        <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs font-mono">
          {(logsData || []).slice(0, 20).map((l) => (
            <div key={l._id} className="p-2 rounded border flex justify-between" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <span>{l.action} ({l.status})</span>
              <span style={{ color: 'var(--text-secondary)' }}>{new Date(l.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
