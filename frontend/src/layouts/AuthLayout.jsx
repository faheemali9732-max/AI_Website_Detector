import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Cpu, Eye } from 'lucide-react';
import BrandLogo from '../components/common/BrandLogo';

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
      {/* Left Cybersecurity Brand Panel */}
      <aside
        className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 border-r relative overflow-hidden"
        style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="absolute inset-0 pointer-events-none opacity-35"
          style={{
            background:
              'radial-gradient(circle at 15% 20%, rgba(37, 99, 235, 0.35), transparent 50%), radial-gradient(circle at 85% 80%, rgba(6, 182, 212, 0.25), transparent 50%)',
          }}
        />
        <div className="relative z-10">
          <Link to="/" className="no-underline inline-block">
            <BrandLogo size="lg" />
          </Link>
        </div>

        <div className="relative z-10 space-y-6 my-auto">
          <div className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                <Cpu className="w-5 h-5 text-cyan-400 scan-pulse" />
              </div>
              <div>
                <div className="text-sm font-bold">Real-Time AI Verification</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Explainable threat scoring & passive inspection
                </div>
              </div>
            </div>
            <div className="space-y-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Phishing websites, spam links & brand impersonation detection</span>
              </div>
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Counterfeit products, fake discounts & scam message alerts</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-purple-400 shrink-0" />
                <span>HttpOnly JWT sessions, CSRF defense & bcrypt password protection</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs" style={{ color: 'var(--text-secondary)' }}>
          AI Website Detector • Enterprise Digital Trust Platform
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="lg:col-span-7 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg space-y-6">
          <div className="text-center space-y-2">
            <BrandLogo size="md" centered />
          </div>
          <div className="surface-card p-6 sm:p-8 shadow-xl">{children}</div>
        </div>
      </main>
    </div>
  );
}
