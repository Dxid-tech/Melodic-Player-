import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Ban,
  BellRing,
  Bug,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudDownload,
  Disc3,
  Download,
  Equal,
  Eye,
  EyeOff,
  FileUp,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  Infinity as InfinityIcon,
  Info,
  Link2,
  ListEnd,
  ListMusic,
  ListPlus,
  ListX,
  Mail,
  Martini,
  MessageSquareText,
  Mic,
  Moon,
  MoreVertical,
  Music2,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  Share,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Timer,
  Trash2,
  User,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import { StationStarsIcon } from './StationStarsIcon';
import { LyricoIcon } from './LyricoIcon';
import { autoMatchTrackWithLyrico } from '../lib/lyricoEngine';
import { SmartMixModal } from './SmartMixModal';
import { TrackStoreLinks } from '../lib/storeLinks';
import { getPlayerSliderStyleLabel } from './PlayerSliderStyleModal';
import { getMiniPlayerBgLabel } from './settings/LyricsAndDownloadsSubpages';
import type { MiniPlayerBgStyle, PlayerSliderStyle, RemoteCollection } from '../types';
import {
  audioEngine,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  formatEqFreqLabel,
  type EqualizerEngineStatus,
} from '../lib/audioEngine';
import { fileToCoverDataUrl } from '../lib/audioMetadata';
import { extractYouTubeId, formatTime } from '../lib/importers';
import { formatByteSize, getShortTrackCodec } from '../lib/libraryLabels';
import { createTapAndLongPressHandlers } from '../lib/touchGuard';
import { RenameItemModal } from './RenameItemModal';
import { fetchGmailSyncSummary, type GmailSyncSummary } from '../lib/gmailSync';
import {
  authorizeGoogleGmail,
  authorizeGoogleYouTube,
  getGoogleGmailToken,
  getGoogleYouTubeToken,
  signInWithGoogle,
} from '../lib/googleAuth';
import { SavedGoogleAccountsList } from './SavedGoogleAccountsList';
import {
  connectYtmGoogleSession,
  loadYtmCookie,
  syncYtmWithGoogleToken,
  type YtmSessionStatus,
} from '../lib/ytmLibrary';
import { YouTubeMusicSettingsPanel } from './settings/YouTubeMusicSettingsPanel';
import { resolveLanguage, translate } from '../i18n';
import type {
  EqPresetId,
  Language,
  PlatformId,
  Playlist,
  RepeatMode,
  Track,
  GoogleAccount,
} from '../types';

export type ActiveSheet =
  | null
  | 'libPlus'
  | 'playlistModal'
  | 'playlistDetail'
  | 'importLink'
  | 'queue'
  | 'timer'
  | 'eq'
  | 'platform'
  | 'language'
  | 'services'
  | 'googleLogin'
  | 'ytmusicLogin'
  | 'trackContext'
  | 'playerMenu'
  | 'editTrack';

interface SheetShellProps {
  open: boolean;
  title: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const SheetShell: React.FC<SheetShellProps> = ({
  open,
  title,
  maxWidthClass = 'sm:max-w-lg',
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-white/15 shadow-2xl overflow-hidden`}
      >
        <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-white truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

type EqBandCount = 5 | 10 | 16 | 32;

const EQ_BAND_INDEX_MAP: Record<EqBandCount, number[]> = {
  5: [2, 8, 17, 23, 29],
  10: [2, 5, 8, 11, 14, 17, 20, 23, 26, 29],
  16: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 29, 31],
  32: EQ_FREQUENCIES.map((_, i) => i),
};

function readStoredBandCount(): EqBandCount {
  try {
    const raw = Number(localStorage.getItem('melodic_eq_band_count'));
    if (raw === 5 || raw === 10 || raw === 16 || raw === 32) return raw;
  } catch {
    // Ignore
  }
  return 32;
}

function readStoredBandsHidden(): boolean {
  try {
    return localStorage.getItem('melodic_eq_bands_hidden') === '1';
  } catch {
    return false;
  }
}

interface VerticalListEqRowProps {
  freq: number;
  value: number;
  enabled: boolean;
  accentColor: string;
  active: boolean;
  onFocusBand: () => void;
  onBlurBand: () => void;
  onChange: (db: number) => void;
  rowRef?: (el: HTMLDivElement | null) => void;
}

const VerticalListEqRow: React.FC<VerticalListEqRowProps> = ({
  freq,
  value,
  enabled,
  accentColor,
  active,
  onFocusBand,
  onBlurBand,
  onChange,
  rowRef,
}) => {
  const pct = ((value + 12) / 24) * 100;
  const fillLeft = value >= 0 ? 50 : pct;
  const fillWidth = Math.abs(pct - 50);
  const label = formatEqFreqLabel(freq);
  const thumbColor = enabled ? (value !== 0 || active ? accentColor : '#f4f4f5') : '#52525b';

  return (
    <div
      ref={rowRef}
      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl border transition-colors ${
        active
          ? 'bg-white/[0.06] border-white/20'
          : 'bg-zinc-950/50 border-white/[0.05] hover:border-white/10'
      }`}
    >
      <button
        type="button"
        onDoubleClick={() => onChange(0)}
        title={`${label} Hz`}
        className="w-14 shrink-0 text-left font-mono-tabular text-[11px] font-semibold text-zinc-300 hover:text-white whitespace-nowrap"
      >
        {label} Hz
      </button>

      <div className="relative flex-1 min-w-0 h-8 flex items-center">
        {/* Visual center-zero bipolar track */}
        <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-zinc-800/95 overflow-hidden">
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/30" />
          <div
            className="absolute inset-y-0 rounded-full transition-[opacity] duration-150"
            style={{
              left: `${fillLeft}%`,
              width: `${fillWidth}%`,
              backgroundColor: enabled ? accentColor : '#71717a',
              opacity: enabled ? 0.92 : 0.45,
            }}
          />
        </div>

        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={value}
          onFocus={onFocusBand}
          onBlur={onBlurBand}
          onPointerDown={onFocusBand}
          onPointerUp={onBlurBand}
          onPointerCancel={onBlurBand}
          onDoubleClick={() => onChange(0)}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          style={{ '--eq-thumb': thumbColor } as React.CSSProperties}
          className="melodic-eq-range relative z-10 w-full h-8"
          aria-label={`${label} Hz`}
        />
      </div>

      <button
        type="button"
        onDoubleClick={() => onChange(0)}
        className={`w-14 shrink-0 text-right font-mono-tabular text-[11px] whitespace-nowrap ${
          active
            ? 'text-white font-semibold'
            : value !== 0 && enabled
              ? 'text-zinc-200 font-medium'
              : 'text-zinc-500'
        }`}
      >
        {value > 0 ? `+${value}` : value} dB
      </button>
    </div>
  );
};

function interpolateEqGainsForBandCount(
  currentGains: number[],
  activeIndices: number[],
  changedBandIdx: number,
  nextDb: number
): number[] {
  const anchorGainByIdx = new Map<number, number>();
  for (const idx of activeIndices) {
    anchorGainByIdx.set(idx, idx === changedBandIdx ? nextDb : (currentGains[idx] ?? 0));
  }
  const sortedAnchors = [...activeIndices].sort((a, b) => a - b);
  if (sortedAnchors.length === 0) return currentGains;

  return EQ_FREQUENCIES.map((freq, i) => {
    if (anchorGainByIdx.has(i)) {
      return Math.max(-12, Math.min(12, Math.round((anchorGainByIdx.get(i) ?? 0) * 2) / 2));
    }
    const first = sortedAnchors[0];
    const last = sortedAnchors[sortedAnchors.length - 1];
    if (i <= first) {
      return Math.max(-12, Math.min(12, Math.round((anchorGainByIdx.get(first) ?? 0) * 2) / 2));
    }
    if (i >= last) {
      return Math.max(-12, Math.min(12, Math.round((anchorGainByIdx.get(last) ?? 0) * 2) / 2));
    }
    for (let k = 0; k < sortedAnchors.length - 1; k++) {
      const leftIdx = sortedAnchors[k];
      const rightIdx = sortedAnchors[k + 1];
      if (i > leftIdx && i < rightIdx) {
        const logLeft = Math.log10(EQ_FREQUENCIES[leftIdx]);
        const logRight = Math.log10(EQ_FREQUENCIES[rightIdx]);
        const logCur = Math.log10(freq);
        const frac = logRight > logLeft ? (logCur - logLeft) / (logRight - logLeft) : 0;
        const smooth = 0.5 - 0.5 * Math.cos(Math.PI * frac);
        const leftVal = anchorGainByIdx.get(leftIdx) ?? 0;
        const rightVal = anchorGainByIdx.get(rightIdx) ?? 0;
        const val = leftVal + (rightVal - leftVal) * smooth;
        return Math.max(-12, Math.min(12, Math.round(val * 2) / 2));
      }
    }
    return currentGains[i] ?? 0;
  });
}

interface Equalizer32PanelProps {
  es: boolean;
  accentColor: string;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  eqPreamp: number;
  onToggleEqEnabled: (on: boolean) => void;
  onSelectEqPreset: (p: EqPresetId) => void;
  onChangeEqBand: (idx: number, val: number) => void;
  onChangeEqAllBands?: (gains: number[]) => void;
  onChangeEqPreamp: (db: number) => void;
  onSwitchToWebAudioDriver?: () => void;
  onShowToast?: (msg: string) => void;
}

