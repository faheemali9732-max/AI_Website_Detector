import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, Home } from 'lucide-react';
import BrandLogo from '../components/common/BrandLogo';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
      <div className="surface-card max-w-md w-full p-8 text-center space-y-5">
        <BrandLogo size="sm" centered />
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-amber-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">404 — Page Not Found</h1>
          <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
            The requested route does not exist inside AI Website Detector.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
        >
          <Home className="w-4 h-4" /> Return Home
        </Link>
      </div>
    </div>
  );
}
