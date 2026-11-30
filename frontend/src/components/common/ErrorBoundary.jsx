import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error, info) {
    console.error('AI Website Detector UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
          <div className="glass-card max-w-md w-full p-8 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7 text-red-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Something went wrong</h1>
              <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
                AI Website Detector encountered a recoverable interface error.
              </p>
              {this.state.errorMessage && (
                <p className="mt-3 text-xs font-mono px-3 py-2 rounded-lg bg-red-500/10 text-red-300">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex gap-3 justify-center">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" /> Retry
              </button>
              <a
                href="/"
                className="px-4 py-2 rounded-lg border border-slate-600/40 hover:bg-slate-800/40 text-sm font-medium inline-flex items-center gap-2"
              >
                <Home className="w-4 h-4" /> Home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
