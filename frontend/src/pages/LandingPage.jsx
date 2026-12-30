import React from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  ShieldCheck,
  Globe,
  ShoppingBag,
  MessageSquareWarning,
  QrCode,
  Bot,
  ArrowRight,
  Lock,
  Cpu,
  TrendingUp,
} from 'lucide-react';
import BrandLogo from '../components/common/BrandLogo';

const CAPABILITIES = [
  {
    icon: Globe,
    title: 'Website & Link Detection',
    desc: 'Inspect SSL certificates, RDAP domain age, security headers, Unicode homographs, redirect chains, and ML phishing scores.',
  },
  {
    icon: ShoppingBag,
    title: 'Website Monitoring & Geo-Location',
    desc: 'Schedule consent-based website monitoring, resolve server IPv4/IPv6 geolocation and CDNs, inspect visual clones, and audit suspicious store checkouts.',
  },
  {
    icon: MessageSquareWarning,
    title: 'Email, SMS & WhatsApp Scams',
    desc: 'Detect OTP theft, fake lottery baits, SPF/DKIM/DMARC spoofing, and manipulation patterns in English, Urdu, and Roman Urdu.',
  },
  {
    icon: QrCode,
    title: 'QR URL & Screenshot Forensics',
    desc: 'Safely decode QR URLs without auto-opening them, compare brand clone layouts, and inspect website screenshots via OCR and image forensics.',
  },
  {
    icon: TrendingUp,
    title: 'Explainable AI Risk Scoring',
    desc: 'Every scan shows weighted evidence, model versions, provider availability status, and limitations without guessing.',
  },
  {
    icon: Bot,
    title: 'AI Security Assistant',
    desc: 'Ask follow-up questions about any scan report, suspicious link, or online scam to get actionable protection steps.',
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useSelector((s) => s.auth);

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
      {/* Top Navbar */}
      <header className="border-b sticky top-0 z-30 backdrop-blur-md" style={{ backgroundColor: 'rgba(5, 11, 24, 0.85)', borderColor: 'var(--border-subtle)' }}>
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
          <Link to="/" className="no-underline min-w-0">
            <BrandLogo size="sm" />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="px-3.5 sm:px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition"
              >
                Open Dashboard <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm font-semibold hover:bg-slate-800/60 transition"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div
            className="absolute inset-0 pointer-events-none opacity-30"
            style={{
              background:
                'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.35), transparent 45%), radial-gradient(circle at 80% 30%, rgba(139, 92, 246, 0.28), transparent 45%)',
            }}
          />
          <div className="max-w-7xl mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                <ShieldCheck className="w-4 h-4" />
                Enterprise AI Cybersecurity & Digital Verification Platform
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight">
                AI Website Detector
              </h1>
              <p className="text-xl sm:text-2xl font-bold gradient-text">
                Detect. Verify. Protect.
              </p>
              <p className="text-base sm:text-lg max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Verify suspicious websites, fake login pages, visual clones, expanded links, e-commerce sellers,
                phishing emails, SMS/WhatsApp scams, QR codes, and server geolocation using explainable machine learning
                and passive threat intelligence.
              </p>

              <div className="flex flex-wrap gap-4 pt-2">
                {isAuthenticated ? (
                  <Link
                    to="/dashboard"
                    className="px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/25 transition"
                  >
                    Launch Security Dashboard <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/25 transition"
                    >
                      Get Started — Register <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      to="/login"
                      className="px-6 py-3.5 rounded-xl border font-semibold inline-flex items-center gap-2 hover:bg-slate-800/50 transition"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Lock className="w-4 h-4 text-cyan-400" /> Sign In to Account
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Right Visual Security Card */}
            <div
              className="lg:col-span-5"
            >
              <div className="glass-card p-6 space-y-5 shadow-2xl">
                <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center gap-2.5">
                    <Cpu className="w-5 h-5 text-cyan-400 scan-pulse" />
                    <span className="font-semibold text-sm">Multi-Layer Inspection Pipeline</span>
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    SSRF-Guarded
                  </span>
                </div>

                <div className="space-y-3 text-sm">
                  {[
                    { label: 'URL & Homograph Analysis', tag: 'ML + Heuristics', color: 'text-cyan-400' },
                    { label: 'TLS/SSL & RDAP Domain Age', tag: 'Passive Inspection', color: 'text-blue-400' },
                    { label: 'Visual Clone & Geo-Location', tag: 'CV + IP / RDAP', color: 'text-purple-400' },
                    { label: 'Multilingual Scam NLP', tag: 'EN / UR / Roman Urdu', color: 'text-emerald-400' },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between p-3 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="font-medium">{row.label}</span>
                      <span className={`text-xs font-mono ${row.color}`}>{row.tag}</span>
                    </div>
                  ))}
                </div>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Evidence-driven scoring (0–100) distinguishes trained AI predictions from heuristic signals and clearly
                  displays when external intelligence feeds are unconfigured.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section className="py-16 px-4 sm:px-6 lg:px-8 border-t" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-deep)' }}>
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold">Comprehensive Digital Trust Modules</h2>
              <p className="mt-2 text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
                Built for consumers, students, analysts, and enterprises to verify online entities before trusting them.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="surface-card p-6 space-y-3 hover:border-cyan-500/40 transition">
                    <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
                      <Icon className="w-5 h-5 text-cyan-400" />
                    </div>
                    <h3 className="font-bold text-base">{cap.title}</h3>
                    <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {cap.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t py-6 px-4 text-center text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
        © {new Date().getFullYear()} <strong>AI Website Detector</strong> — Detect. Verify. Protect.
      </footer>
    </div>
  );
}
