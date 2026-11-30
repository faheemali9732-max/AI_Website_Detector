import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Eye, EyeOff, RefreshCw, LogIn, AlertCircle, ShieldAlert } from 'lucide-react';
import AuthLayout from '../../layouts/AuthLayout';
import { loginUser, clearAuthError } from '../../redux/slices/authSlice';
import apiClient from '../../services/apiClient';

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { loading, error, requiresCaptcha, isAuthenticated } = useSelector((s) => s.auth);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  const from = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    if (isAuthenticated) navigate(from, { replace: true });
  }, [isAuthenticated, navigate, from]);

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  const loadCaptcha = async () => {
    try {
      const res = await apiClient.get('/auth/captcha');
      setCaptcha(res.data.data);
      setCaptchaAnswer('');
    } catch {
      toast.error('Unable to load security CAPTCHA');
    }
  };

  useEffect(() => {
    if (requiresCaptcha && !captcha) {
      loadCaptcha();
    }
  }, [requiresCaptcha, captcha]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      toast.error('Please enter your email or phone number and password.');
      return;
    }

    const resultAction = await dispatch(
      loginUser({
        identifier: identifier.trim(),
        password,
        rememberMe,
        ...(requiresCaptcha && captcha ? { captchaId: captcha.challengeId, captchaAnswer } : {}),
      })
    );

    if (loginUser.fulfilled.match(resultAction)) {
      toast.success('Welcome back to AI Website Detector!');
      navigate(from, { replace: true });
    } else if (requiresCaptcha) {
      loadCaptcha();
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Sign In to AI Website Detector</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Detect. Verify. Protect. Access your security dashboard.
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form method="post" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-medium mb-1.5">
              Email or Phone Number
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or +923001234567"
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium">
                Password
              </label>
              <Link to="/forgot-password" className="text-xs text-cyan-400 hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {requiresCaptcha && captcha && (
            <div className="p-3.5 rounded-xl border space-y-2.5 bg-amber-500/5 border-amber-500/30">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <ShieldAlert className="w-4 h-4" /> Security verification required after failed attempts
              </div>
              <div className="flex items-center gap-3">
                <img src={captcha.svgDataUri} alt="Security CAPTCHA" className="rounded-lg border border-slate-700" />
                <button
                  type="button"
                  onClick={loadCaptcha}
                  className="p-2 rounded-lg border hover:bg-slate-800/50 cursor-pointer"
                  aria-label="Refresh CAPTCHA"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {captcha.accessiblePrompt}
              </p>
              <input
                type="text"
                required
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                placeholder="Enter CAPTCHA code or accessible math answer"
                className="w-full px-3 py-2 rounded-lg border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <span style={{ color: 'var(--text-secondary)' }}>Remember me on this device</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Authenticating...' : 'Login'}
          </button>
        </form>

        <p className="text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-cyan-400 font-semibold hover:underline">
            Create account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
