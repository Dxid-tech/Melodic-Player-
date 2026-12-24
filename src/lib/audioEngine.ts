import type { EqPresetId } from '../types';
import { extractYouTubeId } from './importers';
import { isPersistentLocalUri, resolveLocalAudioBlobUrl } from './storage';
import {
  ensureLocalProxyOrigin,
  getCachedLocalProxyOrigin,
  isAndroidApkRuntime,
  onNativeAppBackground,
  onNativeAppResume,
  onNativeMediaAction,
  requestNativeNotificationPermission,
  resolveBackendUrl,
  sendNativeKeepAlive,
  startNativeBackgroundPlayback,
  reclaimNativeBackgroundPlayback,
  syncNativeBackgroundPlayback,
  syncNativeEqualizer,
} from './androidBridge';
import {
  resolveTrackAudioClient,
  safeApiFetchJson,
  supportsDirectBrowserCors,
} from './directResolver';
import { getAllowPreviewsPref } from './soundcloudClient';

function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function isLoopbackHttpUrl(src: string): boolean {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(src);
}

function isProxiedStreamUrl(src: string): boolean {
  if (src.includes('/api/audio-proxy?')) return true;
  if (isLoopbackHttpUrl(src) && src.includes('/proxy?')) return true;
  return false;
}

function isMixedContentHttpUrl(src: string): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol !== 'https:') return false;
  return /^http:\/\//i.test(src) && !isLoopbackHttpUrl(src);
}

function extractPlayableStreamFromPlaylistText(text: string): string | null {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const plsMatch = line.match(/^File\d+\s*=\s*(https?:\/\/\S+)/i);
    if (plsMatch?.[1]) return plsMatch[1].trim();
  }
  for (const line of lines) {
    if (!line.startsWith('#') && /^https?:\/\/\S+/i.test(line)) {
      return line.trim();
    }
  }
  return null;
}

function formatMediaElementError(el: HTMLAudioElement, isBlob: boolean): string {
  if (isBlob) return 'Archivo local expirado; usa Recuperar en Biblioteca';
  const code = el.error?.code;
  if (code === 2) return 'Error de red al conectar con el stream HTTP';
  if (code === 3) return 'Error al decodificar el audio del stream';
  if (code === 4) return 'Formato o URL de stream HTTP no compatible';
  return 'No se pudo cargar el stream de audio';
}

interface YtPlayerInstance {
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume?: (volume: number) => void;
  setPlaybackRate?: (rate: number) => void;
  setPlaybackQuality?: (quality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality: string) => void;
  getPlaybackQuality?: () => string;
  getAvailableQualityLevels?: () => string[];
  setSize?: (width: number, height: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  loadVideoById?: (videoId: string | { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  destroy?: () => void;
}

export interface YtVideoPresentationOptions {
  visible: boolean;
  rect?: { top: number; left: number; width: number; height: number };
  cropMode?: 'cover' | 'contain';
  rotated?: boolean;
  borderRadius?: number;
  zIndex?: number;
}

export type YtQualityPreference = 'auto' | 'highres' | 'hd1080' | 'hd720' | 'large' | 'medium';
export type AudioQualityPreference = 'auto' | 'lossless' | 'high' | 'normal' | 'low';

export type EqualizerEngineMode =
  | 'dsp_active'
  | 'dsp_suspended'
  | 'html5_driver'
  | 'html5_bypass'
  | 'youtube_iframe'
  | 'native_bg'
  | 'idle';

export interface EqualizerEngineStatus {
  mode: EqualizerEngineMode;
  eqEnabled: boolean;
  driver: 'webaudio' | 'html5' | 'direct';
  audioCtxState: AudioContextState | 'uninitialized';
  usingPlainAudio: boolean;
  usingYtIframe: boolean;
  nativeBgActive: boolean;
  isPlaying: boolean;
  canRetryDirectAudio: boolean;
}

const YT_QUALITY_ORDER: YtQualityPreference[] = ['highres', 'hd1080', 'hd720', 'large', 'medium'];
const YT_QUALITY_PREF_KEY = 'melodic_yt_quality';
const AUDIO_QUALITY_PREF_KEY = 'melodic_audio_quality';

interface YtGlobalNamespace {
  Player: new (
    el: string | HTMLElement,
    opts: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: { target: YtPlayerInstance }) => void;
        onStateChange?: (ev: { data: number; target: YtPlayerInstance }) => void;
        onPlaybackQualityChange?: (ev: { data: string; target: YtPlayerInstance }) => void;
        onError?: (ev: { data: number; target: YtPlayerInstance }) => void;
      };
    }
  ) => YtPlayerInstance;
  PlayerState?: {
    UNSTARTED?: number;
    ENDED?: number;
    PLAYING?: number;
    PAUSED?: number;
    BUFFERING?: number;
    CUED?: number;
  };
}

let ytApiLoadPromise: Promise<YtGlobalNamespace | null> | null = null;

function ensureYtIframeApi(): Promise<YtGlobalNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  const win = window as unknown as {
    YT?: YtGlobalNamespace;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (win.YT?.Player) {
    return Promise.resolve(win.YT);
  }
  if (!ytApiLoadPromise) {
    ytApiLoadPromise = new Promise<YtGlobalNamespace | null>((resolve) => {
      let settled = false;
      const finish = (yt: YtGlobalNamespace | null) => {
        if (settled) return;
        settled = true;
        resolve(yt);
      };
      const timer = window.setTimeout(() => {
        if (win.YT?.Player) {
          finish(win.YT);
        } else {
          ytApiLoadPromise = null;
          finish(null);
        }
      }, 7000);

      const prevReady = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        try {
          prevReady?.();
        } catch {
          // Ignore previous callback errors
        }
        window.clearTimeout(timer);
        finish(win.YT?.Player ? win.YT : null);
      };

      const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => {
          window.clearTimeout(timer);
          ytApiLoadPromise = null;
          finish(null);
        };
        document.head.appendChild(tag);
      } else {
        const poll = window.setInterval(() => {
          if (win.YT?.Player) {
            window.clearInterval(poll);
            window.clearTimeout(timer);
            finish(win.YT);
          }
        }, 120);
        window.setTimeout(() => window.clearInterval(poll), 7000);
      }
    });
  }
  return ytApiLoadPromise;
}

export const EQ_FREQUENCIES = [
  20, 25, 31.5, 40, 50, 63, 80, 100,
  125, 160, 200, 250, 315, 400, 500, 630,
  800, 1000, 1250, 1600, 2000, 2500, 3150, 4000,
  5000, 6300, 8000, 10000, 12500, 16000, 18000, 20000,
] as const;

export function formatEqFreqLabel(freq: number): string {
  if (freq >= 1000) {
    return `${Number((freq / 1000).toFixed(2))}k`;
  }
  return String(freq);
}

export const EQ_PRESETS: Record<EqPresetId, number[]> = {
  flat: [
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  bass: [
    6.5, 6.5, 6, 5.5, 5, 4.5, 4, 3.5,
    2.5, 1.5, 1, 0.5, 0, -0.5, -1, -1,
    -0.5, 0, 0, 0, 0, 0, 0, -0.5,
    -0.5, -1, -1, -1.5, -1.5, -2, -2, -2,
  ],
  pop: [
    -1.5, -1, -0.5, 0, 0.5, 1.5, 2, 2.5,
    2, 1.5, 0.5, 0, 0, 0.5, 1.5, 2.5,
    3, 3.5, 4, 3.5, 3, 2.5, 2, 1.5,
    1.5, 2, 2, 1.5, 1, 0, -0.5, -1,
  ],
  rock: [
    4.5, 5, 5, 4.5, 4, 3.5, 3, 2.5,
    1.5, 0.5, 0, -0.5, -1.5, -1.5, -1.5, -1,
    -0.5, 0, 0.5, 1.5, 2.5, 3, 3.5, 4,
    4.5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5,
  ],
  electronic: [
    6, 6.5, 6.5, 6, 5, 4, 3, 2,
    1, 0, -0.5, -1, -1, -1, -0.5, 0,
    0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5,
    4, 4.5, 4.5, 4, 3.5, 3, 2.5, 2,
  ],
  vocal: [
    -3.5, -3, -2.5, -2, -1.5, -1, -0.5, 0,
    0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4,
    4.5, 5, 5.5, 5, 4.5, 3.5, 2.5, 1.5,
    0.5, -0.5, -1, -1, -0.5, 0, 0, -0.5,
  ],
  jazz: [
    2, 2.5, 3, 3, 2.5, 2.5, 2, 2,
    1.5, 1, 0.5, 0.5, 0.5, 1, 1.5, 1.5,
    1, 0.5, 0.5, 1, 1.5, 2, 2.5, 3,
    3, 3, 2.5, 2, 1.5, 1, 0.5, 0.5,
  ],
  custom: [
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
};

function normalizeEqGains(raw: unknown, fallbackPreset: EqPresetId): number[] {
  const len = EQ_FREQUENCIES.length;
  if (Array.isArray(raw) && raw.length === len) {
    return raw.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(-12, Math.min(12, Math.round(n * 2) / 2)) : 0;
    });
  }
  if (Array.isArray(raw) && raw.length === 5) {
    const oldFreqs = [60, 230, 910, 3600, 14000].map((f) => Math.log10(f));
    const oldVals = raw.map((v) => (Number.isFinite(Number(v)) ? Math.max(-12, Math.min(12, Number(v))) : 0));
    return EQ_FREQUENCIES.map((freq) => {
      const lf = Math.log10(freq);
      if (lf <= oldFreqs[0]) return Math.round(oldVals[0] * 2) / 2;
      if (lf >= oldFreqs[oldFreqs.length - 1]) return Math.round(oldVals[oldVals.length - 1] * 2) / 2;
      for (let i = 0; i < oldFreqs.length - 1; i++) {
        if (lf >= oldFreqs[i] && lf <= oldFreqs[i + 1]) {
          const t = (lf - oldFreqs[i]) / (oldFreqs[i + 1] - oldFreqs[i]);
          const val = oldVals[i] + (oldVals[i + 1] - oldVals[i]) * t;
          return Math.round(val * 2) / 2;
        }
      }
      return 0;
    });
  }
  return [...EQ_PRESETS[fallbackPreset]];
}

function codecFromMimeOrUrl(mime?: string, src?: string): string {
  const m = String(mime || '').toLowerCase();
  const s = String(src || '').toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(s)) return 'MP3';
  if (m.includes('flac') || /\.flac(\?|$)/i.test(s)) return 'FLAC';
  if (m.includes('opus') || /\.opus(\?|$)/i.test(s)) return 'Opus';
  if (m.includes('webm') || /\.webm(\?|$)|\.weba(\?|$)/i.test(s)) return 'Opus · WebM';
  if (m.includes('aacp')) return 'HE-AAC';
  if (m.includes('aac') || m.includes('mp4') || /\.(m4a|aac)(\?|$)/i.test(s)) return 'AAC · M4A';
  if (m.includes('ogg') || m.includes('vorbis') || /\.ogg(\?|$)/i.test(s)) return 'Vorbis · OGG';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(s)) return 'PCM · WAV';
  return 'HTTP Stream';
}

class MelodicAudioEngine {
  public audio: HTMLAudioElement;
  private plainAudio: HTMLAudioElement;
  private usingPlainAudio = false;
  private fallbackDirectUrl: string | null = null;
  private plainProxyFallbackUrl: string | null = null;

  private usingYtIframe = false;
  private ytPlayer: YtPlayerInstance | null = null;
  private ytPlayerReady = false;
  private ytPlayerInitPromise: Promise<boolean> | null = null;
  private currentYtVideoId: string | null = null;
  private currentYtMeta: { title?: string; artist?: string; duration?: number } | null = null;
  private allowPreviews = getAllowPreviewsPref();
  private ytLoadSeq = -1;
  private ytProgressTimer: number | null = null;
  private ytAutoplayTimer: number | null = null;
  private ytIgnorePauseUntil = 0;
  private userInitiatedPause = false;
  private wasInterrupted = false;
  private lastPlaybackPosition = 0;
  private lastDirectSrc: string | null = null;
  private lastReconnectAttemptAt = 0;
  private isLoadingNewTrack = false;
  private bgYtRescueInFlightSeq = -1;
  private bgYtLastRescueAt = 0;
  private bgYtAutoResumeCount = 0;
  private bgAudioAutoResumeCount = 0;
  private bgKeepAliveTimer: number | null = null;
  private bgKeepAliveWorker: Worker | null = null;
  private focusPaused = false;
  private ytPreferredQuality: YtQualityPreference = (() => {
    try {
      const saved = localStorage.getItem(YT_QUALITY_PREF_KEY) as YtQualityPreference | null;
      if (saved && (saved === 'auto' || YT_QUALITY_ORDER.includes(saved))) return saved;
    } catch {
      // Ignore storage error
    }
    return 'large';
  })();
  private ytCurrentQuality = 'large';
  private ytAvailableQualities: string[] = [];
  private ytPresentation: YtVideoPresentationOptions = { visible: false };
  private nativeBgActive = false;
  private nativeBgInFlight = false;
  private nativeReclaimInFlight = false;
  private nativeAppInBackground = false;
  private plainAudioUnlocked = false;
  private currentMediaStoreId: number | null = null;
  private leavingAppUntil = 0;
  private static readonly BG_KEEP_ALIVE_INTERVAL_MS = 2500;
  private static readonly SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  public isPlaying = false;
  public eqEnabled: boolean;
  public currentPreset: EqPresetId;
  public customGains: number[];
  public preampDb: number;
  public currentCodec = '';

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private stereoBusNode: GainNode | null = null;
  private splitterNode: ChannelSplitterNode | null = null;
  private mergerNode: ChannelMergerNode | null = null;
  private soxFilterNode: BiquadFilterNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array | null = null;
  private webAudioFailed = false;
  private monoPlayback = false;
  private stereoSwap = false;
  private soxCutoffRatio = 57;
  private preferredDriver: 'webaudio' | 'html5' | 'direct' = 'webaudio';
  private focusDucked = false;

