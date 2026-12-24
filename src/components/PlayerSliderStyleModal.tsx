import React, { useEffect } from 'react';
import type { PlayerSliderStyle } from '../types';

export interface SliderStyleOption {
  id: PlayerSliderStyle;
  label: string;
  desc: string;
  descEs: string;
}

export const PLAYER_SLIDER_STYLES: SliderStyleOption[] = [
  {
    id: 'capsule',
    label: 'Capsule',
    desc: 'Apple-style bar',
    descEs: 'Apple-style bar',
  },
  {
    id: 'material',
    label: 'Material',
    desc: 'Classic M3 knob',
    descEs: 'Classic M3 knob',
  },
  {
    id: 'wavy',
    label: 'Wavy',
    desc: 'Harmonic wave',
    descEs: 'Harmonic wave',
  },
  {
    id: 'squiggly',
    label: 'Squiggly',
    desc: 'Animated waveform',
    descEs: 'Animated waveform',
  },
  {
    id: 'slim',
    label: 'Slim',
    desc: 'Hairline scrubber',
    descEs: 'Hairline scrubber',
  },
  {
    id: 'neon_glow',
    label: 'Neon Glow',
    desc: 'Cyberpunk bloom',
    descEs: 'Cyberpunk bloom',
  },
  {
    id: 'gradient_flow',
    label: 'Gradient Flow',
    desc: 'Aurora liquid',
    descEs: 'Aurora liquid',
  },
  {
    id: 'star_cosmic',
    label: 'Star Cosmic',
    desc: 'Galaxy stars',
    descEs: 'Galaxy stars',
  },
  {
    id: 'liquid_lava',
    label: 'Liquid Lava',
    desc: 'Morphing droplets',
    descEs: 'Morphing droplets',
  },
  {
    id: 'audio_visualizer',
    label: 'Audio Visualizer',
    desc: 'Dancing equalizer',
    descEs: 'Dancing equalizer',
  },
  {
    id: 'retro_dot_matrix',
    label: 'Retro Dot Matrix',
    desc: 'Vintage Hi-Fi VU',
    descEs: 'Vintage Hi-Fi VU',
  },
  {
    id: 'vinyl_groove',
    label: 'Vinyl Groove',
    desc: 'Turntable needle',
    descEs: 'Turntable needle',
  },
  {
    id: 'cyber_beam',
    label: 'Cyber Beam',
    desc: 'Sci-Fi laser rail',
    descEs: 'Sci-Fi laser rail',
  },
];

export function getPlayerSliderStyleLabel(style?: PlayerSliderStyle): string {
  const found = PLAYER_SLIDER_STYLES.find((s) => s.id === (style || 'neon_glow'));
  return found ? found.label : 'Neon Glow';
}

