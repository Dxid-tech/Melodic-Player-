import React from 'react';

export interface LyricoIconProps {
  className?: string;
  style?: React.CSSProperties;
  animating?: boolean;
  strokeWidth?: number;
}

/**
 * Lyrico emblem matching the official Lyrico music tag & lyric engine reference:
 * A distinctive music tag badge with stylized 'L', synchronized lyric lines, and glint sparkle.
 */
export const LyricoIcon: React.FC<LyricoIconProps> = ({
  className = 'w-5 h-5',
  style,
  animating = false,
  strokeWidth = 1.85,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`${className} ${animating ? 'animate-pulse' : ''}`}
    style={style}
    aria-hidden="true"
  >
    {/* Tag/Badge container */}
    <rect
      x="2.75"
      y="3.25"
      width="18.5"
      height="17.5"
      rx="4.5"
      stroke="currentColor"
      strokeWidth={strokeWidth}
    />
    {/* Stylized Lyrico 'L' glyph */}
    <path
      d="M7.25 7.5v8.5h4.75"
      stroke="currentColor"
      strokeWidth={strokeWidth + 0.3}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Synchronized lyric lines */}
    <path
      d="M14 9h3.5"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    <path
      d="M14 12.5h4"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    <path
      d="M14 16h2.5"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    {/* Lyrico signature sparkle glint top-right */}
    <path
      d="M19.8 2.2c.18.95.6 1.4 1.5 1.5-.9.18-1.32.6-1.5 1.5-.18-.9-.6-1.32-1.5-1.5.9-.1 1.32-.55 1.5-1.5Z"
      fill="currentColor"
    />
  </svg>
);