  private volume = 0.9;
  private playbackSpeedMode: 'normal' | 'slowed' | 'nightcore' = 'normal';
  private mediaSessionEnabled = true;
  private activeLoadSeq = 0;
  private localRecoverySeq = -1;
  private streamAutoRecoverSeq = -1;
  private fallbackYtIdOnStreamError: string | null = null;
  private fallbackYtMetaOnStreamError: { title?: string; artist?: string; duration?: number } | null = null;
  private fallbackMetaOnStreamError: { title?: string; artist?: string; duration?: number } | null = null;
  private remoteContentLength = 0;
  private currentMeta: { title: string; artist: string; album: string; cover: string } = {
    title: 'Melodic',
    artist: '',
    album: '',
    cover: '',
  };
  private lastPositionSyncAt = 0;
  private lastNativeSyncAt = 0;

  public onPlayStateChange?: (playing: boolean) => void;
  public onTimeUpdate?: (current: number, duration: number) => void;
  public onTrackEnd?: () => void;
  public onNextTrackAction?: () => void;
  public onPrevTrackAction?: () => void;
  public onError?: (msg: string) => void;
  public onLocalRecoveryNeeded?: (failedSrc: string) => Promise<string | null>;
  public onYtError?: (videoId: string, code: number) => void;
  public onYtAutoplayBlocked?: (blocked: boolean) => void;
  public onCodecChange?: (codec: string) => void;
  public onYtQualityChange?: (quality: string, available: string[]) => void;
  public onYtModeChange?: (active: boolean, videoId: string | null) => void;
  public onEqStatusChange?: (status: EqualizerEngineStatus) => void;

  private wakeLockSentinel: any = null;

  private async updateWakeLock() {
    try {
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
      if (this.isPlaying) {
        if (!this.wakeLockSentinel) {
          this.wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
          this.wakeLockSentinel?.addEventListener?.('release', () => {
            this.wakeLockSentinel = null;
          });
        }
      } else {
        if (this.wakeLockSentinel) {
          await this.wakeLockSentinel.release();
          this.wakeLockSentinel = null;
        }
      }
    } catch {
      // Ignore wake lock refusal or release errors
    }
  }

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = this.volume;

    // Clean fallback HTMLAudioElement never bound to createMediaElementSource (never muted by CORS or suspended AudioContext)
    this.plainAudio = new Audio();
    this.plainAudio.preload = 'auto';
    this.plainAudio.volume = this.volume;

    this.eqEnabled = safeGetStorage('melodic_eq_enabled') !== '0';
    const savedPreset = safeGetStorage('melodic_eq_preset') as EqPresetId;
    this.currentPreset = savedPreset && EQ_PRESETS[savedPreset] ? savedPreset : 'flat';
    this.preampDb = parseFloat(safeGetStorage('melodic_eq_preamp') || '0') || 0;
    try {
      const savedGains = JSON.parse(safeGetStorage('melodic_eq_gains') || 'null');
      this.customGains = normalizeEqGains(savedGains, this.currentPreset);
    } catch {
      this.customGains = [...EQ_PRESETS[this.currentPreset]];
    }

    this.bindHtmlAudioEvents();
    this.setupMediaSessionHandlers();
    this.setupBackgroundResilience();
    this.syncNativeEqState();