const Equalizer32Panel: React.FC<Equalizer32PanelProps> = ({
  es,
  accentColor,
  eqEnabled,
  eqPreset,
  eqGains,
  eqPreamp,
  onToggleEqEnabled,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeEqAllBands,
  onChangeEqPreamp,
  onSwitchToWebAudioDriver,
  onShowToast,
}) => {
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [activeBandIdx, setActiveBandIdx] = useState<number | null>(null);
  const [bandCount, setBandCount] = useState<EqBandCount>(readStoredBandCount);
  const [bandsHidden, setBandsHidden] = useState<boolean>(readStoredBandsHidden);
  const [eqStatus, setEqStatus] = useState<EqualizerEngineStatus>(() => audioEngine.getEqualizerStatus());
  const [retryingDirect, setRetryingDirect] = useState(false);

  useEffect(() => {
    setEqStatus(audioEngine.getEqualizerStatus());
    const id = window.setInterval(() => {
      setEqStatus(audioEngine.getEqualizerStatus());
    }, 450);
    return () => window.clearInterval(id);
  }, []);

  const normalizedGains = EQ_FREQUENCIES.map((_, i) => {
    const v = Number(eqGains[i]);
    return Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0;
  });

  const activeIndices = EQ_BAND_INDEX_MAP[bandCount];

  const handleChangeBandCount = (next: EqBandCount) => {
    setBandCount(next);
    try {
      localStorage.setItem('melodic_eq_band_count', String(next));
    } catch {
      // Ignore
    }
  };

  const handleToggleHidden = () => {
    setBandsHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('melodic_eq_bands_hidden', next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  };

  // Build smooth SVG response path across active bands on log-frequency axis
  const svgW = 640;
  const svgH = 92;
  const padX = 10;
  const padY = 10;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;
  const minLog = Math.log10(EQ_FREQUENCIES[0]);
  const maxLog = Math.log10(EQ_FREQUENCIES[EQ_FREQUENCIES.length - 1]);

  const points = activeIndices.map((bandIdx) => {
    const effectiveGain = eqEnabled ? normalizedGains[bandIdx] : 0;
    const x = padX + ((Math.log10(EQ_FREQUENCIES[bandIdx]) - minLog) / (maxLog - minLog)) * plotW;
    const y = padY + ((12 - effectiveGain) / 24) * plotH;
    return { bandIdx, x, y };
  });

  const linePath = points
    .map((pt, i) => {
      if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      const prev = points[i - 1];
      const cx = ((prev.x + pt.x) / 2).toFixed(1);
      return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const midY = padY + plotH / 2;
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${midY.toFixed(1)} L ${points[0].x.toFixed(1)} ${midY.toFixed(1)} Z`
      : '';

  const scrollToBand = (bandIndex: number) => {
    const closest = activeIndices.reduce((best, curr) =>
      Math.abs(curr - bandIndex) < Math.abs(best - bandIndex) ? curr : best
    );
    rowRefs.current[closest]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setActiveBandIdx(closest);
  };

  const activePoint = activeBandIdx !== null ? points.find((p) => p.bandIdx === activeBandIdx) : undefined;

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {es ? `Ecualizador DSP de ${bandCount} bandas` : `${bandCount}-Band DSP Equalizer`}
          </p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            20 Hz – 20 kHz · {es ? 'Bandas en vertical' : 'Vertical stack'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectEqPreset('flat');
              onChangeEqPreamp(0);
              setEqStatus(audioEngine.getEqualizerStatus());
            }}
            className="h-9 px-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5"
            title={es ? 'Restablecer a plano' : 'Reset to flat'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{es ? 'Plano' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleEqEnabled(!eqEnabled);
              setEqStatus(audioEngine.getEqualizerStatus());
            }}
            className={`px-4 h-9 rounded-full text-xs font-bold transition-colors ${
              eqEnabled ? 'text-zinc-950' : 'bg-zinc-800 text-zinc-400'
            }`}
            style={eqEnabled ? { backgroundColor: accentColor } : undefined}
          >
            {eqEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Live DSP Engine Path Status */}
      {eqStatus.mode === 'youtube_iframe' ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-amber-200">
              {es
                ? 'Reproductor integrado de YouTube (sin DSP por CORS)'
                : 'Embedded YouTube player (DSP blocked by browser CORS)'}
            </p>
            <p className="text-[11px] text-amber-200/75 mt-0.5">
              {es
                ? 'Este video se reproduce dentro de YouTube. Usa un stream directo o archivo local para ecualización completa.'
                : 'This video plays inside YouTube iframe. Switch to a direct stream or local audio for full EQ.'}
            </p>
          </div>
          {eqStatus.canRetryDirectAudio && (
            <button
              type="button"
              disabled={retryingDirect}
              onClick={() => {
                setRetryingDirect(true);
                void audioEngine
                  .retryDirectAudioForCurrentYt()
                  .then((ok) => {
                    setEqStatus(audioEngine.getEqualizerStatus());
                    if (!ok) {
                      onShowToast?.(
                        es
                          ? 'Este vídeo solo permite reproducción integrada de YouTube'
                          : 'This video only allows embedded YouTube playback'
                      );
                    }
                  })
                  .finally(() => setRetryingDirect(false));
              }}
              className="h-8 px-3 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-bold shrink-0 disabled:opacity-60"
            >
              {retryingDirect
                ? es
                  ? 'Buscando...'
                  : 'Checking...'
                : es
                ? 'Probar audio directo'
                : 'Try direct audio'}
            </button>
          )}
        </div>
      ) : eqStatus.mode === 'html5_driver' ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
          <p className="text-xs text-amber-200 flex-1 min-w-[180px]">
            {es
              ? 'El controlador "HTML5 Directo" omite el ecualizador DSP.'
              : '"Direct HTML5 Driver" bypasses the DSP equalizer.'}
          </p>
          <button
            type="button"
            onClick={() => {
              onSwitchToWebAudioDriver?.();
              audioEngine.forceEnableWebAudioEq();
              setEqStatus(audioEngine.getEqualizerStatus());
            }}
            className="h-8 px-3 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-bold shrink-0"
          >
            {es ? 'Activar Web Audio DSP' : 'Enable Web Audio DSP'}
          </button>
        </div>
      ) : eqStatus.mode === 'html5_bypass' || eqStatus.mode === 'dsp_suspended' ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
          <p className="text-xs text-amber-200 flex-1 min-w-[180px]">
            {eqStatus.mode === 'dsp_suspended'
              ? es
                ? 'Motor Web Audio en espera; toca para activar la ecualización.'
                : 'Web Audio DSP suspended; tap to activate equalizer.'
              : es
              ? 'Audio en modo directo HTML5 (sin ecualizador).'
              : 'Audio running in HTML5 bypass (EQ bypassed).'}
          </p>
          <button
            type="button"
            onClick={() => {
              audioEngine.forceEnableWebAudioEq();
              setEqStatus(audioEngine.getEqualizerStatus());
            }}
            className="h-8 px-3 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-bold shrink-0"
          >
            {es ? 'Activar DSP' : 'Activate DSP'}
          </button>
        </div>
      ) : (
        <div className="rounded-xl bg-zinc-900/70 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !eqEnabled
                  ? 'bg-zinc-500'
                  : eqStatus.mode === 'dsp_active' || eqStatus.mode === 'native_bg'
                  ? 'bg-emerald-400'
                  : 'bg-zinc-400'
              }`}
            />
            <span className="text-[11px] text-zinc-300 truncate">
              {!eqEnabled
                ? es
                  ? 'Ecualizador desactivado (Bypass)'
                  : 'Equalizer disabled (Bypass)'
                : eqStatus.mode === 'native_bg'
                ? es
                  ? 'EQ hardware Android activo en segundo plano'
                  : 'Android hardware EQ active in background'
                : eqStatus.mode === 'dsp_active'
                ? es
                  ? 'DSP 32-bit activo · Audio procesado en vivo'
                  : '32-bit DSP active · Live audio processing'
                : es
                ? 'DSP Web Audio listo para reproducir'
                : 'Web Audio DSP ready'}
            </span>
          </div>
          {eqStatus.driver && (
            <span className="text-[10px] font-mono-tabular uppercase text-zinc-500 shrink-0">
              {eqStatus.driver}
            </span>
          )}
        </div>
      )}

      {/* Presets */}
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onSelectEqPreset(p)}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
              eqPreset === p ? 'text-zinc-950' : 'bg-zinc-900 text-zinc-300 border border-white/10 hover:bg-zinc-800'
            }`}
            style={eqPreset === p ? { backgroundColor: accentColor } : undefined}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Live Frequency Response Curve */}
      <div className="rounded-xl bg-zinc-900/80 border border-white/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-400 px-0.5">
          <span>+12 dB / 0 dB / -12 dB</span>
          {activeBandIdx !== null ? (
            <span className="font-semibold text-white">
              {formatEqFreqLabel(EQ_FREQUENCIES[activeBandIdx])} Hz ·{' '}
              {normalizedGains[activeBandIdx] > 0
                ? `+${normalizedGains[activeBandIdx]}`
                : normalizedGains[activeBandIdx]}{' '}
              dB
            </span>
          ) : (
            <span>Preamp {eqPreamp > 0 ? `+${eqPreamp}` : eqPreamp} dB</span>
          )}
        </div>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-20 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="eqCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={eqEnabled ? accentColor : '#71717a'} stopOpacity="0.32" />
              <stop offset="100%" stopColor={eqEnabled ? accentColor : '#71717a'} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1={padX} y1={padY} x2={svgW - padX} y2={padY} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <line
            x1={padX}
            y1={midY}
            x2={svgW - padX}
            y2={midY}
            stroke="rgba(255,255,255,0.18)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={svgH - padY}
            x2={svgW - padX}
            y2={svgH - padY}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          {areaPath && <path d={areaPath} fill="url(#eqCurveGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={eqEnabled ? accentColor : '#71717a'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}
          {bandCount < 32 &&
            points.map((pt) => (
              <circle
                key={pt.bandIdx}
                cx={pt.x}
                cy={pt.y}
                r={activeBandIdx === pt.bandIdx ? 4.5 : 2.6}
                fill={eqEnabled ? accentColor : '#71717a'}
                stroke={activeBandIdx === pt.bandIdx ? '#ffffff' : 'rgba(9,9,11,0.85)'}
                strokeWidth="1.2"
              />
            ))}
          {bandCount === 32 && activePoint && (
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill={accentColor}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          )}
        </svg>
      </div>

      {/* Preamp */}
      <div className="space-y-1.5 rounded-xl bg-zinc-900/70 border border-white/10 px-4 py-3">
        <div className="flex justify-between text-xs">
          <button
            type="button"
            onDoubleClick={() => onChangeEqPreamp(0)}
            className="text-zinc-400 hover:text-zinc-200"
            title={es ? 'Doble clic para restablecer' : 'Double click to reset'}
          >
            {es ? 'Preamplificador' : 'Preamp'}
          </button>
          <span className="font-mono-tabular text-white">{eqPreamp > 0 ? `+${eqPreamp}` : eqPreamp} dB</span>
        </div>
        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={eqPreamp}
          onChange={(e) => onChangeEqPreamp(parseFloat(e.target.value))}
          className="melodic-range w-full"
          aria-label="Preamp"
        />
      </div>

      {/* Band Count Selector (5 / 10 / 16 / 32) + Hide/Show Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl bg-zinc-900/70 border border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-medium text-zinc-400 mr-1 whitespace-nowrap">
            {es ? 'Bandas:' : 'Bands:'}
          </span>
          {([5, 10, 16, 32] as const).map((count) => {
            const active = bandCount === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => handleChangeBandCount(count)}
                className={`min-w-[36px] min-h-[34px] px-2.5 rounded-lg text-xs font-mono-tabular font-semibold transition-colors ${
                  active
                    ? 'text-zinc-950'
                    : 'bg-zinc-950 text-zinc-300 border border-white/10 hover:bg-zinc-800'
                }`}
                style={active ? { backgroundColor: accentColor } : undefined}
                aria-pressed={active}
              >
                {count}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleToggleHidden}
          className="min-h-[34px] px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 shrink-0"
          aria-expanded={!bandsHidden}
        >
          {bandsHidden ? (
            <>
              <Eye className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>{es ? 'Mostrar bandas' : 'Show bands'}</span>
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
              <span>{es ? 'Ocultar' : 'Hide'}</span>
            </>
          )}
        </button>
      </div>

      {/* Vertical Band Controls */}
      {!bandsHidden && (
        <div className="space-y-2.5">
          {bandCount >= 16 && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  ['Sub', 0],
                  ['Bass', 7],
                  ['Mid', 14],
                  ['Pres', 21],
                  ['Air', 27],
                ].map(([label, idx]) => (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => scrollToBand(Number(idx))}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-mono-tabular text-zinc-300 whitespace-nowrap"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-zinc-500">
                {es ? 'Doble toque = 0 dB' : 'Double-tap = 0 dB'}
              </span>
            </div>
          )}

          <div className="rounded-xl bg-zinc-900/70 border border-white/10 p-2.5 space-y-1.5">
            {activeIndices.map((idx) => {
              const freq = EQ_FREQUENCIES[idx];
              return (
                <VerticalListEqRow
                  key={freq}
                  rowRef={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  freq={freq}
                  value={normalizedGains[idx] ?? 0}
                  enabled={eqEnabled}
                  accentColor={accentColor}
                  active={activeBandIdx === idx}
                  onFocusBand={() => setActiveBandIdx(idx)}
                  onBlurBand={() => setActiveBandIdx((prev) => (prev === idx ? null : prev))}
                  onChange={(db) => {
                    if (bandCount < 32 && onChangeEqAllBands) {
                      const nextGains = interpolateEqGainsForBandCount(
                        normalizedGains,
                        activeIndices,
                        idx,
                        db
                      );
                      onChangeEqAllBands(nextGains);
                    } else {
                      onChangeEqBand(idx, db);
                    }
                    setEqStatus(audioEngine.getEqualizerStatus());
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface SheetsAndModalsProps {
  activeSheet: ActiveSheet;
  lang: Language;
  accentColor: string;
  platform: PlatformId;
  playlists: Playlist[];
  selectedPlaylist: Playlist | null;
  pendingTrackForPlaylist: Track | null;
  contextTrack: Track | null;
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  infinityQueue: boolean;
  infinityLoading?: boolean;
  likedTrackIds: Set<string>;
  connectedServices: string[];
  googleAccount: GoogleAccount | null;
  googleSignedIn: boolean;
  googleAuthError: string | null;
  ytmSession?: YtmSessionStatus | null;
  sleepLabel: string | null;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  eqPreamp: number;
  onClose: () => void;
  onOpenSheet: (s: ActiveSheet) => void;
  onCreatePlaylist: (name: string, desc: string) => void;
  onAddTrackToExistingPlaylist: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRenamePlaylist: (playlistId: string, name: string) => void;
  onPlayQueue: (tracks: Track[], idx: number) => void;
  onJumpToQueueIndex: (idx: number) => void;
  onRemoveFromQueueIndex: (idx: number) => void;
  onToggleInfinityQueue: () => void;
  onLoadMoreSimilar: () => void;
  onTriggerFileImport: () => void;
  onTriggerArtistsImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onTriggerRecoverLocal?: () => void;
  brokenLocalCount?: number;
  onComposeQuickMix: () => void;
  importLinkError: string | null;
  onImportLink: (url: string, title?: string, artist?: string) => Promise<void>;
  onSelectTimer: (minutes: number | 'end' | 'off') => void;
  onToggleEqEnabled: (on: boolean) => void;
  onSelectEqPreset: (p: EqPresetId) => void;
  onChangeEqBand: (idx: number, val: number) => void;
  onChangeEqAllBands?: (gains: number[]) => void;
  onChangeEqPreamp: (db: number) => void;
  onSwitchToWebAudioDriver?: () => void;
  onSelectPlatform: (p: PlatformId) => void;
  onSelectLanguage: (l: Language) => void;
  onToggleService: (s: string) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleAccountUpdated?: (account: GoogleAccount) => void;
  onSignOutGoogle: () => void;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  cloudSyncError?: string | null;
  onSyncFirebaseCloud?: () => Promise<void>;
  onImportYtmTracks?: (tracks: Track[], sourceName: string) => void;
  onYtmSessionChange?: (status: YtmSessionStatus) => void;
  onEnsureYtmAddon?: (status: YtmSessionStatus | null, gmailEmail?: string) => void;
  onContextPlayNext: (t: Track) => void;
  onContextToQueue: (t: Track) => void;
  onContextLike: (t: Track) => void;
  onContextDownload: (t: Track) => void;
  onContextGoArtist: (t: Track) => void;
  onContextGoAlbum?: (t: Track) => void;
  onContextTaste: (t: Track) => void;
  onContextNotInterested: (t: Track) => void;
  onContextShare: (t: Track) => void;
  onContextOpenYouTube: (t: Track) => void;
  onContextAddToPlaylist: (t: Track) => void;
  onSaveTrackEdits: (trackId: string, patch: Partial<Track>) => void;
  onShowToast?: (msg: string) => void;
  isShuffle?: boolean;
  repeatMode?: RepeatMode;
  currentTime?: number;
  duration?: number;
  activeStationLabel?: string | null;
  onToggleShuffle?: () => void;
  onToggleRepeat?: () => void;
  onClearQueue?: () => void;
  onReorderQueue?: (fromIdx: number, toIdx: number) => void;
  onSaveQueueAsPlaylist?: (customName?: string) => void;
  allTracks?: Track[];
  subscriptions?: RemoteCollection[];
  tasteGenres?: string[];
  playCounts?: Record<string, number>;
  recentHistory?: Track[];
  onCreateSmartPlaylist?: (name: string, desc: string, tracks: Track[]) => void;
  playerSliderStyle?: PlayerSliderStyle;
  miniPlayerShape?: 'capsule' | 'rectangular';
  miniPlayerBgStyle?: MiniPlayerBgStyle;
  onOpenSliderStyle?: () => void;
  onToggleMiniPlayerShape?: () => void;
  onOpenMiniPlayerBg?: () => void;
}

export const SheetsAndModals: React.FC<SheetsAndModalsProps> = ({
  activeSheet,
  lang,
  accentColor,
  platform,
  playlists,
  selectedPlaylist,
  pendingTrackForPlaylist,
  contextTrack,
  currentTrack,
  queue,
  currentIndex,
  infinityQueue,
  infinityLoading = false,
  likedTrackIds,
  connectedServices,
  googleAccount,
  googleSignedIn,
  googleAuthError,
  ytmSession = null,
  sleepLabel,
  eqEnabled,
  eqPreset,
  eqGains,
  eqPreamp,
  onClose,
  onOpenSheet,
  onCreatePlaylist,
  onAddTrackToExistingPlaylist,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onPlayQueue,
  onJumpToQueueIndex,
  onRemoveFromQueueIndex,
  onToggleInfinityQueue,
  onLoadMoreSimilar,
  onTriggerFileImport,
  onTriggerArtistsImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onTriggerRecoverLocal,
  brokenLocalCount = 0,
  onComposeQuickMix,
  importLinkError,
  onImportLink,
  onSelectTimer,
  onToggleEqEnabled,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeEqAllBands,
  onChangeEqPreamp,
  onSwitchToWebAudioDriver,
  onSelectPlatform,
  onSelectLanguage,
  onToggleService,
  onGoogleSignIn,
  onGoogleAccountUpdated,
  onSignOutGoogle,
  cloudSyncStatus = 'idle',
  cloudSyncError = null,
  onSyncFirebaseCloud,
  onImportYtmTracks,
  onYtmSessionChange,
  onEnsureYtmAddon,
  onContextPlayNext,
  onContextToQueue,
  onContextLike,
  onContextDownload,
  onContextGoArtist,
  onContextGoAlbum,
  onContextTaste,
  onContextNotInterested,
  onContextShare,
  onContextOpenYouTube,
  onContextAddToPlaylist,
  onSaveTrackEdits,
  onShowToast,
  isShuffle = false,
  repeatMode = 'off',
  currentTime = 0,
  duration = 0,
  activeStationLabel = null,
  onToggleShuffle,
  onToggleRepeat,
  onClearQueue,
  onReorderQueue,
  onSaveQueueAsPlaylist,
  allTracks = [],
  subscriptions = [],
  tasteGenres = [],
  playCounts = {},
  recentHistory = [],
  onCreateSmartPlaylist,
  playerSliderStyle,
  miniPlayerShape = 'capsule',
  miniPlayerBgStyle,
  onOpenSliderStyle,
  onToggleMiniPlayerShape,
  onOpenMiniPlayerBg,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [queueSearchOpen, setQueueSearchOpen] = useState(false);
  const [queueSearchQuery, setQueueSearchQuery] = useState('');
  const [queueMoodFilter, setQueueMoodFilter] = useState<'all' | 'known' | 'discover' | 'most_played'>('all');
  const [queueSmartMixOpen, setQueueSmartMixOpen] = useState(false);
  const [dragQueueIdx, setDragQueueIdx] = useState<number | null>(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState<number | null>(null);
  const activeQueueRowRef = useRef<HTMLDivElement | null>(null);
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [plFilterQuery, setPlFilterQuery] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [importingLink, setImportingLink] = useState(false);
  const [signingInYt, setSigningInYt] = useState(false);
  const [gmailModalSyncing, setGmailModalSyncing] = useState(false);
  const [ytModalSyncing, setYtModalSyncing] = useState(false);
  const [gmailModalSummary, setGmailModalSummary] = useState<GmailSyncSummary | null>(null);
  const [ytModalSummary, setYtModalSummary] = useState<{
    playlists: number;
    artists: number;
    songs: number;
  } | null>(null);
  const [gmailModalErr, setGmailModalErr] = useState<string | null>(null);


  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editCover, setEditCover] = useState('');
  const [visiblePlaylistCount, setVisiblePlaylistCount] = useState(120);
  const [visibleQueueCount, setVisibleQueueCount] = useState(120);
  const queueAutoExtendAtRef = useRef(0);
  const queueSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [queueMenu, setQueueMenu] = useState<{ track: Track; index: number } | null>(null);
  const [popupSection, setPopupSection] = useState<
    null | 'audioSource' | 'lyricsOffset' | 'songInfo' | 'automix' | 'speedMode' | 'rating' | 'moreAudio'
  >(null);
  const [trackRatings, setTrackRatings] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('melodic_track_ratings_v1');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [excludedMixIds, setExcludedMixIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('melodic_excluded_mixes_v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [playedTrackIds, setPlayedTrackIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('melodic_played_tracks_v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [audioSourcePref, setAudioSourcePref] = useState<string>(() => {
    try {
      return localStorage.getItem('melodic_audio_source_pref') || 'Standard Opus +5';
    } catch {
      return 'Standard Opus +5';
    }
  });
  const [audioTrackMode, setAudioTrackMode] = useState<'Original' | 'Vocal' | 'Instrumental'>('Original');
  const [automixSec, setAutomixSec] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('melodic_automix_sec') || '0');
      return Number.isFinite(n) ? n : 0;
    } catch {
      return 0;
    }
  });
  const [speedMode, setSpeedMode] = useState<'normal' | 'slowed' | 'nightcore'>(() =>
    audioEngine.getPlaybackSpeedMode()
  );
  const [lyricsOffsetMap, setLyricsOffsetMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('melodic_lyrics_offsets');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  const [queuePlaylistOpen, setQueuePlaylistOpen] = useState(false);
  const [queuePlaylistName, setQueuePlaylistName] = useState('');
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [renamePlaylistOpen, setRenamePlaylistOpen] = useState(false);

  useEffect(() => {
    if (activeSheet !== 'queue' || (queueMenu && queue[queueMenu.index] !== queueMenu.track)) {
      setQueueMenu(null);
    }
    if (activeSheet !== 'queue') {
      setQueuePlaylistOpen(false);
    }
  }, [activeSheet, queue, queueMenu]);

  useEffect(() => {
    setPopupSection(null);
    setSpeedMode(audioEngine.getPlaybackSpeedMode());
  }, [activeSheet, contextTrack?.id, currentTrack?.id, queueMenu?.track.id]);

  const menuTrack =
    activeSheet === 'queue'
      ? queueMenu?.track
      : activeSheet === 'playerMenu'
      ? currentTrack
      : contextTrack;
  const closeTrackMenu = () => {
    setPopupSection(null);
    if (activeSheet === 'queue') setQueueMenu(null);
    else onClose();
  };

  const isFloatingTrackMenu = Boolean(
    menuTrack &&
      (activeSheet === 'trackContext' ||
        activeSheet === 'playerMenu' ||
        (activeSheet === 'queue' && queueMenu))
  );

  useEffect(() => {
    if (!isFloatingTrackMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeTrackMenu();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const adjustLyricsOffset = (trackId: string, delta: number | 'reset') => {
    setLyricsOffsetMap((prev) => {
      const cur = prev[trackId] ?? 0;
      const nextVal = delta === 'reset' ? 0 : Math.round((cur + delta) * 10) / 10;
      const next = { ...prev, [trackId]: nextVal };
      try {
        localStorage.setItem('melodic_lyrics_offsets', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  useEffect(() => {
    setVisiblePlaylistCount(120);
  }, [activeSheet, selectedPlaylist?.id]);

  useEffect(() => {
    setVisibleQueueCount(120);
  }, [activeSheet, queue.length]);

  useEffect(() => {
    if (activeSheet !== 'queue') {
      setQueueSearchOpen(false);
      setQueueSearchQuery('');
      setDragQueueIdx(null);
      setDragOverQueueIdx(null);
      return;
    }
    const timer = window.setTimeout(() => {
      activeQueueRowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeSheet]);

  useEffect(() => {
    if (activeSheet === 'importLink') {
      setLinkUrl('');
      setLinkTitle('');
      setLinkArtist('');
    }
    if (activeSheet === 'editTrack' && currentTrack) {
      setEditTitle(currentTrack.title || '');
      setEditArtist(currentTrack.artist || '');
      setEditAlbum(currentTrack.album || '');
      setEditYear(currentTrack.year || '');
      setEditGenre(currentTrack.genre || '');
      setEditCover(currentTrack.cover || '');
    }
  }, [activeSheet, currentTrack, googleAccount]);

  const sheetTitle = (() => {
    switch (activeSheet) {
      case 'libPlus':
        return translate(lang, 'import');
      case 'playlistModal':
        return pendingTrackForPlaylist ? translate(lang, 'addPlaylist') : translate(lang, 'newPlaylist');
      case 'playlistDetail':
        return selectedPlaylist?.name || 'Playlist';
      case 'importLink':
        return translate(lang, 'importLink');
      case 'queue':
        return queueMenu?.track.title || translate(lang, 'queue');
      case 'timer':
        return translate(lang, 'timer');
      case 'eq':
        return translate(lang, 'equalizer');
      case 'platform':
        return translate(lang, 'platform');
      case 'language':
        return translate(lang, 'language');
      case 'services':
        return translate(lang, 'yourServices');
      case 'googleLogin':
        return 'Google';
      case 'ytmusicLogin':
        return es ? 'Iniciar sesión · YouTube Music' : 'Sign in · YouTube Music';
      case 'trackContext':
        return contextTrack?.title || '';
      case 'playerMenu':
        return currentTrack?.title || '';
      case 'editTrack':
        return translate(lang, 'editTrack');
      default:
        return '';
    }
  })();

  const ActionButton = ({
    icon: Icon,
    label,
    sub,
    onClick,
    danger = false,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    sub?: string;
    onClick: () => void;
    danger?: boolean;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[50px] flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-left hover:bg-white/[0.06] transition-colors ${
        danger ? 'text-rose-400' : 'text-zinc-100'
      }`}
    >
      <Icon className="w-5 h-5 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{label}</p>
        {sub && <p className="text-xs text-zinc-400 truncate">{sub}</p>}
      </div>
    </button>
  );

  if (isFloatingTrackMenu && menuTrack) {
    const isPlayerMenu = activeSheet === 'playerMenu';
    const currentOffset = lyricsOffsetMap[menuTrack.id] ?? 0;
    const offsetLabel = `${currentOffset > 0 ? '+' : ''}${currentOffset.toFixed(1)} s`;
    const activeCodec =
      (isPlayerMenu || currentTrack?.id === menuTrack.id) && audioEngine.currentCodec
        ? audioEngine.currentCodec
        : menuTrack.codec || audioSourcePref;
    const speedLabel =
      speedMode === 'slowed'
        ? 'Slowed'
        : speedMode === 'nightcore'
        ? 'Nightcore'
        : undefined;
    const popupAccent = '#4fd1c5';
    const isLiked = likedTrackIds.has(menuTrack.id);
    const userRating = trackRatings[menuTrack.id] ?? 0;
    const isExcluded = excludedMixIds.includes(menuTrack.id);
    const isMarkedPlayed = playedTrackIds.includes(menuTrack.id);
    const searchQuery = encodeURIComponent(`${menuTrack.artist} ${menuTrack.title}`.trim());
    const webSearchUrl = `https://www.google.com/search?q=${searchQuery}`;
    const geniusSearchUrl = `https://genius.com/search?q=${searchQuery}`;

    const setTrackRating = (stars: number) => {
      setTrackRatings((prev) => {
        const next = { ...prev };
        if (stars <= 0) delete next[menuTrack.id];
        else next[menuTrack.id] = stars;
        try {
          localStorage.setItem('melodic_track_ratings_v1', JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      notify(
        stars > 0
          ? es
            ? `Calificación: ${stars} / 5`
            : `Rating: ${stars} / 5`
          : es
          ? 'Calificación eliminada'
          : 'Rating cleared'
      );
    };

    const toggleExcludedMix = () => {
      setExcludedMixIds((prev) => {
        const exists = prev.includes(menuTrack.id);
        const next = exists ? prev.filter((id) => id !== menuTrack.id) : [...prev, menuTrack.id];
        try {
          localStorage.setItem('melodic_excluded_mixes_v1', JSON.stringify(next));
        } catch {
          // Ignore
        }
        notify(
          exists
            ? es
              ? 'Incluida en mixes personales'
              : 'Included in personal mixes'
            : es
            ? 'Excluida de mixes personales'
            : 'Excluded from personal mixes'
        );
        return next;
      });
    };

    const toggleMarkedPlayed = () => {
      setPlayedTrackIds((prev) => {
        const exists = prev.includes(menuTrack.id);
        const next = exists ? prev.filter((id) => id !== menuTrack.id) : [...prev, menuTrack.id];
        try {
          localStorage.setItem('melodic_played_tracks_v1', JSON.stringify(next));
        } catch {
          // Ignore
        }
        notify(
          exists
            ? es
              ? 'Desmarcada como reproducida'
              : 'Unmarked as played'
            : es
            ? 'Marcada como reproducida'
            : 'Marked as played'
        );
        return next;
      });
    };

    const segRadius = (pos: 'single' | 'top' | 'mid' | 'bottom') => {
      switch (pos) {
        case 'single':
          return 'rounded-[22px]';
        case 'top':
          return 'rounded-t-[22px] rounded-b-[5px]';
        case 'bottom':
          return 'rounded-t-[5px] rounded-b-[22px]';
        default:
          return 'rounded-[5px]';
      }
    };

    const SegRow = ({
      icon: Icon,
      label,
      sub,
      value,
      valueActive,
      activeTint,
      filledIcon,
      pos = 'mid',
      onClick,
      href,
      danger,
      rightIcon,
    }: {
      icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
      label: string;
      sub?: string;
      value?: string;
      valueActive?: boolean;
      activeTint?: string;
      filledIcon?: boolean;
      pos?: 'single' | 'top' | 'mid' | 'bottom';
      onClick?: () => void;
      href?: string;
      danger?: boolean;
      rightIcon?: React.ReactNode;
    }) => {
      const cls = `w-full min-h-[54px] px-5 py-3 flex items-center gap-4 text-left bg-[#1a1b1f]/95 hover:bg-[#23242a] active:bg-[#2a2b32] transition-colors ${segRadius(
        pos
      )} ${danger ? 'text-rose-400' : 'text-zinc-100'}`;
      const inner = (
        <>
          <Icon
            className={`w-[21px] h-[21px] shrink-0 ${filledIcon ? 'fill-current' : ''}`}
            style={activeTint ? { color: activeTint } : undefined}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium leading-snug truncate">{label}</p>
            {sub && (
              <p className="text-[12px] text-zinc-400 leading-tight truncate mt-0.5">{sub}</p>
            )}
          </div>
          {value && (
            <span
              className="text-[12.5px] font-semibold shrink-0 max-w-[120px] truncate"
              style={{ color: valueActive ? accentColor : popupAccent }}
            >
              {value}
            </span>
          )}
          {rightIcon}
        </>
      );
      if (href) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={closeTrackMenu}
            className={cls}
          >
            {inner}
          </a>
        );
      }
      return (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      );
    };

    const handleCopyTrackLog = async () => {
      const logPayload = [
        `Melodic Track Log`,
        `Title: ${menuTrack.title}`,
        `Artist: ${menuTrack.artist}`,
        `Album: ${menuTrack.album || '—'}`,
        `Source: ${menuTrack.platform || '—'}`,
        `Audio profile: ${activeCodec}`,
        `Audio track: ${audioTrackMode}`,
        `Duration: ${menuTrack.duration > 0 ? formatTime(menuTrack.duration) : 'LIVE'}`,
        `Lyrics offset: ${offsetLabel}`,
        `Speed mode: ${speedMode}`,
        `Automix: ${automixSec > 0 ? `${automixSec}s` : 'Off'}`,
        `ID: ${menuTrack.id}`,
      ].join('\n');
      try {
        await navigator.clipboard.writeText(logPayload);
        notify(es ? 'Registro copiado al portapapeles' : 'Log copied to clipboard');
      } catch {
        notify(es ? 'No se pudo copiar el registro' : 'Unable to copy log');
      }
      closeTrackMenu();
    };

    const isQueueContext = Boolean(queueMenu && activeSheet === 'queue');

    const popup = (
      <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4">
        <div
          className="absolute inset-0 bg-black/65 backdrop-blur-[4px]"
          onClick={closeTrackMenu}
          aria-hidden="true"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={menuTrack.title}
          className="relative z-10 w-full sm:max-w-[440px] max-h-[88vh] flex flex-col rounded-t-[30px] sm:rounded-[30px] bg-[#090a0c]/96 backdrop-blur-2xl border-t sm:border border-white/[0.08] shadow-[0_-16px_64px_rgba(0,0,0,0.85)] overflow-hidden"
        >
          {/* Drag Handle */}
          <div className="flex justify-center pt-3 pb-2 shrink-0">
            <span className="w-10 h-1 rounded-full bg-zinc-400/70" aria-hidden="true" />
          </div>

          {/* Header: Square Cover + Track Title */}
          <div className="px-5 pt-1 pb-4 flex items-center gap-4 shrink-0">
            <CoverArt
              track={menuTrack}
              alt={menuTrack.title}
              className="w-14 h-14 shrink-0 shadow-lg"
              rounded="rounded-md"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[22px] font-normal tracking-[-0.015em] leading-tight text-white truncate">
                {menuTrack.title}
              </p>
              <p className="text-[12.5px] text-zinc-400 truncate mt-0.5">
                {menuTrack.artist}
              </p>
            </div>
          </div>

          {/* Scrollable M3 Expressive Segmented Action List */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-3.5 pb-[max(1.5rem,var(--safe-bottom))] space-y-3">
            {/* 3-Icon Horizontal Quick Action Row */}
            <div className="grid grid-cols-3 items-center py-2 px-4">
              <button
                type="button"
                onClick={() => {
                  if (isQueueContext && queueMenu) {
                    onJumpToQueueIndex(queueMenu.index);
                  } else {
                    onContextPlayNext(menuTrack);
                    notify(
                      es ? 'Añadida para reproducir siguiente' : 'Queued to play next'
                    );
                  }
                  closeTrackMenu();
                }}
                aria-label={es ? 'Reproducir' : 'Play'}
                className="flex items-center justify-center py-2 rounded-full hover:bg-white/[0.06] active:scale-90 transition-all"
                style={{ color: accentColor }}
              >
                <PlayCircle className="w-[30px] h-[30px]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onContextPlayNext(menuTrack);
                  closeTrackMenu();
                }}
                aria-label={translate(lang, 'playNext')}
                className="flex items-center justify-center py-2 rounded-full hover:bg-white/[0.06] active:scale-90 transition-all text-zinc-100"
              >
                <ListEnd className="w-[26px] h-[26px]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onContextToQueue(menuTrack);
                  closeTrackMenu();
                }}
                aria-label={translate(lang, 'toQueue')}
                className="flex items-center justify-center py-2 rounded-full hover:bg-white/[0.06] active:scale-90 transition-all text-zinc-100"
              >
                <ListPlus className="w-[26px] h-[26px]" />
              </button>
            </div>

            {/* Group 1: Start station (matches Home page) */}
            <div className="space-y-[2px]">
              <SegRow
                icon={StationStarsIcon}
                label={translate(lang, 'startRadio')}
                pos="single"
                onClick={() => {
                  onContextTaste(menuTrack);
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Group 2: Go to album / artist */}
            <div className="space-y-[2px]">
              {onContextGoAlbum && (
                <SegRow
                  icon={Disc3}
                  label={es ? 'Ir al álbum' : 'Go to album'}
                  pos="top"
                  onClick={() => {
                    onContextGoAlbum(menuTrack);
                    closeTrackMenu();
                  }}
                />
              )}
              <SegRow
                icon={Users}
                label={es ? `Ir a ${menuTrack.artist}` : `Go to ${menuTrack.artist}`}
                pos={onContextGoAlbum ? 'bottom' : 'single'}
                onClick={() => {
                  onContextGoArtist(menuTrack);
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Group 3: Favorites, Rating, Exclude from mixes, Mark as played */}
            <div className="space-y-[2px]">
              <SegRow
                icon={LikeStarsIcon}
                label={
                  isLiked
                    ? es
                      ? 'Quitar de favoritos'
                      : 'Remove from favorites'
                    : es
                    ? 'Añadir a favoritos'
                    : 'Add to favorites'
                }
                filledIcon={isLiked}
                activeTint={isLiked ? accentColor : undefined}
                pos="top"
                onClick={() => {
                  onContextLike(menuTrack);
                  closeTrackMenu();
                }}
              />
              <SegRow
                icon={Star}
                label={es ? 'Cambiar la calificación de usuario' : 'Change user rating'}
                value={userRating > 0 ? `${userRating} ★` : undefined}
                valueActive={userRating > 0}
                filledIcon={userRating > 0}
                activeTint={userRating > 0 ? '#fbbf24' : undefined}
                pos="mid"
                onClick={() =>
                  setPopupSection((prev) => (prev === 'rating' ? null : 'rating'))
                }
              />
              {popupSection === 'rating' && (
                <div className="px-5 py-3 bg-[#141519] rounded-[5px] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setTrackRating(n)}
                        className="p-1.5 rounded-full hover:bg-white/[0.08] active:scale-90 transition-all"
                        aria-label={`${n} estrellas`}
                      >
                        <Star
                          className={`w-6 h-6 ${
                            n <= userRating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-500'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  {userRating > 0 && (
                    <button
                      type="button"
                      onClick={() => setTrackRating(0)}
                      className="text-xs font-medium text-zinc-400 hover:text-white px-2 py-1"
                    >
                      {es ? 'Limpiar' : 'Clear'}
                    </button>
                  )}
                </div>
              )}
              <SegRow
                icon={Martini}
                label={
                  es
                    ? 'Excluido de los mixes personales'
                    : 'Excluded from personal mixes'
                }
                value={isExcluded ? (es ? 'Sí' : 'On') : undefined}
                valueActive={isExcluded}
                activeTint={isExcluded ? '#f97316' : undefined}
                pos="mid"
                onClick={toggleExcludedMix}
              />
              <SegRow
                icon={CheckCircle2}
                label={es ? 'Marcar como reproducido' : 'Mark as played'}
                value={isMarkedPlayed ? (es ? 'Hecho' : 'Done') : undefined}
                valueActive={isMarkedPlayed}
                activeTint={isMarkedPlayed ? '#34d399' : undefined}
                pos="bottom"
                onClick={toggleMarkedPlayed}
              />
            </div>

            {/* Group 4: Hide from library (+ Remove from queue when in queue) */}
            <div className="space-y-[2px]">
              {isQueueContext && queueMenu && (
                <SegRow
                  icon={Trash2}
                  label={es ? 'Quitar de la cola' : 'Remove from queue'}
                  danger
                  pos="top"
                  onClick={() => {
                    if (queue[queueMenu.index] === queueMenu.track) {
                      onRemoveFromQueueIndex(queueMenu.index);
                    }
                    closeTrackMenu();
                  }}
                />
              )}
              <SegRow
                icon={EyeOff}
                label={es ? 'Ocultar de la biblioteca' : 'Hide from library'}
                pos={isQueueContext ? 'bottom' : 'single'}
                onClick={() => {
                  onContextNotInterested(menuTrack);
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Group 5: Add to playlist, Details, Share */}
            <div className="space-y-[2px]">
              <SegRow
                icon={ListPlus}
                label={es ? 'Añadir a lista de reproducción' : 'Add to playlist'}
                pos="top"
                onClick={() => {
                  setPopupSection(null);
                  onContextAddToPlaylist(menuTrack);
                }}
              />
              <SegRow
                icon={Info}
                label={es ? 'Detalles' : 'Details'}
                pos="mid"
                onClick={() =>
                  setPopupSection((prev) => (prev === 'songInfo' ? null : 'songInfo'))
                }
              />
              {popupSection === 'songInfo' && (
                <div className="px-5 py-3.5 bg-[#141519] rounded-[5px] space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px] text-zinc-300">
                    <span className="text-zinc-500">{es ? 'Álbum' : 'Album'}</span>
                    <span className="truncate text-right">{menuTrack.album || '—'}</span>
                    <span className="text-zinc-500">{es ? 'Duración' : 'Duration'}</span>
                    <span className="font-mono-tabular text-right">
                      {menuTrack.duration > 0 ? formatTime(menuTrack.duration) : 'LIVE'}
                    </span>
                    <span className="text-zinc-500">{es ? 'Género' : 'Genre'}</span>
                    <span className="truncate text-right">{menuTrack.genre || '—'}</span>
                    <span className="text-zinc-500">{es ? 'Fuente' : 'Source'}</span>
                    <span className="truncate text-right uppercase">
                      {menuTrack.platform || '—'}
                    </span>
                    <span className="text-zinc-500">{es ? 'Audio' : 'Audio'}</span>
                    <span className="truncate text-right">{activeCodec}</span>
                  </div>
                  {isPlayerMenu && (
                    <button
                      type="button"
                      onClick={() => onOpenSheet('editTrack')}
                      className="mt-1 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white inline-flex items-center gap-1.5 text-[11.5px] font-medium"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{translate(lang, 'editTrack')}</span>
                    </button>
                  )}
                </div>
              )}
              <SegRow
                icon={Share2}
                label={translate(lang, 'share')}
                pos="bottom"
                onClick={() => {
                  onContextShare(menuTrack);
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Group 6: Web search, Genius search */}
            <div className="space-y-[2px]">
              <SegRow
                icon={Search}
                label={es ? 'Búsqueda web' : 'Web search'}
                href={webSearchUrl}
                pos="top"
              />
              <SegRow
                icon={MessageSquareText}
                label={es ? 'Búsqueda en Genius' : 'Genius search'}
                href={geniusSearchUrl}
                pos="bottom"
              />
            </div>

            {/* Group 7: Offline cache & download */}
            <div className="space-y-[2px]">
              <SegRow
                icon={CloudDownload}
                label={
                  es ? 'Caché y descarga sin conexión' : 'Offline cache & download'
                }
                pos="single"
                onClick={() => {
                  onContextDownload(menuTrack);
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Lyrico: Auto-sync Cover & Lyrics */}
            <div className="space-y-[2px]">
              <SegRow
                icon={LyricoIcon}
                label={es ? 'Lyrico · Sincronizar carátula y letra' : 'Lyrico · Sync cover & lyrics'}
                activeTint="#34d399"
                pos="single"
                onClick={async () => {
                  closeTrackMenu();
                  try {
                    const res = await autoMatchTrackWithLyrico(menuTrack, { forceCover: true, forceLyrics: true });
                    if (res.coverUpdated || res.lyricsUpdated) {
                      notify(
                        es
                          ? `Lyrico: Actualizado «${menuTrack.title}» (${res.coverUpdated ? 'Carátula' : ''}${res.coverUpdated && res.lyricsUpdated ? ' + ' : ''}${res.lyricsUpdated ? (res.hasSyncedLyrics ? 'Letra sincronizada' : 'Letra') : ''})`
                          : `Lyrico: Updated "${menuTrack.title}"`
                      );
                    } else {
                      notify(es ? `Lyrico: Sin cambios para «${menuTrack.title}»` : `Lyrico: No changes found`);
                    }
                  } catch {
                    notify(es ? 'Lyrico: Error de sincronización' : 'Lyrico: Sync error');
                  }
                }}
              />
            </div>

            {/* Group 8: Change local thumbnail, Remove cached images */}
            <div className="space-y-[2px]">
              <SegRow
                icon={ImageIcon}
                label={es ? 'Cambiar miniatura local' : 'Change local thumbnail'}
                pos="top"
                onClick={() => {
                  if (currentTrack?.id === menuTrack.id) {
                    onOpenSheet('editTrack');
                  } else {
                    notify(
                      es
                        ? 'Reproduce la pista para editar su miniatura'
                        : 'Play the track to edit its thumbnail'
                    );
                    closeTrackMenu();
                  }
                }}
              />
              <SegRow
                icon={ImageOff}
                label={
                  es ? 'Eliminar imágenes en caché' : 'Clear cached images'
                }
                pos="bottom"
                onClick={() => {
                  onSaveTrackEdits(menuTrack.id, { cover: '' });
                  notify(
                    es
                      ? 'Imágenes en caché eliminadas'
                      : 'Cached images cleared'
                  );
                  closeTrackMenu();
                }}
              />
            </div>

            {/* Group 9: Collapsible extra audio controls */}
            <div className="space-y-[2px]">
              <SegRow
                icon={SlidersHorizontal}
                label={es ? 'Más opciones de audio' : 'More audio options'}
                pos={popupSection === 'moreAudio' ? 'top' : 'single'}
                rightIcon={
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 transition-transform ${
                      popupSection === 'moreAudio' ? 'rotate-180' : ''
                    }`}
                  />
                }
                onClick={() =>
                  setPopupSection((prev) =>
                    prev === 'moreAudio' ? null : 'moreAudio'
                  )
                }
              />
              {popupSection === 'moreAudio' && (
                <>
                  <SegRow
                    icon={AudioLines}
                    label={es ? 'Fuente de audio' : 'Audio source'}
                    value={activeCodec}
                    pos="mid"
                    onClick={() => {
                      const opts = [
                        'Standard Opus +5',
                        'High AAC 256',
                        'Lossless FLAC',
                        'Original',
                      ];
                      const next =
                        opts[(opts.indexOf(audioSourcePref) + 1) % opts.length];
                      setAudioSourcePref(next);
                      try {
                        localStorage.setItem('melodic_audio_source_pref', next);
                      } catch {
                        // Ignore
                      }
                      notify(es ? `Fuente: ${next}` : `Source: ${next}`);
                    }}
                  />
                  <SegRow
                    icon={Globe}
                    label={es ? 'Pista de audio' : 'Audio track'}
                    value={audioTrackMode}
                    pos="mid"
                    onClick={() => {
                      const order: Array<'Original' | 'Vocal' | 'Instrumental'> = [
                        'Original',
                        'Vocal',
                        'Instrumental',
                      ];
                      const next =
                        order[(order.indexOf(audioTrackMode) + 1) % order.length];
                      setAudioTrackMode(next);
                      notify(es ? `Pista de audio: ${next}` : `Audio track: ${next}`);
                    }}
                  />
                  <div className="px-5 py-3 bg-[#1a1b1f]/95 rounded-[5px] flex items-center justify-between gap-2">
                    <span className="text-[14px] font-medium text-zinc-100">
                      {es ? 'Desfase de letras' : 'Lyrics offset'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustLyricsOffset(menuTrack.id, -0.5)}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs font-semibold text-white font-mono-tabular"
                      >
                        −0.5
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustLyricsOffset(menuTrack.id, 'reset')}
                        className="px-2 py-1 text-xs font-mono-tabular font-bold"
                        style={{ color: popupAccent }}
                      >
                        {offsetLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustLyricsOffset(menuTrack.id, 0.5)}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs font-semibold text-white font-mono-tabular"
                      >
                        +0.5
                      </button>
                    </div>
                  </div>
                  <SegRow
                    icon={BellRing}
                    label={es ? 'Poner como tono' : 'Set as Ringtone'}
                    pos="mid"
                    onClick={() => {
                      onContextDownload(menuTrack);
                      notify(
                        es
                          ? 'Audio preparado para usar como tono de llamada'
                          : 'Audio prepared to set as ringtone'
                      );
                      closeTrackMenu();
                    }}
                  />
                  <SegRow
                    icon={Moon}
                    label={translate(lang, 'timer')}
                    value={sleepLabel || undefined}
                    valueActive={!!sleepLabel}
                    pos="mid"
                    onClick={() => onOpenSheet('timer')}
                  />
                  <SegRow
                    icon={AudioLines}
                    label={es ? 'Vista Automix' : 'Automix overview'}
                    value={automixSec > 0 ? `${automixSec} s` : 'Off'}
                    pos="mid"
                    onClick={() => {
                      const steps = [0, 3, 6, 9, 12];
                      const next =
                        steps[(steps.indexOf(automixSec) + 1) % steps.length];
                      setAutomixSec(next);
                      try {
                        localStorage.setItem('melodic_automix_sec', String(next));
                      } catch {
                        // Ignore
                      }
                      notify(
                        next === 0
                          ? es
                            ? 'Automix desactivado'
                            : 'Automix off'
                          : es
                          ? `Automix: fundido de ${next} s`
                          : `Automix: ${next}s crossfade`
                      );
                    }}
                  />
                  <SegRow
                    icon={SlidersHorizontal}
                    label={translate(lang, 'equalizer')}
                    value={eqEnabled ? 'ON' : undefined}
                    valueActive={eqEnabled}
                    pos="mid"
                    onClick={() => onOpenSheet('eq')}
                  />
                  <SegRow
                    icon={Timer}
                    label={es ? 'Slowed / Nightcore' : 'Slowed / Nightcore'}
                    value={speedLabel || '1.0×'}
                    pos="mid"
                    onClick={() => {
                      const modes: Array<'normal' | 'slowed' | 'nightcore'> = [
                        'normal',
                        'slowed',
                        'nightcore',
                      ];
                      const next =
                        modes[(modes.indexOf(speedMode) + 1) % modes.length];
                      audioEngine.setPlaybackSpeedMode(next);
                      setSpeedMode(next);
                      notify(es ? `Velocidad: ${next}` : `Speed: ${next}`);
                    }}
                  />
                  <SegRow
                    icon={Bug}
                    label={es ? 'Copiar registro' : 'Copy log'}
                    pos="bottom"
                    onClick={() => void handleCopyTrackLog()}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );

    const isQueueOverlay = activeSheet === 'queue' && queueMenu !== null;
    if (!isQueueOverlay) {
      return typeof document !== 'undefined' ? createPortal(popup, document.body) : popup;
    }
    // When opened from the Próximo queue screen, keep rendering the queue backdrop underneath.
    const formatLongDuration = (secs: number) => {
      const s = Math.max(0, Math.floor(secs || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      const pad = (n: number) => String(n).padStart(2, '0');
      return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
    };
    const totalSecs = queue.reduce((acc, t) => acc + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0), 0);
    const playedSecs =
      queue.slice(0, Math.max(0, currentIndex)).reduce((acc, t) => acc + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0), 0) +
      Math.max(0, currentTime || 0);
    const queueView = (
      <div className="fixed inset-0 z-[65] flex flex-col bg-[#0d0e10] text-zinc-100 overflow-hidden">
        <div className="shrink-0 bg-[#141619] pt-safe-top px-3 pt-2 pb-2.5">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={closeTrackMenu}
              className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-100 shrink-0"
              aria-label={translate(lang, 'close')}
            >
              <ChevronDown className="w-6 h-6" />
            </button>
            <div className="min-w-0 flex-1 pt-0.5">
              <h2 className="text-[18px] font-semibold leading-tight text-white truncate">
                {es ? 'Próximo' : 'Up next'}
              </h2>
              <p className="text-[12.5px] font-mono-tabular text-zinc-300 mt-1 truncate">
                {queue.length > 0 ? `${Math.max(1, currentIndex + 1)} de ${queue.length}` : '0 de 0'}
                {totalSecs > 0 ? ` • ${formatLongDuration(totalSecs)} [${formatLongDuration(playedSecs)}]` : ''}
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto no-scrollbar divide-y divide-white/[0.03] pb-24">
          {queue.slice(0, visibleQueueCount).map((tr, i) => {
            const active = i === currentIndex;
            const prog = active && duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
            return (
              <div
                key={`bg_${tr.id}_${i}`}
                className={`flex items-center gap-2.5 px-3 py-2.5 ${active ? 'bg-[#22252a]' : ''}`}
              >
                <Equal className="w-4 h-4 text-zinc-300 shrink-0" />
                <div className="relative w-11 h-11 rounded-[6px] overflow-hidden bg-zinc-900 shrink-0">
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-[6px]" />
                  {active && (
                    <span className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <Play className="w-5 h-5 text-white" />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-medium text-white truncate">{tr.title}</p>
                  {active ? (
                    <div className="relative h-[3px] mt-2 rounded-full bg-white/20 overflow-hidden">
                      <div className="h-full rounded-full bg-white" style={{ width: `${prog}%` }} />
                    </div>
                  ) : (
                    <p className="text-[12.5px] text-zinc-400 truncate mt-0.5">{tr.artist}</p>
                  )}
                </div>
                <span className="text-[12.5px] font-mono-tabular text-zinc-300 shrink-0">
                  {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                </span>
                <span className="w-9 h-9 flex items-center justify-center text-zinc-300 shrink-0">
                  <MoreVertical className="w-4 h-4" />
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
    return typeof document !== 'undefined'
      ? createPortal(
          <>
            {queueView}
            {popup}
          </>,
          document.body
        )
      : (
          <>
            {queueView}
            {popup}
          </>
        );
  }

  if (activeSheet === 'queue' && !queueMenu) {
    const formatLongDuration = (secs: number) => {
      const s = Math.max(0, Math.floor(secs || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      const pad = (n: number) => String(n).padStart(2, '0');
      return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
    };

    const totalSecs = queue.reduce(
      (acc, t) => acc + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0),
      0
    );
    const playedSecs =
      queue
        .slice(0, Math.max(0, currentIndex))
        .reduce((acc, t) => acc + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0), 0) +
      Math.max(0, currentTime || 0);
    const q = queueSearchQuery.trim().toLowerCase();
    const catalogPool = allTracks.length ? allTracks : queue;

    const launchQueueQuickMix = (kind: 'tracks' | 'album' | 'decade') => {
      if (!catalogPool.length) {
        onShowToast?.(es ? 'No hay pistas disponibles' : 'No tracks available');
        return;
      }
      const shuffleCopy = (arr: Track[]) => {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      };
      if (kind === 'tracks') {
        onPlayQueue(shuffleCopy(catalogPool).slice(0, 60), 0);
        onShowToast?.(es ? 'Mix de canciones iniciado' : 'Songs mix started');
        return;
      }
      if (kind === 'album') {
        const byAlbum = new Map<string, Track[]>();
        for (const t of catalogPool) {
          const alb = String(t.album || '').trim();
          if (!alb) continue;
          const list = byAlbum.get(alb) || [];
          list.push(t);
          byAlbum.set(alb, list);
        }
        const albums = Array.from(byAlbum.entries()).filter(([, list]) => list.length >= 2);
        if (albums.length) {
          const [albName, list] = albums[Math.floor(Math.random() * albums.length)];
          onPlayQueue(list, 0);
          onShowToast?.(es ? `Mix de álbum: ${albName}` : `Album mix: ${albName}`);
          return;
        }
        onPlayQueue(shuffleCopy(catalogPool).slice(0, 40), 0);
        return;
      }
      const decadeMatches = catalogPool.filter((t) => /^(198|199|200|201|202)/.test(String(t.year || '')));
      onPlayQueue(shuffleCopy(decadeMatches.length >= 4 ? decadeMatches : catalogPool).slice(0, 50), 0);
      onShowToast?.(es ? 'Mix de décadas iniciado' : 'Decades mix started');
    };

    const indexedQueue = (() => {
      const list = queue
        .map((track, idx) => ({ track, idx }))
        .filter(({ track, idx }) => {
          if (q) {
            const hit =
              (track.title || '').toLowerCase().includes(q) ||
              (track.artist || '').toLowerCase().includes(q) ||
              (track.album || '').toLowerCase().includes(q);
            if (!hit) return false;
          }
          if (queueMoodFilter === 'all') return true;
          if (queueMoodFilter === 'known') {
            return likedTrackIds.has(track.id) || (playCounts[track.id] || 0) > 0 || idx <= currentIndex;
          }
          if (queueMoodFilter === 'discover') {
            return !likedTrackIds.has(track.id) && (playCounts[track.id] || 0) === 0 && idx > currentIndex;
          }
          if (queueMoodFilter === 'most_played') {
            return (playCounts[track.id] || 0) > 0 || likedTrackIds.has(track.id);
          }
          return true;
        });
      if (queueMoodFilter === 'most_played') {
        return list.slice().sort((a, b) => (playCounts[b.track.id] || 0) - (playCounts[a.track.id] || 0));
      }
      return list;
    })();

    const fullQueue = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={es ? 'Próximo' : 'Up next'}
        className="fixed inset-0 z-[65] flex flex-col bg-[#0d0e10]/86 backdrop-blur-xl text-zinc-100 overflow-hidden"
      >
        {/* Top Bar matching reference: ChevronDown + Próximo + stats + Shuffle/Repeat/Add */}
        <header className="shrink-0 bg-[#141619]/70 pt-safe-top px-2.5 sm:px-4 pt-2 pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center text-zinc-100 transition-colors shrink-0"
              aria-label={translate(lang, 'close')}
            >
              <ChevronDown className="w-6 h-6" />
            </button>

            <div className="min-w-0 flex-1 pt-0.5">
              <h2 className="text-[18px] font-semibold leading-tight text-white truncate">
                {es ? 'Próximo' : 'Up next'}
              </h2>
              <p className="text-[12.5px] font-mono-tabular text-zinc-300 mt-1 truncate">
                {queue.length > 0
                  ? `${Math.max(1, currentIndex + 1)} ${es ? 'de' : 'of'} ${queue.length}`
                  : `0 ${es ? 'de' : 'of'} 0`}
                {totalSecs > 0
                  ? ` • ${formatLongDuration(totalSecs)} [${formatLongDuration(playedSecs)}]`
                  : ''}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
              <button
                type="button"
                onClick={onToggleShuffle}
                className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-colors"
                style={{ color: isShuffle ? accentColor : '#e4e4e7' }}
                aria-label={es ? 'Aleatorio' : 'Shuffle'}
                aria-pressed={isShuffle}
              >
                <Shuffle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onToggleRepeat}
                className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-colors"
                style={{ color: repeatMode !== 'off' ? accentColor : '#e4e4e7' }}
                aria-label={es ? 'Repetir' : 'Repeat'}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onSaveQueueAsPlaylist) {
                    const fallbackName = activeStationLabel
                      ? `${es ? 'Cola' : 'Queue'} · ${activeStationLabel}`
                      : es
                      ? `Cola (${queue.length})`
                      : `Queue (${queue.length})`;
                    setQueuePlaylistName(fallbackName);
                    setQueuePlaylistOpen((v) => !v);
                  } else if (currentTrack) {
                    onContextAddToPlaylist(currentTrack);
                  }
                }}
                className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-colors"
                style={{ color: queuePlaylistOpen ? accentColor : '#f4f4f5' }}
                aria-label={es ? 'Crear lista desde la cola' : 'Create playlist from queue'}
                title={es ? 'Crear lista desde la cola' : 'Create playlist from queue'}
              >
                <ListPlus className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Secondary Action Strip: Search + Track list chip + Sparkles (Load similar / Infinity) */}
        <div className="shrink-0 bg-[#0d0e10] border-b border-white/[0.06] px-3 sm:px-4 py-2 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setQueueSearchOpen((prev) => {
                if (prev) setQueueSearchQuery('');
                return !prev;
              });
            }}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-200 shrink-0 transition-colors"
            style={queueSearchOpen ? { color: accentColor } : undefined}
            aria-label={translate(lang, 'search')}
          >
            <Search className="w-[19px] h-[19px]" />
          </button>

          {queueSearchOpen ? (
            <div className="flex-1 min-w-0 flex items-center gap-2 px-3 h-9 rounded-lg bg-[#1a1c20] border border-white/15">
              <input
                type="text"
                autoFocus
                value={queueSearchQuery}
                onChange={(e) => setQueueSearchQuery(e.target.value)}
                placeholder={es ? 'Buscar en la cola...' : 'Search queue...'}
                className="w-full bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {queueSearchQuery && (
                <button
                  type="button"
                  onClick={() => setQueueSearchQuery('')}
                  className="text-zinc-400 hover:text-white"
                  aria-label={es ? 'Limpiar búsqueda' : 'Clear search'}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onToggleInfinityQueue}
              className={`h-9 px-3.5 rounded-full border text-[13px] font-medium inline-flex items-center gap-2 transition-colors max-w-[65%] truncate ${
                infinityQueue
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
              }`}
              title={
                infinityQueue
                  ? es
                    ? 'Cola infinita activada'
                    : 'Infinity queue enabled'
                  : es
                  ? 'Activar cola infinita'
                  : 'Enable infinity queue'
              }
            >
              <ListMusic className="w-4 h-4 shrink-0 text-zinc-200" />
              <span className="truncate">{activeStationLabel || 'Track list'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={infinityLoading || !currentTrack}
            onClick={onLoadMoreSimilar}
            className="ml-auto w-9 h-9 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center text-zinc-100 disabled:opacity-45 shrink-0 transition-colors"
            style={infinityQueue ? { color: accentColor } : undefined}
            aria-label={es ? 'Cargar más música similar' : 'Load more similar'}
            title={es ? 'Cargar más música similar' : 'Load more similar'}
          >
            <StationStarsIcon className={`w-5 h-5 ${infinityLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Inline Create Playlist from Queue bar */}
        {queuePlaylistOpen && onSaveQueueAsPlaylist && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!queue.length) return;
              onSaveQueueAsPlaylist(queuePlaylistName.trim() || undefined);
              setQueuePlaylistOpen(false);
            }}
            className="shrink-0 bg-[#141519] border-b border-white/10 px-3 sm:px-4 py-2.5 flex items-center gap-2"
          >
            <input
              value={queuePlaylistName}
              onChange={(e) => setQueuePlaylistName(e.target.value)}
              placeholder={es ? 'Nombre de la lista…' : 'Playlist name…'}
              className="flex-1 h-9 px-3 rounded-lg bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setQueuePlaylistOpen(false)}
              className="h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-400 hover:bg-white/10 shrink-0"
            >
              {translate(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={!queue.length}
              className="h-9 px-3.5 rounded-lg text-xs font-semibold text-zinc-950 shrink-0 disabled:opacity-45"
              style={{ backgroundColor: accentColor }}
            >
              {es ? 'Crear' : 'Create'}
            </button>
          </form>
        )}

        {/* Top Mix Cards (semi-transparent, border-only rotating orange neon matching Home) */}
        <div className="shrink-0 px-3 sm:px-4 pt-2.5 pb-2 bg-[#0d0e10]/70 border-b border-white/[0.06] space-y-2.5">
          <div className="grid grid-cols-4 gap-2">
            {[
              {
                key: 'tracks',
                label: es ? 'Canciones' : 'Songs',
                aria: es ? 'Mix de canciones' : 'Songs mix',
                delay: '0s',
                Icon: Music2,
                onClick: () => launchQueueQuickMix('tracks'),
              },
              {
                key: 'album',
                label: es ? 'Álbumes' : 'Albums',
                aria: es ? 'Mix de álbumes' : 'Albums mix',
                delay: '-0.95s',
                Icon: Disc3,
                onClick: () => launchQueueQuickMix('album'),
              },
              {
                key: 'decade',
                label: es ? 'Décadas' : 'Decades',
                aria: es ? 'Mix de décadas' : 'Decades mix',
                delay: '-1.9s',
                Icon: CalendarClock,
                onClick: () => launchQueueQuickMix('decade'),
              },
              {
                key: 'smart',
                label: es ? 'Inteligente' : 'Smart mix',
                aria: es ? 'Crear mix inteligente' : 'Create smart mix',
                delay: '-2.85s',
                Icon: Sparkles,
                onClick: () => setQueueSmartMixOpen(true),
              },
            ].map(({ key, label, aria, delay, Icon, onClick }) => (
              <button
                key={key}
                type="button"
                onClick={onClick}
                aria-label={aria}
                title={aria}
                className="mix-neon-card min-h-[76px] sm:min-h-[84px] text-center"
                style={{ ['--mix-delay' as string]: delay }}
              >
                <span className="mix-neon-border-layer" aria-hidden="true">
                  <span className="mix-neon-ring" />
                </span>
                <span className="mix-neon-inner flex flex-col items-center justify-center gap-1.5 px-1 py-2">
                  <Icon
                    className="w-[26px] h-[26px] sm:w-[29px] sm:h-[29px] mix-neon-icon shrink-0"
                    strokeWidth={2}
                  />
                  <span className="text-[10.5px] sm:text-[11.5px] font-semibold text-zinc-100 leading-tight truncate max-w-full">
                    {label}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Queue Filter Capsules: Todo, Música conocida, Descubrir música, Más escuchada + manual Añadir */}
        {queue.length > 0 && (
          <div className="shrink-0 flex items-center gap-2 overflow-x-auto no-scrollbar px-3 sm:px-4 py-2 bg-[#111216]/70">
            {(
              [
                { id: 'all', label: es ? 'Todo' : 'All' },
                { id: 'known', label: es ? 'Música conocida' : 'Familiar' },
                { id: 'discover', label: es ? 'Descubrir música' : 'Discover' },
                { id: 'most_played', label: es ? 'Más escuchada' : 'Most played' },
              ] as const
            ).map((chip) => {
              const active = queueMoodFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setQueueMoodFilter(chip.id)}
                  className={`shrink-0 h-8 px-3.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-white/[0.06] text-zinc-200 border-white/[0.10] hover:bg-white/[0.12]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setQueueSmartMixOpen(true)}
              className="shrink-0 h-8 px-3.5 rounded-full text-xs font-semibold border border-white/15 bg-white/[0.08] hover:bg-white/[0.14] text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-zinc-200" />
              <span>{es ? 'Añadir' : 'Add'}</span>
            </button>
          </div>
        )}

        {/* Queue Rows List — pure touch swipe & scroll infinite loading */}
        <div
          className="flex-1 overflow-y-auto no-scrollbar pb-[max(5.5rem,var(--safe-bottom))] touch-pan-y"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 220) {
              if (indexedQueue.length > visibleQueueCount) {
                setVisibleQueueCount((c) => c + 150);
              } else if (
                infinityQueue &&
                !infinityLoading &&
                currentTrack &&
                Date.now() - queueAutoExtendAtRef.current > 3500
              ) {
                queueAutoExtendAtRef.current = Date.now();
                onLoadMoreSimilar();
              }
            }
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            queueSwipeStartRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const st = queueSwipeStartRef.current;
            queueSwipeStartRef.current = null;
            if (!st || e.changedTouches.length !== 1) return;
            const t = e.changedTouches[0];
            const dy = t.clientY - st.y;
            const dx = t.clientX - st.x;
            const el = e.currentTarget;
            const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 260;
            if (nearBottom && dy < -40 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
              if (indexedQueue.length > visibleQueueCount) {
                setVisibleQueueCount((c) => c + 150);
              } else if (
                !infinityLoading &&
                currentTrack &&
                Date.now() - queueAutoExtendAtRef.current > 3000
              ) {
                queueAutoExtendAtRef.current = Date.now();
                onLoadMoreSimilar();
              }
            }
          }}
        >
          {indexedQueue.length === 0 ? (
            <div className="py-16 text-center space-y-3 px-4">
              <p className="text-sm text-zinc-400">
                {q || queueMoodFilter !== 'all'
                  ? es
                    ? 'Sin resultados en la cola actual para este filtro'
                    : 'No matching tracks in current queue for this filter'
                  : translate(lang, 'queue')}
              </p>
              <button
                type="button"
                onClick={() => setQueueSmartMixOpen(true)}
                className="mix-neon-chip mix-neon-chip-active h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{es ? 'Buscar y añadir manualmente' : 'Search & add manually'}</span>
              </button>
            </div>
          ) : (
            <div>
              {indexedQueue.slice(0, visibleQueueCount).map(({ track: tr, idx: i }) => {
                const active = i === currentIndex;
                const progressPct =
                  active && duration > 0
                    ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
                    : 0;
                const isDragOver = dragOverQueueIdx === i && dragQueueIdx !== i;
                return (
                  <div
                    key={`${tr.id}_${i}`}
                    ref={active ? activeQueueRowRef : undefined}
                    draggable={!q && Boolean(onReorderQueue)}
                    onDragStart={(e) => {
                      if (q || !onReorderQueue) return;
                      setDragQueueIdx(i);
                      e.dataTransfer.effectAllowed = 'move';
                      try {
                        e.dataTransfer.setData('text/plain', String(i));
                      } catch {
                        // Ignore
                      }
                    }}
                    onDragOver={(e) => {
                      if (dragQueueIdx === null || !onReorderQueue) return;
                      e.preventDefault();
                      if (dragOverQueueIdx !== i) setDragOverQueueIdx(i);
                    }}
                    onDragLeave={() => {
                      if (dragOverQueueIdx === i) setDragOverQueueIdx(null);
                    }}
                    onDrop={(e) => {
                      if (!onReorderQueue) return;
                      e.preventDefault();
                      const from = dragQueueIdx;
                      setDragQueueIdx(null);
                      setDragOverQueueIdx(null);
                      if (from !== null && from !== i) {
                        onReorderQueue(from, i);
                      }
                    }}
                    onDragEnd={() => {
                      setDragQueueIdx(null);
                      setDragOverQueueIdx(null);
                    }}
                    className={`w-full flex items-center gap-2.5 pl-3 pr-1.5 py-2.5 transition-colors ${
                      active
                        ? 'bg-[#22252a]'
                        : dragQueueIdx === i
                        ? 'opacity-45 bg-white/[0.04]'
                        : 'hover:bg-white/[0.04]'
                    } ${isDragOver ? 'border-t-2' : 'border-t border-transparent'}`}
                    style={isDragOver ? { borderTopColor: accentColor } : undefined}
                  >
                    <span
                      className={`w-6 h-9 flex items-center justify-center shrink-0 select-none ${
                        !q && onReorderQueue ? 'cursor-grab active:cursor-grabbing text-zinc-200' : 'text-zinc-500'
                      }`}
                      aria-hidden="true"
                    >
                      <Equal className="w-[18px] h-[18px]" strokeWidth={2} />
                    </span>

                    <button
                      type="button"
                      onClick={() => onJumpToQueueIndex(i)}
                      className="min-w-0 flex-1 flex items-center gap-3 text-left"
                    >
                      <div className="relative w-11 h-11 rounded-[6px] overflow-hidden bg-zinc-900 shrink-0 shadow-sm">
                        <CoverArt
                          track={tr}
                          alt={tr.title}
                          className="w-full h-full"
                          rounded="rounded-[6px]"
                        />
                        {active && (
                          <span className="absolute inset-0 bg-black/52 flex items-center justify-center">
                            <Play className="w-5 h-5 text-white" strokeWidth={2} />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-[14.5px] font-medium text-white truncate leading-snug">
                          {tr.title}
                        </p>
                        {active ? (
                          <div className="relative h-[3px] mt-2 rounded-full bg-white/20 flex items-center">
                            <div
                              className="h-full rounded-full bg-white transition-[width] duration-200"
                              style={{ width: `${progressPct}%` }}
                            />
                            <span
                              className="ml-auto w-[4px] h-[4px] rounded-full shrink-0"
                              style={{ backgroundColor: '#5eead4' }}
                              aria-hidden="true"
                            />
                          </div>
                        ) : (
                          <p className="text-[12.5px] text-zinc-400 truncate mt-0.5 leading-tight">
                            {tr.artist}
                          </p>
                        )}
                      </div>

                      <span className="text-[12.5px] font-mono-tabular text-zinc-300 shrink-0 pl-1">
                        {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setQueueMenu({ track: tr, index: i })}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                      aria-label={`${es ? 'Opciones de' : 'Options for'} ${tr.title}`}
                      title={es ? 'Opciones de canción' : 'Track options'}
                    >
                      <MoreVertical className="w-[18px] h-[18px]" />
                    </button>
                  </div>
                );
              })}

              {(indexedQueue.length > visibleQueueCount || infinityLoading) && (
                <div className="py-4 flex items-center justify-center" aria-hidden="true">
                  <span className={`w-1.5 h-1.5 rounded-full bg-white/35 ${infinityLoading ? 'animate-ping' : 'animate-pulse'}`} />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Bottom-Right Clear Queue FAB matching reference */}
        {queue.length > 1 && onClearQueue && (
          <button
            type="button"
            onClick={onClearQueue}
            className="fixed right-4 bottom-[max(1.25rem,calc(var(--safe-bottom)+0.85rem))] z-[66] w-14 h-14 rounded-2xl bg-[#344952]/95 hover:bg-[#3f5964] active:scale-95 text-zinc-100 border border-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex items-center justify-center transition-all"
            aria-label={es ? 'Vaciar cola' : 'Clear queue'}
            title={es ? 'Vaciar cola (mantiene la actual)' : 'Clear queue (keeps current)'}
          >
            <ListX className="w-6 h-6" />
          </button>
        )}
        <SmartMixModal
          open={queueSmartMixOpen}
          es={es}
          allTracks={catalogPool}
          subscriptions={subscriptions}
          likedTrackIds={likedTrackIds}
          playCounts={playCounts}
          recentHistory={recentHistory}
          tasteGenres={tasteGenres}
          onClose={() => setQueueSmartMixOpen(false)}
          onPlayMix={(tracks, title) => {
            onPlayQueue(tracks, 0);
            onShowToast?.(es ? `${title} iniciado` : `${title} started`);
          }}
          onSavePlaylist={onCreateSmartPlaylist}
          onToast={onShowToast}
        />
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(fullQueue, document.body) : fullQueue;
  }

  return (
    <SheetShell
      open={!!activeSheet}
      title={sheetTitle}
      maxWidthClass={activeSheet === 'eq' ? 'sm:max-w-3xl' : 'sm:max-w-lg'}
      onClose={queueMenu && activeSheet === 'queue' ? closeTrackMenu : onClose}
    >
      {activeSheet === 'libPlus' && (
        <div className="space-y-1">
          <ActionButton
            icon={Plus}
            label={translate(lang, 'newPlaylist')}
            onClick={() => onOpenSheet('playlistModal')}
          />
          <ActionButton
            icon={FileUp}
            label={translate(lang, 'sheetImport')}
            sub="JSON, TXT, M3U, M3U8, CSV, ZIP"
            onClick={() => {
              onClose();
              onTriggerFileImport();
            }}
          />
          <ActionButton
            icon={UserPlus}
            label={es ? 'Importar artistas' : 'Import artists'}
            sub={es ? 'CSV, JSON o M3U/M3U8' : 'CSV, JSON, or M3U/M3U8'}
            onClick={() => {
              onClose();
              onTriggerArtistsImport();
            }}
          />
          <ActionButton
            icon={Link2}
            label={translate(lang, 'sheetImportLink')}
            sub={translate(lang, 'importLinkHint')}
            onClick={() => onOpenSheet('importLink')}
          />
          <ActionButton
            icon={FolderOpen}
            label={es ? 'Elegir MP3s / audios locales' : 'Pick MP3 / local audio files'}
            sub="MP3, FLAC, M4A, AAC, OGG, WAV + JPG/PNG + ZIP"
            onClick={() => {
              onClose();
              onTriggerAudioImport();
            }}
          />
          <ActionButton
            icon={FolderOpen}
            label={es ? 'Carpeta estilo Poweramp' : 'Poweramp-style Music Folder'}
            sub={
              es
                ? 'Escaneo recursivo de subcarpetas, tags y portadas'
                : 'Recursive folder scan with tags & album art'
            }
            onClick={() => {
              onClose();
              onTriggerAudioFolderImport();
            }}
          />
          {onTriggerRecoverLocal && (
            <ActionButton
              icon={RefreshCw}
              label={
                brokenLocalCount
                  ? es
                    ? `Recuperar audios locales (${brokenLocalCount})`
                    : `Recover local playback (${brokenLocalCount})`
                  : es
                  ? 'Recuperar / re-vincular audio local'
                  : 'Recover / re-link local audio'
              }
              sub={
                es
                  ? 'Restaura MP3s y playlists del almacenamiento interno'
                  : 'Restore local MP3s & playlist links from internal storage'
              }
              onClick={() => {
                onClose();
                onTriggerRecoverLocal();
              }}
            />
          )}
          <ActionButton
            icon={Wand2}
            label={translate(lang, 'sheetCompose')}
            onClick={() => {
              onClose();
              onComposeQuickMix();
            }}
          />
        </div>
      )}

      {activeSheet === 'playlistModal' && (
        <div className="space-y-5">
          {pendingTrackForPlaylist && playlists.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">
                {es ? 'Añadir a playlist existente' : 'Add to existing playlist'}
              </p>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={plFilterQuery}
                  onChange={(e) => setPlFilterQuery(e.target.value)}
                  placeholder={es ? 'Buscar playlist…' : 'Search playlist…'}
                  className="w-full h-10 pl-9 pr-8 rounded-xl bg-zinc-900 border border-white/10 text-xs sm:text-sm text-white placeholder:text-zinc-500"
                />
                {plFilterQuery && (
                  <button
                    type="button"
                    onClick={() => setPlFilterQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {playlists
                  .filter(
                    (pl) =>
                      !plFilterQuery.trim() ||
                      pl.name.toLowerCase().includes(plFilterQuery.trim().toLowerCase())
                  )
                  .map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        onAddTrackToExistingPlaylist(pl.id, pendingTrackForPlaylist);
                        setPlFilterQuery('');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-left"
                    >
                      <span className="text-sm font-medium text-white truncate">{pl.name}</span>
                      <span className="text-xs font-mono-tabular text-zinc-400">{pl.tracks.length}</span>
                    </button>
                  ))}
              </div>
              <div className="border-t border-white/10 pt-3" />
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetName')}</label>
              <input
                value={plName}
                onChange={(e) => setPlName(e.target.value)}
                placeholder={translate(lang, 'newPlaylist')}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetDesc')}</label>
              <input
                value={plDesc}
                onChange={(e) => setPlDesc(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!plName.trim()) return;
                onCreatePlaylist(plName.trim(), plDesc.trim());
                setPlName('');
                setPlDesc('');
                onClose();
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        </div>
      )}

      {activeSheet === 'playlistDetail' && selectedPlaylist && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              {selectedPlaylist.desc && <p className="text-xs text-zinc-400">{selectedPlaylist.desc}</p>}
              <p className="text-xs text-zinc-400 font-mono-tabular mt-0.5">
                {selectedPlaylist.tracks.length} {translate(lang, 'tracks')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedPlaylist.tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onPlayQueue(selectedPlaylist.tracks, 0);
                    onClose();
                  }}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{translate(lang, 'playAll')}</span>
                </button>
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPlaylistMenuOpen((v) => !v)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-zinc-100 flex items-center justify-center"
                  aria-label={es ? 'Más opciones de playlist' : 'More playlist options'}
                  title={es ? 'Más opciones' : 'More options'}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {playlistMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-2xl bg-[#141715]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylistMenuOpen(false);
                        setRenamePlaylistOpen(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left"
                    >
                      <Pencil className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span>{es ? 'Cambiar nombre de playlist' : 'Rename playlist'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylistMenuOpen(false);
                        onDeletePlaylist(selectedPlaylist.id);
                        onClose();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{es ? 'Eliminar playlist' : 'Delete playlist'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <RenameItemModal
            isOpen={renamePlaylistOpen}
            es={es}
            title={es ? 'Cambiar nombre de playlist' : 'Rename playlist'}
            description={
              es
                ? 'Actualiza el nombre conservando todas sus canciones.'
                : 'Updates the name while keeping all its songs.'
            }
            initialValue={selectedPlaylist.name}
            placeholder={selectedPlaylist.name}
            accentColor={accentColor}
            onSave={(next) => {
              const trimmed = next.trim();
              if (trimmed && trimmed !== selectedPlaylist.name) {
                onRenamePlaylist(selectedPlaylist.id, trimmed);
              }
              setRenamePlaylistOpen(false);
            }}
            onClose={() => setRenamePlaylistOpen(false)}
          />

          {selectedPlaylist.tracks.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'emptyPlaylist')}</p>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/60 border border-white/5 overflow-hidden">
                {selectedPlaylist.tracks.slice(0, visiblePlaylistCount).map((tr, idx) => (
                  <div
                    key={`${tr.id}_${idx}`}
                    {...createTapAndLongPressHandlers(
                      () => {
                        onPlayQueue(selectedPlaylist.tracks, idx);
                        onClose();
                      },
                      () => {
                        onContextTaste(tr);
                        onClose();
                      }
                    )}
                    className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-white/[0.04] select-none"
                  >
                    <CoverArt track={tr} alt={tr.title} className="w-10 h-10" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{tr.title}</p>
                      <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onContextTaste(tr);
                        onClose();
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-400 hover:text-white flex items-center justify-center"
                      aria-label={translate(lang, 'startRadio')}
                      title={translate(lang, 'startRadio')}
                    >
                      <StationStarsIcon className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTrackFromPlaylist(selectedPlaylist.id, tr.id);
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-500 hover:text-rose-400 flex items-center justify-center"
                      aria-label={translate(lang, 'remove')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              {selectedPlaylist.tracks.length > visiblePlaylistCount && (
                <button
                  type="button"
                  onClick={() => setVisiblePlaylistCount((c) => c + 150)}
                  className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es
                    ? `Mostrar más (${selectedPlaylist.tracks.length - visiblePlaylistCount} restantes)`
                    : `Show more (${selectedPlaylist.tracks.length - visiblePlaylistCount} remaining)`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeSheet === 'importLink' && (
        <div className="space-y-4">
          <p className="text-xs text-zinc-400">{translate(lang, 'importLinkHint')}</p>
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://youtube.com/playlist?list=... / https://soundcloud.com/..."
            className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder={`${translate(lang, 'title')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
            <input
              value={linkArtist}
              onChange={(e) => setLinkArtist(e.target.value)}
              placeholder={`${translate(lang, 'artist')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
          </div>
          {importLinkError && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200">
              {importLinkError}
            </div>
          )}
          <button
            type="button"
            disabled={importingLink}
            onClick={async () => {
              setImportingLink(true);
              try {
                await onImportLink(linkUrl, linkTitle, linkArtist);
              } finally {
                setImportingLink(false);
              }
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-60"
            style={{ backgroundColor: accentColor }}
          >
            {importingLink ? translate(lang, 'searching') : translate(lang, 'importLinkGo')}
          </button>
        </div>
      )}

      {activeSheet === 'queue' && !queueMenu && (
        <div className="space-y-3">
          {/* Infinity Queue + Save as Playlist Controls */}
          <div className="space-y-2 pb-2 border-b border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onToggleInfinityQueue}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                  infinityQueue
                    ? 'bg-white text-black'
                    : 'bg-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                <InfinityIcon className="w-4 h-4" />
                <span>
                  {infinityQueue && infinityLoading
                    ? es
                      ? 'Cargando cola…'
                      : 'Loading queue…'
                    : es
                    ? 'Cola infinita'
                    : 'Infinity queue'}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                {onSaveQueueAsPlaylist && queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const fallbackName = activeStationLabel
                        ? `${es ? 'Cola' : 'Queue'} · ${activeStationLabel}`
                        : es
                        ? `Cola (${queue.length})`
                        : `Queue (${queue.length})`;
                      setQueuePlaylistName(fallbackName);
                      setQueuePlaylistOpen((v) => !v);
                    }}
                    className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      queuePlaylistOpen
                        ? 'bg-white text-black'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100'
                    }`}
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span>{es ? 'Crear lista' : 'Save list'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={infinityLoading || !currentTrack}
                  onClick={onLoadMoreSimilar}
                  className="h-9 w-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center disabled:opacity-45"
                  title={es ? 'Cargar más similares ahora' : 'Load more similar now'}
                >
                  <Plus className={`w-3.5 h-3.5 ${infinityLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {queuePlaylistOpen && onSaveQueueAsPlaylist && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!queue.length) return;
                  onSaveQueueAsPlaylist(queuePlaylistName.trim() || undefined);
                  setQueuePlaylistOpen(false);
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={queuePlaylistName}
                  onChange={(e) => setQueuePlaylistName(e.target.value)}
                  placeholder={es ? 'Nombre de la lista…' : 'Playlist name…'}
                  className="flex-1 h-9 px-3 rounded-lg bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  autoFocus
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg text-xs font-semibold text-zinc-950 shrink-0"
                  style={{ backgroundColor: accentColor }}
                >
                  {es ? 'Crear' : 'Create'}
                </button>
              </form>
            )}
          </div>

          {queue.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'queue')}</p>
          ) : (
            <div className="space-y-1">
              {queue.slice(0, visibleQueueCount).map((tr, i) => {
                const active = i === currentIndex;
                return (
                  <div
                    key={`${tr.id}_${i}`}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                      active ? 'bg-white/10' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToQueueIndex(i);
                        onClose();
                      }}
                      className="min-w-0 flex-1 flex items-center gap-3 text-left"
                    >
                      <span className="w-5 text-xs font-mono-tabular text-zinc-500 text-center shrink-0">
                        {i + 1}
                      </span>
                      <CoverArt track={tr} alt={tr.title} className="w-10 h-10 shrink-0" rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold truncate"
                          style={active ? { color: accentColor } : undefined}
                        >
                          {tr.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                      </div>
                      <span className="text-xs font-mono-tabular text-zinc-500 shrink-0">
                        {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setQueueMenu({ track: tr, index: i })}
                      className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                      aria-label={`${es ? 'Opciones de' : 'Options for'} ${tr.title}`}
                      title={es ? 'Opciones de canción' : 'Track options'}
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>
                  </div>
                );
              })}
              {(queue.length > visibleQueueCount || infinityLoading) && (
                <div
                  className="py-3 flex items-center justify-center touch-pan-y"
                  onTouchStart={(e) => {
                    if (e.touches.length !== 1) return;
                    queueSwipeStartRef.current = {
                      x: e.touches[0].clientX,
                      y: e.touches[0].clientY,
                      time: Date.now(),
                    };
                  }}
                  onTouchEnd={(e) => {
                    const st = queueSwipeStartRef.current;
                    queueSwipeStartRef.current = null;
                    if (!st || e.changedTouches.length !== 1) return;
                    const dy = e.changedTouches[0].clientY - st.y;
                    if (dy < -36 && Date.now() - st.time < 900) {
                      if (queue.length > visibleQueueCount) {
                        setVisibleQueueCount((c) => c + 150);
                      } else if (
                        !infinityLoading &&
                        currentTrack &&
                        Date.now() - queueAutoExtendAtRef.current > 3000
                      ) {
                        queueAutoExtendAtRef.current = Date.now();
                        onLoadMoreSimilar();
                      }
                    }
                  }}
                  aria-hidden="true"
                >
                  <span className={`w-1.5 h-1.5 rounded-full bg-white/35 ${infinityLoading ? 'animate-ping' : 'animate-pulse'}`} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeSheet === 'timer' && (
        <div className="space-y-3">
          {sleepLabel && (
            <div className="px-4 py-3 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-between">
              <span className="text-xs text-zinc-400">{translate(lang, 'timer')}</span>
              <span className="text-sm font-mono-tabular font-semibold" style={{ color: accentColor }}>
                {sleepLabel}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            {[15, 30, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onSelectTimer(m);
                  onClose();
                }}
                className="h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white font-mono-tabular"
              >
                {m} {translate(lang, 'minutes')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('end');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white"
          >
            {translate(lang, 'endOfTrack')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('off');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-sm font-semibold text-rose-300"
          >
            {translate(lang, 'off')}
          </button>
        </div>
      )}

      {activeSheet === 'eq' && (
        <Equalizer32Panel
          es={es}
          accentColor={accentColor}
          eqEnabled={eqEnabled}
          eqPreset={eqPreset}
          eqGains={eqGains}
          eqPreamp={eqPreamp}
          onToggleEqEnabled={onToggleEqEnabled}
          onSelectEqPreset={onSelectEqPreset}
          onChangeEqBand={onChangeEqBand}
          onChangeEqAllBands={onChangeEqAllBands}
          onChangeEqPreamp={onChangeEqPreamp}
          onSwitchToWebAudioDriver={onSwitchToWebAudioDriver}
          onShowToast={onShowToast}
        />
      )}

      {activeSheet === 'platform' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {(
            [
              ['youtube', 'YouTube Music', es ? 'Catálogo y búsqueda en vivo' : 'Live catalog & search'],
              ['soundcloud', 'SoundCloud', es ? 'Búsqueda, mezclas y respaldo' : 'Search, mixes & backup'],
              ['deezer', 'Deezer', es ? 'Catálogo global' : 'Global catalog'],
              ['yandex', 'Yandex', es ? 'Cintas nocturnas' : 'Night tapes'],
              ['vk', 'VK', es ? 'Sesiones analógicas' : 'Analog sessions'],
              ['radio', 'Radio FM', es ? 'Streams en vivo 24/7' : '24/7 Live streams'],
              ['all', translate(lang, 'all'), es ? 'Combinar todas las fuentes' : 'Combine all sources'],
            ] as const
          ).map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectPlatform(id);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="text-xs text-zinc-400">{sub}</p>
              </div>
              {platform === id && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'language' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {[
            ['system', `🌐 ${translate(lang, 'systemDefault')}`],
            ['es', '🇪🇸 Español'],
            ['en', '🇺🇸 English'],
          ].map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                onSelectLanguage(code as Language);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-4 text-left hover:bg-white/[0.04]"
            >
              <span className="text-sm font-semibold text-white">{label}</span>
              {lang === code && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'services' && (() => {
        const ytmConnected = Boolean(
          ytmSession?.connected || googleSignedIn || googleAccount?.email || loadYtmCookie()
        );
        const ytmSub = ytmSession?.connected
          ? ytmSession.accountEmail ||
            ytmSession.accountName ||
            (ytmSession.authMode === 'innertune'
              ? es
                ? 'Conectado · InnerTune'
                : 'Connected · InnerTune'
              : ytmSession.authMode === 'oauth'
              ? es
                ? 'Conectado · Google'
                : 'Connected · Google'
              : es
              ? 'Conectado · Cookie'
              : 'Connected · Cookie')
          : googleAccount?.email
          ? `${es ? 'Conectado' : 'Connected'} · ${googleAccount.email}`
          : loadYtmCookie()
          ? es
            ? 'Cookie guardada · Configurar'
            : 'Saved cookie · Configure'
          : es
          ? 'Desconectado · Toca para iniciar sesión'
          : 'Disconnected · Tap to sign in';

        return (
          <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => onOpenSheet('ytmusicLogin')}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">YouTube Music</p>
                <p className="text-xs text-zinc-400">{ytmSub}</p>
              </div>
              <span
                className="text-sm font-bold"
                style={ytmConnected ? { color: accentColor } : undefined}
              >
                {ytmConnected ? '✓' : '+'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSheet('googleLogin')}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">Google</p>
                <p className="text-xs text-zinc-400">{googleAccount?.email || translate(lang, 'disconnected')}</p>
              </div>
              <span
                className="text-sm font-bold"
                style={googleAccount ? { color: accentColor } : undefined}
              >
                {googleAccount ? '✓' : '+'}
              </span>
            </button>

            {['SoundCloud', 'VK Music', 'Yandex Music'].map((srv) => {
              const key = srv.toLowerCase();
              const conn = connectedServices.includes(key);
              const sub =
                key === 'soundcloud'
                  ? conn
                    ? es
                      ? 'Habilitado · Respaldo y audio'
                      : 'Enabled · Backup & audio'
                    : translate(lang, 'disconnected')
                  : conn
                  ? translate(lang, 'connected')
                  : translate(lang, 'disconnected');
              return (
                <button
                  key={srv}
                  type="button"
                  onClick={() => onToggleService(key)}
                  className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{srv}</p>
                    <p className="text-xs text-zinc-400">{sub}</p>
                  </div>
                  <span className="text-sm font-bold" style={conn ? { color: accentColor } : undefined}>
                    {conn ? '✓' : '+'}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })()}

      {activeSheet === 'ytmusicLogin' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => onOpenSheet('services')}
            className="text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1"
          >
            <span>←</span>
            <span>{translate(lang, 'yourServices')}</span>
          </button>
          <YouTubeMusicSettingsPanel
            es={es}
            accentColor={accentColor}
            googleAccount={googleAccount}
            googleSignedIn={googleSignedIn}
            onGoogleSignedIn={onGoogleAccountUpdated}
            onGoogleSignOut={onSignOutGoogle}
            onGoogleTracksSynced={onImportYtmTracks}
            onSessionChange={onYtmSessionChange}
            onEnsureAddonInstalled={onEnsureYtmAddon}
            onToast={(msg) => onShowToast?.(msg)}
          />
        </div>
      )}

      {activeSheet === 'googleLogin' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3.5">
            {googleAccount && (
              <div className="flex items-center gap-3">
                {googleAccount.photoUrl ? (
                  <img
                    src={googleAccount.photoUrl}
                    alt={googleAccount.name || 'Google'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-white" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {googleAccount.name || googleAccount.email || 'Google'}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {googleAccount.email || translate(lang, 'connected')}
                  </p>
                </div>
              </div>
            )}

            {!googleSignedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Inicia sesión con Google para guardar y sincronizar tu biblioteca en Firebase. Los permisos de YouTube Music, Gmail o Drive solo se piden cuando pulses sincronizar.'
                    : 'Sign in with Google to save and sync your library in Firebase. YouTube Music, Gmail, and Drive permissions are only requested when you tap sync.'}
                </p>
                <button
                  type="button"
                  disabled={signingInYt}
                  onClick={async () => {
                    setSigningInYt(true);
                    setGmailModalErr(null);
                    try {
                      await onGoogleSignIn();
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                  className="w-full h-11 px-4 rounded-full bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-3 shadow transition-transform active:scale-[0.99] disabled:opacity-60"
                >
                  <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>
                    {signingInYt
                      ? es
                        ? 'Conectando...'
                        : 'Signing in...'
                      : es
                      ? 'Iniciar sesión con Google'
                      : 'Sign in with Google'}
                  </span>
                </button>
                <SavedGoogleAccountsList
                  es={es}
                  activeEmail={null}
                  busy={signingInYt}
                  accentColor={accentColor}
                  showAddWhenEmpty={false}
                  onSelectAccount={async (email) => {
                    setSigningInYt(true);
                    setGmailModalErr(null);
                    setGmailModalSummary(null);
                    setYtModalSummary(null);
                    try {
                      const authRes = await signInWithGoogle({ loginHint: email });
                      if (authRes?.user) {
                        onGoogleAccountUpdated?.({
                          email: authRes.user.email || email,
                          name: authRes.user.displayName || undefined,
                          photoUrl: authRes.user.photoURL || undefined,
                          provider: 'google',
                          connectedAt: Date.now(),
                        });
                      }
                    } catch (err) {
                      setGmailModalErr(
                        err instanceof Error
                          ? err.message
                          : es
                          ? 'No se pudo cambiar de cuenta.'
                          : 'Could not switch account.'
                      );
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                  onAddAccount={() => void onGoogleSignIn()}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={ytModalSyncing}
                    onClick={async () => {
                      setGmailModalErr(null);
                      setYtModalSyncing(true);
                      try {
                        let tok = getGoogleYouTubeToken();
                        if (!tok) {
                          const authRes = await authorizeGoogleYouTube();
                          if (authRes?.user) {
                            onGoogleAccountUpdated?.({
                              email: authRes.user.email || googleAccount?.email,
                              name: authRes.user.displayName || googleAccount?.name,
                              photoUrl: authRes.user.photoURL || googleAccount?.photoUrl,
                              provider: 'google',
                              connectedAt: Date.now(),
                            });
                          }
                          tok = authRes?.accessToken || getGoogleYouTubeToken();
                        }
                        if (!tok) {
                          throw new Error(
                            es
                              ? 'Vuelve a iniciar sesión para autorizar YouTube Music.'
                              : 'Please sign in again to authorize YouTube Music.'
                          );
                        }
                        try {
                          const ytmRes = await connectYtmGoogleSession({
                            accessToken: tok,
                            accountName: googleAccount?.name,
                            accountEmail: googleAccount?.email,
                            avatarUrl: googleAccount?.photoUrl,
                          });
                          if (ytmRes.ok && ytmRes.status) {
                            onYtmSessionChange?.(ytmRes.status);
                            onEnsureYtmAddon?.(ytmRes.status, googleAccount?.email);
                            window.dispatchEvent(
                              new CustomEvent('melodic-ytm-status-changed', { detail: ytmRes.status })
                            );
                          }
                        } catch {
                          // Fallback to direct google-sync call
                        }
                        const snapshot = await syncYtmWithGoogleToken(tok);
                        setYtModalSummary({
                          playlists: snapshot.playlists.length,
                          artists: snapshot.artists.length,
                          songs: snapshot.songs.length,
                        });
                        if (snapshot.songs.length) {
                          onImportYtmTracks?.(snapshot.songs, 'YouTube Music · Google');
                        }
                        window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snapshot }));
                        onShowToast?.(
                          es
                            ? `YouTube Music sincronizado (${snapshot.playlists.length} playlists · ${snapshot.artists.length} artistas · ${snapshot.songs.length} canciones)`
                            : `YouTube Music synced (${snapshot.playlists.length} playlists · ${snapshot.artists.length} artists · ${snapshot.songs.length} songs)`
                        );
                      } catch (err) {
                        setGmailModalErr(
                          err instanceof Error
                            ? err.message
                            : es
                            ? 'No se pudo sincronizar YouTube Music.'
                            : 'Could not sync YouTube Music.'
                        );
                      } finally {
                        setYtModalSyncing(false);
                      }
                    }}
                    className="flex-1 px-4 h-10 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                    style={{ backgroundColor: accentColor }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${ytModalSyncing ? 'animate-spin' : ''}`} />
                    <span>{es ? 'Sincronizar YouTube Music' : 'Sync YouTube Music'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={gmailModalSyncing}
                    onClick={async () => {
                      setGmailModalErr(null);
                      setGmailModalSyncing(true);
                      try {
                        let tok = getGoogleGmailToken();
                        if (!tok) {
                          const authRes = await authorizeGoogleGmail();
                          if (authRes?.user) {
                            onGoogleAccountUpdated?.({
                              email: authRes.user.email || googleAccount?.email,
                              name: authRes.user.displayName || googleAccount?.name,
                              photoUrl: authRes.user.photoURL || googleAccount?.photoUrl,
                              provider: 'google',
                              connectedAt: Date.now(),
                            });
                          }
                          tok = authRes?.accessToken || getGoogleGmailToken();
                        }
                        if (!tok) {
                          throw new Error(
                            es
                              ? 'Vuelve a iniciar sesión para autorizar Gmail.'
                              : 'Please sign in again to authorize Gmail.'
                          );
                        }
                        const summary = await fetchGmailSyncSummary(tok);
                        setGmailModalSummary(summary);
                        onShowToast?.(
                          es
                            ? `Gmail sincronizado (${summary.messagesTotal.toLocaleString()} mensajes)`
                            : `Gmail synced (${summary.messagesTotal.toLocaleString()} messages)`
                        );
                      } catch (err) {
                        setGmailModalErr(
                          err instanceof Error
                            ? err.message
                            : es
                            ? 'No se pudo sincronizar Gmail.'
                            : 'Could not sync Gmail.'
                        );
                      } finally {
                        setGmailModalSyncing(false);
                      }
                    }}
                    className="flex-1 px-4 h-10 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gmailModalSyncing ? 'animate-spin' : ''}`} />
                    <span>{es ? 'Sincronizar Gmail' : 'Sync Gmail'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGmailModalSummary(null);
                      setYtModalSummary(null);
                      setGmailModalErr(null);
                      onSignOutGoogle();
                    }}
                    className="px-4 h-10 rounded-xl bg-zinc-800 text-xs font-semibold text-rose-300"
                  >
                    {es ? 'Cerrar sesión' : 'Sign out'}
                  </button>
                </div>

                {ytModalSummary && (
                  <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                      <Music2 className="w-3.5 h-3.5" />
                      <span>YouTube Music</span>
                    </span>
                    <span className="text-zinc-400 font-mono-tabular">
                      {ytModalSummary.playlists} pl · {ytModalSummary.artists} art · {ytModalSummary.songs}{' '}
                      {es ? 'canciones' : 'songs'}
                    </span>
                  </div>
                )}

                {gmailModalSummary && (
                  <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                        <Mail className="w-3.5 h-3.5" />
                        <span>{gmailModalSummary.emailAddress || googleAccount?.email}</span>
                      </span>
                      <span className="text-zinc-400 font-mono-tabular">
                        {gmailModalSummary.messagesTotal.toLocaleString()} {es ? 'mensajes' : 'messages'}
                      </span>
                    </div>
                  </div>
                )}

                {onSyncFirebaseCloud && (
                  <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {es ? 'Sincronización Firebase' : 'Firebase Sync'}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          cloudSyncStatus === 'error'
                            ? 'text-rose-300'
                            : cloudSyncStatus === 'synced'
                            ? 'text-emerald-400'
                            : 'text-zinc-400'
                        }`}
                      >
                        {cloudSyncStatus === 'syncing'
                          ? es
                            ? 'Sincronizando biblioteca…'
                            : 'Syncing library…'
                          : cloudSyncStatus === 'synced'
                          ? es
                            ? 'Perfil, playlists y ajustes en la nube'
                            : 'Profile, playlists & settings synced'
                          : cloudSyncStatus === 'error'
                          ? cloudSyncError || (es ? 'Error al sincronizar' : 'Sync error')
                          : es
                          ? 'Guarda tu biblioteca en Firestore'
                          : 'Save your library to Firestore'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={cloudSyncStatus === 'syncing'}
                      onClick={() => void onSyncFirebaseCloud()}
                      className="shrink-0 px-3 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                      />
                      <span>{es ? 'Sincronizar' : 'Sync'}</span>
                    </button>
                  </div>
                )}

                <SavedGoogleAccountsList
                  es={es}
                  activeEmail={googleAccount?.email}
                  busy={signingInYt || ytModalSyncing || gmailModalSyncing}
                  accentColor={accentColor}
                  onSelectAccount={async (email) => {
                    setSigningInYt(true);
                    setGmailModalErr(null);
                    setGmailModalSummary(null);
                    setYtModalSummary(null);
                    try {
                      const authRes = await signInWithGoogle({ loginHint: email });
                      if (authRes?.user) {
                        onGoogleAccountUpdated?.({
                          email: authRes.user.email || email,
                          name: authRes.user.displayName || undefined,
                          photoUrl: authRes.user.photoURL || undefined,
                          provider: 'google',
                          connectedAt: Date.now(),
                        });
                        onShowToast?.(
                          es
                            ? `Cuenta activa: ${authRes.user.email || email}`
                            : `Active account: ${authRes.user.email || email}`
                        );
                      }
                    } catch (err) {
                      setGmailModalErr(
                        err instanceof Error
                          ? err.message
                          : es
                          ? 'No se pudo cambiar de cuenta.'
                          : 'Could not switch account.'
                      );
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                  onAddAccount={async () => {
                    setSigningInYt(true);
                    setGmailModalErr(null);
                    setGmailModalSummary(null);
                    setYtModalSummary(null);
                    try {
                      const authRes = await signInWithGoogle();
                      if (authRes?.user) {
                        onGoogleAccountUpdated?.({
                          email: authRes.user.email || undefined,
                          name: authRes.user.displayName || undefined,
                          photoUrl: authRes.user.photoURL || undefined,
                          provider: 'google',
                          connectedAt: Date.now(),
                        });
                        onShowToast?.(
                          es
                            ? `Cuenta añadida: ${authRes.user.email || authRes.user.displayName || 'OK'}`
                            : `Account added: ${authRes.user.email || authRes.user.displayName || 'OK'}`
                        );
                      }
                    } catch (err) {
                      setGmailModalErr(
                        err instanceof Error
                          ? err.message
                          : es
                          ? 'No se pudo añadir la cuenta.'
                          : 'Could not add account.'
                      );
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                />

                {gmailModalErr && (
                  <p className="text-xs text-rose-300">{gmailModalErr}</p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenSheet('ytmusicLogin')}
              className="w-full h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>
                {es
                  ? 'Abrir opciones de YouTube Music (Google / InnerTune / Cookie)'
                  : 'Open YouTube Music options (Google / InnerTune / Cookie)'}
              </span>
            </button>

            {googleAuthError && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200">
                <p>{googleAuthError}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {(activeSheet === 'trackContext' || (activeSheet === 'queue' && queueMenu)) && menuTrack && (
        <div className="space-y-2">
          <div className="flex items-start gap-3 pb-3 mb-2 border-b border-white/10">
            <CoverArt track={menuTrack} alt={menuTrack.title} className="w-14 h-14 shrink-0" rounded="rounded-xl" zoom />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">{menuTrack.title}</p>
              <p className="text-xs text-zinc-400 truncate mt-0.5">
                {menuTrack.artist}
                {menuTrack.album ? ` · ${menuTrack.album}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-1 mt-2">
                <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-[10px] font-bold text-sky-300 font-mono-tabular">
                  {menuTrack.codec || getShortTrackCodec(menuTrack)}
                </span>
                {menuTrack.duration > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                    {formatTime(menuTrack.duration)}
                  </span>
                )}
                {formatByteSize(menuTrack.fileSize) && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                    {formatByteSize(menuTrack.fileSize)}
                  </span>
                )}
                {menuTrack.year && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                    {menuTrack.year}
                  </span>
                )}
                {menuTrack.genre && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200">
                    {menuTrack.genre}
                  </span>
                )}
                {menuTrack.folder && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-medium text-zinc-300 max-w-full truncate">
                    {menuTrack.folder}
                  </span>
                )}
              </div>
            </div>
          </div>
          {queueMenu && activeSheet === 'queue' && (
            <ActionButton
              icon={X}
              label={es ? 'Quitar de la cola' : 'Remove from queue'}
              onClick={() => {
                if (queue[queueMenu.index] === queueMenu.track) {
                  onRemoveFromQueueIndex(queueMenu.index);
                }
                closeTrackMenu();
              }}
            />
          )}
          <ActionButton
            icon={ListPlus}
            label={translate(lang, 'playNext')}
            onClick={() => {
              onContextPlayNext(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={ListEnd}
            label={translate(lang, 'toQueue')}
            onClick={() => {
              onContextToQueue(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={LikeStarsIcon}
            label={likedTrackIds.has(menuTrack.id) ? translate(lang, 'favorites') + ' ✓' : translate(lang, 'favorites')}
            onClick={() => {
              onContextLike(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={StationStarsIcon}
            label={translate(lang, 'startRadio')}
            sub={es ? 'Crear emisora con canciones similares' : 'Build station from similar songs'}
            onClick={() => {
              onContextTaste(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(menuTrack)}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={User}
            label={`${translate(lang, 'goArtist')} · ${menuTrack.artist}`}
            onClick={() => {
              onContextGoArtist(menuTrack);
              onClose();
            }}
          />
          {onContextGoAlbum && menuTrack.album && (
            <ActionButton
              icon={Disc3}
              label={`${es ? 'Ver álbum' : 'View album'} · ${menuTrack.album}`}
              onClick={() => {
                onContextGoAlbum(menuTrack);
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={LyricoIcon}
            label={es ? 'Lyrico · Sincronizar carátula y letra' : 'Lyrico · Sync cover & lyrics'}
            onClick={async () => {
              closeTrackMenu();
              try {
                const res = await autoMatchTrackWithLyrico(menuTrack, { forceCover: true, forceLyrics: true });
                if (res.coverUpdated || res.lyricsUpdated) {
                  notify(
                    es
                      ? `Lyrico: Actualizado «${menuTrack.title}» (${res.coverUpdated ? 'Carátula' : ''}${res.coverUpdated && res.lyricsUpdated ? ' + ' : ''}${res.lyricsUpdated ? (res.hasSyncedLyrics ? 'Letra sincronizada' : 'Letra') : ''})`
                      : `Lyrico: Updated "${menuTrack.title}"`
                  );
                } else {
                  notify(es ? `Lyrico: Sin cambios para «${menuTrack.title}»` : `Lyrico: No changes found`);
                }
              } catch {
                notify(es ? 'Lyrico: Error de sincronización' : 'Lyrico: Sync error');
              }
            }}
          />
          <TrackStoreLinks
            track={menuTrack}
            es={es}
            className="pt-2 pb-1 mt-1 border-t border-white/10"
          />
          <ActionButton
            icon={Ban}
            label={translate(lang, 'notInterested')}
            danger
            onClick={() => {
              onContextNotInterested(menuTrack);
              closeTrackMenu();
            }}
          />
        </div>
      )}

      {activeSheet === 'playerMenu' && currentTrack && (
        <div className="space-y-1">
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Pencil}
            label={translate(lang, 'editTrack')}
            onClick={() => onOpenSheet('editTrack')}
          />
          <ActionButton
            icon={LyricoIcon}
            label={es ? 'Lyrico · Sincronizar carátula y letra' : 'Lyrico · Sync cover & lyrics'}
            onClick={async () => {
              onClose();
              try {
                const res = await autoMatchTrackWithLyrico(currentTrack, { forceCover: true, forceLyrics: true });
                if (res.coverUpdated || res.lyricsUpdated) {
                  notify(
                    es
                      ? `Lyrico: Actualizado «${currentTrack.title}» (${res.coverUpdated ? 'Carátula' : ''}${res.coverUpdated && res.lyricsUpdated ? ' + ' : ''}${res.lyricsUpdated ? (res.hasSyncedLyrics ? 'Letra sincronizada' : 'Letra') : ''})`
                      : `Lyrico: Updated "${currentTrack.title}"`
                  );
                } else {
                  notify(es ? `Lyrico: Sin cambios para «${currentTrack.title}»` : `Lyrico: No changes found`);
                }
              } catch {
                notify(es ? 'Lyrico: Error de sincronización' : 'Lyrico: Sync error');
              }
            }}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(currentTrack)}
          />
          <ActionButton
            icon={User}
            label={translate(lang, 'goArtist')}
            onClick={() => {
              onContextGoArtist(currentTrack);
              onClose();
            }}
          />
          {onContextGoAlbum && currentTrack.album && (
            <ActionButton
              icon={Disc3}
              label={`${es ? 'Ver álbum' : 'View album'} · ${currentTrack.album}`}
              onClick={() => {
                onContextGoAlbum(currentTrack);
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={Clock}
            label={translate(lang, 'sleep')}
            onClick={() => onOpenSheet('timer')}
          />
          {(onOpenSliderStyle || onToggleMiniPlayerShape || onOpenMiniPlayerBg) && (
            <div className="pt-2 pb-1 mt-1 border-t border-white/10 space-y-1">
              {onOpenSliderStyle && (
                <ActionButton
                  icon={AudioLines}
                  label={`${es ? 'Estilo de barra' : 'Slider style'} · ${getPlayerSliderStyleLabel(playerSliderStyle)}`}
                  onClick={() => {
                    onClose();
                    onOpenSliderStyle();
                  }}
                />
              )}
              {onToggleMiniPlayerShape && (
                <ActionButton
                  icon={SlidersHorizontal}
                  label={`${es ? 'Mini reproductor' : 'Mini player'} · ${
                    miniPlayerShape === 'capsule'
                      ? es
                        ? 'Cápsula'
                        : 'Capsule'
                      : 'Rectangular'
                  }`}
                  onClick={() => {
                    onToggleMiniPlayerShape();
                  }}
                />
              )}
              {onOpenMiniPlayerBg && (
                <ActionButton
                  icon={Sparkles}
                  label={`${es ? 'Fondo mini' : 'Mini bg'} · ${getMiniPlayerBgLabel(miniPlayerBgStyle)}`}
                  onClick={() => {
                    onClose();
                    onOpenMiniPlayerBg();
                  }}
                />
              )}
            </div>
          )}
          <TrackStoreLinks
            track={currentTrack}
            es={es}
            className="pt-2 pb-1 mt-1 border-t border-white/10"
          />
          <ActionButton
            icon={Ban}
            label={translate(lang, 'notInterested')}
            danger
            onClick={() => {
              onContextNotInterested(currentTrack);
              onClose();
            }}
          />
        </div>
      )}

      {activeSheet === 'editTrack' && currentTrack && (
        <div className="space-y-3">
          {[
            [translate(lang, 'title'), editTitle, setEditTitle],
            [translate(lang, 'artist'), editArtist, setEditArtist],
            [translate(lang, 'album'), editAlbum, setEditAlbum],
            [translate(lang, 'year'), editYear, setEditYear],
            [translate(lang, 'genre'), editGenre, setEditGenre],
            [translate(lang, 'coverUrl'), editCover, setEditCover],
          ].map(([lbl, val, setter]) => (
            <div key={String(lbl)}>
              <label className="block text-xs text-zinc-400 mb-1">{String(lbl)}</label>
              <input
                value={String(val)}
                onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
          ))}

          <label className="flex items-center justify-center gap-2 w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            <span>{es ? 'Elegir imagen del dispositivo' : 'Pick cover image from device'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const dataUrl = await fileToCoverDataUrl(file);
                  setEditCover(dataUrl);
                } catch {
                  // Ignore invalid image
                }
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              onSaveTrackEdits(currentTrack.id, {
                title: editTitle.trim() || currentTrack.title,
                artist: editArtist.trim() || currentTrack.artist,
                album: editAlbum.trim(),
                year: editYear.trim(),
                genre: editGenre.trim(),
                cover: editCover.trim() || currentTrack.cover,
              });
              onClose();
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 mt-2"
            style={{ backgroundColor: accentColor }}
          >
            {translate(lang, 'save')}
          </button>
        </div>
      )}
    </SheetShell>
  );
};
