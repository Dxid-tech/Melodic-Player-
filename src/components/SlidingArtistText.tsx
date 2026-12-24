import React from 'react';

interface SlidingArtistTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  /** Speed multiplier (1 = standard calm glide, >1 = slightly slower, <1 = slightly faster) */
  speed?: number;
}

/**
 * Smooth continuous horizontal sliding marquee for artist names.
 * Renders two identical tracks end-to-end so looping from 0% to -50% is completely seamless.
 */
export const SlidingArtistText: React.FC<SlidingArtistTextProps> = ({
  text,
  className = '',
  style,
  speed = 1,
}) => {
  const cleanText = String(text || '').trim();
  if (!cleanText) return null;

  const durationSec = Math.max(8, Math.min(20, (6.5 + cleanText.length * 0.24) * speed));

  return (
    <span
      className={`melodic-marquee-viewport block w-full min-w-0 overflow-hidden whitespace-nowrap ${className}`}
      style={style}
    >
      <span
        key={cleanText}
        className="melodic-marquee-track inline-flex items-center whitespace-nowrap"
        style={{ ['--marquee-duration' as string]: `${durationSec.toFixed(2)}s` }}
      >
        <span className="inline-block pr-10">{cleanText}</span>
        <span className="inline-block pr-10" aria-hidden="true">
          {cleanText}
        </span>
      </span>
    </span>
  );
};
