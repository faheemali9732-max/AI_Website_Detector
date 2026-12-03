import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { KeyRound, ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import AuthLayout from '../../layouts/AuthLayout';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [devOtpPreview, setDevOtpPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRequestRecovery = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post('/auth/forgot-password', { identifier: identifier.trim() });
      setDevOtpPreview(res.data.data?.devOtpPreview || '');
      toast.success(res.data.message);
      setStep(2);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post('/auth/verify-recovery-otp', {
        identifier: identifier.trim(),
        otp: otp.trim(),
      });
      setResetToken(res.data.data.resetToken);
      setStep(3);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await apiClient.post('/auth/reset-password', {
        identifier: identifier.trim(),
        resetToken,
        newPassword,
        confirmPassword,
      });
      toast.success('Password reset successful! Please sign in.');
      navigate('/login');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
            <KeyRound className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Account Recovery</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              AI Website Detector — Secure Password Reset (Step {step} of 3)
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
            {error}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleRequestRecovery} className="space-y-4">
            <div>
              <label htmlFor="rec-id" className="block text-xs font-medium mb-1">
                Registered Email Address
              </label>
              <input
                id="rec-id"
                type="email"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? 'Sending...' : 'Request Recovery Code'} <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            {devOtpPreview && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                Dev-Only Recovery OTP: <span className="font-mono font-bold text-emerald-400">{devOtpPreview}</span>
              </div>
            )}
            <div>
              <label htmlFor="rec-otp" className="block text-xs font-medium mb-1">
                Enter 6-Digit Recovery OTP
              </label>
              <input
                id="rec-otp"
                type="text"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                className="w-full px-3.5 py-2.5 rounded-xl border text-center font-mono text-lg tracking-widest"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm cursor-pointer"
            >
              {loading ? 'Verifying...' : 'Verify Identity'}
            </button>
          </form>
        )}

        {step === 3 && (
          <form method="post" autoComplete="on" onSubmit={handleResetPassword} className="space-y-4">
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={identifier}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />
            <div>
              <label htmlFor="rec-new-pw" className="block text-xs font-medium mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  id="rec-new-pw"
                  name="password"
                  type={showNewPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
                <button
                  type="button"
                  aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="rec-conf-pw" className="block text-xs font-medium mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="rec-conf-pw"
                  name="confirmPassword"
                  type={showConfirmPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
                <button
                  type="button"
                  aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {loading ? 'Resetting...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="text-center text-sm">
          <Link to="/login" className="text-cyan-400 hover:underline">
            Back to Login
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
