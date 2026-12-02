import React from 'react';

export const LefpsBrandMark: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 64 64" className={`${className} text-amber-400 shrink-0`} fill="none">
    <polygon
      points="32,4 58,18 58,46 32,60 6,46 6,18"
      stroke="currentColor"
      strokeWidth="3"
      fill="#121722"
    />
    <circle cx="32" cy="32" r="11" stroke="currentColor" strokeWidth="2.5" />
    <line x1="32" y1="12" x2="32" y2="23" stroke="currentColor" strokeWidth="2.5" />
    <line x1="32" y1="41" x2="32" y2="52" stroke="currentColor" strokeWidth="2.5" />
    <line x1="12" y1="32" x2="23" y2="32" stroke="currentColor" strokeWidth="2.5" />
    <line x1="41" y1="32" x2="52" y2="32" stroke="currentColor" strokeWidth="2.5" />
  </svg>
);
