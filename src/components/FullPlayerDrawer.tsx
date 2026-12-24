import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Ban,
  ChevronDown,
  Clock,
  Download,
  FileText,
  Headphones,
  Infinity as InfinityIcon,
  Languages,
  ListMusic,
  ListPlus,
  Loader2,
  Maximize2,
  Mic2,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  RotateCw,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import { LyricoIcon } from './LyricoIcon';
import { autoMatchTrackWithLyrico } from '../lib/lyricoEngine';
import { getPlayerSliderStyleLabel } from './PlayerSliderStyleModal';
import { SlidingArtistText } from './SlidingArtistText';
import { StationStarsIcon } from './StationStarsIcon';
import { YouTubeMusicIcon } from './YouTubeMusicIcon';
import {
  fetchLyrics,
  formatLyricLanguageLabel,
  formatLyricsAsLrc,
  getLyricsFontPx,
  getLyricsLangPref,
  getTrackLyricOffset,
  loadCustomTrackLyrics,
  parseAnyLyrics,
  removeCustomTrackLyrics,
  saveCustomTrackLyrics,
  setLyricsFontPx,
  setLyricsLangPref,
  setTrackLyricOffset,
  type LyricLanguageCode,
  type LyricsResult,
} from '../lib/lyrics';
import { audioEngine, type AudioQualityPreference, type YtQualityPreference } from '../lib/audioEngine';
import { TrackStoreLinks } from '../lib/storeLinks';
import { extractYouTubeId, formatTime, getYouTubeCoverCandidates, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import { resolveLanguage, translate } from '../i18n';
import { loadInterfacePrefs } from './settings/SettingsExpressiveUI';
import type { Language, PlayerBackground, PlayerSliderStyle, RepeatMode, Track } from '../types';

function formatYtQualityBadge(q: string): string {
  switch (q) {
    case 'highres':
      return '4K';
    case 'hd2160':
      return '4K';
    case 'hd1440':
      return '1440p';
    case 'hd1080':
      return '1080p';
    case 'hd720':
      return '720p';
    case 'large':
      return '480p';
    case 'medium':
      return '360p';
    case 'small':
      return '240p';
    case 'tiny':
      return '144p';
    case 'auto':
      return 'Auto';
    default:
      return 'Auto';
  }
}

const YT_QUALITY_CHOICES: Array<{ id: YtQualityPreference; label: string }> = [
  { id: 'medium', label: '360p' },
  { id: 'large', label: '480p' },
  { id: 'hd720', label: '720p HD' },
  { id: 'hd1080', label: '1080p HD' },
  { id: 'auto', label: 'Auto' },
];

const AUDIO_QUALITY_CHOICES: Array<{ id: AudioQualityPreference; labelEs: string; labelEn: string; shortLabel: string }> = [
  { id: 'auto', labelEs: 'Auto', labelEn: 'Auto', shortLabel: 'Auto' },
  { id: 'lossless', labelEs: 'Sin pérdida', labelEn: 'Lossless', shortLabel: 'FLAC' },
  { id: 'high', labelEs: 'Alta · 320k', labelEn: 'High · 320k', shortLabel: '320k' },
  { id: 'normal', labelEs: 'Normal · 160k', labelEn: 'Normal · 160k', shortLabel: '160k' },
  { id: 'low', labelEs: 'Ahorro · 96k', labelEn: 'Saver · 96k', shortLabel: '96k' },
];

interface FullPlayerDrawerProps {
  open: boolean;
  partial: boolean;
  lang: Language;
  track: Track | null;
  isPlaying: boolean;
  isLiked: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  infinityQueue: boolean;
  infinityLoading?: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  queueCount: number;
  sleepLabel: string | null;
  activeStationLabel: string | null;
  stationLoading: boolean;
  ytBlocked?: boolean;
  overlayOpen?: boolean;
  codecLabel?: string;
  backgroundMode: PlayerBackground;
  sliderStyle?: PlayerSliderStyle;
  visualizerEnabled: boolean;
  accentColor: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleInfinityQueue: () => void;
  onToggleLike: () => void;
  onStartRadio: () => void;
  onLoadMoreSimilar: () => void;
  onDislikeCurrent: () => void;
  onGoArtist: () => void;
  onOpenEq: () => void;
  onOpenQueue: () => void;
  onOpenTimer: () => void;
  onOpenEdit: () => void;
  onAddToPlaylist: () => void;
  onDownload: () => void;
  onShare: () => void;
  onOpenMenu?: () => void;
  onOpenSliderStyle?: () => void;
  onToast?: (msg: string) => void;
}

interface CanvasParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
}

