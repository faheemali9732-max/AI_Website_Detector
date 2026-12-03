import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, EyeOff, ShieldCheck, UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';
import AuthLayout from '../../layouts/AuthLayout';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

function computeStrength(pw = '') {
  let score = 0;
  if (pw.length >= 8) score += 20;
  if (pw.length >= 12) score += 15;
  if (/[A-Z]/.test(pw)) score += 15;
  if (/[a-z]/.test(pw)) score += 15;
  if (/\d/.test(pw)) score += 15;
  if (/[^A-Za-z0-9]/.test(pw)) score += 20;
  const label = score >= 85 ? 'Strong' : score >= 65 ? 'Good' : score >= 45 ? 'Fair' : 'Weak';
  const color = score >= 85 ? 'bg-emerald-500' : score >= 65 ? 'bg-cyan-500' : score >= 45 ? 'bg-amber-500' : 'bg-red-500';
  return { score, label, color };
}

export default function RegisterPage() {
  const navigate = useNavigate();

  const [step, setStep] = useState('form'); // 'form' | 'otp'
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // OTP Step state
  const [registeredIdentifier, setRegisteredIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpPreview, setDevOtpPreview] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const strength = useMemo(() => computeStrength(password), [password]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('You must accept the Terms and Conditions.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/register', {
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        authMethod: 'email',
        identifier: identifier.trim(),
        password,
        confirmPassword,
        acceptTerms,
      });

      const d = res.data.data;
      setRegisteredIdentifier(d.identifier);
      setDevOtpPreview(d.devOtpPreview || '');
      setCooldown(d.resendCooldownSeconds || 60);
      setStep('otp');
      toast.success('Verification code issued!');
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiClient.post('/auth/verify-otp', {
        identifier: registeredIdentifier,
        authMethod: 'email',
        otp: otp.trim(),
      });
      toast.success('Registration successful! Please sign in.');
      navigate('/login');
    } catch (err) {
      setError(extractErrorMessage(err, 'OTP verification failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setError('');
    try {
      const res = await apiClient.post('/auth/resend-otp', {
        identifier: registeredIdentifier,
        authMethod: 'email',
        purpose: 'registration',
      });
      setDevOtpPreview(res.data.data?.devOtpPreview || '');
      setCooldown(60);
      toast.success('A new OTP has been sent.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not resend OTP.'));
    }
  };

  return (
    <AuthLayout>
      {step === 'form' ? (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Create Your Account</h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Join <strong>AI Website Detector</strong> — Detect. Verify. Protect.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form method="post" autoComplete="on" onSubmit={handleRegister} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="reg-first" className="block text-xs font-medium mb-1">
                  First Name *
                </label>
                <input
                  id="reg-first"
                  name="given-name"
                  type="text"
                  autoComplete="given-name"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div>
                <label htmlFor="reg-middle" className="block text-xs font-medium mb-1">
                  Middle Name (Optional)
                </label>
                <input
                  id="reg-middle"
                  name="additional-name"
                  type="text"
                  autoComplete="additional-name"
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div>
                <label htmlFor="reg-last" className="block text-xs font-medium mb-1">
                  Last Name *
                </label>
                <input
                  id="reg-last"
                  name="family-name"
                  type="text"
                  autoComplete="family-name"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
            </div>

            {/* Email Address Input with autoComplete="username" */}
            <div>
              <label htmlFor="reg-identifier" className="block text-xs font-medium mb-1">
                Email Address *
              </label>
              <input
                id="reg-identifier"
                name="username"
                type="email"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            {/* Password & Confirm Password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-password" className="block text-xs font-medium mb-1">
                  Password *
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    name="password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 rounded-xl border text-sm"
                    style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-medium mb-1">
                  Confirm Password *
                </label>
                <div className="relative">
                  <input
                    id="reg-confirm"
                    name="confirmPassword"
                    type={showConfirmPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 rounded-xl border text-sm"
                    style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                    onClick={() => setShowConfirmPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Password Strength Meter */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>Password Strength</span>
                <span className="font-semibold">{strength.label}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className={`h-full transition-all ${strength.color}`} style={{ width: `${strength.score}%` }} />
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Use 8+ chars with uppercase, lowercase, number, and symbol.
              </p>
            </div>

            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 rounded border-slate-600 text-blue-600"
              />
              <span style={{ color: 'var(--text-secondary)' }}>
                I agree to the AI Website Detector Terms of Service and Privacy Policy (passive security scanning & responsible use).
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Creating Account...' : 'Register'}
            </button>
          </form>

          <p className="text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            Already have an account?{' '}
            <Link to="/login" className="text-cyan-400 font-semibold hover:underline">
              Login
            </Link>
          </p>
        </div>
      ) : (
        /* OTP Verification Step */
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Verify Your Account (OTP)</h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                AI Website Detector sent a 6-digit code to <span className="font-mono text-cyan-400">{registeredIdentifier}</span>
              </p>
            </div>
          </div>

          {devOtpPreview && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
              <div className="font-bold text-amber-300">Development-Only OTP Preview</div>
              <div style={{ color: 'var(--text-secondary)' }}>
                SMTP/SMS credentials are not configured in this environment. Use code:{' '}
                <span data-testid="dev-otp-code" className="font-mono font-bold text-emerald-400 text-sm">{devOtpPreview}</span>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label htmlFor="otp-code" className="block text-xs font-medium mb-1">
                6-Digit Verification Code
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full px-4 py-3 rounded-xl border text-center text-xl tracking-[0.4em] font-mono"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Verifying...' : 'Verify & Activate Account'}
            </button>
          </form>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={handleResendOtp}
              className="text-cyan-400 hover:underline disabled:opacity-50 cursor-pointer"
            >
              {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
            </button>
            <button type="button" onClick={() => setStep('form')} className="text-slate-400 hover:underline cursor-pointer">
              Edit details
            </button>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