const SliderPreviewSvg: React.FC<{ id: PlayerSliderStyle; accent: string }> = ({
  id,
  accent,
}) => {
  const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : '#7ccbf0';
  const uid = `ps_${id}`;

  switch (id) {
    case 'capsule':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="11" width="112" height="6" rx="3" fill="rgba(255,255,255,0.12)" />
          <rect x="2" y="11" width="60" height="6" rx="3" fill={safeAccent} />
        </svg>
      );

    case 'material':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="7" width="46" height="14" rx="5" fill="rgba(255,255,255,0.34)" />
          <rect x="54" y="1" width="5" height="26" rx="2.5" fill="rgba(255,255,255,0.42)" />
          <rect x="65" y="7" width="49" height="14" rx="5" fill="rgba(255,255,255,0.14)" />
          <circle cx="107" cy="14" r="2.2" fill="rgba(255,255,255,0.4)" />
        </svg>
      );

    case 'wavy':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <line
            x1="56"
            y1="14"
            x2="114"
            y2="14"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M2,14 Q7,6 12,14 T22,14 T32,14 T42,14 T52,14"
            fill="none"
            stroke={safeAccent}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="56" cy="14" r="7.5" fill={safeAccent} />
        </svg>
      );

    case 'squiggly':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <path
            d="M58,14 Q70,11 82,14 T114,14"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M2,14 C10,5 20,5 28,14 C36,23 46,23 56,14"
            fill="none"
            stroke={safeAccent}
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <rect x="55" y="4" width="4.5" height="20" rx="2.25" fill={safeAccent} />
        </svg>
      );

    case 'slim':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="13" width="112" height="2.4" rx="1.2" fill="rgba(255,255,255,0.14)" />
          <rect x="2" y="13" width="66" height="2.4" rx="1.2" fill={safeAccent} />
        </svg>
      );

    case 'neon_glow':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <defs>
            <filter id={`${uid}_blur`} x="-35%" y="-120%" width="170%" height="340%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect x="2" y="11" width="112" height="6" rx="3" fill="rgba(255,255,255,0.1)" />
          <rect
            x="2"
            y="10"
            width="68"
            height="8"
            rx="4"
            fill={safeAccent}
            opacity="0.55"
            filter={`url(#${uid}_blur)`}
          />
          <rect x="2" y="12.5" width="68" height="3" rx="1.5" fill="#f0f9ff" />
          <circle cx="71" cy="14" r="11" fill={safeAccent} opacity="0.28" />
          <circle cx="71" cy="14" r="6.8" fill={safeAccent} />
          <circle cx="71" cy="14" r="2.8" fill="#ffffff" />
        </svg>
      );

    case 'gradient_flow':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}_grad`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d8b4fe" />
              <stop offset="52%" stopColor="#a5b4fc" />
              <stop offset="100%" stopColor={safeAccent} />
            </linearGradient>
          </defs>
          <rect x="2" y="11" width="112" height="6" rx="3" fill="rgba(255,255,255,0.1)" />
          <rect x="2" y="11" width="62" height="6" rx="3" fill={`url(#${uid}_grad)`} />
          <circle
            cx="65"
            cy="14"
            r="5.5"
            fill="#f8fafc"
            stroke={safeAccent}
            strokeWidth="2.4"
          />
        </svg>
      );

    case 'star_cosmic':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="11" width="112" height="6" rx="3" fill="rgba(255,255,255,0.12)" />
          <rect x="2" y="11" width="68" height="6" rx="3" fill={safeAccent} opacity="0.92" />
          <circle cx="14" cy="10" r="1.4" fill="#ffffff" opacity="0.95" />
          <circle cx="24" cy="18" r="1.1" fill="#ffffff" opacity="0.7" />
          <circle cx="33" cy="12" r="1.6" fill="#ffffff" />
          <circle cx="42" cy="19.5" r="2.2" fill="#e0f2fe" />
          <circle cx="51" cy="10.5" r="1.3" fill="#ffffff" opacity="0.85" />
          <circle cx="57" cy="17.5" r="1.6" fill="#ffffff" opacity="0.9" />
          <circle cx="71" cy="14" r="9.5" fill={safeAccent} opacity="0.28" />
          <circle cx="71" cy="14" r="5.5" fill="#ffffff" />
        </svg>
      );

    case 'liquid_lava':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="11" width="112" height="6" rx="3" fill="rgba(255,255,255,0.09)" />
          <path
            d="M2,10 C12,6 18,16 28,12 C38,8 46,18 58,12 C62,10 66,11 66,14 C66,17 62,19 58,18 C46,21 38,14 28,18 C18,22 12,15 2,18 Z"
            fill={safeAccent}
          />
          <circle cx="64" cy="14" r="7.5" fill={safeAccent} />
          <circle cx="62" cy="12" r="2" fill="rgba(255,255,255,0.55)" />
        </svg>
      );

    case 'audio_visualizer': {
      const heights = [4, 9, 6, 13, 10, 18, 12, 7, 15, 11, 20, 9, 14, 8, 11, 6, 9, 5, 12, 7, 5, 8, 4];
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          {heights.map((barH, idx) => {
            const x = 2 + idx * 4.9;
            const y = 14 - barH / 2;
            const active = idx < 12;
            return (
              <rect
                key={idx}
                x={x}
                y={y}
                width="2"
                height={barH}
                rx="1"
                fill={active ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.08)'}
              />
            );
          })}
          <rect x="61" y="1" width="3" height="26" rx="1.5" fill="#f8fafc" />
        </svg>
      );
    }

    case 'retro_dot_matrix':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, col) => {
            const cx = 4 + col * 4.7;
            const lit = col < 13;
            return [8, 14, 20].map((cy) => (
              <circle
                key={`${col}_${cy}`}
                cx={cx}
                cy={cy}
                r="1.75"
                fill={lit ? safeAccent : 'rgba(255,255,255,0.12)'}
              />
            ));
          })}
          <circle cx="65" cy="14" r="6" fill={safeAccent} />
          <circle cx="65" cy="14" r="2.2" fill="#f0f9ff" />
        </svg>
      );

    case 'vinyl_groove':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          {[8, 12, 16, 20].map((y) => (
            <React.Fragment key={y}>
              <line x1="2" y1={y} x2="66" y2={y} stroke={safeAccent} strokeWidth="1.6" strokeLinecap="round" />
              <line
                x1="68"
                y1={y}
                x2="114"
                y2={y}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </React.Fragment>
          ))}
          <rect x="64" y="4" width="9" height="20" rx="2.5" fill="#f8fafc" />
          <circle cx="68.5" cy="14" r="1.4" fill="#18181b" />
        </svg>
      );

    case 'cyber_beam':
      return (
        <svg viewBox="0 0 116 28" className="w-full h-7 overflow-visible" aria-hidden="true">
          <rect x="2" y="11" width="112" height="6" rx="2" fill="rgba(255,255,255,0.09)" />
          <rect x="2" y="10.5" width="76" height="7" rx="1.5" fill={safeAccent} />
          <circle cx="7" cy="14" r="2.2" fill="#f8fafc" />
          <circle cx="78" cy="14" r="12.5" fill={safeAccent} opacity="0.34" />
          <rect x="76.5" y="4" width="3.5" height="20" rx="1.75" fill="#f8fafc" />
        </svg>
      );
  }
};

