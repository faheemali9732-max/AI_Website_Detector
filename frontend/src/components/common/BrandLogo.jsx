import React from 'react';

export function BrandShieldSvg({ className = 'w-9 h-9' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="AI Website Detector Shield Logo"
    >
      <defs>
        <linearGradient id="awdShieldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="50%" stopColor="#06B6D4" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
        <linearGradient id="awdInnerGrad" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B1426" />
          <stop offset="100%" stopColor="#111D32" />
        </linearGradient>
      </defs>
      <path
        d="M32 4L10 13V30.5C10 44.8 19.4 56.5 32 60C44.6 56.5 54 44.8 54 30.5V13L32 4Z"
        fill="url(#awdInnerGrad)"
        stroke="url(#awdShieldGrad)"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* AI Neural Circuit Lines */}
      <path
        d="M21 24H27M37 24H43M32 16V21"
        stroke="#06B6D4"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="24" r="2.3" fill="#38BDF8" />
      <circle cx="44" cy="24" r="2.3" fill="#8B5CF6" />
      <circle cx="32" cy="15" r="2.3" fill="#2563EB" />
      {/* Digital Verification Checkmark */}
      <path
        d="M23 34.5L29.5 41L42 27.5"
        stroke="#22C55E"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function BrandLogo({ showTagline = true, size = 'md', centered = false }) {
  const sizes = {
    sm: { icon: 'w-7 h-7 sm:w-8 sm:h-8', title: 'text-[13px] sm:text-base leading-tight', tag: 'text-[10px] sm:text-[11px] leading-tight' },
    md: { icon: 'w-10 h-10', title: 'text-lg leading-tight', tag: 'text-xs leading-tight' },
    lg: { icon: 'w-12 h-12', title: 'text-2xl leading-tight', tag: 'text-sm leading-tight' },
  };
  const cfg = sizes[size] || sizes.md;

  return (
    <div className={`flex items-center gap-2 sm:gap-3 min-w-0 ${centered ? 'justify-center text-left' : ''}`}>
      <BrandShieldSvg className={`${cfg.icon} shrink-0`} />
      <div className="min-w-0">
        <div className={`font-extrabold tracking-tight ${cfg.title}`} style={{ color: 'var(--text-primary)' }}>
          AI Website Detector
        </div>
        {showTagline && (
          <div className={`${cfg.tag} font-medium tracking-wide text-cyan-400`}>
            Detect. Verify. Protect.
          </div>
        )}
      </div>
    </div>
  );
}
