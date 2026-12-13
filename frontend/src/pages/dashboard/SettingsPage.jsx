import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Settings, User, KeyRound, Laptop, Download, Trash2 } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import { setUserProfile, logoutUser } from '../../redux/slices/authSlice';
import { setTheme } from '../../redux/slices/themeSlice';
import { saveUserSettings, setLanguageLocal } from '../../redux/slices/settingsSlice';

export default function SettingsPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((s) => s.auth);
  const { mode } = useSelector((s) => s.theme);
  const { language, currency, privacy } = useSelector((s) => s.settings);

  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [middleName, setMiddleName] = useState(user?.middleName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(user?.twoFactorEnabled));

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const { data: sessionData, refetch: refetchSessions } = useQuery({
    queryKey: ['user-sessions'],
    queryFn: async () => (await apiClient.get('/users/sessions')).data.data,
  });

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.patch('/users/profile', { firstName, middleName, lastName, twoFactorEnabled });
      dispatch(setUserProfile(res.data.data.user));
      toast.success('Profile updated');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await apiClient.patch('/users/password', { currentPassword, newPassword, confirmPassword });
      toast.success('Password changed');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleRevokeSession = async (id) => {
    await apiClient.delete(`/users/sessions/${id}`);
    toast.success('Session revoked');
    refetchSessions();
  };

  const handleExportData = async () => {
    const res = await apiClient.get('/users/export');
    const blob = new Blob([JSON.stringify(res.data.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ai-website-detector-personal-data.json';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Personal data exported');
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    try {
      await apiClient.delete('/users/account', { data: { password: deletePassword } });
      await dispatch(logoutUser());
      toast.success('Account deleted');
      navigate('/');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Settings className="w-6 h-6 text-cyan-400" /> Profile & Security Settings
        </h1>

        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">First Name</label>
            <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Middle Name</label>
            <input type="text" value={middleName} onChange={(e) => setMiddleName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Last Name</label>
            <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          </div>
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={twoFactorEnabled} onChange={(e) => setTwoFactorEnabled(e.target.checked)} />
              <span>Enable Two-Factor Authentication Preference</span>
            </label>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <User className="w-4 h-4" /> Save Profile
            </button>
          </div>
        </form>
      </div>

      {/* Preferences */}
      <div className="surface-card p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium mb-1">Theme</label>
          <select
            value={mode}
            onChange={(e) => {
              dispatch(setTheme(e.target.value));
              dispatch(saveUserSettings({ theme: e.target.value }));
            }}
            className="w-full px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="dark">Dark Navy Theme</option>
            <option value="light">Light Theme</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Language</label>
          <select
            value={language}
            onChange={(e) => {
              dispatch(setLanguageLocal(e.target.value));
              dispatch(saveUserSettings({ language: e.target.value }));
            }}
            className="w-full px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="en">English (EN)</option>
            <option value="ur">Urdu (UR)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Default Currency</label>
          <select
            value={currency}
            onChange={(e) => dispatch(saveUserSettings({ currency: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            {['USD', 'PKR', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="sm:col-span-3 pt-2 border-t flex flex-wrap gap-6" style={{ borderColor: 'var(--border-subtle)' }}>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={privacy?.allowExternalAiAnalysis !== false}
              onChange={(e) =>
                dispatch(
                  saveUserSettings({
                    privacy: { ...(privacy || {}), allowExternalAiAnalysis: e.target.checked },
                  })
                )
              }
            />
            <span>Allow External Gemini AI Evidence Explanations &amp; Product Intelligence (sanitized inputs)</span>
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={privacy?.saveScanHistory !== false}
              onChange={(e) =>
                dispatch(
                  saveUserSettings({
                    privacy: { ...(privacy || {}), saveScanHistory: e.target.checked },
                  })
                )
              }
            />
            <span>Save Scan History Permanently</span>
          </label>
        </div>
      </div>

      {/* Change Password */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="text-base font-bold flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-cyan-400" /> Change Password
        </h2>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current Password" className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password" className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm New Password" className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <div className="sm:col-span-3">
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer">
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* Active Sessions */}
      <div className="surface-card p-6 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Laptop className="w-5 h-5 text-cyan-400" /> Active Sessions ({sessionData?.sessions?.length || 0})
        </h2>
        <div className="space-y-2">
          {(sessionData?.sessions || []).map((s) => (
            <div key={s._id} className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold break-all">{s.userAgent || 'Browser Session'} {s.isCurrent ? '(Current)' : ''}</div>
                <div style={{ color: 'var(--text-secondary)' }}>IP: {s.ipAddress || 'Unknown'} • Last active: {new Date(s.lastUsedAt).toLocaleString()}</div>
              </div>
              {!s.isCurrent && (
                <button type="button" onClick={() => handleRevokeSession(s._id)} className="px-2.5 py-1.5 rounded bg-red-500/15 text-red-400 shrink-0 cursor-pointer">
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Data Export & Account Deletion */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="surface-card p-6 space-y-3">
          <h2 className="text-base font-bold">Export Personal Data</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Download a JSON archive of your profile, settings, scan history, watchlist, and community reports.</p>
          <button type="button" onClick={handleExportData} className="px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
            <Download className="w-4 h-4 text-cyan-400" /> Export JSON Archive
          </button>
        </div>

        <div className="surface-card p-5 sm:p-6 space-y-3 border-red-500/30">
          <h2 className="text-base font-bold text-red-400">Delete Account</h2>
          <form onSubmit={handleDeleteAccount} className="flex flex-wrap sm:flex-nowrap gap-2 min-w-0">
            <input type="password" required value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder="Confirm password to delete" className="flex-1 min-w-0 w-full sm:w-auto px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
            <button type="submit" className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
