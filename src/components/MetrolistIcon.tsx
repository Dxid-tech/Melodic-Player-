import React from 'react';

export const MetrolistIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#0F172A" stroke="#22D3EE" strokeWidth="1.5" />
    <path
      d="M6.2 16.4V7.8L12 13.1L17.8 7.8V16.4"
      stroke="#FFFFFF"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="17.8" cy="16.4" r="1.4" fill="#22D3EE" />
  </svg>
);