const AudioCanvasOverlay: React.FC<{
  active: boolean;
  enabled: boolean;
  videoActive: boolean;
  accentColor: string;
}> = ({ active, enabled, videoActive, accentColor }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const videoActiveRef = useRef(videoActive);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    videoActiveRef.current = videoActive;
  }, [videoActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const particles: CanvasParticle[] = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.2,
      vy: 0.00045 + Math.random() * 0.001,
      vx: (Math.random() - 0.5) * 0.00045,
      alpha: 0.16 + Math.random() * 0.38,
    }));

    let rafId = 0;
    let phase = 0;
    let smoothEnergy = 0;
    const smoothBins = new Float32Array(44);

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isVideo = videoActiveRef.current;
      const isLive = activeRef.current;
      const freq = audioEngine.getFrequencyData(smoothBins.length);

      let energy = 0;
      for (let i = 0; i < smoothBins.length; i++) {
        const target = isLive ? freq[i] || 0.12 : 0.05;
        smoothBins[i] += (target - smoothBins[i]) * 0.24;
        if (i < 16) energy += smoothBins[i];
      }
      energy /= 16;
      smoothEnergy += (energy - smoothEnergy) * 0.14;

      if (!prefersReducedMotion) {
        phase += isLive ? 0.032 + smoothEnergy * 0.035 : 0.007;
      }

      // Reactive radial energy halo anchored behind the lower canvas horizon
      const glowCenterY = isVideo ? h * 0.55 : h * 0.72;
      const glowRadius = Math.max(w, h) * (isVideo ? 0.55 : 0.48 + smoothEnergy * 0.16);
      const glow = ctx.createRadialGradient(w * 0.5, glowCenterY, 10, w * 0.5, glowCenterY, glowRadius);
      glow.addColorStop(0, `${accentColor}${isLive ? '2e' : '14'}`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Ambient drifting particles
      for (const p of particles) {
        if (!prefersReducedMotion) {
          p.y -= p.vy * (isLive ? 1 + smoothEnergy * 2.4 : 0.35);
          p.x += p.vx + Math.sin(phase + p.y * 6) * 0.0003;
          if (p.y < -0.02) p.y = 1.02;
          if (p.x < -0.02) p.x = 1.02;
          if (p.x > 1.02) p.x = -0.02;
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.alpha * (0.6 + smoothEnergy * 0.85)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * (1 + smoothEnergy * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [enabled, accentColor]);

  if (!enabled) return null;
  return (
    <canvas
      ref={canvasRef}
      className={
        videoActive
          ? 'absolute inset-x-0 bottom-0 h-[42%] w-full pointer-events-none'
          : 'absolute inset-0 w-full h-full pointer-events-none'
      }
      aria-hidden="true"
    />
  );
};

const WaveformSeekBar: React.FC<{
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  visualizerEnabled: boolean;
  accentColor: string;
  sliderStyle: PlayerSliderStyle;
  onSeek: (seconds: number) => void;
}> = ({
  currentTime,
  duration,
  isPlaying,
  visualizerEnabled,
  accentColor,
  sliderStyle,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);

  const displayedTime = scrubSeconds ?? currentTime;
  const progress = duration > 0 ? Math.min(1, Math.max(0, displayedTime / duration)) : 0;

  const progressRef = useRef(progress);
  const activeRef = useRef(isPlaying);
  const visRef = useRef(visualizerEnabled);
  const accentRef = useRef(accentColor);
  const styleRef = useRef<PlayerSliderStyle>(sliderStyle);
  const scrubbingRef = useRef(false);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    activeRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    visRef.current = visualizerEnabled;
  }, [visualizerEnabled]);

  useEffect(() => {
    accentRef.current = accentColor;
  }, [accentColor]);

  useEffect(() => {
    styleRef.current = sliderStyle;
  }, [sliderStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let phase = 0;
    let smoothAmp = activeRef.current ? 1 : 0;
    let smoothEnergy = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 44;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const playing = activeRef.current;
      const targetAmp = playing ? 1 : 0;
      smoothAmp += (targetAmp - smoothAmp) * Math.min(1, dt * 10);

      if (playing && visRef.current) {
        const freq = audioEngine.getFrequencyData(24);
        let energy = 0;
        for (let i = 0; i < 12; i++) energy += freq[i] || 0;
        energy /= 12;
        smoothEnergy += (energy - smoothEnergy) * Math.min(1, dt * 8);
      } else {
        smoothEnergy += (0 - smoothEnergy) * Math.min(1, dt * 6);
      }

      if (!prefersReducedMotion && smoothAmp > 0.005) {
        phase += dt * (4.8 + smoothEnergy * 2.2) * (0.35 + 0.65 * smoothAmp);
      }

      const padX = 10;
      const span = Math.max(20, w - padX * 2);
      const midY = h * 0.5;
      const prog = progressRef.current;
      const thumbX = padX + prog * span;
      const endX = padX + span;
      const accent = accentRef.current || '#7ccbf0';
      const style = styleRef.current || 'neon_glow';
      const scrubbing = scrubbingRef.current;
      const liveEnergy = visRef.current ? smoothEnergy * smoothAmp : 0;

      const traceCapsule = (x: number, y: number, cw: number, ch: number, cr: number) => {
        const r = Math.min(cr, cw / 2, ch / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + cw - r, y);
        ctx.arcTo(x + cw, y, x + cw, y + r, r);
        ctx.lineTo(x + cw, y + ch - r);
        ctx.arcTo(x + cw, y + ch, x + cw - r, y + ch, r);
        ctx.lineTo(x + r, y + ch);
        ctx.arcTo(x, y + ch, x, y + ch - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
      };

      const drawVerticalBarThumb = (x: number, th: number, tw: number, color: string, core = true) => {
        ctx.save();
        if (playing || scrubbing) {
          ctx.shadowColor = `${color}aa`;
          ctx.shadowBlur = scrubbing ? 14 : 7;
        }
        ctx.fillStyle = color;
        traceCapsule(x - tw / 2, midY - th / 2, tw, th, tw / 2);
        ctx.fill();
        if (core) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          traceCapsule(x - Math.max(1.2, tw - 2.2) / 2, midY - (th - 4) / 2, Math.max(1.2, tw - 2.2), Math.max(4, th - 4), tw / 2);
          ctx.fill();
        }
        ctx.restore();
      };

      if (style === 'capsule') {
        const barH = scrubbing ? 11 : 7;
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 0.5) {
          ctx.fillStyle = accent;
          traceCapsule(padX, midY - barH / 2, playedW, barH, barH / 2);
          ctx.fill();
        }
      } else if (style === 'slim') {
        const barH = scrubbing ? 4.5 : 2.6;
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 0.5) {
          ctx.fillStyle = accent;
          traceCapsule(padX, midY - barH / 2, playedW, barH, barH / 2);
          ctx.fill();
        }
        if (scrubbing) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(thumbX, midY, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'material') {
        const barH = scrubbing ? 12 : 10;
        const gap = 6;
        const playedW = Math.max(0, thumbX - padX - gap);
        if (playedW > 2) {
          ctx.fillStyle = accent;
          traceCapsule(padX, midY - barH / 2, playedW, barH, 4.5);
          ctx.fill();
        }
        const remStart = thumbX + gap;
        const remW = Math.max(0, endX - remStart);
        if (remW > 2) {
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          traceCapsule(remStart, midY - barH / 2, remW, barH, 4.5);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.52)';
          ctx.beginPath();
          ctx.arc(endX - 5.5, midY, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        drawVerticalBarThumb(thumbX, scrubbing ? 26 : 22, scrubbing ? 5.5 : 4.5, accent, false);
      } else if (style === 'wavy') {
        if (thumbX < endX - 0.5) {
          ctx.beginPath();
          ctx.moveTo(thumbX, midY);
          ctx.lineTo(endX, midY);
          ctx.strokeStyle = 'rgba(255,255,255,0.2)';
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        const playedW = thumbX - padX;
        if (playedW > 1) {
          const amp = (2.2 + 3.2 * smoothAmp + liveEnergy * 2.5) * (scrubbing ? 0.6 : 1);
          const freq = 0.16;
          ctx.save();
          ctx.beginPath();
          for (let x = padX; x <= thumbX; x += 2) {
            const t = x - padX;
            const edgeFade = Math.min(1, t / 12, (thumbX - x) / 10);
            const y = midY + Math.sin(t * freq - phase * 1.15) * amp * Math.max(0.2, edgeFade);
            if (x === padX) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = accent;
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        if (playing || scrubbing) {
          ctx.shadowColor = `${accent}aa`;
          ctx.shadowBlur = scrubbing ? 14 : 8;
        }
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 8.5 : 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (style === 'squiggly') {
        if (thumbX < endX - 0.5) {
          ctx.beginPath();
          for (let x = thumbX; x <= endX; x += 3) {
            const y = midY + Math.sin((x - padX) * 0.065) * 1.6;
            if (x === thumbX) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = 'rgba(255,255,255,0.24)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        const playedW = thumbX - padX;
        if (playedW > 0.5) {
          const amp = (1.8 + 4.0 * smoothAmp + liveEnergy * 3.0) * (scrubbing ? 0.55 : 1);
          ctx.save();
          ctx.beginPath();
          for (let x = padX; x <= thumbX; x += 2) {
            const y = midY + Math.sin((x - padX) * 0.115 - phase) * amp;
            if (x === padX) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          if (playing || scrubbing) {
            ctx.shadowColor = `${accent}88`;
            ctx.shadowBlur = scrubbing ? 12 : 6;
          }
          ctx.strokeStyle = accent;
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        }
        drawVerticalBarThumb(thumbX, scrubbing ? 22 : 18, scrubbing ? 5.2 : 4.2, accent, true);
      } else if (style === 'neon_glow') {
        const barH = scrubbing ? 6.5 : 5;
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 0.5) {
          ctx.save();
          ctx.shadowColor = accent;
          ctx.shadowBlur = scrubbing ? 18 : 13 + liveEnergy * 8;
          ctx.fillStyle = accent;
          traceCapsule(padX, midY - (barH + 1) / 2, playedW, barH + 1, (barH + 1) / 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#f0f9ff';
          traceCapsule(padX + 1, midY - 1.3, Math.max(1, playedW - 2), 2.6, 1.3);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = `${accent}3d`;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 13 : 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = accent;
        ctx.shadowBlur = scrubbing ? 16 : 10;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 7.2 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(thumbX, midY, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (style === 'gradient_flow') {
        const barH = scrubbing ? 7.5 : 5.6;
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 0.5) {
          const grad = ctx.createLinearGradient(padX, midY, Math.max(padX + 20, thumbX), midY);
          grad.addColorStop(0, '#d8b4fe');
          grad.addColorStop(0.5, '#93c5fd');
          grad.addColorStop(1, accent);
          ctx.fillStyle = grad;
          traceCapsule(padX, midY - barH / 2, playedW, barH, barH / 2);
          ctx.fill();
        }
        ctx.save();
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 7.5 : 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (style === 'star_cosmic') {
        const barH = scrubbing ? 7 : 5.5;
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 0.5) {
          ctx.save();
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.9;
          traceCapsule(padX, midY - barH / 2, playedW, barH, barH / 2);
          ctx.fill();
          ctx.restore();
          const starCount = Math.max(3, Math.min(18, Math.floor(playedW / 16)));
          for (let i = 0; i < starCount; i++) {
            const seed = (i * 53.7) % 100;
            const sx = padX + 6 + ((seed / 100) * Math.max(4, playedW - 12));
            const sy = midY + Math.sin(i * 2.4 + phase * 0.45) * 6.5;
            const twinkle = 0.55 + 0.45 * Math.sin(phase * 1.4 + i * 1.7);
            const sr = (i % 3 === 0 ? 2.1 : 1.35) * (0.7 + 0.3 * twinkle);
            ctx.save();
            ctx.fillStyle = '#f0f9ff';
            ctx.globalAlpha = twinkle;
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.save();
        ctx.fillStyle = `${accent}44`;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 11.5 : 9.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 6.5 : 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (style === 'liquid_lava') {
        const barH = scrubbing ? 9 : 7.5;
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        traceCapsule(padX, midY - barH / 2, span, barH, barH / 2);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 2) {
          ctx.save();
          ctx.beginPath();
          const steps = Math.max(10, Math.floor(playedW / 5));
          for (let i = 0; i <= steps; i++) {
            const x = padX + (i / steps) * playedW;
            const wave = Math.sin(x * 0.11 - phase * 1.1) * (1.8 + 2.2 * smoothAmp + liveEnergy * 1.8);
            const y = midY - barH * 0.45 + wave;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          for (let i = steps; i >= 0; i--) {
            const x = padX + (i / steps) * playedW;
            const wave = Math.sin(x * 0.11 - phase * 1.1 + 1.1) * (1.6 + 2.0 * smoothAmp + liveEnergy * 1.6);
            ctx.lineTo(x, midY + barH * 0.45 + wave);
          }
          ctx.closePath();
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 8.5 : 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(thumbX - 2, midY - 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (style === 'audio_visualizer') {
        const barW = 2.4;
        const barGap = 3.2;
        const step = barW + barGap;
        const count = Math.max(10, Math.floor(span / step));
        for (let i = 0; i < count; i++) {
          const x = padX + i * step;
          const base = 0.24 + 0.56 * Math.abs(Math.sin(i * 0.78) * Math.cos(i * 0.37 + 0.4));
          const anim =
            playing && smoothAmp > 0.05
              ? 0.6 + 0.4 * Math.sin(phase * 1.9 + i * 0.9) * (0.45 + liveEnergy)
              : 1;
          const bh = Math.max(4, Math.min(h - 8, base * (h - 10) * anim));
          const active = x + barW / 2 <= thumbX;
          ctx.fillStyle = active ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.1)';
          traceCapsule(x, midY - bh / 2, barW, bh, barW / 2);
          ctx.fill();
        }
        drawVerticalBarThumb(thumbX, scrubbing ? 30 : 26, 3.2, '#f8fafc', false);
      } else if (style === 'retro_dot_matrix') {
        const step = 6;
        const cols = Math.max(8, Math.floor(span / step));
        const rows = [-6, 0, 6];
        for (let c = 0; c < cols; c++) {
          const cx = padX + c * step + 2;
          const lit = cx <= thumbX;
          ctx.fillStyle = lit ? accent : 'rgba(255,255,255,0.14)';
          for (const dy of rows) {
            ctx.beginPath();
            ctx.arc(cx, midY + dy, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.save();
        ctx.shadowColor = `${accent}aa`;
        ctx.shadowBlur = scrubbing ? 14 : 7;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 8.2 : 6.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#f0f9ff';
        ctx.beginPath();
        ctx.arc(thumbX, midY, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (style === 'vinyl_groove') {
        const grooves = [-6, -2, 2, 6];
        for (const dy of grooves) {
          const y = midY + dy;
          if (thumbX > padX + 1) {
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(padX, y);
            ctx.lineTo(thumbX, y);
            ctx.stroke();
          }
          if (thumbX < endX - 1) {
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.lineWidth = 1.3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(thumbX, y);
            ctx.lineTo(endX, y);
            ctx.stroke();
          }
        }
        ctx.save();
        ctx.fillStyle = '#f8fafc';
        traceCapsule(thumbX - 4.5, midY - (scrubbing ? 12 : 10), 9, scrubbing ? 24 : 20, 2.5);
        ctx.fill();
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(thumbX, midY, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // 'cyber_beam' — sci-fi laser rail
        const barH = scrubbing ? 8.5 : 7;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        traceCapsule(padX, midY - barH / 2, span, barH, 2.5);
        ctx.fill();
        const playedW = Math.max(0, thumbX - padX);
        if (playedW > 1) {
          ctx.save();
          ctx.shadowColor = accent;
          ctx.shadowBlur = scrubbing ? 16 : 9;
          ctx.fillStyle = accent;
          traceCapsule(padX, midY - barH / 2, playedW, barH, 2);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(padX + 5, midY, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.fillStyle = `${accent}4f`;
        ctx.beginPath();
        ctx.arc(thumbX, midY, scrubbing ? 14 : 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        traceCapsule(thumbX - 2, midY - (scrubbing ? 12 : 10), 4, scrubbing ? 24 : 20, 2);
        ctx.fill();
        ctx.restore();
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const calcSecondsFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const padX = 10;
    const span = Math.max(1, rect.width - padX * 2);
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - padX) / span));
    return ratio * duration;
  };

  return (
    <div>
      <div
        ref={containerRef}
        data-no-swipe="true"
        role="slider"
        tabIndex={duration > 0 ? 0 : -1}
        aria-label="Seek timeline"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, Math.round(duration))}
        aria-valuenow={Math.round(displayedTime)}
        onPointerDown={(e) => {
          if (duration <= 0) return;
          e.stopPropagation();
          draggingRef.current = true;
          scrubbingRef.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
          const sec = calcSecondsFromClientX(e.clientX);
          setScrubSeconds(sec);
          onSeek(sec);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || duration <= 0) return;
          e.stopPropagation();
          const sec = calcSecondsFromClientX(e.clientX);
          setScrubSeconds(sec);
          onSeek(sec);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          scrubbingRef.current = false;
          setScrubSeconds(null);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          scrubbingRef.current = false;
          setScrubSeconds(null);
        }}
        onKeyDown={(e) => {
          if (duration <= 0) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, currentTime - 5));
          }
        }}
        className={`relative w-full h-11 touch-none select-none ${
          duration > 0 ? 'cursor-pointer' : 'opacity-45 cursor-default'
        }`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
      <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-300 mt-0.5">
        <span>{formatTime(displayedTime)}</span>
        <span>{duration > 0 ? formatTime(duration) : 'LIVE'}</span>
      </div>
    </div>
  );
};

function resolveFallbackCodec(track: Track): string {
  if (track.codec) return track.codec;
  const yt = track.youtubeId || extractYouTubeId(track.src || '');
  if (yt) return 'Opus / AAC';
  const s = `${track.mime || ''} ${track.src || ''}`.toLowerCase();
  if (s.includes('flac')) return 'FLAC';
  if (s.includes('mpeg') || s.includes('.mp3')) return 'MP3';
  if (s.includes('opus')) return 'Opus';
  if (s.includes('aac') || s.includes('.m4a') || s.includes('mp4')) return 'AAC · M4A';
  if (s.includes('ogg') || s.includes('vorbis')) return 'Vorbis · OGG';
  if (s.includes('wav')) return 'PCM · WAV';
  return track.platform === 'radio' ? 'MP3 · Stream' : 'Audio Stream';
}

export const FullPlayerDrawer: React.FC<FullPlayerDrawerProps> = ({
  open,
  partial,
  lang,
  track,
  isPlaying,
  isLiked,
  isShuffle,
  repeatMode,
  infinityQueue,
  infinityLoading = false,
  currentTime,
  duration,
  volume,
  queueCount,
  sleepLabel,
  activeStationLabel,
  stationLoading,
  ytBlocked = false,
  overlayOpen = false,
  codecLabel,
  backgroundMode,
  sliderStyle = 'neon_glow',
  visualizerEnabled,
  accentColor,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onToggleRepeat,
  onToggleInfinityQueue,
  onToggleLike,
  onStartRadio,
  onLoadMoreSimilar,
  onDislikeCurrent,
  onGoArtist,
  onOpenEq,
  onOpenQueue,
  onOpenTimer,
  onOpenEdit,
  onAddToPlaylist,
  onDownload,
  onShare,
  onOpenMenu,
  onOpenSliderStyle,
  onToast,
}) => {
  const [showLyrics, setShowLyrics] = useState(false);
  const [videoLyricsOpen, setVideoLyricsOpen] = useState(false);
  const [videoLyricEditorOpen, setVideoLyricEditorOpen] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsState, setLyricsState] = useState<'idle' | 'loading' | 'none'>('idle');
  const [lyricOffset, setLyricOffset] = useState(0);
  const [lyricAutoScroll, setLyricAutoScroll] = useState(true);
  const [lyricEditorOpen, setLyricEditorOpen] = useState(false);
  const [lyricDraft, setLyricDraft] = useState('');
  const [lyricNotice, setLyricNotice] = useState<string | null>(null);
  const [lyricLangPref, setLyricLangPref] = useState<LyricLanguageCode>(() => getLyricsLangPref());
  const [lyricFontPx, setLyricFontPx] = useState<number>(() => getLyricsFontPx());
  const [lyricoLoading, setLyricoLoading] = useState(false);
  const lyricFileInputRef = useRef<HTMLInputElement | null>(null);
  const activeLyricRef = useRef<HTMLParagraphElement | null>(null);

  const handleLyricoMatch = async () => {
    if (lyricoLoading || !track) return;
    setLyricoLoading(true);
    try {
      const res = await autoMatchTrackWithLyrico(track, { forceCover: true, forceLyrics: true });
      const msg = res.coverUpdated || res.lyricsUpdated
        ? (es
            ? `Lyrico: Sincronizado «${track.title}» (${res.coverUpdated ? 'Carátula' : ''}${res.coverUpdated && res.lyricsUpdated ? ' + ' : ''}${res.lyricsUpdated ? (res.hasSyncedLyrics ? 'Letra sincronizada' : 'Letra') : ''})`
            : `Lyrico: Synced "${track.title}"`)
        : (es ? `Lyrico: Sin cambios para «${track.title}»` : `Lyrico: No changes found for "${track.title}"`);
      if (onToast) {
        onToast(msg);
      } else {
        setLyricNotice(msg);
      }
      if (res.coverUpdated || res.lyricsUpdated) {
        const custom = await loadCustomTrackLyrics(track.id);
        if (custom) {
          setLyrics(parseAnyLyrics(custom.raw, { source: (custom as any).source || 'Lyrico' }));
        }
      }
    } catch {
      const errMsg = es ? 'Lyrico: Error de sincronización' : 'Lyrico: Sync error';
      if (onToast) onToast(errMsg);
      else setLyricNotice(errMsg);
    } finally {
      setLyricoLoading(false);
    }
  };

  useEffect(() => {
    setLyricOffset(getTrackLyricOffset(track?.id));
    setLyricEditorOpen(false);
    setVideoLyricEditorOpen(false);
    setLyricNotice(null);
  }, [track?.id]);

  const lyricsWanted = showLyrics || videoLyricsOpen || videoLyricEditorOpen;

  useEffect(() => {
    if (!lyricsWanted || !track) return;
    let alive = true;
    setLyrics(null);
    setLyricsState('loading');

    const load = async () => {
      // 1. Custom saved lyric (LRC/ELRC/VTT/SRT/TXT)
      const saved = await loadCustomTrackLyrics(track.id);
      if (!alive) return;
      if (saved?.raw) {
        const parsed = parseAnyLyrics(saved.raw, {
          source: 'custom',
          fileName: saved.fileName,
          lang: saved.lang,
        });
        setLyrics(parsed);
        setLyricDraft(saved.raw);
        setLyricsState(parsed.synced.length || parsed.plain ? 'idle' : 'none');
        return;
      }

      // 2. Embedded lyrics tag inside track metadata
      if (track.lyrics?.trim()) {
        const embedded = parseAnyLyrics(track.lyrics, { source: 'embedded' });
        if (embedded.synced.length || embedded.plain) {
          setLyrics(embedded);
          setLyricDraft(track.lyrics);
          setLyricsState('idle');
          return;
        }
      }

      // 3. Online synced lyrics lookup
      const online = await fetchLyrics(track.title || '', track.artist || '', track.duration);
      if (!alive) return;
      setLyrics(online);
      if (online) {
        setLyricDraft(formatLyricsAsLrc(online, { title: track.title, artist: track.artist, album: track.album }));
      } else {
        setLyricDraft('');
      }
      setLyricsState(online ? 'idle' : 'none');
    };

    void load();
    return () => {
      alive = false;
    };
  }, [lyricsWanted, track?.id, track?.title, track?.artist, track?.album, track?.duration, track?.lyrics]);

  const activeLyricIdx = lyrics?.synced.length
    ? lyrics.synced.reduce((acc, l, idx) => (l.time <= currentTime + lyricOffset + 0.25 ? idx : acc), -1)
    : -1;

  useEffect(() => {
    if (!lyricAutoScroll || !showLyrics || lyricEditorOpen) return;
    activeLyricRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeLyricIdx, lyricAutoScroll, showLyrics, lyricEditorOpen]);

  const handleChangeLyricLang = (next: LyricLanguageCode) => {
    const saved = setLyricsLangPref(next);
    setLyricLangPref(saved);
    setLyricNotice(
      es
        ? `Idioma de letra: ${saved === 'auto' ? 'Auto' : saved === 'orig' ? 'Original' : saved.toUpperCase()}`
        : `Lyrics language: ${saved === 'auto' ? 'Auto' : saved === 'orig' ? 'Original' : saved.toUpperCase()}`
    );
  };

  const handleStepLyricFont = (delta: number) => {
    setLyricFontPx((prev) => setLyricsFontPx(prev + delta));
  };

  const handleLoadLyricFile = (file: File) => {
    if (!track) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = String(ev.target?.result || '');
      if (!text.trim()) {
        setLyricNotice(es ? 'El archivo está vacío' : 'Lyric file is empty');
        return;
      }
      await saveCustomTrackLyrics(track.id, text, file.name, lyricLangPref);
      const parsed = parseAnyLyrics(text, { source: 'custom', fileName: file.name, lang: lyricLangPref });
      setLyrics(parsed);
      setLyricDraft(text);
      setLyricsState(parsed.synced.length || parsed.plain ? 'idle' : 'none');
      setLyricEditorOpen(false);
      setVideoLyricEditorOpen(false);
      setVideoLyricsOpen(true);
      setLyricNotice(
        parsed.synced.length
          ? `${file.name} · ${parsed.synced.length} ${es ? 'líneas sincronizadas' : 'synced lines'}`
          : file.name
      );
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleSaveLyricDraft = async () => {
    if (!track) return;
    const trimmed = lyricDraft.trim();
    if (!trimmed) return;
    await saveCustomTrackLyrics(track.id, trimmed, lyrics?.fileName, lyricLangPref);
    const parsed = parseAnyLyrics(trimmed, {
      source: 'custom',
      fileName: lyrics?.fileName,
      lang: lyricLangPref,
    });
    setLyrics(parsed);
    setLyricsState(parsed.synced.length || parsed.plain ? 'idle' : 'none');
    setLyricEditorOpen(false);
    setVideoLyricEditorOpen(false);
    setVideoLyricsOpen(true);
    const langTag = lyricLangPref !== 'auto' ? ` · ${formatLyricLanguageLabel(lyricLangPref, es)}` : '';
    setLyricNotice(
      parsed.synced.length
        ? es
          ? `Guardado · ${parsed.synced.length} líneas${langTag}`
          : `Saved · ${parsed.synced.length} lines${langTag}`
        : es
        ? `Letra guardada${langTag}`
        : `Lyrics saved${langTag}`
    );
  };

  const handleRemoveCustomLyrics = async () => {
    if (!track) return;
    await removeCustomTrackLyrics(track.id);
    setLyricNotice(es ? 'Letra personalizada eliminada' : 'Custom lyrics removed');
    setLyricEditorOpen(false);
    setLyrics(null);
    setLyricsState('loading');
    if (track.lyrics?.trim()) {
      const embedded = parseAnyLyrics(track.lyrics, { source: 'embedded' });
      setLyrics(embedded);
      setLyricsState(embedded.synced.length || embedded.plain ? 'idle' : 'none');
      return;
    }
    const online = await fetchLyrics(track.title || '', track.artist || '', track.duration);
    setLyrics(online);
    setLyricsState(online ? 'idle' : 'none');
  };

  const handleExportLrc = () => {
    if (!track || !lyrics) return;
    const content = formatLyricsAsLrc(lyrics, {
      title: track.title,
      artist: track.artist,
      album: track.album,
    });
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = `${track.artist || 'Melodic'} - ${track.title || 'Lyrics'}`
      .replace(/[\\/:*?"<>|]+/g, '_')
      .trim();
    a.href = url;
    a.download = `${safeName}.lrc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setLyricNotice(es ? `Exportado: ${safeName}.lrc` : `Exported: ${safeName}.lrc`);
  };

  const handleAdjustOffset = (delta: number | 'reset') => {
    if (!track) return;
    const next = delta === 'reset' ? 0 : lyricOffset + delta;
    setLyricOffset(setTrackLyricOffset(track.id, next));
  };

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [mediaMode, setMediaMode] = useState<'audio' | 'video'>('audio');
  const [videoExpanded, setVideoExpanded] = useState(false);
  const [videoHudHidden, setVideoHudHidden] = useState(false);
  const [videoCropMode, setVideoCropMode] = useState<'cover' | 'contain'>(() => {
    try {
      return localStorage.getItem('melodic_video_crop') === 'contain' ? 'contain' : 'cover';
    } catch {
      return 'cover';
    }
  });
  const [videoRotated, setVideoRotated] = useState(false);
  const [videoSwitching, setVideoSwitching] = useState(false);
  const [videoQuality, setVideoQuality] = useState<string>(() => audioEngine.getYtPlaybackQuality());
  const [videoQualityPref, setVideoQualityPref] = useState<YtQualityPreference>(() =>
    audioEngine.getYtQualityPreference()
  );
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [stationHubOpen, setStationHubOpen] = useState(false);
  const [audioQualityPref, setAudioQualityPref] = useState<AudioQualityPreference>(() =>
    audioEngine.getAudioQualityPreference()
  );
  const lastVolumeRef = useRef(volume > 0 ? volume : 0.85);
  const [ytActiveVideoId, setYtActiveVideoId] = useState<string | null>(() =>
    audioEngine.isUsingYtIframe() ? audioEngine.getCurrentYtVideoId() : null
  );
  const [inlineRect, setInlineRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const inlineVideoSlotRef = useRef<HTMLDivElement | null>(null);
  const expandedStageRef = useRef<HTMLDivElement | null>(null);
  const videoAutoHideRef = useRef<number | null>(null);
  const [videoScrubSeconds, setVideoScrubSeconds] = useState<number | null>(null);
  const videoScrubbingRef = useRef(false);
  const [inlineQualityMenuOpen, setInlineQualityMenuOpen] = useState(false);

  const [coverIdx, setCoverIdx] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragUpY, setDragUpY] = useState(0);
  const [isSwipingDown, setIsSwipingDown] = useState(false);
  const [isSwipingUp, setIsSwipingUp] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  const swipeStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    direction: 'none' | 'down' | 'up' | 'horizontal';
  }>({ active: false, startX: 0, startY: 0, startTime: 0, direction: 'none' });
  const dragOffsetRef = useRef(0);
  const rawUpDistRef = useRef(0);
  const closeAnimTimerRef = useRef<number | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<{ side: 'left' | 'right'; seq: number } | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const doubleTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });
  const singleTapTimerRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<{ target: number; expiresAt: number } | null>(null);
  const audioTapDownRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  useEffect(() => {
    return () => {
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const triggerDoubleTapSeek = (side: 'left' | 'right') => {
    const now = Date.now();
    const baseTime =
      pendingSeekRef.current && pendingSeekRef.current.expiresAt > now
        ? pendingSeekRef.current.target
        : currentTime;
    const nextTime =
      side === 'left'
        ? Math.max(0, baseTime - 15)
        : duration > 0
        ? Math.min(duration, baseTime + 15)
        : baseTime + 15;
    pendingSeekRef.current = { target: nextTime, expiresAt: now + 900 };
    onSeek(nextTime);
    setSeekFeedback((prev) => ({ side, seq: (prev?.seq ?? 0) + 1 }));
    if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => setSeekFeedback(null), 680);
  };

  const handleUpperAreaTap = (
    clientX: number,
    rect: DOMRect,
    onSingleTap?: () => void
  ) => {
    const side: 'left' | 'right' = clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    const isDouble =
      now - doubleTapRef.current.time < 380 && doubleTapRef.current.side === side;

    if (isDouble) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      doubleTapRef.current = { time: 0, side };
      triggerDoubleTapSeek(side);
      return;
    }

    doubleTapRef.current = { time: now, side };
    if (onSingleTap) {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        onSingleTap();
      }, 280);
    }
  };

  const renderSeekRipple = () => {
    if (!seekFeedback) return null;
    const isLeft = seekFeedback.side === 'left';
    return (
      <div
        key={seekFeedback.seq}
        className={`pointer-events-none absolute inset-y-0 ${
          isLeft ? 'left-0 rounded-r-full' : 'right-0 rounded-l-full'
        } w-[46%] flex items-center justify-center z-40`}
        style={{
          background: isLeft
            ? 'radial-gradient(circle at 35% 50%, color-mix(in srgb, var(--accent) 28%, rgba(255,255,255,0.14)) 0%, transparent 72%)'
            : 'radial-gradient(circle at 65% 50%, color-mix(in srgb, var(--accent) 28%, rgba(255,255,255,0.14)) 0%, transparent 72%)',
        }}
        aria-hidden="true"
      >
        <span className="text-sm font-bold font-mono-tabular text-white/95 tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          {isLeft ? '-15s' : '+15s'}
        </span>
      </div>
    );
  };

  const es = resolveLanguage(lang) === 'es';
  const ytIdForTrack = track ? track.youtubeId || extractYouTubeId(track.src || '') : null;

  useEffect(() => {
    const prevQualityCb = audioEngine.onYtQualityChange;
    const prevModeCb = audioEngine.onYtModeChange;
    audioEngine.onYtQualityChange = (q, available) => {
      setVideoQuality(q);
      prevQualityCb?.(q, available);
    };
    audioEngine.onYtModeChange = (active, vid) => {
      setYtActiveVideoId(active ? vid : null);
      prevModeCb?.(active, vid);
    };
    return () => {
      audioEngine.onYtQualityChange = prevQualityCb;
      audioEngine.onYtModeChange = prevModeCb;
    };
  }, []);

  useEffect(() => {
    setDetailsOpen(false);
    setQualityMenuOpen(false);
    setInlineQualityMenuOpen(false);
    if (!open) {
      setVideoExpanded(false);
      setVideoHudHidden(false);
      setVideoRotated(false);
      setInlineRect(null);
      audioEngine.setYtVideoPresentation({ visible: false });
    }
  }, [open]);

  // Keep video seamlessly synced when track changes while in video mode
  useEffect(() => {
    if (!open || mediaMode !== 'video' || !ytIdForTrack || !track) return;
    if (audioEngine.isUsingYtIframe() && audioEngine.getCurrentYtVideoId() === ytIdForTrack) {
      setYtActiveVideoId(ytIdForTrack);
      setVideoSwitching(false);
      return;
    }
    let cancelled = false;
    setVideoSwitching(true);
    void audioEngine
      .switchToYtVideoAtCurrentTime(ytIdForTrack, {
        title: track.title,
        artist: track.artist,
        duration: track.duration,
      })
      .then((ok) => {
        if (!cancelled) {
          setVideoSwitching(false);
          if (ok) {
            setYtActiveVideoId(ytIdForTrack);
            setVideoQuality(audioEngine.getYtPlaybackQuality());
          }
        }
      })
      .catch(() => {
        if (!cancelled) setVideoSwitching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mediaMode, ytIdForTrack, track?.id]);

  // Persist crop mode preference ("Recortado" default)
  const toggleVideoCropMode = () => {
    setVideoCropMode((prev) => {
      const next = prev === 'cover' ? 'contain' : 'cover';
      try {
        localStorage.setItem('melodic_video_crop', next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  // Auto-hide controls in expanded mode leaving ONLY the YouTube Music symbol
  const clearVideoAutoHide = () => {
    if (videoAutoHideRef.current !== null) {
      window.clearTimeout(videoAutoHideRef.current);
      videoAutoHideRef.current = null;
    }
  };

  const scheduleVideoAutoHide = () => {
    clearVideoAutoHide();
    if (!videoExpanded || !isPlaying || qualityMenuOpen || videoLyricEditorOpen || videoScrubbingRef.current) return;
    videoAutoHideRef.current = window.setTimeout(() => {
      setVideoHudHidden(true);
    }, 3800);
  };

  useEffect(() => {
    if (!open || mediaMode !== 'video' || !videoExpanded || videoHudHidden || qualityMenuOpen || videoLyricEditorOpen || !isPlaying) {
      clearVideoAutoHide();
      return;
    }
    scheduleVideoAutoHide();
    return () => clearVideoAutoHide();
  }, [open, mediaMode, videoExpanded, videoHudHidden, qualityMenuOpen, videoLyricEditorOpen, isPlaying]);

  // Project the SINGLE audioEngine YouTube IFrame into inline card OR edge-to-edge vertical fullscreen
  useEffect(() => {
    const shouldShowVideo =
      open &&
      mediaMode === 'video' &&
      !showLyrics &&
      !detailsOpen &&
      !overlayOpen &&
      Boolean(ytIdForTrack) &&
      ytActiveVideoId === ytIdForTrack;

    if (!shouldShowVideo) {
      setInlineRect(null);
      audioEngine.setYtVideoPresentation({ visible: false });
      return;
    }

    const syncPresentation = () => {
      if (videoExpanded) {
        const vw = window.innerWidth;
        const vh = window.visualViewport?.height || window.innerHeight;
        setInlineRect(null);
        audioEngine.setYtVideoPresentation({
          visible: true,
          rect: { top: 0, left: 0, width: vw, height: vh },
          cropMode: videoCropMode,
          rotated: videoRotated,
          borderRadius: 0,
          zIndex: 88,
        });
        return;
      }
      const el = inlineVideoSlotRef.current;
      if (!el) {
        setInlineRect(null);
        audioEngine.setYtVideoPresentation({ visible: false });
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20) {
        setInlineRect(null);
        audioEngine.setYtVideoPresentation({ visible: false });
        return;
      }
      const rect = { top: r.top, left: r.left, width: r.width, height: r.height };
      setInlineRect(rect);
      audioEngine.setYtVideoPresentation({
        visible: true,
        rect,
        cropMode: 'cover',
        rotated: false,
        borderRadius: 16,
        zIndex: 58,
      });
    };

    syncPresentation();
    const raf = requestAnimationFrame(syncPresentation);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPresentation) : null;
    if (ro && inlineVideoSlotRef.current) ro.observe(inlineVideoSlotRef.current);
    if (ro && expandedStageRef.current) ro.observe(expandedStageRef.current);
    window.addEventListener('resize', syncPresentation);
    window.addEventListener('orientationchange', syncPresentation);
    window.visualViewport?.addEventListener('resize', syncPresentation);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', syncPresentation);
      window.removeEventListener('orientationchange', syncPresentation);
      window.visualViewport?.removeEventListener('resize', syncPresentation);
    };
  }, [
    open,
    mediaMode,
    showLyrics,
    detailsOpen,
    overlayOpen,
    ytIdForTrack,
    ytActiveVideoId,
    videoExpanded,
    videoCropMode,
    videoRotated,
    partial,
  ]);

  useEffect(() => {
    return () => {
      clearVideoAutoHide();
      audioEngine.setYtVideoPresentation({ visible: false });
    };
  }, []);

  const handleSelectMediaMode = (next: 'audio' | 'video', openExpanded = false) => {
    if (next === 'video') {
      setShowLyrics(false);
      setMediaMode('video');
      if (openExpanded) {
        setVideoExpanded(true);
        setVideoHudHidden(false);
      }
      return;
    }
    setVideoExpanded(false);
    setVideoHudHidden(false);
    setVideoRotated(false);
    setQualityMenuOpen(false);
    setMediaMode('audio');
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleSelectQuality = (q: YtQualityPreference) => {
    setVideoQualityPref(q);
    setVideoQuality(q === 'auto' ? audioEngine.getYtPlaybackQuality() : q);
    audioEngine.setYtVideoQuality(q);
    setQualityMenuOpen(false);
    setInlineQualityMenuOpen(false);
    scheduleVideoAutoHide();
  };

  const handleSelectAudioQuality = (q: AudioQualityPreference) => {
    setAudioQualityPref(q);
    audioEngine.setAudioQualityPreference(q);
  };

  const handleToggleMute = () => {
    if (volume > 0.01) {
      lastVolumeRef.current = volume;
      onVolumeChange(0);
    } else {
      onVolumeChange(Math.max(0.1, lastVolumeRef.current || 0.85));
    }
  };

  const handleEnterZenSymbolMode = () => {
    setQualityMenuOpen(false);
    clearVideoAutoHide();
    setVideoHudHidden(true);
  };

  useEffect(() => {
    if (!open) {
      if (closeAnimTimerRef.current) {
        window.clearTimeout(closeAnimTimerRef.current);
        closeAnimTimerRef.current = null;
      }
      dragOffsetRef.current = 0;
      rawUpDistRef.current = 0;
      setDragOffsetY(0);
      setDragUpY(0);
      setIsSwipingDown(false);
      setIsSwipingUp(false);
      setIsDismissing(false);
      swipeStateRef.current.active = false;
      swipeStateRef.current.direction = 'none';
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (closeAnimTimerRef.current) window.clearTimeout(closeAnimTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setCoverIdx(0);
    setCoverFailed(false);
  }, [track?.id, track?.cover, track?.youtubeId, track?.src]);

  useEffect(() => {
    if (!open || overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.key === 'Escape') {
        if (qualityMenuOpen) {
          setQualityMenuOpen(false);
        } else if (videoExpanded && videoHudHidden) {
          setVideoHudHidden(false);
        } else if (videoExpanded) {
          setVideoExpanded(false);
          setVideoRotated(false);
        } else if (detailsOpen) {
          setDetailsOpen(false);
        } else {
          onClose();
        }
        return;
      }
      // Windows / Desktop keyboard shortcuts in expanded YouTube Music video view
      if (mediaMode === 'video' && videoExpanded) {
        if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          onTogglePlay();
          setVideoHudHidden(false);
        } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
          e.preventDefault();
          onSeek(Math.max(0, currentTime - 10));
          setVideoHudHidden(false);
        } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
          e.preventDefault();
          onSeek(duration > 0 ? Math.min(duration, currentTime + 10) : currentTime + 10);
          setVideoHudHidden(false);
        } else if (e.key.toLowerCase() === 'c') {
          e.preventDefault();
          toggleVideoCropMode();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          setVideoRotated((v) => !v);
        } else if (e.key.toLowerCase() === 'h' || e.key.toLowerCase() === 'z') {
          e.preventDefault();
          setVideoHudHidden((v) => !v);
        } else if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          const el = expandedStageRef.current || document.documentElement;
          if (document.fullscreenElement) {
            void document.exitFullscreen().catch(() => {});
          } else if (el.requestFullscreen) {
            void el.requestFullscreen().catch(() => {});
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    overlayOpen,
    detailsOpen,
    qualityMenuOpen,
    videoExpanded,
    videoHudHidden,
    mediaMode,
    currentTime,
    duration,
    onClose,
    onTogglePlay,
    onSeek,
  ]);

  if (!open || !track) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (detailsOpen || overlayOpen || isDismissing || e.touches.length !== 1) return;
    const footer = e.currentTarget.querySelector<HTMLElement>('.melodic-full-player-footer');
    if (footer?.contains(e.target as Node) && footer.scrollHeight > footer.clientHeight) return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest('input, textarea, select, [data-no-swipe="true"]')
    ) {
      return;
    }
    const t = e.touches[0];
    dragOffsetRef.current = 0;
    rawUpDistRef.current = 0;
    swipeStateRef.current = {
      active: true,
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      direction: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (!st.active || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - st.startX;
    const dy = e.touches[0].clientY - st.startY;

    if (st.direction === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.direction = 'down';
        setIsSwipingDown(true);
      } else if (dy < -8 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.direction = 'up';
        setIsSwipingUp(true);
      } else {
        st.direction = 'horizontal';
        st.active = false;
        return;
      }
    }

    if (st.direction === 'down') {
      const nextOffset = Math.max(0, dy);
      dragOffsetRef.current = nextOffset;
      setDragOffsetY(nextOffset);
    } else if (st.direction === 'up') {
      const upDist = Math.max(0, -dy);
      rawUpDistRef.current = upDist;
      setDragUpY(Math.min(72, upDist * 0.42));
    }
  };

  const handleTouchEnd = () => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    const dir = st.direction;
    const currentDown = dragOffsetRef.current;
    const currentUp = rawUpDistRef.current;
    st.active = false;
    st.direction = 'none';
    dragOffsetRef.current = 0;
    rawUpDistRef.current = 0;
    setIsSwipingDown(false);
    setIsSwipingUp(false);
    setDragUpY(0);

    const elapsed = Math.max(16, Date.now() - st.startTime);

    if (dir === 'up') {
      const velocityUp = currentUp / elapsed;
      if (currentUp > 52 || (currentUp > 22 && velocityUp > 0.32)) {
        onOpenQueue();
      }
      return;
    }

    if (dir !== 'down') return;

    const velocityDown = currentDown / elapsed;
    if (currentDown > 92 || (currentDown > 32 && velocityDown > 0.45)) {
      setIsDismissing(true);
      const targetY = typeof window !== 'undefined' ? Math.max(window.innerHeight, 720) : 800;
      setDragOffsetY(targetY);
      closeAnimTimerRef.current = window.setTimeout(() => {
        closeAnimTimerRef.current = null;
        onClose();
      }, 150);
    } else {
      setDragOffsetY(0);
    }
  };

  const swipeTransformStyle: React.CSSProperties = {
    transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
    opacity: dragOffsetY > 0 ? Math.max(0.35, 1 - dragOffsetY / 520) : 1,
    transition: isSwipingDown
      ? 'none'
      : isDismissing
      ? 'transform 150ms ease-out, opacity 150ms ease-out'
      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
  };

  const footerLiftStyle: React.CSSProperties = {
    transform: dragUpY > 0 ? `translate3d(0, -${dragUpY}px, 0)` : undefined,
    transition: isSwipingUp ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
  };

  const displayCodec = codecLabel || resolveFallbackCodec(track);

  const coverCandidates: string[] = [];
  const primaryCover = upgradeCoverUrl(resolveTrackCover(track));
  if (primaryCover) {
    coverCandidates.push(primaryCover);
    if (/\/1000x1000bb\./i.test(primaryCover)) {
      coverCandidates.push(primaryCover.replace(/\/1000x1000bb\./i, '/600x600bb.'));
    }
  }
  if (ytIdForTrack) {
    for (const c of getYouTubeCoverCandidates(ytIdForTrack)) {
      if (!coverCandidates.includes(c)) coverCandidates.push(c);
    }
  }
  const coverUrl = coverCandidates[coverIdx] || primaryCover;
  const tryNextCover = () => {
    if (coverIdx + 1 < coverCandidates.length) {
      setCoverIdx((i) => i + 1);
    } else {
      setCoverFailed(true);
    }
  };

  const hudLayer = (
    <div
      className={`fixed ${partial ? 'inset-x-0 bottom-0 top-[12dvh] rounded-t-3xl melodic-player-panel' : 'inset-0'} ${detailsOpen ? 'z-[101]' : 'z-[56]'} flex flex-col justify-between overflow-hidden text-white select-none overscroll-none ${
        detailsOpen || partial ? 'touch-pan-y' : 'touch-none'
      }`}
      style={swipeTransformStyle}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      role="dialog"
      aria-modal={partial ? undefined : true}
      aria-label={es ? 'Reproductor de audio Melodic' : 'Melodic audio player'}
    >
      {/* Audio Canvas Overlay */}
      <AudioCanvasOverlay
        active={isPlaying}
        enabled={visualizerEnabled}
        videoActive={false}
        accentColor={accentColor}
      />

      {/* Top Scrim & Controls */}
      <header className={`relative z-20 flex flex-col px-4 ${partial ? 'pt-1 pb-1' : 'pt-safe-top pb-2'} bg-gradient-to-b from-black/80 via-black/35 to-transparent shrink-0`}>
        <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mt-1 mb-1.5" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2 min-h-[44px]">
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white hover:bg-black/70 transition-colors shrink-0"
            aria-label={translate(lang, 'close')}
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleLike}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-95 shrink-0 ring-1 ${
                isLiked
                  ? 'bg-black/60 text-white ring-white/25'
                  : 'bg-black/45 hover:bg-black/75 text-zinc-200 hover:text-white ring-white/15'
              }`}
              aria-label={translate(lang, 'favorites')}
              aria-pressed={isLiked}
              title={translate(lang, 'favorites')}
            >
              <LikeStarsIcon
                className="w-[22px] h-[22px]"
                filled={isLiked}
                style={
                  isLiked
                    ? { color: accentColor, filter: `drop-shadow(0 0 8px ${accentColor}88)` }
                    : undefined
                }
              />
            </button>

            <button
              type="button"
              onClick={() => {
                if (ytIdForTrack) {
                  handleSelectMediaMode('video', true);
                } else {
                  handleSelectMediaMode('video', false);
                }
              }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/75 transition-all active:scale-95 shrink-0 ring-1 ring-white/15"
              aria-label={es ? 'Abrir vídeo de YouTube Music a pantalla completa' : 'Open YouTube Music video fullscreen'}
              title={es ? 'YouTube Music · Pantalla completa vertical' : 'YouTube Music · Vertical fullscreen'}
            >
              <YouTubeMusicIcon className="w-6 h-6" />
            </button>

            {mediaMode === 'video' && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenMenu) {
                    onOpenMenu();
                  } else {
                    setDetailsOpen((v) => !v);
                  }
                }}
                className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/75 border border-white/15 text-white transition-all active:scale-95 shrink-0"
                aria-label={translate(lang, 'details')}
                title={translate(lang, 'details')}
              >
                <MoreVertical className="w-5 h-5" />
                {(activeStationLabel || sleepLabel) && (
                  <span
                    className="absolute top-1 right-1 w-2 h-2 rounded-full ring-2 ring-black/80"
                    style={{ backgroundColor: accentColor }}
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Open Center Zone: Full-bleed animated Melodic cover & reactive canvas */}
      {showLyrics ? (
        <div className="flex-1 min-h-0 flex flex-col bg-black/65 backdrop-blur-md z-10 overflow-hidden">
          {/* Compact Lyrics Toolbar */}
          <div className="px-3 py-2 border-b border-white/10 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={handleLyricoMatch}
                disabled={lyricoLoading}
                className="h-7 px-2.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1 active:scale-95 transition-transform"
                title={
                  es
                    ? 'Lyrico: Buscar letra y carátula HD en automático'
                    : 'Lyrico: Auto-match lyrics & HD cover'
                }
              >
                <LyricoIcon className={`w-3 h-3 ${lyricoLoading ? 'animate-spin' : ''}`} />
                <span>Lyrico</span>
              </button>
              <button
                type="button"
                onClick={() => lyricFileInputRef.current?.click()}
                className="h-7 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white inline-flex items-center gap-1"
                title={es ? 'Abrir archivo .lrc, .vtt, .srt o .txt' : 'Load .lrc, .vtt, .srt, or .txt file'}
              >
                <Upload className="w-3 h-3" />
                <span>.LRC</span>
              </button>
              <button
                type="button"
                onClick={() => setLyricEditorOpen((v) => !v)}
                className={`h-7 px-2 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                  lyricEditorOpen
                    ? 'text-zinc-950'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
                style={lyricEditorOpen ? { backgroundColor: accentColor } : undefined}
              >
                <FileText className="w-3 h-3" />
                <span>{es ? 'Manual' : 'Edit'}</span>
              </button>
              {/* Manual Language Selector */}
              <label
                className="h-7 px-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                title={es ? 'Idioma de la letra' : 'Lyrics language'}
              >
                <Languages className="w-3 h-3 text-zinc-300 shrink-0" />
                <select
                  value={lyricLangPref}
                  onChange={(e) => handleChangeLyricLang(e.target.value as LyricLanguageCode)}
                  className="bg-transparent text-[10px] font-semibold text-white focus:outline-none cursor-pointer pr-0.5"
                  aria-label={es ? 'Elegir idioma de la letra' : 'Select lyrics language'}
                >
                  <option value="auto" className="bg-zinc-900 text-white">Auto</option>
                  <option value="es" className="bg-zinc-900 text-white">ES</option>
                  <option value="en" className="bg-zinc-900 text-white">EN</option>
                  <option value="orig" className="bg-zinc-900 text-white">{es ? 'Orig' : 'Orig'}</option>
                </select>
              </label>
              {/* Inline Font Size Minimizer */}
              <div className="inline-flex items-center rounded-full bg-white/10 h-7 overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleStepLyricFont(-1)}
                  className="h-full px-1.5 text-[10px] font-bold text-white hover:bg-white/15"
                  title={es ? 'Reducir letra' : 'Smaller text'}
                  aria-label={es ? 'Reducir tamaño de letra' : 'Decrease lyrics text size'}
                >
                  A-
                </button>
                <span className="text-[9.5px] font-mono-tabular text-zinc-300 px-0.5">{lyricFontPx}</span>
                <button
                  type="button"
                  onClick={() => handleStepLyricFont(1)}
                  className="h-full px-1.5 text-[10px] font-bold text-white hover:bg-white/15"
                  title={es ? 'Aumentar letra' : 'Larger text'}
                  aria-label={es ? 'Aumentar tamaño de letra' : 'Increase lyrics text size'}
                >
                  A+
                </button>
              </div>
              {lyrics && (lyrics.synced.length > 0 || lyrics.plain) && (
                <button
                  type="button"
                  onClick={handleExportLrc}
                  className="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center"
                  title={es ? 'Exportar como archivo .lrc' : 'Export as .lrc'}
                >
                  <Download className="w-3 h-3" />
                </button>
              )}
              {lyrics?.source === 'custom' && (
                <button
                  type="button"
                  onClick={() => void handleRemoveCustomLyrics()}
                  className="h-7 w-7 rounded-full bg-white/10 hover:bg-rose-500/25 text-zinc-300 hover:text-rose-300 flex items-center justify-center"
                  title={es ? 'Eliminar letra guardada' : 'Remove custom lyrics'}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>

            {lyrics?.synced.length ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleAdjustOffset(-0.5)}
                  className="h-6 px-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono-tabular text-white"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustOffset('reset')}
                  className="h-6 px-1.5 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-mono-tabular text-zinc-200"
                  title={es ? 'Restablecer desfase' : 'Reset offset'}
                >
                  {lyricOffset >= 0 ? `+${lyricOffset.toFixed(1)}s` : `${lyricOffset.toFixed(1)}s`}
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustOffset(0.5)}
                  className="h-6 px-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono-tabular text-white"
                >
                  +0.5s
                </button>
                <button
                  type="button"
                  onClick={() => setLyricAutoScroll((v) => !v)}
                  className={`h-6 px-1.5 rounded-md text-[9.5px] font-semibold ${
                    lyricAutoScroll ? 'text-zinc-950' : 'bg-white/10 text-zinc-300'
                  }`}
                  style={lyricAutoScroll ? { backgroundColor: accentColor } : undefined}
                >
                  Auto
                </button>
              </div>
            ) : null}
          </div>

          {/* Source / Notice strip */}
          {(lyricNotice || lyrics?.source) && (
            <div className="px-4 py-0.5 text-[10px] text-zinc-400 text-center border-b border-white/5 shrink-0 truncate">
              {lyricNotice ||
                `${
                  lyrics?.source === 'custom'
                    ? lyrics.fileName
                      ? `${es ? 'Archivo:' : 'File:'} ${lyrics.fileName}`
                      : es
                      ? 'Letra manual'
                      : 'Custom lyrics'
                    : lyrics?.source === 'embedded'
                    ? es
                      ? 'Letra incrustada'
                      : 'Embedded lyrics'
                    : es
                    ? 'Letra en línea'
                    : 'Online lyrics'
                }${
                  (lyrics?.lang || lyricLangPref) !== 'auto'
                    ? ` · ${formatLyricLanguageLabel(lyrics?.lang || lyricLangPref, es)}`
                    : ''
                }`}
            </div>
          )}

          {/* Inline Editor or Synced Reader */}
          {lyricEditorOpen ? (
            <div className="flex-1 min-h-0 flex flex-col p-3 gap-2">
              <textarea
                value={lyricDraft}
                onChange={(e) => setLyricDraft(e.target.value)}
                placeholder={
                  es
                    ? 'Pega aquí letras en formato LRC ([00:12.50] Tu línea...), VTT, SRT o texto plano…'
                    : 'Paste LRC ([00:12.50] Line...), VTT, SRT, or plain lyrics here…'
                }
                className="flex-1 min-h-[140px] w-full rounded-2xl bg-zinc-950/90 border border-white/15 p-3 text-[11px] font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none"
              />
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLyricEditorOpen(false)}
                  className="h-8 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white"
                >
                  {translate(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveLyricDraft()}
                  className="h-8 px-4 rounded-full text-[11px] font-semibold text-zinc-950"
                  style={{ backgroundColor: accentColor }}
                >
                  {translate(lang, 'save')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 text-center">
              {lyricsState === 'loading' && (
                <p className="text-[11px] text-zinc-300 mt-8">{es ? 'Buscando letra…' : 'Looking for lyrics…'}</p>
              )}
              {lyricsState === 'none' && (
                <div className="mt-8 space-y-2.5 flex flex-col items-center">
                  <p className="text-[11px] text-zinc-300">
                    {es ? 'No hay letra disponible todavía' : 'No lyrics available yet'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLyricEditorOpen(true)}
                      className="h-8 px-3.5 rounded-full text-[11px] font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{es ? 'Escribir / Pegar' : 'Paste / Write'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => lyricFileInputRef.current?.click()}
                      className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>.LRC / .VTT</span>
                    </button>
                  </div>
                </div>
              )}
              {lyrics?.synced.length ? (() => {
                const lPrefs = loadInterfacePrefs();
                const posClass =
                  lPrefs.lyricsTextPosition === 'Right'
                    ? 'text-right'
                    : lPrefs.lyricsTextPosition === 'Center'
                    ? 'text-center'
                    : 'text-left';
                const glowStyle = lPrefs.lyricsGlowingEffect
                  ? { textShadow: `0 0 14px ${accentColor}, 0 0 26px ${accentColor}77` }
                  : undefined;
                const lineH = Math.min(1.45, Math.max(1.12, lPrefs.lyricsLineSpacing || 1.2));
                return (
                  <div className={`space-y-1.5 py-[10vh] max-w-md mx-auto ${posClass}`}>
                    {lyrics.synced.map((l, idx) => (
                      <p
                        key={`${l.time}_${idx}`}
                        ref={idx === activeLyricIdx ? activeLyricRef : undefined}
                        onClick={() => {
                          if (lPrefs.lyricsTapToSeek !== false) {
                            onSeek(Math.max(0, l.time - lyricOffset));
                          }
                        }}
                        style={{
                          fontSize: `${lyricFontPx}px`,
                          lineHeight: lineH,
                          ...(idx === activeLyricIdx ? glowStyle : undefined),
                        }}
                        className={`transition-all px-2 break-words ${
                          lPrefs.lyricsTapToSeek !== false ? 'cursor-pointer' : ''
                        } ${
                          idx === activeLyricIdx
                            ? 'text-white font-semibold'
                            : 'text-white/40 font-normal hover:text-white/70'
                        }`}
                      >
                        {l.text || '♪'}
                      </p>
                    ))}
                  </div>
                );
              })() : lyrics?.plain ? (
                <p
                  style={{ fontSize: `${lyricFontPx}px`, lineHeight: 1.35 }}
                  className="whitespace-pre-line text-white/85 max-w-md mx-auto py-2 px-2 break-words"
                >
                  {lyrics.plain}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : mediaMode === 'video' ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 sm:px-8 z-10">
          {ytIdForTrack ? (
            <div className="w-full max-w-2xl flex flex-col items-center gap-2.5">
              {/* Slot where the SINGLE audioEngine YouTube IFrame is projected cleanly (zero pause, HD quality!) */}
              <div
                ref={inlineVideoSlotRef}
                className="w-full aspect-video rounded-2xl overflow-hidden bg-black/80 shadow-2xl border border-white/15 relative"
              >
                {(videoSwitching || ytActiveVideoId !== ytIdForTrack) && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-zinc-950/90 px-3">
                    <CoverArt
                      track={track}
                      alt={track.title}
                      className="absolute inset-0 w-full h-full object-cover opacity-30 blur-sm"
                      rounded="rounded-none"
                    />
                    <Loader2 className="w-6 h-6 animate-spin text-white relative z-10" />
                    <span className="text-[11px] font-medium text-white/90 relative z-10">
                      {es ? 'Cargando vídeo…' : 'Loading video…'}
                    </span>
                    <div className="relative z-10 flex flex-wrap items-center justify-center gap-1.5">
                      {(['medium', 'large', 'hd720'] as YtQualityPreference[]).map((q) => {
                        const active = videoQualityPref === q;
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectQuality(q);
                            }}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                              active
                                ? 'bg-white text-black border-white'
                                : 'bg-black/60 text-zinc-200 border-white/20 hover:bg-white/15'
                            }`}
                          >
                            {formatYtQualityBadge(q)}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectMediaMode('audio');
                        }}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/60 text-zinc-200 border border-white/20 hover:bg-white/15 transition-colors"
                      >
                        {es ? 'Solo audio' : 'Audio only'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-lg flex flex-col items-center gap-3">
              <div
                className="w-full aspect-video rounded-2xl overflow-hidden bg-zinc-950/80 border border-white/15 shadow-2xl relative touch-manipulation cursor-pointer"
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  audioTapDownRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
                }}
                onPointerUp={(e) => {
                  const down = audioTapDownRef.current;
                  audioTapDownRef.current = null;
                  if (!down || down.pointerId !== e.pointerId) return;
                  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14) return;
                  handleUpperAreaTap(e.clientX, e.currentTarget.getBoundingClientRect());
                }}
                onPointerCancel={() => { audioTapDownRef.current = null; }}
              >
                <CoverArt track={track} alt={track.title} className="w-full h-full object-cover" rounded="rounded-none" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25 pointer-events-none" />
                {renderSeekRipple()}
              </div>
              <p className="text-xs text-zinc-300/90 text-center">
                {es
                  ? 'Solo audio disponible para esta pista · cambia a auriculares para continuar'
                  : 'Audio only for this track · switch back to headphones'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          className="relative z-10 flex-1 min-h-0 flex items-center justify-center cursor-pointer touch-manipulation"
          onPointerDown={(e) => {
            if (detailsOpen || overlayOpen) return;
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            audioTapDownRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
          }}
          onPointerUp={(e) => {
            const down = audioTapDownRef.current;
            audioTapDownRef.current = null;
            if (detailsOpen || overlayOpen || !down || down.pointerId !== e.pointerId) return;
            if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14) return;
            handleUpperAreaTap(e.clientX, e.currentTarget.getBoundingClientRect());
          }}
          onPointerCancel={() => { audioTapDownRef.current = null; }}
          aria-label={es ? 'Doble toque izquierda o derecha para retroceder o avanzar 15 segundos' : 'Double tap left or right to seek 15 seconds'}
        >
          {renderSeekRipple()}
        </div>
      )}

      {/* Bottom Scrim & Transport Controls (lifted ~12-15% up for comfortable reach) */}
      <footer
        className={`melodic-full-player-footer relative z-20 px-5 sm:px-8 bg-gradient-to-t from-black via-black/85 to-transparent ${
          partial ? 'min-h-0 overflow-y-auto pb-safe pt-2' : 'pb-[max(0.9rem,calc(var(--safe-bottom)+0.75rem))] sm:pb-10 pt-4 shrink-0'
        }`}
        style={footerLiftStyle}
      >
        <div className="max-w-xl mx-auto space-y-3">
          {ytBlocked && (
            <button
              type="button"
              onClick={onTogglePlay}
              className="w-full py-2 px-3 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs text-amber-200 text-center font-medium"
            >
              {es
                ? 'Pulsa aquí para iniciar la reproducción'
                : 'Tap here to start playback'}
            </button>
          )}

          {/* Title + Artist + Unboxed Codec Info */}
          <div className="min-w-0">
            <h2
              className={`font-display font-bold text-white truncate drop-shadow ${
                mediaMode === 'video' ? 'text-[17px] sm:text-xl leading-snug' : 'text-xl sm:text-2xl leading-tight'
              }`}
            >
              {track.title}
            </h2>
            <button
              type="button"
              onClick={onGoArtist}
              className={`text-zinc-200/90 hover:text-white hover:underline mt-0.5 block w-full max-w-full overflow-hidden text-left ${
                mediaMode === 'video' ? 'text-xs sm:text-[13.5px]' : 'text-[13.5px] sm:text-sm'
              }`}
            >
              <SlidingArtistText text={track.artist} />
            </button>
            <div className="flex items-center justify-between gap-2 mt-1">
              <p className="text-[11px] font-mono-tabular text-zinc-400 truncate">
                {es ? 'Códec' : 'Codec'}: {displayCodec}
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                {mediaMode === 'video' && (
                  <button
                    type="button"
                    onClick={() => setShowLyrics((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                      showLyrics
                        ? 'text-zinc-950 border-transparent'
                        : 'bg-white/10 hover:bg-white/20 text-zinc-200 border-white/15'
                    }`}
                    style={showLyrics ? { backgroundColor: accentColor } : undefined}
                    aria-label={es ? 'Letras manuales' : 'Manual lyrics'}
                  >
                    <Mic2 className="w-3 h-3" />
                    <span>{es ? 'Letras' : 'Lyrics'}</span>
                  </button>
                )}
                {onOpenSliderStyle && (
                <button
                  type="button"
                  onClick={onOpenSliderStyle}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-[10px] font-medium text-zinc-200 shrink-0 transition-colors active:scale-95"
                  aria-label={es ? 'Cambiar barra de reproducción' : 'Change progress bar style'}
                  title={es ? 'Cambiar barra de reproducción' : 'Change progress bar style'}
                >
                  <AudioLines className="w-3 h-3" style={{ color: accentColor }} />
                  <span className="max-w-[92px] truncate">{getPlayerSliderStyleLabel(sliderStyle)}</span>
                </button>
              )}
              </div>
            </div>
          </div>

          {/* Player Seekbar */}
          <WaveformSeekBar
            currentTime={currentTime}
            duration={duration}
            isPlaying={isPlaying}
            visualizerEnabled={visualizerEnabled}
            accentColor={accentColor}
            sliderStyle={sliderStyle}
            onSeek={onSeek}
          />

          {/* Primary Transport Bar */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onToggleShuffle}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                isShuffle ? 'bg-white/15' : 'text-zinc-300 hover:text-white'
              }`}
              style={isShuffle ? { color: accentColor } : undefined}
              aria-label="Shuffle"
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
              aria-label="Previous track"
            >
              <SkipBack className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              className="w-16 h-16 flex items-center justify-center rounded-full bg-white text-black shadow-[0_8px_32px_rgba(255,255,255,0.28)] active:scale-95 transition-transform"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-7 h-7 fill-current" /> : <Play className="w-7 h-7 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={onNext}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onToggleRepeat}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                repeatMode !== 'off' ? 'bg-white/15' : 'text-zinc-300 hover:text-white'
              }`}
              style={repeatMode !== 'off' ? { color: accentColor } : undefined}
              aria-label="Repeat mode"
            >
              {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
            </button>
          </div>

          {/* Compact Integrated Sound / Volume Bar (Audio mode) */}
          <div className="flex items-center gap-2.5 pt-0.5 px-0.5">
            <button
              type="button"
              onClick={handleToggleMute}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              aria-label={volume <= 0.01 ? (es ? 'Activar sonido' : 'Unmute') : (es ? 'Silenciar' : 'Mute')}
            >
              {volume <= 0.01 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => {
                const next = Number(e.target.value) / 100;
                if (next > 0.01) lastVolumeRef.current = next;
                onVolumeChange(next);
              }}
              className="melodic-range flex-1"
              aria-label={es ? 'Volumen' : 'Volume'}
            />
            <span className="text-[11px] font-mono-tabular text-zinc-400 w-8 text-right shrink-0">
              {Math.round(volume * 100)}%
            </span>
          </div>

          {/* Lower Bottom Bar: Integrated Radio / Mode / Video & Audio Quality Hub, Like, Share & Three-Dots */}
          <div className="relative flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() => setStationHubOpen((v) => !v)}
              className={`min-w-[44px] min-h-[42px] px-3 flex items-center justify-center gap-1.5 rounded-full transition-all active:scale-95 ${
                stationHubOpen || activeStationLabel
                  ? 'bg-white/15 ring-1 ring-white/25'
                  : 'bg-white/[0.08] text-zinc-200 hover:text-white hover:bg-white/15 ring-1 ring-white/10'
              }`}
              style={
                activeStationLabel || stationHubOpen
                  ? { color: accentColor, boxShadow: `0 0 16px ${accentColor}30` }
                  : undefined
              }
              aria-label={es ? 'Emisora, modo y calidad' : 'Station, mode and quality'}
              aria-expanded={stationHubOpen}
              title={es ? 'Emisora · Audio/Vídeo · Calidad' : 'Station · Audio/Video · Quality'}
            >
              <StationStarsIcon className={`w-[18px] h-[18px] shrink-0 ${stationLoading ? 'animate-spin' : ''}`} />
              <span className="text-[11.5px] font-semibold tracking-wide whitespace-nowrap">
                {activeStationLabel ? 'Radio' : (es ? 'Radio' : 'Radio')}
              </span>
              {mediaMode === 'video' ? (
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 opacity-85 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <rect x="3" y="5.5" width="18" height="13" rx="2.8" />
                  <path d="M10.2 9.2L15.4 12L10.2 14.8V9.2Z" fill="currentColor" stroke="none" />
                </svg>
              ) : (
                <Headphones className="w-3.5 h-3.5 opacity-85 shrink-0" strokeWidth={2} />
              )}
            </button>

            {stationHubOpen && (
              <>
                <div
                  className="fixed inset-0 z-[104]"
                  onClick={() => setStationHubOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  aria-label={es ? 'Controles de emisora, modo y calidad' : 'Station, mode and quality controls'}
                  className="absolute left-0 bottom-[calc(100%+10px)] z-[105] w-[min(312px,calc(100vw-2rem))] rounded-[24px] bg-[#121216]/96 backdrop-blur-2xl border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.8)] p-3.5 space-y-3.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Start / Restart Station */}
                  <button
                    type="button"
                    disabled={stationLoading}
                    onClick={() => {
                      onStartRadio();
                      setStationHubOpen(false);
                    }}
                    className="w-full min-h-[42px] px-3.5 rounded-2xl text-xs font-bold text-zinc-950 flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-60"
                    style={{ backgroundColor: accentColor }}
                  >
                    <StationStarsIcon className={`w-4 h-4 ${stationLoading ? 'animate-spin' : ''}`} />
                    <span>
                      {stationLoading
                        ? es ? 'Iniciando emisora…' : 'Starting station…'
                        : activeStationLabel
                        ? es ? 'Reiniciar emisora' : 'Restart station'
                        : translate(lang, 'startRadio')}
                    </span>
                  </button>

                  {/* Playback Mode: Audio / Video (moved from top header) */}
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 px-0.5">
                      {es ? 'Modo de reproducción' : 'Playback mode'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectMediaMode('audio');
                          setStationHubOpen(false);
                        }}
                        className={`h-9 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                          mediaMode === 'audio'
                            ? 'bg-white text-black shadow'
                            : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Headphones className="w-4 h-4" strokeWidth={2} />
                        <span>Audio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectMediaMode('video', false);
                          setStationHubOpen(false);
                        }}
                        className={`h-9 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                          mediaMode === 'video'
                            ? 'bg-white text-black shadow'
                            : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                          <rect x="3" y="5.5" width="18" height="13" rx="2.8" />
                          <path d="M10.2 9.2L15.4 12L10.2 14.8V9.2Z" fill="currentColor" stroke="none" />
                        </svg>
                        <span>{es ? 'Vídeo' : 'Video'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Manual Video Quality Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                        {es ? 'Calidad de vídeo' : 'Video quality'}
                      </p>
                      <span className="text-[10px] font-mono-tabular text-zinc-300">
                        {formatYtQualityBadge(videoQualityPref === 'auto' ? videoQuality : videoQualityPref)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {YT_QUALITY_CHOICES.map((choice) => {
                        const active = videoQualityPref === choice.id;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => handleSelectQuality(choice.id)}
                            className={`px-2.5 h-7 rounded-full text-[11px] font-semibold border transition-colors ${
                              active
                                ? 'text-black border-transparent'
                                : 'bg-white/[0.06] text-zinc-200 border-white/10 hover:bg-white/[0.12]'
                            }`}
                            style={active ? { backgroundColor: accentColor } : undefined}
                          >
                            {choice.id === 'auto' ? 'Auto' : choice.label.replace(' HD', '')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Manual Audio Quality Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                        {es ? 'Calidad de sonido' : 'Audio quality'}
                      </p>
                      <span className="text-[10px] font-mono-tabular text-zinc-300">
                        {AUDIO_QUALITY_CHOICES.find((c) => c.id === audioQualityPref)?.shortLabel || 'Auto'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {AUDIO_QUALITY_CHOICES.map((choice) => {
                        const active = audioQualityPref === choice.id;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => handleSelectAudioQuality(choice.id)}
                            className={`px-2.5 h-7 rounded-full text-[11px] font-semibold border transition-colors ${
                              active
                                ? 'text-black border-transparent'
                                : 'bg-white/[0.06] text-zinc-200 border-white/10 hover:bg-white/[0.12]'
                            }`}
                            style={active ? { backgroundColor: accentColor } : undefined}
                          >
                            {es ? choice.labelEs : choice.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={onShare}
              className="ml-auto mr-1.5 min-w-[42px] min-h-[42px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={translate(lang, 'share')}
              title={translate(lang, 'share')}
            >
              <Share2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenMenu) {
                  onOpenMenu();
                } else {
                  setDetailsOpen((v) => !v);
                }
              }}
              className="relative min-w-[42px] min-h-[42px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-transform active:scale-95"
              aria-expanded={onOpenMenu ? undefined : detailsOpen}
              aria-label={translate(lang, 'details')}
            >
              <MoreVertical className="w-5 h-5" />
              {(activeStationLabel || sleepLabel) && (
                <span
                  className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-black/80"
                  style={{ backgroundColor: accentColor }}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </footer>

      {/* Unified Floating Details Panel */}
      {detailsOpen && (
        <div className="fixed inset-0 z-[110] pointer-events-auto flex items-end sm:items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-md"
            onClick={() => setDetailsOpen(false)}
            aria-hidden="true"
          />
          <div
            role="region"
            aria-label={translate(lang, 'details')}
            className="relative z-10 w-full max-w-md max-h-[82vh] overflow-y-auto rounded-3xl bg-[#111114]/95 backdrop-blur-2xl border border-white/15 p-5 shadow-2xl space-y-5"
          >
            {/* Panel Header with Cover & Metadata */}
            <div className="flex items-start gap-3.5">
              <CoverArt track={track} alt={track.title} className="w-16 h-16 shrink-0" rounded="rounded-2xl" />
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-bold text-white truncate">{track.title}</h3>
                <SlidingArtistText text={track.artist} className="text-sm text-zinc-300" />
                <p className="text-xs text-zinc-400 mt-1 truncate">
                  {[
                    track.album || (es ? 'Sencillo' : 'Single'),
                    track.year,
                    track.genre,
                    track.platform === 'youtube' ? 'MELODIC' : track.platform.toUpperCase(),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 shrink-0"
                aria-label={translate(lang, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Technical & Codec Specs Row */}
            <div className="grid grid-cols-3 gap-3 py-2.5 border-y border-white/10 text-center">
              <div>
                <p className="text-[11px] text-zinc-400">{translate(lang, 'source')}</p>
                <p className="text-xs font-semibold text-white mt-0.5 uppercase">
                  {track.platform === 'youtube' ? 'MELODIC' : track.platform}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">{es ? 'Códec' : 'Codec'}</p>
                <p className="text-xs font-mono-tabular font-semibold text-white mt-0.5 truncate">{displayCodec}</p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">{es ? 'Duración' : 'Duration'}</p>
                <p className="text-xs font-mono-tabular font-semibold text-white mt-0.5">
                  {duration > 0 ? formatTime(duration) : 'LIVE'}
                </p>
              </div>
            </div>

            {/* Primary Station CTA: Start Radio + Load More Similar + Infinity Toggle */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={stationLoading}
                onClick={() => {
                  onStartRadio();
                  setDetailsOpen(false);
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2.5 shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
                style={{ backgroundColor: accentColor }}
              >
                <StationStarsIcon className={`w-4 h-4 ${stationLoading ? 'animate-spin' : ''}`} />
                <span>
                  {stationLoading
                    ? es
                      ? 'Creando emisora...'
                      : 'Starting station...'
                    : activeStationLabel
                    ? es
                      ? `Reiniciar emisora · ${track.title}`
                      : `Restart station · ${track.title}`
                    : translate(lang, 'startRadio')}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={infinityLoading || stationLoading}
                  onClick={onLoadMoreSimilar}
                  className="min-h-[42px] px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Plus className={`w-4 h-4 ${infinityLoading ? 'animate-spin' : ''}`} />
                  <span className="truncate">
                    {infinityLoading
                      ? es
                        ? 'Cargando...'
                        : 'Loading...'
                      : es
                      ? 'Más música similar'
                      : 'Load more similar'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleInfinityQueue}
                  className={`min-h-[42px] px-3.5 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    infinityQueue
                      ? 'bg-white/20 text-white'
                      : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                  }`}
                >
                  <InfinityIcon className="w-4 h-4" />
                  <span className="truncate">{es ? 'Cola infinita' : 'Infinity queue'}</span>
                </button>
              </div>
            </div>

            {/* Volume Control */}
            <div className="flex items-center gap-3 px-1">
              <Volume2 className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(volume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                className="melodic-range w-full"
                aria-label="Volume"
              />
              <span className="text-xs font-mono-tabular text-zinc-400 w-9 text-right">
                {Math.round(volume * 100)}%
              </span>
            </div>

            {/* Unified Actions Grid */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onToggleLike}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <LikeStarsIcon
                  className="w-5 h-5"
                  filled={isLiked}
                  style={isLiked ? { color: accentColor } : undefined}
                />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'favorites')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onAddToPlaylist();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <ListPlus className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">Playlist</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenQueue();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <ListMusic className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 font-mono-tabular truncate w-full">
                  {translate(lang, 'queue')} ({queueCount})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  setShowLyrics((v) => !v);
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
                style={showLyrics ? { color: accentColor } : undefined}
              >
                <Mic2 className={`w-5 h-5 ${showLyrics ? '' : 'text-white'}`} />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {es ? 'Letras' : 'Lyrics'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  void handleLyricoMatch();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
                title={es ? 'Lyrico · Sincronizar carátula y letra' : 'Lyrico · Sync cover & lyrics'}
              >
                <LyricoIcon className="w-5 h-5 text-emerald-300" />
                <span className="text-[11px] font-semibold text-emerald-200 truncate w-full">
                  Lyrico
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenEq();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <SlidersHorizontal className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'equalizer')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenTimer();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Clock className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 font-mono-tabular truncate w-full">
                  {sleepLabel || translate(lang, 'timer')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenEdit();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Pencil className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'edit')}
                </span>
              </button>

              <button
                type="button"
                onClick={onDownload}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Download className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'download')}
                </span>
              </button>

              <button
                type="button"
                onClick={onShare}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Share2 className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'share')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onGoArtist();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <User className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {es ? 'Artista' : 'Artist'}
                </span>
              </button>

              <div className="col-span-3 pt-2 border-t border-white/10">
                <TrackStoreLinks track={track} es={es} />
              </div>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onDislikeCurrent();
                }}
                className="col-span-3 min-h-[48px] px-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 flex items-center justify-center gap-2 text-center transition-colors"
              >
                <Ban className="w-4 h-4 text-rose-400" />
                <span className="text-xs font-semibold text-rose-300">
                  {es ? 'No me gusta · Retirar canción' : 'Not interested · Remove song'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Inline card interactive overlay projected directly above #melodic-yt-iframe-host (z-[60])
  const inlineVideoOverlay =
    open &&
    mediaMode === 'video' &&
    !videoExpanded &&
    !showLyrics &&
    !detailsOpen &&
    !overlayOpen &&
    ytIdForTrack &&
    inlineRect ? (
      <div
        className="fixed z-[60] rounded-2xl overflow-hidden pointer-events-auto"
        style={{
          top: inlineRect.top,
          left: inlineRect.left,
          width: inlineRect.width,
          height: inlineRect.height,
        }}
        onClick={(e) => {
          handleUpperAreaTap(e.clientX, e.currentTarget.getBoundingClientRect(), () => {
            onTogglePlay();
          });
        }}
        data-no-swipe="true"
      >
        {/* Clean artwork veil while paused so YouTube's native play/channel/watermark symbols never show */}
        <div
          className={`absolute inset-0 pointer-events-none transition-opacity duration-200 bg-black ${
            !isPlaying && !videoSwitching && ytActiveVideoId === ytIdForTrack ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        >
          <CoverArt
            track={track}
            alt={track.title}
            className="w-full h-full object-cover"
            rounded="rounded-none"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/25" />
        </div>
        {renderSeekRipple()}

        {/* Top-left Manual Quality Selector badge (no center pause button — use main control below) */}
        <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setInlineQualityMenuOpen((v) => !v)}
              className="px-2 py-0.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md text-[10px] font-mono-tabular font-semibold text-white/95 border border-white/20 transition-colors"
              aria-label={es ? 'Calidad manual de vídeo' : 'Manual video quality'}
              title={es ? 'Calidad manual de vídeo' : 'Manual video quality'}
            >
              {formatYtQualityBadge(videoQualityPref === 'auto' ? videoQuality : videoQualityPref)}
            </button>
            {inlineQualityMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-32 rounded-2xl bg-[#141418]/96 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-50">
                <p className="px-2 pt-0.5 pb-1 text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  {es ? 'Calidad' : 'Quality'}
                </p>
                {YT_QUALITY_CHOICES.map((choice) => {
                  const active = videoQualityPref === choice.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => handleSelectQuality(choice.id)}
                      className={`w-full px-2 py-1 rounded-xl text-left text-[11px] font-semibold flex items-center justify-between transition-colors ${
                        active ? 'bg-white/20 text-white' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span>{choice.label}</span>
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-[#FF0033]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Top-right Expand Fullscreen [ ] button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setInlineQualityMenuOpen(false);
            setVideoExpanded(true);
            setVideoHudHidden(false);
          }}
          className="absolute top-2.5 right-2.5 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-white flex items-center justify-center shadow-lg border border-white/15 active:scale-95 transition-transform"
          title={es ? 'Ampliar de extremo a extremo en vertical' : 'Expand edge-to-edge vertically'}
          aria-label={es ? 'Pantalla completa vertical' : 'Vertical fullscreen'}
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    ) : null;

  // Edge-to-Edge Vertical Expanded YouTube Music Video Screen
  const displayedVideoTime = videoScrubSeconds ?? currentTime;

  const expandedVideoPortal =
    open && mediaMode === 'video' && videoExpanded && ytIdForTrack ? (
      <>
        {/* Solid black backing directly behind #melodic-yt-iframe-host (z-[85] < z-[88]) */}
        <div className="fixed inset-0 z-[85] bg-black" aria-hidden="true" />

        {/* Transparent Interactive HUD & Zen Layer above live video (z-[92] > z-[88]) */}
        <div
          ref={expandedStageRef}
          className="fixed inset-0 z-[92] w-full h-full overflow-hidden select-none touch-none text-white"
          data-no-swipe="true"
          onClick={(e) => {
            if (qualityMenuOpen) {
              setQualityMenuOpen(false);
              return;
            }
            handleUpperAreaTap(e.clientX, e.currentTarget.getBoundingClientRect(), () => {
              setVideoHudHidden((prev) => !prev);
            });
          }}
        >
          {renderSeekRipple()}
          {/* Loading state if switching stream -> YouTube IFrame */}
          {(videoSwitching || ytActiveVideoId !== ytIdForTrack) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 pointer-events-none">
              <Loader2 className="w-9 h-9 animate-spin text-white" />
              <span className="text-xs font-medium text-white/90">
                {es ? 'Cargando vídeo…' : 'Loading video…'}
              </span>
            </div>
          )}

          {/* Always-visible top-left floating YouTube Music symbol when EVERYTHING else is hidden ("Zen mode") */}
          {videoHudHidden && (
            <div className="absolute top-[max(1rem,var(--safe-top))] left-4 flex items-center gap-2 z-30">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setVideoHudHidden(false);
                }}
                className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/20 active:scale-95 transition-transform"
                title={es ? 'Mostrar controles' : 'Show controls'}
                aria-label={es ? 'YouTube Music · Mostrar controles' : 'YouTube Music · Show controls'}
              >
                <YouTubeMusicIcon className="w-6 h-6" />
              </button>
            </div>
          )}

          {/* Minimal Edge-to-Edge Vertical Overlay Controls (matching Screenshot 2) */}
          {!videoHudHidden && (
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
              {/* Top Gradient Scrim & Bar */}
              <div
                className="pointer-events-auto bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3 sm:px-5 pt-[max(0.75rem,var(--safe-top))] pb-8"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVideoExpanded(false);
                      setVideoRotated(false);
                      setQualityMenuOpen(false);
                      if (document.fullscreenElement) {
                        void document.exitFullscreen().catch(() => {});
                      }
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 shrink-0 transition-colors"
                    aria-label={es ? 'Volver al reproductor' : 'Back to player'}
                  >
                    <ChevronDown className="w-6 h-6" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[12.5px] sm:text-sm font-semibold text-white truncate drop-shadow leading-tight">
                      {track.title}
                    </p>
                    <SlidingArtistText
                      text={track.artist}
                      className="text-[11px] text-zinc-200/85 drop-shadow leading-tight mt-0.5"
                    />
                  </div>

                  {/* Top Like Button in Stars Mode */}
                  <button
                    type="button"
                    onClick={() => {
                      onToggleLike();
                      scheduleVideoAutoHide();
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white/90 hover:bg-white/15 transition-colors"
                    aria-label={translate(lang, 'favorites')}
                    aria-pressed={isLiked}
                    title={translate(lang, 'favorites')}
                  >
                    <LikeStarsIcon
                      className="w-[18px] h-[18px]"
                      filled={isLiked}
                      style={isLiked ? { color: accentColor } : undefined}
                    />
                  </button>

                  {/* Quality Badge & Picker (Video + Audio) */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setQualityMenuOpen((v) => !v)}
                      className="h-8 px-2.5 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-md text-[11px] font-mono-tabular font-bold text-white border border-white/15 transition-colors"
                      aria-label={es ? 'Calidad de vídeo y sonido' : 'Video and audio quality'}
                    >
                      {formatYtQualityBadge(videoQualityPref === 'auto' ? videoQuality : videoQualityPref)}
                    </button>
                    {qualityMenuOpen && (
                      <div className="absolute right-0 mt-2 w-44 rounded-2xl bg-[#141418]/96 backdrop-blur-xl border border-white/15 shadow-2xl p-2 space-y-2 z-50">
                        <div className="space-y-0.5">
                          <p className="px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            {es ? 'Vídeo' : 'Video'}
                          </p>
                          {YT_QUALITY_CHOICES.map((choice) => {
                            const active = videoQualityPref === choice.id;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                onClick={() => handleSelectQuality(choice.id)}
                                className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                                  active ? 'bg-white/20 text-white' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <span>{choice.label}</span>
                                {active && <span className="w-1.5 h-1.5 rounded-full bg-[#FF0033]" />}
                              </button>
                            );
                          })}
                        </div>
                        <div className="border-t border-white/10 pt-1.5 space-y-0.5">
                          <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            {es ? 'Sonido' : 'Audio'}
                          </p>
                          {AUDIO_QUALITY_CHOICES.map((choice) => {
                            const active = audioQualityPref === choice.id;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                onClick={() => {
                                  handleSelectAudioQuality(choice.id);
                                  scheduleVideoAutoHide();
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                                  active ? 'bg-white/20 text-white' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <span>{es ? choice.labelEs : choice.labelEn}</span>
                                {active && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ backgroundColor: accentColor }}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Video Lyrics Toggle (compact caption overlay + manual editor) */}
                  <button
                    type="button"
                    onClick={() => {
                      setQualityMenuOpen(false);
                      setVideoLyricsOpen((v) => !v);
                      scheduleVideoAutoHide();
                    }}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      videoLyricsOpen ? 'text-zinc-950' : 'text-white/90 hover:bg-white/15'
                    }`}
                    style={videoLyricsOpen ? { backgroundColor: accentColor } : undefined}
                    title={es ? 'Mostrar / ocultar letras del vídeo' : 'Toggle video lyrics'}
                    aria-label={es ? 'Letras del vídeo' : 'Video lyrics'}
                  >
                    <Mic2 className="w-[17px] h-[17px]" />
                  </button>

                  {/* Rotate 90° Button */}
                  <button
                    type="button"
                    onClick={() => setVideoRotated((v) => !v)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      videoRotated ? 'bg-white/25 text-white' : 'text-white/90 hover:bg-white/15'
                    }`}
                    title={es ? 'Rotar pantalla 90°' : 'Rotate 90°'}
                    aria-label={es ? 'Rotar vídeo' : 'Rotate video'}
                  >
                    <RotateCw className="w-[18px] h-[18px]" />
                  </button>

                  {/* YouTube Music Symbol = Hide Everything & Keep Only the Symbol */}
                  <button
                    type="button"
                    onClick={handleEnterZenSymbolMode}
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 ring-1 ring-white/20 bg-black/35 hover:bg-black/60 active:scale-95 transition-transform"
                    title={es ? 'Ocultar todo y dejar solo el símbolo de YouTube Music' : 'Hide all except YouTube Music symbol'}
                    aria-label={es ? 'Modo solo vídeo con símbolo de YouTube Music' : 'Video only with YouTube Music symbol'}
                  >
                    <YouTubeMusicIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Center Transport Control: Play/Pause only (double-tap left/right to seek ±15s) */}
              <div className="pointer-events-auto flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    onTogglePlay();
                    scheduleVideoAutoHide();
                  }}
                  className="w-20 h-20 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shadow-2xl active:scale-95 transition-transform"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-9 h-9 fill-current" />
                  ) : (
                    <Play className="w-9 h-9 fill-current ml-1" />
                  )}
                </button>
              </div>

              {/* Bottom Gradient Scrim: Optional Compact Lyrics, Progress Bar (switchable), Volume Bar & Three-Dots */}
              <div
                className="pointer-events-auto bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 sm:px-6 pt-10 pb-[max(1rem,var(--safe-bottom))] space-y-2.5"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Compact Video Lyrics Strip (minimized font + manual edit + language) */}
                {videoLyricsOpen && (
                  <div className="rounded-xl bg-black/50 backdrop-blur-md border border-white/12 px-2.5 py-1.5 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-300/90 inline-flex items-center gap-1">
                        <Mic2 className="w-2.5 h-2.5" style={{ color: accentColor }} />
                        <span>{es ? 'Letra' : 'Lyrics'}</span>
                        {(lyrics?.lang || lyricLangPref) !== 'auto' && (
                          <span className="px-1 py-[1px] rounded bg-white/15 text-[9px] text-white">
                            {formatLyricLanguageLabel(lyrics?.lang || lyricLangPref, es)}
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStepLyricFont(-1)}
                          className="h-5 px-1.5 rounded bg-white/12 hover:bg-white/25 text-[9.5px] font-bold text-white"
                          title={es ? 'Reducir letra' : 'Smaller text'}
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStepLyricFont(1)}
                          className="h-5 px-1.5 rounded bg-white/12 hover:bg-white/25 text-[9.5px] font-bold text-white"
                          title={es ? 'Aumentar letra' : 'Larger text'}
                        >
                          A+
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearVideoAutoHide();
                            setVideoLyricEditorOpen(true);
                          }}
                          className="h-5 px-1.5 rounded bg-white/18 hover:bg-white/30 text-[9.5px] font-semibold text-white inline-flex items-center gap-0.5"
                          title={es ? 'Poner letra o idioma manualmente' : 'Manual lyrics & language'}
                        >
                          <Pencil className="w-2.5 h-2.5" />
                          <span>{es ? 'Manual' : 'Edit'}</span>
                        </button>
                      </div>
                    </div>
                    <p
                      style={{ fontSize: `${lyricFontPx}px`, lineHeight: 1.28 }}
                      className="text-center text-white/95 font-medium break-words max-h-14 overflow-y-auto"
                    >
                      {lyricsState === 'loading'
                        ? es
                          ? 'Buscando letra…'
                          : 'Loading lyrics…'
                        : lyrics?.synced.length
                        ? (activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx]?.text : lyrics.synced[0]?.text) || '♪'
                        : lyrics?.plain
                        ? lyrics.plain
                        : es
                        ? 'Sin letra · pulsa Manual para pegarla o subir .lrc/.vtt'
                        : 'No lyrics · tap Edit to paste or upload .lrc/.vtt'}
                    </p>
                  </div>
                )}

                {/* Switchable Playback Progress / Scrub Bar */}
                <div className="space-y-1">
                  {onOpenSliderStyle && (
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          clearVideoAutoHide();
                          onOpenSliderStyle();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-[10px] font-medium text-white/95 border border-white/15 transition-colors active:scale-95"
                        aria-label={es ? 'Cambiar barra de reproducción' : 'Change progress bar style'}
                        title={es ? 'Cambiar barra de reproducción' : 'Change progress bar style'}
                      >
                        <AudioLines className="w-3 h-3" style={{ color: accentColor }} />
                        <span>{getPlayerSliderStyleLabel(sliderStyle)}</span>
                      </button>
                    </div>
                  )}
                  <WaveformSeekBar
                    currentTime={displayedVideoTime}
                    duration={duration}
                    isPlaying={isPlaying}
                    visualizerEnabled={visualizerEnabled}
                    accentColor={accentColor}
                    sliderStyle={sliderStyle}
                    onSeek={(sec) => {
                      setVideoScrubSeconds(sec);
                      onSeek(sec);
                      window.setTimeout(() => setVideoScrubSeconds(null), 120);
                      scheduleVideoAutoHide();
                    }}
                  />
                </div>

                {/* Bottom Sound / Volume Bar + Three-Dots Options Button */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleMute();
                      scheduleVideoAutoHide();
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:bg-white/15 shrink-0 transition-colors"
                    aria-label={volume <= 0.01 ? (es ? 'Activar sonido' : 'Unmute') : (es ? 'Silenciar' : 'Mute')}
                  >
                    {volume <= 0.01 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(volume * 100)}
                    onChange={(e) => {
                      const next = Number(e.target.value) / 100;
                      if (next > 0.01) lastVolumeRef.current = next;
                      onVolumeChange(next);
                      scheduleVideoAutoHide();
                    }}
                    className="melodic-range flex-1"
                    aria-label={es ? 'Volumen' : 'Volume'}
                  />
                  <span className="text-[11px] font-mono-tabular text-white/90 w-8 text-right shrink-0 drop-shadow">
                    {Math.round(volume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQualityMenuOpen(false);
                      if (onOpenMenu) {
                        onOpenMenu();
                      } else {
                        setDetailsOpen((v) => !v);
                      }
                    }}
                    className="relative w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-black/35 hover:bg-white/20 border border-white/15 text-white active:scale-95 transition-all"
                    aria-label={translate(lang, 'details')}
                    title={translate(lang, 'details')}
                  >
                    <MoreVertical className="w-[18px] h-[18px]" />
                    {(activeStationLabel || sleepLabel) && (
                      <span
                        className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full ring-1 ring-black/80"
                        style={{ backgroundColor: accentColor }}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </>
    ) : null;

  return (
    <>
      {/* Full-Bleed Backdrop Layer (z-50) */}
      <div
        className={`fixed ${partial ? 'inset-x-0 bottom-0 top-[12dvh] rounded-t-3xl melodic-player-panel' : 'inset-0'} z-50 overflow-hidden bg-black`}
        style={swipeTransformStyle}
      >
        {!coverFailed ? (
          <img
            src={coverUrl}
            alt={track.title}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              if (coverUrl.includes('ytimg.com') && e.currentTarget.naturalWidth <= 120) {
                tryNextCover();
              }
            }}
            onError={tryNextCover}
            className={`w-full h-full object-cover object-center ${
              isPlaying ? 'animate-canvas-drift' : 'animate-canvas-paused'
            }`}
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${accentColor}44, #09090b 75%)`,
            }}
          />
        )}

        {/* Atmospheric Color Tint Overlay */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              backgroundMode === 'none'
                ? 'rgba(0,0,0,0.28)'
                : backgroundMode === 'color'
                ? `radial-gradient(circle at 50% 25%, ${accentColor}30, rgba(0,0,0,0.5) 75%)`
                : 'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.1) 38%, rgba(0,0,0,0.25) 62%, rgba(0,0,0,0.92) 100%)',
          }}
        />
      </div>

      {/* Always-mounted hidden file picker for .lrc/.vtt/.srt/.txt uploads from audio or video mode */}
      <input
        ref={lyricFileInputRef}
        type="file"
        accept=".lrc,.elrc,.vtt,.srt,.txt,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleLoadLyricFile(file);
          e.target.value = '';
        }}
      />

      {/* Minimal Floating Caption Line in Video Zen Mode when lyrics are toggled on */}
      {typeof document !== 'undefined' &&
      open &&
      mediaMode === 'video' &&
      videoExpanded &&
      videoHudHidden &&
      videoLyricsOpen &&
      (lyrics?.synced.length || lyrics?.plain)
        ? createPortal(
            <div className="fixed inset-x-4 bottom-[max(1rem,var(--safe-bottom))] z-[109] pointer-events-none flex justify-center">
              <p
                style={{ fontSize: `${lyricFontPx}px`, lineHeight: 1.25 }}
                className="max-w-lg px-2.5 py-1 rounded-lg bg-black/45 backdrop-blur-sm text-white/95 font-medium text-center drop-shadow break-words line-clamp-2"
              >
                {lyrics?.synced.length
                  ? (activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx]?.text : lyrics.synced[0]?.text) || '♪'
                  : lyrics?.plain.split('\n')[0]}
              </p>
            </div>,
            document.body
          )
        : null}

      {/* Manual Video Lyrics & Language Editor Modal (z-[115]) */}
      {typeof document !== 'undefined' && videoLyricEditorOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setVideoLyricEditorOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-[#121216]/96 border border-white/15 shadow-2xl p-3.5 space-y-2.5 text-white"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Mic2 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <h3 className="text-xs font-semibold truncate">
                      {es ? 'Letra manual del vídeo' : 'Manual video lyrics'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVideoLyricEditorOpen(false)}
                    className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
                    aria-label={translate(lang, 'close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Manual Language + Font Size + File Upload Row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="h-7 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer">
                    <Languages className="w-3 h-3 text-zinc-300" />
                    <select
                      value={lyricLangPref}
                      onChange={(e) => handleChangeLyricLang(e.target.value as LyricLanguageCode)}
                      className="bg-transparent text-[10px] font-semibold text-white focus:outline-none cursor-pointer"
                      aria-label={es ? 'Idioma de la letra' : 'Lyrics language'}
                    >
                      <option value="auto" className="bg-zinc-900 text-white">Auto</option>
                      <option value="es" className="bg-zinc-900 text-white">ES</option>
                      <option value="en" className="bg-zinc-900 text-white">EN</option>
                      <option value="orig" className="bg-zinc-900 text-white">Orig</option>
                    </select>
                  </label>

                  <div className="inline-flex items-center rounded-full bg-white/10 h-7 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleStepLyricFont(-1)}
                      className="h-full px-2 text-[10px] font-bold hover:bg-white/15"
                    >
                      A-
                    </button>
                    <span className="text-[9.5px] font-mono-tabular text-zinc-300 px-0.5">{lyricFontPx}px</span>
                    <button
                      type="button"
                      onClick={() => handleStepLyricFont(1)}
                      className="h-full px-2 text-[10px] font-bold hover:bg-white/15"
                    >
                      A+
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => lyricFileInputRef.current?.click()}
                    className="h-7 px-2.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-semibold inline-flex items-center gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    <span>.LRC / .VTT / .SRT</span>
                  </button>

                  {lyrics?.source === 'custom' && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveCustomLyrics()}
                      className="h-7 w-7 rounded-full bg-white/10 hover:bg-rose-500/25 text-zinc-300 hover:text-rose-300 flex items-center justify-center ml-auto"
                      title={es ? 'Eliminar letra guardada' : 'Remove custom lyrics'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <textarea
                  value={lyricDraft}
                  onChange={(e) => setLyricDraft(e.target.value)}
                  placeholder={
                    es
                      ? 'Pega aquí la letra (texto plano, .LRC [00:12.50]..., .VTT o .SRT)…'
                      : 'Paste lyrics here (plain text, .LRC [00:12.50]..., .VTT, or .SRT)…'
                  }
                  className="w-full h-44 rounded-xl bg-zinc-950/95 border border-white/15 p-2.5 text-[11px] font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none"
                />

                {lyricNotice && (
                  <p className="text-[10px] text-zinc-400 truncate">{lyricNotice}</p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setVideoLyricEditorOpen(false)}
                    className="h-8 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
                  >
                    {translate(lang, 'cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveLyricDraft()}
                    className="h-8 px-4 rounded-full text-[11px] font-semibold text-zinc-950"
                    style={{ backgroundColor: accentColor }}
                  >
                    {translate(lang, 'save')}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* Portaled Interactive HUD & Live Canvas Overlay above Video/Backdrop */}
      {typeof document !== 'undefined' ? createPortal(hudLayer, document.body) : hudLayer}
      {typeof document !== 'undefined' && inlineVideoOverlay
        ? createPortal(inlineVideoOverlay, document.body)
        : inlineVideoOverlay}
      {typeof document !== 'undefined' && expandedVideoPortal
        ? createPortal(expandedVideoPortal, document.body)
        : expandedVideoPortal}
    </>
  );
};
