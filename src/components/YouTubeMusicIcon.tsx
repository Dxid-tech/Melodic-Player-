import React from 'react';

export const YouTubeMusicIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="11" fill="#FF0033" />
    <circle cx="12" cy="12" r="6.4" stroke="#FFFFFF" strokeWidth="1.45" />
    <path d="M10.1 8.85L15.45 12L10.1 15.15V8.85Z" fill="#FFFFFF" />
  </svg>
);