    if (typeof window !== 'undefined') {
      window.addEventListener('melodic-allow-previews-changed', (ev: Event) => {
        this.allowPreviews = Boolean((ev as CustomEvent<boolean>).detail);
      });
    }
  }

  private resolveAbsoluteArtworkUrl(rawCover?: string): string {
    const trimmed = String(rawCover || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:image/svg')) return '';
    if (/^(data:image\/|https?:\/\/)/i.test(trimmed)) return trimmed;
    if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
      try {
        return new URL(trimmed, window.location.origin).href;
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }

  private isStrictBackground(): boolean {
    if (this.nativeAppInBackground) return true;
    return typeof document !== 'undefined' && document.hidden;
  }

  private isAppHiddenOrLeaving(): boolean {
    if (this.nativeAppInBackground) return true;
    if (typeof document === 'undefined') return false;
    return document.hidden || !document.hasFocus() || Date.now() < this.leavingAppUntil;
  }

  private isMobileWebBrowser(): boolean {
    if (isAndroidApkRuntime() || typeof navigator === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  }

  private configureBrowserAudioSession() {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession API
    }
  }

  private primeBackgroundAudioElements() {
    this.configureBrowserAudioSession();
    if (this.plainAudioUnlocked || this.usingPlainAudio) return;
    if (this.plainAudio.getAttribute('src')) {
      this.plainAudioUnlocked = true;
      return;
    }
    try {
      this.plainAudio.volume = 0;
      this.plainAudio.src = MelodicAudioEngine.SILENT_WAV_DATA_URI;
      const p = this.plainAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!this.usingPlainAudio && this.plainAudio.src === MelodicAudioEngine.SILENT_WAV_DATA_URI) {
            this.plainAudio.pause();
            this.plainAudio.removeAttribute('src');
            this.plainAudio.load();
          }
          this.plainAudioUnlocked = true;
        }).catch(() => {
          if (!this.usingPlainAudio && this.plainAudio.src === MelodicAudioEngine.SILENT_WAV_DATA_URI) {
            this.plainAudio.removeAttribute('src');
          }
        });
      }
    } catch {
      // Ignore priming failure outside user gesture
    }
  }

  private extractMediaStoreId(storageUri?: string | null, url?: string | null): number | null {
    const uri = String(storageUri || '').trim();
    if (uri.startsWith('mediastore://')) {
      const n = parseInt(decodeURIComponent(uri.slice('mediastore://'.length)).trim(), 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const rawUrl = String(url || '').trim();
    const m = rawUrl.match(/\/local-media\?[^#]*\bid=(\d+)/i);
    if (m?.[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  }

  private getNativePlayableSource(): { url: string; mediaStoreId?: number } | null {
    if (this.usingYtIframe) return null;
    const msId =
      this.currentMediaStoreId ||
      this.extractMediaStoreId(null, this.lastDirectSrc) ||
      this.extractMediaStoreId(null, this.activeHtmlAudio.currentSrc || this.activeHtmlAudio.src);
    const activeUrl = String(
      this.activeHtmlAudio.currentSrc || this.activeHtmlAudio.src || this.lastDirectSrc || this.fallbackDirectUrl || ''
    ).trim();
    const playableUrl = /^https?:\/\//i.test(activeUrl)
      ? activeUrl
      : this.fallbackDirectUrl && /^https?:\/\//i.test(this.fallbackDirectUrl)
      ? this.fallbackDirectUrl
      : '';
    if (msId && msId > 0) {
      return { url: playableUrl, mediaStoreId: msId };
    }
    if (playableUrl) {
      return { url: playableUrl };
    }
    return null;
  }

  private silenceWebElementsForNativeBg() {
    this.isLoadingNewTrack = true;
    try {
      this.audio.pause();
    } catch {
      // Ignore pause error
    }
    try {
      this.plainAudio.pause();
    } catch {
      // Ignore pause error
    }
    window.setTimeout(() => {
      if (this.nativeBgActive) {
        this.isLoadingNewTrack = false;
      }
    }, 120);
  }

  private handoffToNativeBackground(
    explicitSource?: { url: string; mediaStoreId?: number },
    explicitPosition?: number
  ) {
    if (!isAndroidApkRuntime() || this.userInitiatedPause) return;
    if (this.nativeBgActive || this.nativeBgInFlight) return;
    const source = explicitSource || this.getNativePlayableSource();
    if (!source) return;

    const rawPos =
      typeof explicitPosition === 'number' && Number.isFinite(explicitPosition)
        ? explicitPosition
        : Number.isFinite(this.getCurrentTime())
        ? this.getCurrentTime()
        : this.lastPlaybackPosition;
    const pos = Math.max(0, rawPos);
    const dur = Math.max(0, Number.isFinite(this.getDuration()) ? this.getDuration() : 0);
    const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    const effectiveVol = Math.max(0, Math.min(1, this.volume * normGain * duckGain));
    const rate = this.speedModeToRate(this.playbackSpeedMode);

    this.nativeBgInFlight = true;
    this.nativeBgActive = true;
    this.isPlaying = true;
    this.wasInterrupted = false;
    this.lastPlaybackPosition = pos;
    this.stopBackgroundKeepAlive();
    this.silenceWebElementsForNativeBg();
    this.emitEqStatus();

    void startNativeBackgroundPlayback({
      url: source.url,
      mediaStoreId: source.mediaStoreId,
      position: pos,
      duration: dur,
      volume: effectiveVol,
      playbackRate: rate,
      title: this.currentMeta.title || 'Melodic',
      artist: this.currentMeta.artist || '',
      album: this.currentMeta.album || '',
      cover: this.resolveAbsoluteArtworkUrl(this.currentMeta.cover),
      eqEnabled: this.eqEnabled,
      eqPreamp: this.preampDb,
      eqGains: [...this.customGains],
    })
      .then((started) => {
        this.nativeBgInFlight = false;
        if (!started && this.nativeBgActive) {
          this.nativeBgActive = false;
          this.isLoadingNewTrack = false;
          this.emitEqStatus();
          if (!this.userInitiatedPause) {
            this.activeHtmlAudio.play().catch(() => {
              this.handoffWebAudioToPlainInBackground();
            });
          }
        }
      })
      .catch(() => {
        this.nativeBgInFlight = false;
        if (this.nativeBgActive) {
          this.nativeBgActive = false;
          this.isLoadingNewTrack = false;
        }
      });
  }

  private async reclaimFromNativeBackground() {
    if (!isAndroidApkRuntime() || this.nativeReclaimInFlight) return;
    if (!this.nativeBgActive && !this.nativeBgInFlight) return;
    this.nativeReclaimInFlight = true;
    try {
      const state = await reclaimNativeBackgroundPlayback();
      const hadNative = this.nativeBgActive || state.active;
      this.nativeBgActive = false;
      this.nativeBgInFlight = false;
      this.isLoadingNewTrack = false;
      if (!hadNative) return;

      if (state.ended) {
        this.wasInterrupted = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        this.onTrackEnd?.();
        return;
      }

      const resumePos = Number.isFinite(state.position) && state.position >= 0 ? state.position : this.lastPlaybackPosition;
      this.lastPlaybackPosition = resumePos;
      const dur = state.duration > 0 ? state.duration : this.getDuration();
      this.onTimeUpdate?.(resumePos, dur);

      if (!state.playing && this.userInitiatedPause) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        return;
      }

      if (!state.playing && state.active) {
        // User paused from lockscreen/notification while app was in background
        this.userInitiatedPause = true;
        this.wasInterrupted = false;
        this.isPlaying = false;
        const el = this.activeHtmlAudio;
        if (el.src && Number.isFinite(resumePos)) {
          try {
            el.currentTime = resumePos;
          } catch {
            // Ignore seek failure
          }
        }
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        return;
      }

      // Resume seamlessly in WebView with 32-band EQ + visualizer
      this.userInitiatedPause = false;
      this.wasInterrupted = false;
      this.isPlaying = true;
      this.onPlayStateChange?.(true);

      const el = this.activeHtmlAudio;
      if (this.usingPlainAudio && this.preferredDriver !== 'html5' && !this.webAudioFailed) {
        const promoteSrc = state.url || this.lastDirectSrc || this.fallbackDirectUrl || el.currentSrc || el.src;
        if (promoteSrc) {
          void this.playDirectAudioUrl(promoteSrc, this.currentCodec || undefined, undefined, this.activeLoadSeq, resumePos);
          return;
        }
      }
      if (el.src) {
        try {
          if (Math.abs((el.currentTime || 0) - resumePos) > 0.75) {
            el.currentTime = resumePos;
          }
        } catch {
          // Ignore seek error until metadata is ready
        }
        this.unlockAudioContext();
        el.play()
          .then(() => {
            this.syncPositionAndNative(true);
            this.emitEqStatus();
          })
          .catch(() => {
            const retryUrl = state.url || this.lastDirectSrc || this.fallbackDirectUrl || el.src;
            if (retryUrl) {
              this.playOnPlainAudio(retryUrl, resumePos);
            }
          });
      } else if (state.url || this.lastDirectSrc) {
        void this.playDirectAudioUrl(
          state.url || this.lastDirectSrc!,
          this.currentCodec || undefined,
          undefined,
          this.activeLoadSeq,
          resumePos
        );
      }
    } finally {
      this.nativeReclaimInFlight = false;
      this.emitEqStatus();
    }
  }

  private handoffWebAudioToPlainInBackground() {
    if (!this.isPlaying || this.usingYtIframe || this.usingPlainAudio || this.nativeBgActive) return;
    // Prefer the exact URL already buffered & playing in this.audio so we never downgrade to a CORS-blocked URL
    const currentWorkingUrl = String(this.audio.currentSrc || this.audio.src || '').trim();
    const target = /^https?:|^blob:/i.test(currentWorkingUrl)
      ? currentWorkingUrl
      : this.fallbackDirectUrl || '';
    if (!target) return;
    const resumePos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : this.lastPlaybackPosition;
    this.playOnPlainAudio(target, resumePos, true);
  }

  private promotePlainToWebAudioIfPossible() {
    if (
      !this.usingPlainAudio ||
      this.usingYtIframe ||
      this.nativeBgActive ||
      this.preferredDriver === 'html5' ||
      this.webAudioFailed ||
      this.isStrictBackground()
    ) {
      return;
    }
    const currentSrc = String(
      this.lastDirectSrc || this.plainAudio.currentSrc || this.plainAudio.src || this.fallbackDirectUrl || ''
    ).trim();
    if (!currentSrc) return;
    const resumePos =
      Number.isFinite(this.plainAudio.currentTime) && this.plainAudio.currentTime > 0
        ? this.plainAudio.currentTime
        : this.lastPlaybackPosition;
    const wasPlaying = this.isPlaying && !this.userInitiatedPause;
    this.unlockAudioContext();
    if (!wasPlaying) {
      // Just prepare source back on Web Audio without forcing unwanted playback when paused
      this.usingPlainAudio = false;
      this.plainAudio.pause();
      this.emitEqStatus();
      return;
    }
    void this.playDirectAudioUrl(currentSrc, this.currentCodec || undefined, undefined, this.activeLoadSeq, resumePos);
  }

  private rescueYtIframeInBackground() {
    if (!this.usingYtIframe || this.userInitiatedPause || !this.currentYtVideoId || this.nativeBgActive) return;
    if (this.bgYtAutoResumeCount < 8) {
      this.bgYtAutoResumeCount++;
      this.ytIgnorePauseUntil = Date.now() + 900;
      try {
        this.ytPlayer?.playVideo?.();
      } catch {
        // Ignore YT resume error
      }
    }
    const ytId = this.currentYtVideoId;
    const meta = this.currentYtMeta;
    const seqAtStart = this.activeLoadSeq;
    const resumeTime = this.getCurrentTime();
    const now = Date.now();
    // Wait briefly before falling back to audio-only so Android/Windows background resume gets first chance
    if (this.bgYtRescueInFlightSeq === seqAtStart && now - this.bgYtLastRescueAt < 12000) {
      return;
    }
    this.bgYtRescueInFlightSeq = seqAtStart;
    this.bgYtLastRescueAt = now;

    // Try direct /api/yt-audio first so both Android MediaPlaybackService and Web plainAudio keep playing when screen turns off
    const resolveBgAudio = async (): Promise<{ url: string; codec?: string } | null> => {
      const params = new URLSearchParams({ videoId: ytId });
      if (meta?.title) params.set('title', meta.title);
      if (meta?.artist) params.set('artist', meta.artist);
      if (typeof meta?.duration === 'number' && meta.duration > 0) {
        params.set('duration', String(Math.round(meta.duration)));
      }
      const ytData = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
        `/api/yt-audio?${params.toString()}`,
        { timeoutMs: 8000 }
      );
      if (ytData?.url) {
        const resolvedUrl = ytData.url.startsWith('/') ? resolveBackendUrl(ytData.url) : ytData.url;
        return {
          url: resolvedUrl,
          codec: ytData.source === 'saavn' ? 'AAC · 320 kbps' : undefined,
        };
      }
      if (!meta?.title && !meta?.artist) return null;
      return this.tryResolveFallbackStream(ytId, meta, true);
    };

    void resolveBgAudio().then((hit) => {
      if (!hit?.url || seqAtStart !== this.activeLoadSeq || this.userInitiatedPause) return;
      if (this.isAppHiddenOrLeaving()) {
        // Hand off away from YT iframe when screen locks/backgrounds or YT stopped
        const st = this.ytPlayer?.getPlayerState?.();
        if (!isAndroidApkRuntime() && !this.isMobileWebBrowser() && st === 1) {
          return;
        }
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = meta;
        const latestPos = Math.max(resumeTime, this.getCurrentTime());
        this.stopYtIframe();
        this.lastDirectSrc = hit.url;
        this.lastPlaybackPosition = latestPos;
        if (isAndroidApkRuntime() && /^https?:\/\//i.test(hit.url)) {
          this.handoffToNativeBackground({ url: hit.url }, latestPos);
          return;
        }
        this.playOnPlainAudio(hit.url, latestPos);
      }
    });
  }

  private runBackgroundKeepAliveTick() {
    if (
      typeof document === 'undefined' ||
      !document.hidden ||
      !this.isPlaying ||
      this.userInitiatedPause
    ) {
      this.stopBackgroundKeepAlive();
      return;
    }

    if (this.usingYtIframe) {
      const st = this.ytPlayer?.getPlayerState?.();
      if (st === 2 || st === -1 || st === 5) {
        this.rescueYtIframeInBackground();
      }
    } else {
      if (
        !this.usingPlainAudio &&
        this.audioCtx &&
        this.audioCtx.state !== 'running'
      ) {
        this.audioCtx.resume().catch(() => {
          if (typeof document !== 'undefined' && document.hidden && this.isPlaying) {
            this.handoffWebAudioToPlainInBackground();
          }
        });
        if (isAndroidApkRuntime()) {
          this.handoffWebAudioToPlainInBackground();
        }
      }
      const el = this.activeHtmlAudio;
      if (el.paused && !el.ended && el.src && this.bgAudioAutoResumeCount < 6) {
        this.bgAudioAutoResumeCount++;
        el.play().catch(() => {});
      }
    }

    sendNativeKeepAlive();
    this.syncPositionAndNative(true);
  }

  private startBackgroundKeepAlive() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!this.isPlaying || this.userInitiatedPause) return;
    this.stopBackgroundKeepAlive();

    // Unthrottled Blob Web Worker keeps Windows (Chrome/Edge) & Android background checks alive reliably
    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      try {
        const blob = new Blob(
          [
            `let id = setInterval(() => postMessage('t'), ${MelodicAudioEngine.BG_KEEP_ALIVE_INTERVAL_MS}); onmessage = (e) => { if (e.data === 'stop') { clearInterval(id); close(); } };`,
          ],
          { type: 'application/javascript' }
        );
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        worker.onmessage = () => this.runBackgroundKeepAliveTick();
        URL.revokeObjectURL(url);
        this.bgKeepAliveWorker = worker;
      } catch {
        // Fallback to window.setInterval below
      }
    }

    if (!this.bgKeepAliveWorker) {
      this.bgKeepAliveTimer = window.setInterval(
        () => this.runBackgroundKeepAliveTick(),
        MelodicAudioEngine.BG_KEEP_ALIVE_INTERVAL_MS
      );
    }
  }

  private stopBackgroundKeepAlive() {
    if (this.bgKeepAliveTimer !== null) {
      window.clearInterval(this.bgKeepAliveTimer);
      this.bgKeepAliveTimer = null;
    }
    if (this.bgKeepAliveWorker) {
      try {
        this.bgKeepAliveWorker.postMessage('stop');
        this.bgKeepAliveWorker.terminate();
      } catch {
        // Ignore worker stop error
      }
      this.bgKeepAliveWorker = null;
    }
  }

  public reconnectPlaybackIfInterrupted() {
    if (this.userInitiatedPause || this.isLoadingNewTrack) return;
    if (!this.wasInterrupted && !this.isPlaying) return;
    if (!this.hasActiveSource() && !this.lastDirectSrc) return;

    const now = Date.now();
    if (now - this.lastReconnectAttemptAt < 1800) return;
    this.lastReconnectAttemptAt = now;

    this.bgYtAutoResumeCount = 0;
    this.bgAudioAutoResumeCount = 0;

    if (this.usingYtIframe && this.currentYtVideoId) {
      const st = this.ytPlayer?.getPlayerState?.();
      if (st === 1 || st === 3) {
        this.wasInterrupted = false;
        this.isPlaying = true;
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
        return;
      }
      if (this.ytPlayer && this.ytPlayerReady) {
        try {
          this.ytIgnorePauseUntil = Date.now() + 900;
          this.ytPlayer.playVideo?.();
          this.wasInterrupted = false;
          this.isPlaying = true;
          this.onPlayStateChange?.(true);
          this.syncPositionAndNative(true);
          return;
        } catch {
          // Fall through to full YouTube player re-init
        }
      }
      void this.playViaYtIframe(this.currentYtVideoId, ++this.activeLoadSeq, this.currentYtMeta || undefined);
      return;
    }

    if (!this.usingPlainAudio && this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().catch(() => {});
    }

    const el = this.activeHtmlAudio;
    if (el.ended) {
      this.wasInterrupted = false;
      return;
    }

    const resumePos = Number.isFinite(el.currentTime) && el.currentTime > 0
      ? el.currentTime
      : this.lastPlaybackPosition;

    const needsReload =
      Boolean(el.error) ||
      !el.getAttribute('src') ||
      el.networkState === HTMLMediaElement.NETWORK_NO_SOURCE;

    if (needsReload) {
      const retryUrl = this.lastDirectSrc || this.fallbackDirectUrl || el.src;
      if (!retryUrl) return;
      this.playOnPlainAudio(retryUrl, resumePos);
      return;
    }

    if (el.paused) {
      el.play()
        .then(() => {
          this.wasInterrupted = false;
          this.isPlaying = true;
          this.onPlayStateChange?.(true);
          this.syncPositionAndNative(true);
          if (typeof document !== 'undefined' && document.hidden) {
            this.startBackgroundKeepAlive();
          }
        })
        .catch((err: unknown) => {
          const name = (err as { name?: string })?.name || '';
          if (name === 'AbortError') return;
          if (name === 'NotAllowedError') {
            this.onYtAutoplayBlocked?.(true);
            return;
          }
          const retryUrl = this.lastDirectSrc || this.fallbackDirectUrl || el.src;
          if (retryUrl) {
            this.playOnPlainAudio(retryUrl, resumePos);
          }
        });
    } else {
      this.wasInterrupted = false;
      this.isPlaying = true;
      this.onPlayStateChange?.(true);
      this.syncPositionAndNative(true);
    }
  }

  private handleEnteringBackground() {
    if (!this.isPlaying || this.userInitiatedPause) {
      this.stopBackgroundKeepAlive();
      return;
    }
    this.leavingAppUntil = Date.now() + 2500;
    const curPos = this.getCurrentTime();
    if (Number.isFinite(curPos) && curPos > 0) {
      this.lastPlaybackPosition = curPos;
    }

    if (isAndroidApkRuntime()) {
      if (this.usingYtIframe) {
        sendNativeKeepAlive();
        this.syncPositionAndNative(true);
        this.startBackgroundKeepAlive();
        this.rescueYtIframeInBackground();
        return;
      }
      const nativeSource = this.getNativePlayableSource();
      if (nativeSource) {
        this.handoffToNativeBackground(nativeSource);
        return;
      }
    }

    sendNativeKeepAlive();
    this.syncPositionAndNative(true);
    this.startBackgroundKeepAlive();

    if (this.usingYtIframe) {
      this.rescueYtIframeInBackground();
      return;
    }

    // Mobile web browsers frequently suspend Web Audio AudioContext shortly after turning off the screen.
    // Proactively hand off to our pre-unlocked plain HTMLAudioElement so playback never stalls on lockscreen.
    if (this.isMobileWebBrowser() && !this.usingPlainAudio && this.plainAudioUnlocked) {
      this.handoffWebAudioToPlainInBackground();
      return;
    }

    if (!this.usingPlainAudio && this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().catch(() => {
        if (this.isAppHiddenOrLeaving() && this.isPlaying) {
          this.handoffWebAudioToPlainInBackground();
        }
      });
      window.setTimeout(() => {
        if (
          this.isPlaying &&
          !this.nativeBgActive &&
          !this.usingYtIframe &&
          !this.usingPlainAudio &&
          this.audioCtx &&
          this.audioCtx.state !== 'running'
        ) {
          this.handoffWebAudioToPlainInBackground();
        }
      }, 160);
    }
  }

  private setupBackgroundResilience() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this.nativeAppInBackground = false;
          this.leavingAppUntil = 0;
          this.stopBackgroundKeepAlive();
          this.bgYtAutoResumeCount = 0;
          this.bgAudioAutoResumeCount = 0;
          if (this.nativeBgActive || this.nativeBgInFlight) {
            void this.reclaimFromNativeBackground();
            return;
          }
          if (
            this.isPlaying &&
            !this.usingYtIframe &&
            !this.usingPlainAudio &&
            this.audioCtx &&
            this.audioCtx.state !== 'running'
          ) {
            this.audioCtx.resume().catch(() => {});
          }
          if (!this.userInitiatedPause && (this.wasInterrupted || this.isPlaying)) {
            this.reconnectPlaybackIfInterrupted();
          }
          return;
        }

        this.nativeAppInBackground = true;
        this.handleEnteringBackground();
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', () => {
        this.nativeAppInBackground = false;
        if (this.nativeBgActive || this.nativeBgInFlight) {
          void this.reclaimFromNativeBackground();
          return;
        }
        if (!this.userInitiatedPause && (this.wasInterrupted || this.isPlaying)) {
          this.reconnectPlaybackIfInterrupted();
        }
      });
      window.addEventListener('focus', () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        this.nativeAppInBackground = false;
        this.leavingAppUntil = 0;
        if (this.nativeBgActive || this.nativeBgInFlight) {
          void this.reclaimFromNativeBackground();
          return;
        }
        if (!this.userInitiatedPause && (this.wasInterrupted || this.isPlaying)) {
          this.reconnectPlaybackIfInterrupted();
        }
      });
      window.addEventListener('online', () => {
        if (!this.nativeBgActive && !this.userInitiatedPause && (this.wasInterrupted || this.isPlaying)) {
          this.reconnectPlaybackIfInterrupted();
        }
      });
    }

    onNativeAppBackground(() => {
      this.nativeAppInBackground = true;
      this.handleEnteringBackground();
    });

    onNativeAppResume((ev) => {
      this.nativeAppInBackground = false;
      this.leavingAppUntil = 0;
      if (this.nativeBgActive || this.nativeBgInFlight || ev.nativeActive) {
        void this.reclaimFromNativeBackground();
        return;
      }
      if (!this.userInitiatedPause && (this.wasInterrupted || this.isPlaying)) {
        this.reconnectPlaybackIfInterrupted();
      }
    });

    onNativeMediaAction((ev) => {
      switch (ev.action) {
        case 'nativeBgStarted':
          // Java's auto-handoff started native MediaPlayer — silence WebView immediately (zero echo)
          this.nativeAppInBackground = true;
          this.nativeBgActive = true;
          this.nativeBgInFlight = false;
          this.isPlaying = true;
          this.wasInterrupted = false;
          this.stopBackgroundKeepAlive();
          this.silenceWebElementsForNativeBg();
          break;
        case 'play':
          this.play();
          break;
        case 'pause':
          this.pause();
          break;
        case 'focusLoss':
          // Transient focus loss (calls/notifications) should NOT lock out auto-resume
          if (!this.userInitiatedPause && this.isPlaying) {
            this.focusPaused = true;
            this.wasInterrupted = true;
            if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
              try {
                this.ytIgnorePauseUntil = Date.now() + 500;
                this.ytPlayer.pauseVideo?.();
              } catch {
                // Ignore YT pause error
              }
            } else {
              this.audio.pause();
              this.plainAudio.pause();
            }
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.syncPositionAndNative(true);
          }
          break;
        case 'next':
          this.onNextTrackAction?.();
          break;
        case 'prev':
          this.onPrevTrackAction?.();
          break;
        case 'seek':
          if (typeof ev.position === 'number' && Number.isFinite(ev.position)) {
            this.seek(Math.max(0, ev.position));
          }
          break;
        case 'duck':
          this.setAudioFocusDuck(true);
          break;
        case 'unduck':
          this.setAudioFocusDuck(false);
          if (this.focusPaused && !this.userInitiatedPause) {
            this.focusPaused = false;
            this.play();
          }
          break;
        case 'reconnect':
          if (this.nativeBgActive || this.nativeBgInFlight) {
            this.nativeBgActive = false;
            this.nativeBgInFlight = false;
            this.isLoadingNewTrack = false;
            this.wasInterrupted = true;
          }
          this.reconnectPlaybackIfInterrupted();
          break;
      }
    });
  }

  private syncPositionAndNative(forceNative = false) {
    const pos = this.getCurrentTime();
    const dur = this.getDuration();
    const now = Date.now();

    if (this.mediaSessionEnabled && typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused';
        if (typeof navigator.mediaSession.setPositionState === 'function' && Number.isFinite(dur) && dur > 0) {
          if (forceNative || now - this.lastPositionSyncAt >= 1500) {
            this.lastPositionSyncAt = now;
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: this.isPlaying ? 1 : 0,
              position: Math.max(0, Math.min(dur, Number.isFinite(pos) ? pos : 0)),
            });
          }
        }
      } catch {
        // Ignore unsupported positionState values on live streams
      }
    }

    if ((this.mediaSessionEnabled || isAndroidApkRuntime()) && (forceNative || now - this.lastNativeSyncAt >= 4000)) {
      this.lastNativeSyncAt = now;
      const nativeSource = this.getNativePlayableSource();
      const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
      const duckGain = this.focusDucked ? 0.35 : 1.0;
      syncNativeBackgroundPlayback({
        title: this.currentMeta.title || 'Melodic',
        artist: this.currentMeta.artist || '',
        album: this.currentMeta.album || '',
        cover: this.resolveAbsoluteArtworkUrl(this.currentMeta.cover),
        isPlaying: this.isPlaying,
        userPaused: this.userInitiatedPause,
        duration: Number.isFinite(dur) && dur > 0 ? dur : 0,
        position: Number.isFinite(pos) && pos >= 0 ? pos : 0,
        url: nativeSource?.url || '',
        mediaStoreId: nativeSource?.mediaStoreId || -1,
        volume: Math.max(0, Math.min(1, this.volume * normGain * duckGain)),
        playbackRate: this.speedModeToRate(this.playbackSpeedMode),
      });
    }
  }

  private applyMediaMetadata() {
    if (!this.mediaSessionEnabled) return;
    const resolvedCover = this.resolveAbsoluteArtworkUrl(this.currentMeta.cover);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: this.currentMeta.title || 'Melodic',
          artist: this.currentMeta.artist || '',
          album: this.currentMeta.album || '',
          artwork: resolvedCover
            ? [
                { src: resolvedCover, sizes: '512x512', type: 'image/jpeg' },
                { src: resolvedCover, sizes: '1080x1080', type: 'image/jpeg' },
              ]
            : [],
        });
      } catch {
        // Ignore MediaMetadata errors
      }
    }
    this.syncPositionAndNative(true);
  }

  public updateMediaMetadata(
    patch: Partial<{ title: string; artist: string; album: string; cover: string }>
  ) {
    this.currentMeta = {
      title: patch.title !== undefined ? patch.title : this.currentMeta.title,
      artist: patch.artist !== undefined ? patch.artist : this.currentMeta.artist,
      album: patch.album !== undefined ? patch.album : this.currentMeta.album,
      cover: patch.cover !== undefined ? patch.cover : this.currentMeta.cover,
    };
    this.applyMediaMetadata();
  }

  private get activeHtmlAudio(): HTMLAudioElement {
    return this.usingPlainAudio ? this.plainAudio : this.audio;
  }

  public hasActiveSource(): boolean {
    if (this.usingYtIframe && this.currentYtVideoId) return true;
    return Boolean(this.audio.src || this.plainAudio.src);
  }

  private setCodec(codec: string) {
    this.currentCodec = codec;
    this.onCodecChange?.(codec);
  }

  private clearYtTimers() {
    if (this.ytProgressTimer !== null) {
      window.clearInterval(this.ytProgressTimer);
      this.ytProgressTimer = null;
    }
    if (this.ytAutoplayTimer !== null) {
      window.clearTimeout(this.ytAutoplayTimer);
      this.ytAutoplayTimer = null;
    }
  }

  public isUsingYtIframe(): boolean {
    return this.usingYtIframe && Boolean(this.currentYtVideoId);
  }

  public getCurrentYtVideoId(): string | null {
    return this.currentYtVideoId;
  }

  public getYtQualityPreference(): YtQualityPreference {
    return this.ytPreferredQuality;
  }

  public getAudioQualityPreference(): AudioQualityPreference {
    try {
      const saved = localStorage.getItem(AUDIO_QUALITY_PREF_KEY);
      if (saved === 'lossless' || saved === 'high' || saved === 'normal' || saved === 'low' || saved === 'auto') {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'auto';
  }

  public setAudioQualityPreference(quality: AudioQualityPreference) {
    try {
      localStorage.setItem(AUDIO_QUALITY_PREF_KEY, quality);
    } catch {
      // Ignore storage error
    }
  }

  public getYtPlaybackQuality(): string {
    try {
      const live = this.ytPlayer?.getPlaybackQuality?.();
      if (live && live !== 'unknown') {
        this.ytCurrentQuality = live;
      }
    } catch {
      // Ignore transient API error
    }
    return this.ytCurrentQuality || this.ytPreferredQuality;
  }

  public getAvailableYtQualities(): string[] {
    try {
      const levels = this.ytPlayer?.getAvailableQualityLevels?.();
      if (Array.isArray(levels) && levels.length) {
        this.ytAvailableQualities = levels.filter((q) => q && q !== 'unknown' && q !== 'auto');
      }
    } catch {
      // Ignore transient API error
    }
    return this.ytAvailableQualities;
  }

  private applyPreferredYtQuality() {
    if (!this.ytPlayer || !this.ytPlayerReady) return;
    try {
      const target = this.ytPreferredQuality === 'auto' ? 'large' : this.ytPreferredQuality;
      const available = this.getAvailableYtQualities();
      let chosen: string = target;
      if (available.length && !available.includes(target)) {
        const prefIdx = YT_QUALITY_ORDER.indexOf(target as YtQualityPreference);
        const fallback = YT_QUALITY_ORDER.slice(Math.max(0, prefIdx)).find((q) => available.includes(q));
        chosen = fallback || available[0] || target;
      }
      if (this.ytPreferredQuality !== 'auto') {
        this.ytPlayer.setPlaybackQualityRange?.(chosen, chosen);
        this.ytPlayer.setPlaybackQuality?.(chosen);
      } else {
        this.ytPlayer.setPlaybackQuality?.('large');
      }
      this.ytCurrentQuality = this.ytPlayer.getPlaybackQuality?.() || chosen;
      this.onYtQualityChange?.(this.ytCurrentQuality, available);
    } catch {
      // Ignore unsupported YT quality call
    }
  }

  public setYtVideoQuality(quality: YtQualityPreference) {
    this.ytPreferredQuality = quality;
    try {
      localStorage.setItem(YT_QUALITY_PREF_KEY, quality);
    } catch {
      // Ignore storage error
    }
    if (quality !== 'auto') {
      this.ytCurrentQuality = quality;
    }
    this.applyPreferredYtQuality();
    this.onYtQualityChange?.(this.getYtPlaybackQuality(), this.getAvailableYtQualities());
  }

  public setYtVideoPresentation(opts: YtVideoPresentationOptions) {
    this.ytPresentation = opts;
    if (typeof document === 'undefined') return;
    const host = this.ensureYtHostMount()?.parentElement;
    if (!host) return;
    const mount = document.getElementById('melodic-yt-player-mount') || (host.firstElementChild as HTMLElement | null);

    if (!opts.visible || !opts.rect || opts.rect.width < 16 || opts.rect.height < 16) {
      // Park unobtrusively without display:none/visibility:hidden so audio NEVER pauses in background
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.top = 'auto';
      host.style.left = 'auto';
      host.style.right = '0';
      host.style.bottom = '0';
      host.style.width = '240px';
      host.style.height = '135px';
      host.style.opacity = '0.002';
      host.style.borderRadius = '0px';
      host.style.pointerEvents = 'none';
      host.style.zIndex = '-1';
      host.style.overflow = 'hidden';
      host.style.backgroundColor = 'transparent';
      if (mount) {
        mount.style.position = 'static';
        mount.style.width = '100%';
        mount.style.height = '100%';
        mount.style.transform = 'none';
        mount.style.clipPath = '';
        mount.style.top = '';
        mount.style.left = '';
      }
      return;
    }

    const { rect, cropMode = 'cover', rotated = false, borderRadius = 0, zIndex = 58 } = opts;
    host.removeAttribute('aria-hidden');
    host.style.position = 'fixed';
    host.style.top = `${Math.round(rect.top)}px`;
    host.style.left = `${Math.round(rect.left)}px`;
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.width = `${Math.round(rect.width)}px`;
    host.style.height = `${Math.round(rect.height)}px`;
    host.style.opacity = '1';
    host.style.borderRadius = `${Math.max(0, borderRadius)}px`;
    host.style.pointerEvents = 'none';
    host.style.zIndex = String(zIndex);
    host.style.overflow = 'hidden';
    host.style.backgroundColor = '#000000';

    // Exact 16:9 crop ("Recortado"/cover) or fit ("Completo"/contain) scaling — also forces high-res HD stream!
    const videoAspect = 16 / 9;
    const effW = rotated ? rect.height : rect.width;
    const effH = rotated ? rect.width : rect.height;
    let drawW = effW;
    let drawH = effH;
    if (cropMode === 'cover') {
      if (effW / effH < videoAspect) {
        drawH = effH;
        drawW = Math.ceil(effH * videoAspect) + 2;
      } else {
        drawW = effW;
        drawH = Math.ceil(effW / videoAspect) + 2;
      }
    } else {
      if (effW / effH > videoAspect) {
        drawH = effH;
        drawW = Math.round(effH * videoAspect);
      } else {
        drawW = effW;
        drawH = Math.round(effW / videoAspect);
      }
    }

    // Add lossless vertical letterbox bleed when width fits so YouTube's native top channel bar
    // and bottom-right watermark live outside the clipped 16:9 frame (zero zoom/crop on the video).
    const hideVerticalChrome = drawW <= effW + 8;
    const chromePadY = hideVerticalChrome ? 80 : 0;
    const mountH = Math.round(drawH) + chromePadY * 2;
    const mountW = Math.round(drawW);

    if (mount) {
      mount.style.position = 'absolute';
      mount.style.top = '50%';
      mount.style.left = '50%';
      mount.style.width = `${mountW}px`;
      mount.style.height = `${mountH}px`;
      mount.style.clipPath = chromePadY > 0 ? `inset(${chromePadY}px 0px ${chromePadY}px 0px)` : 'none';
      mount.style.transform = rotated
        ? 'translate(-50%, -50%) rotate(90deg)'
        : 'translate(-50%, -50%)';
    }

    try {
      const targetW = Math.max(640, mountW);
      const targetH = Math.max(360, mountH);
      this.ytPlayer?.setSize?.(targetW, targetH);
    } catch {
      // Ignore setSize errors before ready
    }
    this.applyPreferredYtQuality();
  }

  public async switchToYtVideoAtCurrentTime(
    videoId: string,
    meta?: { title?: string; artist?: string; duration?: number }
  ): Promise<boolean> {
    if (!videoId) return false;
    if (this.usingYtIframe && this.currentYtVideoId === videoId) {
      this.applyPreferredYtQuality();
      this.onYtModeChange?.(true, videoId);
      return true;
    }
    const resumeAt = Math.max(0, Math.floor(this.getCurrentTime() || this.lastPlaybackPosition || 0));
    const wasPlaying = this.isPlaying || !this.userInitiatedPause;
    const seq = ++this.activeLoadSeq;
    this.isLoadingNewTrack = true;
    await this.playViaYtIframe(videoId, seq, meta, resumeAt, wasPlaying);
    return this.usingYtIframe && this.currentYtVideoId === videoId;
  }

  private stopYtIframe() {
    const wasActive = this.usingYtIframe;
    this.usingYtIframe = false;
    this.currentYtVideoId = null;
    this.currentYtMeta = null;
    this.clearYtTimers();
    try {
      this.ytPlayer?.pauseVideo?.();
      this.ytPlayer?.stopVideo?.();
    } catch {
      // Ignore YT player stop errors
    }
    this.onYtAutoplayBlocked?.(false);
    if (wasActive) {
      this.onYtModeChange?.(false, null);
    }
    this.emitEqStatus();
  }

  private ensureYtHostMount(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    let host = document.getElementById('melodic-yt-iframe-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'melodic-yt-iframe-host';
      host.setAttribute('aria-hidden', 'true');
      host.tabIndex = -1;
      host.style.position = 'fixed';
      host.style.right = '0';
      host.style.bottom = '0';
      host.style.width = '240px';
      host.style.height = '135px';
      host.style.opacity = '0.002';
      host.style.pointerEvents = 'none';
      host.style.userSelect = 'none';
      host.style.contain = 'layout style';
      host.style.zIndex = '-1';
      host.style.overflow = 'hidden';
      const mount = document.createElement('div');
      mount.id = 'melodic-yt-player-mount';
      mount.style.width = '100%';
      mount.style.height = '100%';
      host.appendChild(mount);
      document.body.appendChild(host);
    }
    let mount = document.getElementById('melodic-yt-player-mount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'melodic-yt-player-mount';
      mount.style.width = '100%';
      mount.style.height = '100%';
      host.appendChild(mount);
    }
    return mount;
  }

  private startYtProgressPolling(seq: number) {
    if (this.ytProgressTimer !== null) {
      window.clearInterval(this.ytProgressTimer);
    }
    this.ytProgressTimer = window.setInterval(() => {
      if (!this.usingYtIframe || seq !== this.activeLoadSeq || !this.ytPlayerReady) {
        this.clearYtTimers();
        return;
      }
      try {
        const curr = Number(this.ytPlayer?.getCurrentTime?.() || 0);
        const dur = Number(this.ytPlayer?.getDuration?.() || 0);
        this.onTimeUpdate?.(Number.isFinite(curr) ? curr : 0, Number.isFinite(dur) ? dur : 0);
        this.syncPositionAndNative(false);
      } catch {
        // Ignore transient YT polling read error
      }
    }, 300);
  }

  private async ensureYtPlayer(initialVideoId: string): Promise<boolean> {
    if (this.ytPlayer && this.ytPlayerReady) return true;
    if (this.ytPlayerInitPromise) return this.ytPlayerInitPromise;

    this.ytPlayerInitPromise = (async () => {
      const YT = await ensureYtIframeApi();
      const mount = this.ensureYtHostMount();
      if (!YT?.Player || !mount) return false;

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = window.setTimeout(() => done(false), 7500);

        try {
          const originParam =
            typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)
              ? window.location.origin
              : undefined;
          this.ytPlayer = new YT.Player(mount, {
            width: '100%',
            height: '100%',
            videoId: initialVideoId,
            host: 'https://www.youtube.com',
            playerVars: {
              autoplay: 1,
              cc_load_policy: 0,
              controls: 0,
              disablekb: 1,
              enablejsapi: 1,
              fs: 0,
              iv_load_policy: 3,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              vq: this.ytPreferredQuality === 'auto' ? 'large' : this.ytPreferredQuality,
              ...(originParam ? { origin: originParam } : {}),
            },
            events: {
              onReady: (ev) => {
                window.clearTimeout(timer);
                this.ytPlayerReady = true;
                this.ytPlayer = ev.target;
                try {
                  const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
                  const duckGain = this.focusDucked ? 0.35 : 1.0;
                  ev.target.setVolume?.(Math.round(this.volume * normGain * duckGain * 100));
                } catch {
                  // Ignore volume init error
                }
                if (this.ytPresentation.visible) {
                  this.setYtVideoPresentation(this.ytPresentation);
                }
                this.applyPreferredYtQuality();
                done(true);
              },
              onPlaybackQualityChange: (ev) => {
                if (ev?.data && ev.data !== 'unknown') {
                  this.ytCurrentQuality = ev.data;
                  this.onYtQualityChange?.(this.ytCurrentQuality, this.getAvailableYtQualities());
                }
              },
              onStateChange: (ev) => {
                if (!this.usingYtIframe || this.ytLoadSeq !== this.activeLoadSeq) return;
                const state = ev.data;
                // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 3 = BUFFERING, -1 = UNSTARTED, 5 = CUED
                if (state === 1) {
                  if (this.ytAutoplayTimer !== null) {
                    window.clearTimeout(this.ytAutoplayTimer);
                    this.ytAutoplayTimer = null;
                  }
                  this.isLoadingNewTrack = false;
                  this.wasInterrupted = false;
                  this.focusPaused = false;
                  this.onYtAutoplayBlocked?.(false);
                  this.isPlaying = true;
                  this.onPlayStateChange?.(true);
                  this.applyPreferredYtQuality();
                  this.syncPositionAndNative(true);
                  this.startYtProgressPolling(this.ytLoadSeq);
                } else if (state === 2) {
                  if (Date.now() < this.ytIgnorePauseUntil) return;
                  if (!this.userInitiatedPause) {
                    this.wasInterrupted = true;
                  }
                  if (this.isAppHiddenOrLeaving() && !this.userInitiatedPause) {
                    this.rescueYtIframeInBackground();
                    return;
                  }
                  this.isPlaying = false;
                  this.onPlayStateChange?.(false);
                  this.syncPositionAndNative(true);
                } else if (state === 0) {
                  if (Date.now() < this.ytIgnorePauseUntil) return;
                  this.wasInterrupted = false;
                  this.focusPaused = false;
                  this.isPlaying = false;
                  this.onPlayStateChange?.(false);
                  this.syncPositionAndNative(true);
                  this.onTrackEnd?.();
                } else if (state === 3) {
                  if (this.ytAutoplayTimer !== null) {
                    window.clearTimeout(this.ytAutoplayTimer);
                    this.ytAutoplayTimer = null;
                  }
                  this.onYtAutoplayBlocked?.(false);
                }
              },
              onError: (ev) => {
                if (!this.usingYtIframe || this.ytLoadSeq !== this.activeLoadSeq) return;
                const ytId = this.currentYtVideoId;
                const fallbackMeta = this.currentYtMeta;
                const seqAtErr = this.ytLoadSeq;
                this.clearYtTimers();
                if (!ytId) return;
                void this.recoverUnplayableYtWithPreview(ytId, fallbackMeta, seqAtErr, ev.data);
              },
            },
          });
        } catch {
          window.clearTimeout(timer);
          done(false);
        }
      });
    })();

    const ok = await this.ytPlayerInitPromise;
    if (!ok) {
      this.ytPlayerInitPromise = null;
    }
    return ok;
  }

  private async recoverUnplayableYtWithPreview(
    ytId: string,
    meta: { title?: string; artist?: string; duration?: number } | null,
    seq: number,
    code: number
  ) {
    // 1. Try full-length backup audio (SoundCloud w/ access token, Saavn, Audius)
    const fullResolved = await this.tryResolveFallbackStream(ytId, meta, false);
    if (seq !== this.activeLoadSeq) return;
    if (fullResolved?.url) {
      this.stopYtIframe();
      this.fallbackYtIdOnStreamError = ytId;
      this.fallbackYtMetaOnStreamError = meta;
      this.playDirectAudioUrl(fullResolved.url, fullResolved.codec, undefined, seq);
      return;
    }

    // 2. Only allow 30s previews (Deezer/iTunes) when user explicitly opted in
    if (this.allowPreviews) {
      const previewResolved = await this.tryResolveFallbackStream(ytId, meta, true);
      if (seq !== this.activeLoadSeq) return;
      if (previewResolved?.url) {
        this.stopYtIframe();
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = meta;
        this.playDirectAudioUrl(previewResolved.url, previewResolved.codec, undefined, seq);
        return;
      }
    }

    this.stopYtIframe();
    this.failUnplayableYtTrack(ytId, code);
  }

  private async playViaYtIframe(
    videoId: string,
    seq: number,
    meta?: { title?: string; artist?: string; duration?: number },
    startSeconds = 0,
    autoPlay = true
  ) {
    this.audio.pause();
    this.plainAudio.pause();
    this.usingPlainAudio = false;
    this.usingYtIframe = true;
    this.currentYtVideoId = videoId;
    this.currentYtMeta = meta || null;
    this.ytLoadSeq = seq;
    this.ytIgnorePauseUntil = Date.now() + 900;
    this.setCodec('YouTube');
    this.onYtModeChange?.(true, videoId);
    this.emitEqStatus();

    const ready = await this.ensureYtPlayer(videoId);
    if (seq !== this.activeLoadSeq) return;
    if (!ready || !this.ytPlayer) {
      await this.recoverUnplayableYtWithPreview(videoId, meta || null, seq, 150);
      return;
    }

    try {
      const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
      const duckGain = this.focusDucked ? 0.35 : 1.0;
      this.ytPlayer.setVolume?.(Math.round(this.volume * normGain * duckGain * 100));
      const suggestedQuality = this.ytPreferredQuality === 'auto' ? 'large' : this.ytPreferredQuality;
      this.ytPlayer.loadVideoById?.({
        videoId,
        startSeconds: Math.max(0, startSeconds),
        suggestedQuality,
      });
      this.applyPreferredYtQuality();
      if (this.ytPresentation.visible) {
        this.setYtVideoPresentation(this.ytPresentation);
      }
      if (autoPlay) {
        this.ytPlayer.playVideo?.();
        this.isPlaying = true;
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
      } else {
        this.ytPlayer.pauseVideo?.();
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
      }

      if (this.ytAutoplayTimer !== null) {
        window.clearTimeout(this.ytAutoplayTimer);
      }
      if (autoPlay) {
        this.ytAutoplayTimer = window.setTimeout(() => {
          if (!this.usingYtIframe || seq !== this.activeLoadSeq) return;
          const st = this.ytPlayer?.getPlayerState?.();
          // If still unstarted (-1) or cued (5) after 2.4s, prompt user tap to resume
          if (st === -1 || st === 5) {
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.onYtAutoplayBlocked?.(true);
          }
        }, 2400);
      }
    } catch {
      await this.recoverUnplayableYtWithPreview(videoId, meta || null, seq, 150);
    }
  }

  private bindElementEvents(el: HTMLAudioElement, isPlain: boolean) {
    el.addEventListener('play', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.isLoadingNewTrack = false;
        this.userInitiatedPause = false;
        this.wasInterrupted = false;
        this.bgAudioAutoResumeCount = 0;
        this.isPlaying = true;
        this.onYtAutoplayBlocked?.(false);
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
        if (!isPlain && this.audioCtx && this.audioCtx.state !== 'running') {
          const playSeq = this.activeLoadSeq;
          this.audioCtx.resume().then(() => {
            this.emitEqStatus();
          }).catch(() => {});
          // Only hand off to plainAudio if genuinely in background with suspended AudioContext
          if (this.isStrictBackground()) {
            window.setTimeout(() => {
              if (
                playSeq === this.activeLoadSeq &&
                !this.usingYtIframe &&
                !this.usingPlainAudio &&
                !el.paused &&
                this.isStrictBackground() &&
                this.audioCtx &&
                this.audioCtx.state !== 'running'
              ) {
                this.handoffWebAudioToPlainInBackground();
              }
            }, 90);
          }
        }
        this.emitEqStatus();
      }
    });
    el.addEventListener('loadedmetadata', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.syncPositionAndNative(true);
        if (this.remoteContentLength > 0) {
          const dur = Number.isFinite(el.duration) ? el.duration : 0;
          if (dur > 1 && this.currentCodec && !this.currentCodec.includes('kbps')) {
            const kbps = Math.round((this.remoteContentLength * 8) / 1000 / dur);
            if (kbps >= 32 && kbps <= 2000) {
              this.setCodec(`${this.currentCodec} · ${kbps} kbps`);
            }
          }
        }
      }
    });
    el.addEventListener('pause', () => {
      if (this.isLoadingNewTrack || this.nativeBgActive) return;
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        if (Number.isFinite(el.currentTime) && el.currentTime > 0) {
          this.lastPlaybackPosition = el.currentTime;
        }
        if (!this.userInitiatedPause && !el.ended) {
          this.wasInterrupted = true;
        }
        // WebView/mobile browsers can emit a transient pause right before or during background transition.
        // Hand off natively on Android APK, or retry cleanly without dropping keep-alive state.
        if (
          this.isAppHiddenOrLeaving() &&
          !this.userInitiatedPause &&
          !el.ended &&
          this.isPlaying
        ) {
          if (isAndroidApkRuntime()) {
            const nativeSource = this.getNativePlayableSource();
            if (nativeSource) {
              this.handoffToNativeBackground(nativeSource);
              return;
            }
          }
          if (this.bgAudioAutoResumeCount < 6) {
            this.bgAudioAutoResumeCount++;
            if (!isPlain) {
              this.handoffWebAudioToPlainInBackground();
            } else {
              window.setTimeout(() => {
                if (this.usingPlainAudio && !this.userInitiatedPause && !this.nativeBgActive && !el.ended) {
                  el.play().catch(() => {
                    this.syncPositionAndNative(true);
                  });
                }
              }, 120);
            }
            return;
          }
        }
        this.isPlaying = false;
        if (this.userInitiatedPause || el.ended) {
          this.stopBackgroundKeepAlive();
        }
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
      }
    });
    el.addEventListener('ended', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.wasInterrupted = false;
        this.isPlaying = false;
        this.stopBackgroundKeepAlive();
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        this.onTrackEnd?.();
      }
    });
    el.addEventListener('timeupdate', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        if (Number.isFinite(el.currentTime) && el.currentTime > 0) {
          this.lastPlaybackPosition = el.currentTime;
        }
        this.onTimeUpdate?.(el.currentTime || 0, dur);
        this.syncPositionAndNative(false);
      }
    });
    el.addEventListener('error', () => {
      if (this.usingPlainAudio !== isPlain || this.usingYtIframe || !el.getAttribute('src')) return;
      const seqAtErr = this.activeLoadSeq;

      if (!isPlain && this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }

      if (isPlain && this.plainProxyFallbackUrl) {
        const proxyUrl = this.plainProxyFallbackUrl;
        this.plainProxyFallbackUrl = null;
        this.playOnPlainAudio(proxyUrl);
        return;
      }

      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        const ytMeta = this.fallbackYtMetaOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.fallbackYtMetaOnStreamError = null;
        void this.playViaYtIframe(ytId, seqAtErr, ytMeta || undefined);
        return;
      }

      if (
        !el.src.startsWith('blob:') &&
        this.fallbackMetaOnStreamError &&
        this.streamAutoRecoverSeq !== seqAtErr &&
        (this.fallbackMetaOnStreamError.title || this.fallbackMetaOnStreamError.artist)
      ) {
        this.streamAutoRecoverSeq = seqAtErr;
        const metaRec = this.fallbackMetaOnStreamError;
        this.fallbackMetaOnStreamError = null;
        void this.tryAutoRecoverViaYouTube(metaRec, seqAtErr, el);
        return;
      }

      if (el.src.startsWith('blob:') && this.localRecoverySeq !== seqAtErr && this.onLocalRecoveryNeeded) {
        this.localRecoverySeq = seqAtErr;
        const failedSrc = el.src;
        void this.onLocalRecoveryNeeded(failedSrc).then((recoveredUrl) => {
          if (seqAtErr !== this.activeLoadSeq) return;
          if (recoveredUrl) {
            this.playDirectAudioUrl(recoveredUrl, this.currentCodec || undefined, undefined, seqAtErr);
          } else {
            this.isLoadingNewTrack = false;
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.onError?.('Archivo local expirado o inaccesible; usa Recuperar en Biblioteca');
          }
        });
        return;
      }

      if (seqAtErr !== this.activeLoadSeq) return;
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      if (!this.userInitiatedPause) {
        this.wasInterrupted = true;
      }
      this.onPlayStateChange?.(false);
      this.syncPositionAndNative(true);
      this.onError?.(formatMediaElementError(el, el.src.startsWith('blob:')));
    });
  }

  private bindHtmlAudioEvents() {
    this.bindElementEvents(this.audio, false);
    this.bindElementEvents(this.plainAudio, true);
  }

  private setupMediaSessionHandlers() {
    if (this.mediaSessionEnabled && typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
        ['play', () => this.play()],
        ['pause', () => this.pause()],
        ['stop', () => this.pause()],
        ['nexttrack', () => this.onNextTrackAction?.()],
        ['previoustrack', () => this.onPrevTrackAction?.()],
        [
          'seekto',
          (details) => {
            if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
              this.seek(Math.max(0, details.seekTime));
            }
          },
        ],
        [
          'seekbackward',
          (details) => {
            const offset = details.seekOffset || 10;
            this.seek(Math.max(0, this.getCurrentTime() - offset));
          },
        ],
        [
          'seekforward',
          (details) => {
            const offset = details.seekOffset || 10;
            const dur = this.getDuration();
            const target = this.getCurrentTime() + offset;
            this.seek(dur > 0 ? Math.min(dur, target) : target);
          },
        ],
      ];
      for (const [action, handler] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // Ignore unsupported actions
        }
      }
    }
  }

  public setMediaSessionEnabled(enabled: boolean) {
    this.mediaSessionEnabled = enabled;
    if (enabled) {
      this.setupMediaSessionHandlers();
      this.applyMediaMetadata();
      return;
    }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      for (const action of [
        'play',
        'pause',
        'stop',
        'nexttrack',
        'previoustrack',
        'seekto',
        'seekbackward',
        'seekforward',
      ] as const) {
        navigator.mediaSession.setActionHandler(action, null);
      }
    } catch {
      // Ignore unsupported actions
    }
  }

  public initWebAudio() {
    if (this.audioCtx || this.webAudioFailed) return;
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
      this.audioCtx.onstatechange = () => {
        this.emitEqStatus();
        if (
          this.isPlaying &&
          !this.usingYtIframe &&
          !this.usingPlainAudio &&
          this.audioCtx &&
          this.audioCtx.state !== 'running'
        ) {
          const isBg = this.isStrictBackground();
          this.audioCtx.resume().catch(() => {
            if (isBg) this.handoffWebAudioToPlainInBackground();
          });
          if (isBg) {
            window.setTimeout(() => {
              if (
                this.isPlaying &&
                !this.usingYtIframe &&
                !this.usingPlainAudio &&
                this.isStrictBackground() &&
                this.audioCtx &&
                this.audioCtx.state !== 'running'
              ) {
                this.handoffWebAudioToPlainInBackground();
              }
            }, 80);
          }
        }
      };
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      this.preampNode = this.audioCtx.createGain();
      this.preampNode.gain.value = this.eqEnabled ? Math.pow(10, this.preampDb / 20) : 1;

      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.audioCtx!.createBiquadFilter();
        const isEdge = idx === 0 || idx === EQ_FREQUENCIES.length - 1;
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        // 1/3-octave constant-Q (~4.318) prevents adjacent band summing peaks on 32-band DSP
        f.Q.value = isEdge ? 0.707 : 4.32;
        f.gain.value = this.eqEnabled ? this.customGains[idx] || 0 : 0;
        return f;
      });

      // Explicit stereo bus guarantees mono (1-channel) audio upmixes cleanly into L+R
      this.stereoBusNode = this.audioCtx.createGain();
      this.stereoBusNode.channelCount = 2;
      this.stereoBusNode.channelCountMode = 'explicit';
      this.stereoBusNode.channelInterpretation = 'speakers';

      this.splitterNode = this.audioCtx.createChannelSplitter(2);
      this.mergerNode = this.audioCtx.createChannelMerger(2);

      this.soxFilterNode = this.audioCtx.createBiquadFilter();
      this.soxFilterNode.type = 'lowpass';
      this.soxFilterNode.Q.value = 0.707;

      this.limiterNode = this.audioCtx.createDynamicsCompressor();
      this.limiterNode.threshold.value = -0.5;
      this.limiterNode.knee.value = 1.5;
      this.limiterNode.ratio.value = 16;
      this.limiterNode.attack.value = 0.002;
      this.limiterNode.release.value = 0.08;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;
      this.freqBuffer = new Uint8Array(this.analyser.frequencyBinCount);

      let prev: AudioNode = this.sourceNode;
      prev.connect(this.preampNode);
      prev = this.preampNode;
      for (const f of this.filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(this.stereoBusNode);
      this.applyChannelRouting();
      this.soxFilterNode.connect(this.limiterNode);
      this.limiterNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.applySoxFilter();
    } catch {
      this.webAudioFailed = true;
    }
  }

  private applyChannelRouting() {
    if (!this.stereoBusNode || !this.soxFilterNode || !this.splitterNode || !this.mergerNode) return;
    try {
      this.stereoBusNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      this.splitterNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      this.mergerNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }

    if (this.monoPlayback) {
      this.stereoBusNode.connect(this.splitterNode);
      this.splitterNode.connect(this.mergerNode, 0, 0);
      this.splitterNode.connect(this.mergerNode, 1, 0);
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 1);
      this.mergerNode.connect(this.soxFilterNode);
    } else if (this.stereoSwap) {
      this.stereoBusNode.connect(this.splitterNode);
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 0);
      this.mergerNode.connect(this.soxFilterNode);
    } else {
      // Direct stereo bypasses ChannelSplitter/Merger overhead cleanly
      this.stereoBusNode.connect(this.soxFilterNode);
    }
  }

  private applySoxFilter() {
    if (!this.soxFilterNode || !this.audioCtx) return;
    const nyquist = (this.audioCtx.sampleRate || 48000) * 0.5;
    const ratio = Math.max(1, Math.min(100, this.soxCutoffRatio));
    const cutoffHz = Math.min(nyquist - 200, Math.max(12000, nyquist * (0.72 + 0.27 * (ratio / 100))));
    this.soxFilterNode.frequency.value = cutoffHz;
  }

  public setDspOptions(opts: {
    monoPlayback?: boolean;
    stereoSwap?: boolean;
    soxCutoffRatio?: number;
    audioDriver?: 'webaudio' | 'html5' | 'direct';
  }) {
    let routingChanged = false;
    if (typeof opts.monoPlayback === 'boolean' && opts.monoPlayback !== this.monoPlayback) {
      this.monoPlayback = opts.monoPlayback;
      routingChanged = true;
    }
    if (typeof opts.stereoSwap === 'boolean' && opts.stereoSwap !== this.stereoSwap) {
      this.stereoSwap = opts.stereoSwap;
      routingChanged = true;
    }
    if (typeof opts.soxCutoffRatio === 'number') {
      this.soxCutoffRatio = opts.soxCutoffRatio;
      this.applySoxFilter();
    }
    const prevDriver = this.preferredDriver;
    if (opts.audioDriver) {
      this.preferredDriver = opts.audioDriver;
    }
    if (routingChanged) {
      this.applyChannelRouting();
    }
    if (opts.audioDriver && opts.audioDriver !== prevDriver && this.hasActiveSource() && !this.usingYtIframe && !this.nativeBgActive) {
      if (opts.audioDriver === 'html5' && !this.usingPlainAudio) {
        const targetUrl = String(this.lastDirectSrc || this.audio.currentSrc || this.audio.src || '').trim();
        if (targetUrl) {
          this.playOnPlainAudio(targetUrl, this.getCurrentTime(), true);
        }
      } else if (opts.audioDriver !== 'html5' && this.usingPlainAudio) {
        this.promotePlainToWebAudioIfPossible();
      }
    }
    this.emitEqStatus();
  }

  public setAudioFocusDuck(ducked: boolean) {
    this.focusDucked = ducked;
    this.setVolume(this.volume);
  }

  public async detectOutputDevices(): Promise<Array<{ deviceId: string; label: string }>> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d) => ({ deviceId: d.deviceId, label: d.label || 'System Output' }));
    } catch {
      return [];
    }
  }

  private unlockAudioContext() {
    this.primeBackgroundAudioElements();
    this.initWebAudio();
    if (this.audioCtx?.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  private failUnplayableYtTrack(ytId: string, code = 150) {
    this.isLoadingNewTrack = false;
    this.stopYtIframe();
    this.audio.pause();
    this.plainAudio.pause();
    this.isPlaying = false;
    this.onPlayStateChange?.(false);
    this.onTimeUpdate?.(0, 0);
    if (this.onYtError) this.onYtError(ytId, code);
    else this.onError?.('Track stream not found');
  }

  private playOnPlainAudio(src: string, seekTime = 0, keepPrimaryUntilPlaying = false) {
    const cleanSrc = src.trim();
    const seqAtStart = this.activeLoadSeq;
    this.stopYtIframe();
    this.usingPlainAudio = true;
    this.emitEqStatus();
    const isAlreadyProxied = isProxiedStreamUrl(cleanSrc);
    const isRemoteHttp =
      /^https?:\/\//i.test(cleanSrc) &&
      !isLoopbackHttpUrl(cleanSrc) &&
      !isAlreadyProxied;
    const routeThroughProxyNow = isRemoteHttp && isMixedContentHttpUrl(cleanSrc);
    const effectiveSrc = routeThroughProxyNow
      ? resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(cleanSrc)}`)
      : cleanSrc;
    this.lastDirectSrc = routeThroughProxyNow ? cleanSrc : effectiveSrc;
    if (!keepPrimaryUntilPlaying) {
      this.audio.pause();
    }
    this.plainAudio.removeAttribute('crossorigin');
    this.plainProxyFallbackUrl =
      isRemoteHttp && !routeThroughProxyNow
        ? resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(cleanSrc)}`)
        : null;
    const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    this.plainAudio.volume = this.volume * normGain * duckGain;
    this.plainAudio.src = effectiveSrc;
    this.applyPlaybackRateToElement(this.plainAudio);
    this.plainAudio.load();
    if (seekTime > 0) {
      const applySeek = () => {
        try {
          this.plainAudio.currentTime = seekTime;
        } catch {
          // Ignore seek failure on non-seekable streams
        }
      };
      if (this.plainAudio.readyState >= 1) {
        applySeek();
      } else {
        this.plainAudio.addEventListener('loadedmetadata', applySeek, { once: true });
      }
    }
    this.plainAudio
      .play()
      .then(() => {
        if (keepPrimaryUntilPlaying) {
          this.audio.pause();
        }
      })
      .catch((err: unknown) => {
        if (seqAtStart !== this.activeLoadSeq) return;
        const name = (err as { name?: string })?.name || '';
        if (name === 'AbortError') return;
        if (keepPrimaryUntilPlaying && !this.audio.paused) {
          // Keep the original audio element running if background handoff was blocked
          this.usingPlainAudio = false;
          return;
        }
        if (name === 'NotAllowedError') {
          this.isLoadingNewTrack = false;
          if (!this.isAppHiddenOrLeaving()) {
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.onYtAutoplayBlocked?.(true);
          } else {
            this.wasInterrupted = true;
            this.syncPositionAndNative(true);
          }
          return;
        }
        if (this.plainProxyFallbackUrl) {
          const proxyUrl = this.plainProxyFallbackUrl;
          this.plainProxyFallbackUrl = null;
          this.playOnPlainAudio(proxyUrl, seekTime);
          return;
        }
        if (this.fallbackYtIdOnStreamError) {
          const ytId = this.fallbackYtIdOnStreamError;
          const ytMeta = this.fallbackYtMetaOnStreamError;
          this.fallbackYtIdOnStreamError = null;
          this.fallbackYtMetaOnStreamError = null;
          void this.playViaYtIframe(ytId, this.activeLoadSeq, ytMeta || undefined);
          return;
        }
        if (
          !effectiveSrc.startsWith('blob:') &&
          this.fallbackMetaOnStreamError &&
          this.streamAutoRecoverSeq !== seqAtStart &&
          (this.fallbackMetaOnStreamError.title || this.fallbackMetaOnStreamError.artist)
        ) {
          this.streamAutoRecoverSeq = seqAtStart;
          const metaRec = this.fallbackMetaOnStreamError;
          this.fallbackMetaOnStreamError = null;
          void this.tryAutoRecoverViaYouTube(metaRec, seqAtStart, this.plainAudio);
          return;
        }
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onError?.(formatMediaElementError(this.plainAudio, effectiveSrc.startsWith('blob:')));
      });
  }

  private async tryAutoRecoverViaYouTube(
    meta: { title?: string; artist?: string; duration?: number },
    seq: number,
    failedEl: HTMLAudioElement
  ) {
    try {
      const q = `${meta.title || ''} ${meta.artist || ''}`.trim();
      if (q) {
        const searchData = await safeApiFetchJson<{
          tracks?: Array<{ youtubeId?: string | null; title?: string; artist?: string; duration?: number }>;
        }>(`/api/search?q=${encodeURIComponent(q)}&platform=youtube`, { timeoutMs: 6500 });
        if (seq !== this.activeLoadSeq) return;
        const match = (searchData?.tracks || []).find((t) => Boolean(t?.youtubeId));
        if (match?.youtubeId) {
          await this.playViaYtIframe(match.youtubeId, seq, {
            title: meta.title || match.title,
            artist: meta.artist || match.artist,
            duration: meta.duration || match.duration,
          });
          return;
        }
      }
    } catch {
      // Fall through to showing real error below
    }
    if (seq !== this.activeLoadSeq) return;
    this.isLoadingNewTrack = false;
    this.isPlaying = false;
    if (!this.userInitiatedPause) {
      this.wasInterrupted = true;
    }
    this.onPlayStateChange?.(false);
    this.syncPositionAndNative(true);
    this.onError?.(formatMediaElementError(failedEl, failedEl.src.startsWith('blob:')));
  }

  private probeRemoteCodec(url: string, seq: number) {
    if (/saavncdn\.com/i.test(url)) {
      if (/_320\.mp4/i.test(url)) {
        this.setCodec('AAC · 320 kbps');
        return;
      }
      if (/_160\.mp4/i.test(url)) {
        this.setCodec('AAC · 160 kbps');
        return;
      }
    }
    void safeApiFetchJson<{
      contentType?: string;
      bitrateKbps?: number;
      sampleRateHz?: number;
      contentLength?: number;
    }>(`/api/audio-meta?url=${encodeURIComponent(url)}`, { timeoutMs: 2800 })
      .then((info) => {
        if (!info || seq !== this.activeLoadSeq) return;
        this.remoteContentLength = info.contentLength || 0;
        const base = codecFromMimeOrUrl(info.contentType, url);
        const parts = [base];
        if (info.bitrateKbps) {
          parts.push(`${info.bitrateKbps} kbps`);
        } else if (info.contentLength && this.getDuration() > 1) {
          const calcKbps = Math.round((info.contentLength * 8) / 1000 / this.getDuration());
          if (calcKbps >= 32 && calcKbps <= 2000) parts.push(`${calcKbps} kbps`);
        }
        const sr = info.sampleRateHz || this.audioCtx?.sampleRate || 0;
        if (sr >= 8000) {
          parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
        }
        this.setCodec(parts.join(' · '));
      })
      .catch(() => {});
  }

  private async tryResolveFallbackStream(
    ytId: string,
    meta: { title?: string; artist?: string; duration?: number } | null | undefined,
    allowPreviewFallback: boolean
  ): Promise<{ url: string; codec?: string } | null> {
    const effectiveAllowPreviews = allowPreviewFallback && this.allowPreviews;
    if (!meta?.title && !meta?.artist) return null;

    // Always try server-side backup resolver first (SoundCloud with access token -> Saavn -> Audius)
    const apiParams = new URLSearchParams();
    if (ytId) apiParams.set('videoId', ytId);
    if (effectiveAllowPreviews) apiParams.set('allowPreviews', '1');
    if (meta?.title) apiParams.set('title', meta.title);
    if (meta?.artist) apiParams.set('artist', meta.artist);
    if (typeof meta?.duration === 'number' && meta.duration > 0) {
      apiParams.set('duration', String(Math.round(meta.duration)));
    }
    const apiHit = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
      `/api/fallback-audio?${apiParams.toString()}`,
      { timeoutMs: 2800 }
    );
    if (apiHit?.url) {
      const resolvedUrl = apiHit.url.startsWith('/') ? resolveBackendUrl(apiHit.url) : apiHit.url;
      return {
        url: resolvedUrl,
        codec:
          apiHit.source === 'soundcloud'
            ? 'MP3 · SoundCloud Backup'
            : apiHit.source === 'saavn'
            ? 'AAC · 320 kbps'
            : undefined,
      };
    }

    // Client-side fallback when backend is unavailable (e.g., offline APK)
    if (meta?.title || meta?.artist) {
      const fullClientHit = await resolveTrackAudioClient({
        videoId: ytId,
        title: meta?.title,
        artist: meta?.artist,
        durationHint: meta?.duration,
        allowPreviewFallback: false,
      });
      if (fullClientHit?.url) {
        return { url: fullClientHit.url, codec: fullClientHit.codec };
      }
    }

    if (!effectiveAllowPreviews) return null;

    if (meta?.title || meta?.artist) {
      const previewClientHit = await resolveTrackAudioClient({
        videoId: ytId,
        title: meta?.title,
        artist: meta?.artist,
        durationHint: meta?.duration,
        allowPreviewFallback: true,
      });
      if (previewClientHit?.url) {
        return { url: previewClientHit.url, codec: previewClientHit.codec };
      }
    }

    return null;
  }

  private async playDirectAudioUrl(
    src: string,
    explicitCodec?: string,
    explicitMime?: string,
    seq = this.activeLoadSeq,
    initialSeek = 0
  ) {
    const cleanSrc = src.trim();
    this.stopYtIframe();
    this.unlockAudioContext();
    this.remoteContentLength = 0;
    this.lastDirectSrc = cleanSrc;

    const initialCodec = explicitCodec || codecFromMimeOrUrl(explicitMime, cleanSrc);
    this.setCodec(initialCodec);

    const isLoopbackUrl = isLoopbackHttpUrl(cleanSrc);
    const isAlreadyProxied = isProxiedStreamUrl(cleanSrc);
    const isMixedContent = isMixedContentHttpUrl(cleanSrc);
    const isLocalOrSameOrigin =
      cleanSrc.startsWith('blob:') ||
      cleanSrc.startsWith('data:') ||
      cleanSrc.startsWith('/') ||
      isLoopbackUrl ||
      isAlreadyProxied ||
      (typeof window !== 'undefined' && cleanSrc.startsWith(window.location.origin));

    const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;

    const inBackground =
      this.nativeAppInBackground || (typeof document !== 'undefined' && document.hidden);

    // If auto-advancing to the next song while the Android app is in background or screen is off, play it natively
    if (
      isAndroidApkRuntime() &&
      inBackground &&
      (this.currentMediaStoreId || /^https?:\/\//i.test(cleanSrc))
    ) {
      this.isLoadingNewTrack = false;
      this.isPlaying = true;
      this.onPlayStateChange?.(true);
      this.handoffToNativeBackground(
        {
          url: /^https?:\/\//i.test(cleanSrc) ? cleanSrc : '',
          mediaStoreId: this.currentMediaStoreId || undefined,
        },
        0
      );
      return;
    }

    if (
      this.preferredDriver === 'html5' ||
      this.webAudioFailed ||
      (inBackground && this.isMobileWebBrowser())
    ) {
      this.playOnPlainAudio(cleanSrc, initialSeek);
      return;
    }

    // In background, ensure AudioContext resumes quickly or hand off to plainAudio so background playback doesn't stall.
    // In foreground, keep Web Audio active so the 32-band EQ always processes audio instead of silently bypassing.
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      if (inBackground) {
        const ctx = this.audioCtx;
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 45)),
        ]);
        if (seq !== this.activeLoadSeq) return;
        if ((ctx.state as string) !== 'running') {
          this.playOnPlainAudio(cleanSrc, initialSeek);
          return;
        }
      } else {
        this.audioCtx.resume().then(() => {
          this.emitEqStatus();
        }).catch(() => {});
      }
    }

    const canDirectCors = !isLocalOrSameOrigin && !isMixedContent && supportsDirectBrowserCors(cleanSrc);

    this.usingPlainAudio = false;
    this.plainProxyFallbackUrl = null;
    this.plainAudio.pause();
    this.audio.volume = this.volume * normGain * duckGain;
    this.emitEqStatus();

    if (isLocalOrSameOrigin) {
      this.fallbackDirectUrl = cleanSrc;
      if (isLoopbackUrl || isAlreadyProxied) {
        this.audio.crossOrigin = 'anonymous';
      } else {
        this.audio.removeAttribute('crossorigin');
      }
      this.audio.src = cleanSrc;
    } else if (canDirectCors) {
      this.fallbackDirectUrl = cleanSrc;
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = cleanSrc;
      this.probeRemoteCodec(cleanSrc, seq);
    } else {
      const proxyUrl = resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(cleanSrc)}`);
      // Avoid retrying raw mixed-content http:// URLs on HTTPS pages; retry proxy without CORS instead
      this.fallbackDirectUrl = isMixedContent ? proxyUrl : cleanSrc;
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = proxyUrl;
      this.probeRemoteCodec(cleanSrc, seq);
    }

    this.audio.load();
    this.applyPlaybackRateToElement(this.audio);
    if (initialSeek > 0) {
      const applySeek = () => {
        try {
          if (seq === this.activeLoadSeq && Number.isFinite(initialSeek)) {
            this.audio.currentTime = initialSeek;
          }
        } catch {
          // Ignore seek failure before metadata
        }
      };
      if (this.audio.readyState >= 1) {
        applySeek();
      } else {
        this.audio.addEventListener('loadedmetadata', applySeek, { once: true });
      }
    }
    this.audio.play().catch((err: unknown) => {
      if (seq !== this.activeLoadSeq) return;
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onYtAutoplayBlocked?.(true);
        return;
      }
      if (this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }
      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        const ytMeta = this.fallbackYtMetaOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.fallbackYtMetaOnStreamError = null;
        void this.playViaYtIframe(ytId, seq, ytMeta || undefined);
        return;
      }
      if (
        !cleanSrc.startsWith('blob:') &&
        this.fallbackMetaOnStreamError &&
        this.streamAutoRecoverSeq !== seq &&
        (this.fallbackMetaOnStreamError.title || this.fallbackMetaOnStreamError.artist)
      ) {
        this.streamAutoRecoverSeq = seq;
        const metaRec = this.fallbackMetaOnStreamError;
        this.fallbackMetaOnStreamError = null;
        void this.tryAutoRecoverViaYouTube(metaRec, seq, this.audio);
        return;
      }
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.onError?.(formatMediaElementError(this.audio, cleanSrc.startsWith('blob:')));
    });
  }

  public async loadAndPlay(
    srcOrId: string,
    meta?: {
      id?: string;
      title?: string;
      artist?: string;
      cover?: string;
      album?: string;
      codec?: string;
      mime?: string;
      storageUri?: string;
      duration?: number;
    }
  ) {
    const seq = ++this.activeLoadSeq;
    this.isLoadingNewTrack = true;
    this.userInitiatedPause = false;
    this.wasInterrupted = false;
    this.lastPlaybackPosition = 0;
    this.lastDirectSrc = null;
    this.currentMediaStoreId = this.extractMediaStoreId(meta?.storageUri, srcOrId);
    this.nativeBgActive = false;
    this.nativeBgInFlight = false;
    const isBgNow =
      this.nativeAppInBackground || (typeof document !== 'undefined' && document.hidden);
    if (isAndroidApkRuntime() && !isBgNow) {
      void reclaimNativeBackgroundPlayback();
    }
    this.bgYtAutoResumeCount = 0;
    this.bgAudioAutoResumeCount = 0;
    this.bgYtRescueInFlightSeq = -1;
    this.bgYtLastRescueAt = 0;
    this.fallbackYtIdOnStreamError = null;
    this.fallbackYtMetaOnStreamError = null;
    const isLiveRadioMeta =
      Boolean(meta?.id && meta.id.startsWith('radio_')) ||
      /\blive\b/i.test(meta?.codec || '') ||
      /\.(pls|m3u8?)(\?|$)/i.test(srcOrId);
    this.fallbackMetaOnStreamError =
      !isLiveRadioMeta && (meta?.title || meta?.artist)
        ? { title: meta.title, artist: meta.artist, duration: meta.duration }
        : null;
    this.fallbackDirectUrl = null;
    this.plainProxyFallbackUrl = null;
    this.stopYtIframe();
    this.audio.pause();
    this.plainAudio.pause();
    this.unlockAudioContext();
    requestNativeNotificationPermission();
    if (isAndroidApkRuntime()) {
      await ensureLocalProxyOrigin();
      if (seq !== this.activeLoadSeq) return;
    }

    if (meta) {
      this.currentMeta = {
        title: meta.title || 'Melodic',
        artist: meta.artist || '',
        album: meta.album || '',
        cover: meta.cover || '',
      };
      this.applyMediaMetadata();
    }

    let targetSrc = srcOrId.trim();

    // Resolve persistent local URIs (localdb://, offline://, fshandle://, mediastore://)
    const persistentCandidate = isPersistentLocalUri(targetSrc)
      ? targetSrc
      : (targetSrc.startsWith('blob:') || isLoopbackHttpUrl(targetSrc)) &&
        isPersistentLocalUri(meta?.storageUri)
      ? meta!.storageUri!
      : null;

    if (persistentCandidate) {
      const resolvedUrl = await resolveLocalAudioBlobUrl(persistentCandidate, { requestPermission: true });
      if (seq !== this.activeLoadSeq) return;
      if (resolvedUrl) {
        targetSrc = resolvedUrl;
      } else if (this.onLocalRecoveryNeeded) {
        const recovered = await this.onLocalRecoveryNeeded(persistentCandidate);
        if (seq !== this.activeLoadSeq) return;
        if (recovered) {
          targetSrc = recovered;
        } else {
          this.isLoadingNewTrack = false;
          this.isPlaying = false;
          this.onPlayStateChange?.(false);
          this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
          return;
        }
      } else {
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
        return;
      }
    }

    if (targetSrc.startsWith('sc://')) {
      const scId = targetSrc.slice('sc://'.length).trim();
      if (/^\d+$/.test(scId)) {
        const scStreamUrl = resolveBackendUrl(`/api/soundcloud-audio/${encodeURIComponent(scId)}`);
        await this.playDirectAudioUrl(
          scStreamUrl,
          meta?.codec || 'AAC · SoundCloud',
          meta?.mime || 'audio/mp4',
          seq
        );
        return;
      }
    }

    if (targetSrc.startsWith('resolve://')) {
      const resolveMeta = {
        title: meta?.title,
        artist: meta?.artist,
        duration: meta?.duration,
      };
      // 1. Try full-length backup stream (SoundCloud w/ access token, Saavn, Audius)
      const fullResolved = await this.tryResolveFallbackStream('', resolveMeta, false);
      if (seq !== this.activeLoadSeq) return;
      if (fullResolved?.url) {
        await this.playDirectAudioUrl(fullResolved.url, fullResolved.codec || meta?.codec, meta?.mime, seq);
        return;
      }
      // 2. Only fall back to 30s previews when explicitly enabled by the user
      if (this.allowPreviews) {
        const previewResolved = await this.tryResolveFallbackStream('', resolveMeta, true);
        if (seq !== this.activeLoadSeq) return;
        if (previewResolved?.url) {
          await this.playDirectAudioUrl(previewResolved.url, previewResolved.codec || meta?.codec, meta?.mime, seq);
          return;
        }
      }
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.onError?.('Sin pista completa disponible (conecta SoundCloud en Ajustes o busca en YouTube)');
      return;
    }

    const ytId = extractYouTubeId(targetSrc);
    if (ytId) {
      const ytMeta = {
        title: meta?.title,
        artist: meta?.artist,
        duration: meta?.duration,
      };
      if (meta?.codec?.toUpperCase().includes('LIVE')) {
        await this.playViaYtIframe(ytId, seq, ytMeta);
        return;
      }
      // Tier 1: Server/Native /api/yt-audio (Innertube + SoundCloud backup on server)
      const params = new URLSearchParams({ videoId: ytId });
      if (meta?.title) params.set('title', meta.title);
      if (meta?.artist) params.set('artist', meta.artist);
      if (typeof meta?.duration === 'number' && meta.duration > 0) {
        params.set('duration', String(Math.round(meta.duration)));
      }
      const ytData = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
        `/api/yt-audio?${params.toString()}`,
        {
          timeoutMs: isAndroidApkRuntime() ? 4200 : 3200,
        }
      );
      if (seq !== this.activeLoadSeq) return;
      if (ytData?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = ytMeta;
        const resolvedUrl = ytData.url.startsWith('/') ? resolveBackendUrl(ytData.url) : ytData.url;
        const resolvedCodec =
          ytData.source === 'soundcloud'
            ? 'MP3 · SoundCloud Backup'
            : ytData.source === 'saavn'
            ? 'AAC · 320 kbps'
            : meta?.codec;
        await this.playDirectAudioUrl(resolvedUrl, resolvedCodec, meta?.mime, seq);
        return;
      }

      // Tier 2: Client-side high-confidence studio stream (when backend was unavailable/offline)
      const strictClientHit = await this.tryResolveFallbackStream(ytId, ytMeta, false);
      if (seq !== this.activeLoadSeq) return;
      if (strictClientHit?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = ytMeta;
        await this.playDirectAudioUrl(strictClientHit.url, strictClientHit.codec || meta?.codec, meta?.mime, seq);
        return;
      }

      // Tier 3: Built-in YouTube IFrame Player (uses user's browser IP — handles live 24/7 radio & full YT catalog)
      await this.playViaYtIframe(ytId, seq, ytMeta);
      return;
    }

    // Resolve .pls / .m3u radio playlist wrappers to their first playable HTTP stream URL
    if (/^https?:\/\//i.test(targetSrc) && /\.(pls|m3u)(\?|$)/i.test(targetSrc)) {
      const playlistText =
        (
          await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: targetSrc }),
            timeoutMs: 3500,
          })
        )?.text || '';
      if (seq !== this.activeLoadSeq) return;
      const resolvedFromText = extractPlayableStreamFromPlaylistText(playlistText);
      if (resolvedFromText) {
        targetSrc = resolvedFromText;
      } else if (!isMixedContentHttpUrl(targetSrc)) {
        try {
          const directRes = await fetch(targetSrc);
          if (directRes.ok) {
            const rawText = await directRes.text();
            const directStream = extractPlayableStreamFromPlaylistText(rawText);
            if (directStream) targetSrc = directStream;
          }
        } catch {
          // Proceed with original URL if playlist fetch is unavailable
        }
        if (seq !== this.activeLoadSeq) return;
      }
    }

    await this.playDirectAudioUrl(targetSrc, meta?.codec, meta?.mime, seq);
  }

  public play() {
    this.userInitiatedPause = false;
    this.focusPaused = false;
    if (this.nativeBgActive) {
      if (!this.isAppHiddenOrLeaving()) {
        void this.reclaimFromNativeBackground();
      } else {
        this.syncPositionAndNative(true);
      }
      return;
    }
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.onYtAutoplayBlocked?.(false);
        this.ytPlayer.playVideo?.();
        this.isPlaying = true;
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
        this.startBackgroundKeepAlive();
      } catch {
        // Ignore YT play error
      }
      return;
    }
    this.unlockAudioContext();
    this.activeHtmlAudio
      .play()
      .then(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          this.startBackgroundKeepAlive();
        }
      })
      .catch(() => {
        if (!this.usingPlainAudio && this.fallbackDirectUrl) {
          const directUrl = this.fallbackDirectUrl;
          this.fallbackDirectUrl = null;
          this.playOnPlainAudio(directUrl);
        }
      });
  }

  public pause() {
    this.userInitiatedPause = true;
    this.focusPaused = false;
    this.wasInterrupted = false;
    this.isLoadingNewTrack = false;
    this.stopBackgroundKeepAlive();
    if (this.nativeBgActive || this.nativeBgInFlight) {
      this.nativeBgActive = false;
      this.nativeBgInFlight = false;
      void reclaimNativeBackgroundPlayback();
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.syncPositionAndNative(true);
      return;
    }
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.pauseVideo?.();
      } catch {
        // Ignore YT pause error
      }
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.syncPositionAndNative(true);
      return;
    }
    this.audio.pause();
    this.plainAudio.pause();
  }

  public togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.seekTo?.(Math.max(0, seconds), true);
        const dur = this.getDuration();
        this.onTimeUpdate?.(Math.max(0, seconds), dur);
        this.syncPositionAndNative(true);
      } catch {
        // Ignore YT seek error
      }
      return;
    }
    const el = this.activeHtmlAudio;
    el.currentTime = seconds;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    this.onTimeUpdate?.(seconds, dur);
  }

  public getCurrentTime(): number {
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        const t = Number(this.ytPlayer.getCurrentTime?.() || 0);
        return Number.isFinite(t) ? t : 0;
      } catch {
        return 0;
      }
    }
    return this.activeHtmlAudio.currentTime || 0;
  }

  public getDuration(): number {
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        const d = Number(this.ytPlayer.getDuration?.() || 0);
        return Number.isFinite(d) ? d : 0;
      } catch {
        return 0;
      }
    }
    const el = this.activeHtmlAudio;
    return Number.isFinite(el.duration) ? el.duration : 0;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    const normGain = safeGetStorage('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    const effective = this.volume * normGain * duckGain;
    this.audio.volume = effective;
    this.plainAudio.volume = effective;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.setVolume?.(Math.round(effective * 100));
      } catch {
        // Ignore YT volume error
      }
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  private speedModeToRate(mode: 'normal' | 'slowed' | 'nightcore'): number {
    if (mode === 'slowed') return 0.85;
    if (mode === 'nightcore') return 1.22;
    return 1;
  }

  private applyPlaybackRateToElement(el: HTMLAudioElement) {
    const rate = this.speedModeToRate(this.playbackSpeedMode);
    const preserves = this.playbackSpeedMode === 'normal';
    try {
      el.playbackRate = rate;
      const pitchEl = el as HTMLAudioElement & {
        preservesPitch?: boolean;
        mozPreservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitchEl) pitchEl.preservesPitch = preserves;
      if ('mozPreservesPitch' in pitchEl) pitchEl.mozPreservesPitch = preserves;
      if ('webkitPreservesPitch' in pitchEl) pitchEl.webkitPreservesPitch = preserves;
    } catch {
      // Ignore rate error
    }
  }

  public getPlaybackSpeedMode(): 'normal' | 'slowed' | 'nightcore' {
    return this.playbackSpeedMode;
  }

  public setPlaybackSpeedMode(mode: 'normal' | 'slowed' | 'nightcore') {
    this.playbackSpeedMode = mode;
    this.applyPlaybackRateToElement(this.audio);
    this.applyPlaybackRateToElement(this.plainAudio);
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.setPlaybackRate?.(this.speedModeToRate(mode));
      } catch {
        // Ignore YT playback rate error
      }
    }
  }

  private applyFilterGain(filter: BiquadFilterNode, targetDb: number) {
    if (this.audioCtx) {
      filter.gain.setTargetAtTime(targetDb, this.audioCtx.currentTime, 0.015);
    } else {
      filter.gain.value = targetDb;
    }
  }

  private applyPreampGain(enabled = this.eqEnabled) {
    if (!this.preampNode) return;
    const targetGain = enabled ? Math.pow(10, this.preampDb / 20) : 1;
    if (this.audioCtx) {
      this.preampNode.gain.setTargetAtTime(targetGain, this.audioCtx.currentTime, 0.015);
    } else {
      this.preampNode.gain.value = targetGain;
    }
  }

  private syncNativeEqState() {
    syncNativeEqualizer({
      enabled: this.eqEnabled,
      preamp: this.preampDb,
      gains: [...this.customGains],
    });
  }

  private emitEqStatus() {
    this.onEqStatusChange?.(this.getEqualizerStatus());
  }

  public getEqualizerStatus(): EqualizerEngineStatus {
    const audioCtxState: AudioContextState | 'uninitialized' = this.audioCtx
      ? this.audioCtx.state
      : 'uninitialized';
    const activeSource = this.hasActiveSource();
    let mode: EqualizerEngineMode = 'idle';
    if (this.nativeBgActive) {
      mode = 'native_bg';
    } else if (this.usingYtIframe && this.currentYtVideoId) {
      mode = 'youtube_iframe';
    } else if (this.preferredDriver === 'html5') {
      mode = 'html5_driver';
    } else if (this.usingPlainAudio || this.webAudioFailed) {
      mode = 'html5_bypass';
    } else if (activeSource) {
      mode = this.audioCtx && this.audioCtx.state === 'running' ? 'dsp_active' : 'dsp_suspended';
    } else if (this.audioCtx) {
      mode = this.audioCtx.state === 'running' ? 'dsp_active' : 'dsp_suspended';
    }
    return {
      mode,
      eqEnabled: this.eqEnabled,
      driver: this.preferredDriver,
      audioCtxState,
      usingPlainAudio: this.usingPlainAudio,
      usingYtIframe: this.usingYtIframe,
      nativeBgActive: this.nativeBgActive,
      isPlaying: this.isPlaying,
      canRetryDirectAudio: Boolean(this.usingYtIframe && this.currentYtVideoId),
    };
  }

  public forceEnableWebAudioEq() {
    if (this.preferredDriver === 'html5') {
      this.preferredDriver = 'webaudio';
    }
    this.unlockAudioContext();
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().then(() => {
        this.emitEqStatus();
      }).catch(() => {});
    }
    this.promotePlainToWebAudioIfPossible();
    this.syncNativeEqState();
    this.emitEqStatus();
  }

  public async retryDirectAudioForCurrentYt(): Promise<boolean> {
    if (!this.usingYtIframe || !this.currentYtVideoId) return false;
    const ytId = this.currentYtVideoId;
    const meta = this.currentYtMeta;
    const seq = ++this.activeLoadSeq;
    const resumeAt = Math.max(0, this.getCurrentTime());
    const params = new URLSearchParams({ videoId: ytId });
    if (meta?.title) params.set('title', meta.title);
    if (meta?.artist) params.set('artist', meta.artist);
    if (typeof meta?.duration === 'number' && meta.duration > 0) {
      params.set('duration', String(Math.round(meta.duration)));
    }
    const ytData = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
      `/api/yt-audio?${params.toString()}`,
      { timeoutMs: 6500 }
    );
    if (seq !== this.activeLoadSeq) return false;
    let resolvedUrl = ytData?.url
      ? ytData.url.startsWith('/')
        ? resolveBackendUrl(ytData.url)
        : ytData.url
      : null;
    let resolvedCodec: string | undefined =
      ytData?.source === 'soundcloud'
        ? 'MP3 · SoundCloud Backup'
        : ytData?.source === 'saavn'
        ? 'AAC · 320 kbps'
        : undefined;
    if (!resolvedUrl) {
      const clientHit = await this.tryResolveFallbackStream(ytId, meta, false);
      if (seq !== this.activeLoadSeq) return false;
      if (clientHit?.url) {
        resolvedUrl = clientHit.url;
        resolvedCodec = clientHit.codec;
      }
    }
    if (!resolvedUrl) return false;
    this.fallbackYtIdOnStreamError = ytId;
    this.fallbackYtMetaOnStreamError = meta;
    await this.playDirectAudioUrl(resolvedUrl, resolvedCodec, undefined, seq, resumeAt);
    return true;
  }

  private activateWebAudioOnEqInteraction() {
    this.unlockAudioContext();
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().then(() => {
        this.emitEqStatus();
      }).catch(() => {});
    }
    if (this.usingPlainAudio && this.preferredDriver !== 'html5' && !this.webAudioFailed) {
      this.promotePlainToWebAudioIfPossible();
    }
    this.syncNativeEqState();
    this.emitEqStatus();
  }

  public setEqEnabled(enabled: boolean) {
    this.eqEnabled = enabled;
    localStorage.setItem('melodic_eq_enabled', enabled ? '1' : '0');
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, enabled ? this.customGains[idx] || 0 : 0);
    });
    this.applyPreampGain(enabled);
    if (enabled) {
      this.activateWebAudioOnEqInteraction();
    } else {
      this.syncNativeEqState();
      this.emitEqStatus();
    }
  }

  public setPreset(preset: EqPresetId) {
    this.currentPreset = preset;
    if (preset !== 'custom') {
      this.customGains = [...EQ_PRESETS[preset]];
    }
    localStorage.setItem('melodic_eq_preset', preset);
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, this.eqEnabled ? this.customGains[idx] || 0 : 0);
    });
    this.activateWebAudioOnEqInteraction();
  }

  public setBandGain(bandIndex: number, db: number) {
    if (bandIndex < 0 || bandIndex >= EQ_FREQUENCIES.length) return;
    const clamped = Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
    this.customGains[bandIndex] = clamped;
    this.currentPreset = 'custom';
    localStorage.setItem('melodic_eq_preset', 'custom');
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    if (this.filters[bandIndex]) {
      this.applyFilterGain(this.filters[bandIndex], this.eqEnabled ? clamped : 0);
    }
    this.activateWebAudioOnEqInteraction();
  }

  public setAllBandGains(gains: unknown, markCustom = true) {
    this.customGains = normalizeEqGains(gains, this.currentPreset);
    if (markCustom) {
      this.currentPreset = 'custom';
      localStorage.setItem('melodic_eq_preset', 'custom');
    }
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, this.eqEnabled ? this.customGains[idx] || 0 : 0);
    });
    this.activateWebAudioOnEqInteraction();
  }

  public setPreampDb(db: number) {
    const clamped = Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
    this.preampDb = clamped;
    localStorage.setItem('melodic_eq_preamp', String(clamped));
    this.applyPreampGain(this.eqEnabled);
    this.activateWebAudioOnEqInteraction();
  }

  public getFrequencyData(outLength = 32): number[] {
    if (!this.isPlaying) {
      return Array.from({ length: outLength }, () => 0.04);
    }
    if (!this.usingYtIframe && !this.usingPlainAudio && this.analyser && this.freqBuffer) {
      this.analyser.getByteFrequencyData(this.freqBuffer as unknown as Uint8Array<ArrayBuffer>);
      const sum = this.freqBuffer.reduce((acc, v) => acc + v, 0);
      if (sum > 0) {
        const result: number[] = [];
        const step = Math.max(1, Math.floor(this.freqBuffer.length / outLength));
        for (let i = 0; i < outLength; i++) {
          const val = this.freqBuffer[Math.min(this.freqBuffer.length - 1, i * step)] / 255;
          result.push(Math.max(0.06, val));
        }
        return result;
      }
    }
    const t = performance.now() / 1000;
    return Array.from({ length: outLength }, (_, i) => {
      const wave =
        0.45 +
        0.25 * Math.sin(t * 4.2 + i * 0.45) +
        0.2 * Math.cos(t * 7.1 - i * 0.25) +
        0.1 * Math.sin(t * 11 + i);
      return Math.max(0.08, Math.min(0.95, wave));
    });
  }
}

export const audioEngine = new MelodicAudioEngine();

