import React from 'react';
import { ShieldCheck, AlertTriangle, ShieldAlert, HelpCircle } from 'lucide-react';

const STYLE_MAP = {
  'Low observed risk': {
    bg: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400',
    bar: 'bg-emerald-500',
    Icon: ShieldCheck,
  },
  'Moderate risk': {
    bg: 'bg-cyan-500/15 border-cyan-500/40 text-cyan-400',
    bar: 'bg-cyan-500',
    Icon: AlertTriangle,
  },
  Suspicious: {
    bg: 'bg-amber-500/15 border-amber-500/40 text-amber-400',
    bar: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  'High risk': {
    bg: 'bg-red-500/15 border-red-500/40 text-red-400',
    bar: 'bg-red-500',
    Icon: ShieldAlert,
  },
  Inconclusive: {
    bg: 'bg-slate-500/15 border-slate-500/40 text-slate-300',
    bar: 'bg-slate-500',
    Icon: HelpCircle,
  },
};

export function getRiskStyle(category) {
  return STYLE_MAP[category] || STYLE_MAP.Inconclusive;
}

export default function RiskBadge({ category = 'Inconclusive', score = null }) {
  const { bg, Icon } = getRiskStyle(category);
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${bg}`}>
      <Icon className="w-3.5 h-3.5" />
      <span>{category}</span>
      {score !== null && score !== undefined && <span className="font-mono ml-1">({score}/100)</span>}
    </span>
  );
}
