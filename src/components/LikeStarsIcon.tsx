import React from 'react';

export interface LikeStarsIconProps {
  className?: string;
  style?: React.CSSProperties;
  filled?: boolean;
  strokeWidth?: number;
}

/**
 * Stars-mode Like / Favorites emblem: primary 5-point star flanked by two crisp 4-point companion stars.
 * Supports both explicit `filled` prop and Tailwind `fill-current` utility class.
 */
export const LikeStarsIcon: React.FC<LikeStarsIconProps> = ({
  className = 'w-5 h-5',
  style,
  filled,
  strokeWidth = 1.85,
}) => {
  const isFilled = Boolean(filled || className.includes('fill-current'));

  return (
    <svg
      viewBox="0 0 24 24"
      fill={isFilled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {/* Primary 5-point star */}
      <path d="M10.2 6.8l2.15 4.35 4.8.7-3.48 3.39.82 4.78-4.29-2.26-4.29 2.26.82-4.78-3.48-3.39 4.8-.7 2.15-4.35Z" />
      {/* Top-right companion star */}
      <path d="M18.6 2.5c.26 1.7 1.15 2.58 2.85 2.85-1.7.27-2.59 1.15-2.85 2.85-.26-1.7-1.15-2.58-2.85-2.85 1.7-.27 2.59-1.15 2.85-2.85Z" />
      {/* Top-left accent star */}
      <path d="M4.8 2.9c.18 1.12.75 1.7 1.87 1.88-1.12.18-1.69.76-1.87 1.88-.18-1.12-.75-1.7-1.87-1.88 1.12-.18 1.69-.76 1.87-1.88Z" />
    </svg>
  );
};
