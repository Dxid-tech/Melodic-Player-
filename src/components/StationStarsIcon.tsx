import React from 'react';

interface StationStarsIconProps {
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Minimalist 3-element sparkle/star icon matching the user's station reference:
 * central 4-point star outline, small top-right plus glint, and tiny bottom-left ring.
 */
export const StationStarsIcon: React.FC<StationStarsIconProps> = ({ className = 'w-5 h-5', style }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={style}
    aria-hidden="true"
  >
    <path d="M11 4.2c.4 3.4 2.4 5.4 5.8 5.8-3.4.4-5.4 2.4-5.8 5.8-.4-3.4-2.4-5.4-5.8-5.8 3.4-.4 5.4-2.4 5.8-5.8Z" />
    <path d="M18.5 4v4M16.5 6h4" />
    <circle cx="5.5" cy="18.2" r="1.75" />
  </svg>
);