export interface PlayerSliderStyleModalProps {
  open: boolean;
  value: PlayerSliderStyle;
  accentColor: string;
  es: boolean;
  onSelect: (style: PlayerSliderStyle) => void;
  onClose: () => void;
}

export const PlayerSliderStyleModal: React.FC<PlayerSliderStyleModalProps> = ({
  open,
  value,
  accentColor,
  es,
  onSelect,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : '#7ccbf0';

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-slider-style-title"
    >
      <div
        className="absolute inset-0 bg-black/72 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-[360px] rounded-[28px] bg-[#212529] border border-white/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-6 pt-6 pb-4 shrink-0">
          <h3
            id="player-slider-style-title"
            className="font-display text-[21px] font-semibold tracking-[-0.01em] text-white"
          >
            {es ? 'Player slider style' : 'Player slider style'}
          </h3>
        </div>

        <div className="px-5 pb-3 overflow-y-auto no-scrollbar max-h-[58vh]">
          <div className="grid grid-cols-2 gap-3">
            {PLAYER_SLIDER_STYLES.map((opt) => {
              const selected = value === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelect(opt.id);
                    onClose();
                  }}
                  aria-pressed={selected}
                  className="text-left rounded-[20px] p-3.5 transition-all active:scale-[0.98] flex flex-col justify-between gap-4 min-h-[140px] border"
                  style={
                    selected
                      ? {
                          backgroundColor: `${safeAccent}22`,
                          borderColor: safeAccent,
                          boxShadow: `0 0 0 1px ${safeAccent}33 inset`,
                        }
                      : {
                          backgroundColor: 'rgba(255,255,255,0.045)',
                          borderColor: 'rgba(255,255,255,0.06)',
                        }
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-[14px] font-semibold leading-tight"
                        style={{ color: selected ? safeAccent : '#f4f4f5' }}
                      >
                        {opt.label}
                      </p>
                      <p
                        className="text-[11px] leading-snug mt-0.5"
                        style={{ color: selected ? `${safeAccent}cc` : 'rgba(255,255,255,0.58)' }}
                      >
                        {es ? opt.descEs : opt.desc}
                      </p>
                    </div>
                    <span
                      className="mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
                      style={{
                        borderColor: selected ? safeAccent : 'rgba(255,255,255,0.72)',
                      }}
                    >
                      {selected && (
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: safeAccent }}
                        />
                      )}
                    </span>
                  </div>

                  <div className="w-full pt-1">
                    <SliderPreviewSvg id={opt.id} accent={safeAccent} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full text-[14px] font-semibold hover:bg-white/[0.06] transition-colors"
            style={{ color: safeAccent }}
          >
            {es ? 'Cancelar' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
