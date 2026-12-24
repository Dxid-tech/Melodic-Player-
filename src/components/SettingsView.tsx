import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  AudioLines,
  BatteryCharging,
  Bell,
  Bluetooth,
  Bookmark,
  Brush,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  CloudUpload,
  Cookie,
  Cpu,
  Database,
  Disc,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  FileUp,
  Folder,
  Gauge,
  Gem,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  History,
  Image as ImageIcon,
  ImagePlus,
  Info,
  KeyRound,
  Layers,
  Link2,
  ListOrdered,
  MessageSquareText,
  MoreVertical,
  Palette,
  Radio,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Shuffle,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Speaker,
  Trash2,
  Usb,
  User,
  Volume2,
  VolumeX,
  Waves,
  X,
  XCircle,
  ZoomIn,
  Music2,
  AlignLeft,
  Home,
  LayoutGrid,
  Library,
  List,
  ListMusic,
  Music,
  PanelTop,
  SwatchBook,
} from 'lucide-react';
import { MelodicBrandMark } from './MelodicBrandMark';
import { StorageFoldersPanel } from './settings/StorageFoldersPanel';
import {
  DEFAULT_EQ_ADVANCED_PREFS,
  DEFAULT_INTERFACE_PREFS,
  M3BigTitle,
  M3DisplayScaleCard,
  M3ResetButton,
  M3Row,
  M3Section,
  M3SliderRow,
  M3StepperRow,
  M3StyleGrid,
  M3ToggleRow,
  M3TopBar,
  M3_THEME_SWATCHES,
  OUTPUT_DEVICE_NAMES,
  loadEqAdvancedPrefs,
  loadInterfacePrefs,
  saveEqAdvancedPrefs,
  saveInterfacePrefs,
  type EqAdvancedPrefs,
  type InterfacePrefs,
} from './settings/SettingsExpressiveUI';
import {
  INTERFACE_SUBPAGE_KEYS,
  InterfaceSubpages,
} from './settings/InterfaceSubpages';
import {
  PlayerSliderStyleModal,
  getPlayerSliderStyleLabel,
} from './PlayerSliderStyleModal';
import { PlaybackAudioPanel } from './settings/PlaybackAudioPanel';
import {
  DownloadsStorageSubpage,
  LyricsSubpage,
  MiniPlayerBgModal,
} from './settings/LyricsAndDownloadsSubpages';
import {
  SETTINGS_SEARCH_GROUPS,
  buildSettingsSearchEntries,
  normalizeSearchText,
  scoreSettingsEntry,
  type SettingsSearchGroup,
} from './settings/settingsSearchIndex';
import { resolveLanguage, translate } from '../i18n';
import {
  YTM_STATUS_KEY,
  fetchYtmSessionStatus,
  loadYtmCookie,
  type YtmSessionStatus,
} from '../lib/ytmLibrary';
import {
  LASTFM_API_ACCOUNTS_URL,
  LASTFM_CREATE_API_URL,
  LASTFM_PENDING_TOKEN_KEY,
  buildLastFmWebAuthUrl,
  flushLastFmQueue,
  getPendingLastFmQueueCount,
  lastFmCompleteSession,
  lastFmGetToken,
  lastFmLogin,
  lastFmLogout,
  loadLastFmConfig,
  saveLastFmConfig,
} from '../lib/lastfm';
import {
  fetchSoundCloudStatus,
  getAllowPreviewsPref,
  setAllowPreviewsPref,
  type SoundCloudAuthStatus,
} from '../lib/soundcloudClient';
import { SoundCloudSettingsPanel } from './settings/SoundCloudSettingsPanel';
import { YouTubeMusicSettingsPanel } from './settings/YouTubeMusicSettingsPanel';
import { MetrolistSettingsPanel } from './settings/MetrolistSettingsPanel';
import { fetchMetrolistStatus, type MetrolistSessionStatus } from '../lib/metrolistLibrary';
import {
  DEFAULT_APK_API_ORIGIN,
  checkAndroidBatteryOptimizationIgnored,
  getAndroidApiOrigin,
  getAndroidBackgroundSettingsStatus,
  isAndroidApkRuntime,
  onNativeAppResume,
  openAndroidAutostartSettings,
  openAndroidDefaultLinksSettings,
  openExternalUrl,
  requestAndroidIgnoreBatteryOptimizations,
  setAndroidApiOrigin,
} from '../lib/androidBridge';
import type {
  AudioEngineSettings,
  DisplaySettings,
  Language,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RemoteCollection,
  RestoreMode,
  SettingsSubpageKey,
  SpeedDialItem,
  StreamingSettings,
  GoogleAccount,
  Track,
  UserProfile,
} from '../types';

interface OptionItem<T extends string> {
  value: T;
  label: string;
  desc?: string;
}

const ACCENT_COLOR_SWATCHES = [
  '#f59e0b',
  '#eab308',
  '#f97316',
  '#fb7185',
  '#ff4d6d',
  '#ef4444',
  '#ec4899',
  '#d946ef',
  '#a855f7',
  '#818cf8',
  '#3b82f6',
  '#38bdf8',
  '#06b6d4',
  '#2dd4bf',
  '#10b981',
  '#1db954',
  '#84cc16',
  '#ffffff',
] as const;

interface PickerState {
  title: string;
  value: string;
  options: Array<OptionItem<string>>;
  onSelect: (val: string) => void;
}

interface SettingsViewProps {
  lang: Language;
  profile: UserProfile;
  platform: PlatformId;
  accentColor: string;
  customBg: string;
  homeHeroImage: string;
  homeHeaderImage?: string;
  playerLayout: PlayerLayout;
  playerBg: PlayerBackground;
  visualizerEnabled: boolean;
  showPlatformTag: boolean;
  restoreMode: RestoreMode;
  insertPos: 'start' | 'end';
  continueQueue: boolean;
  stats: { plays: number; liked: number; playlists: number; downloads: number; catalog: number; recent: number; hidden?: number };
  prefs: Record<string, boolean>;
  tasteGenres: string[];
  audioSettings: AudioEngineSettings;
  displaySettings: DisplaySettings;
  streamingSettings: StreamingSettings;
  onUpdateAudioSettings: (patch: Partial<AudioEngineSettings>) => void;
  onUpdateDisplaySettings: (patch: Partial<DisplaySettings>) => void;
  onUpdateStreamingSettings: (patch: Partial<StreamingSettings>) => void;
  onTogglePref: (key: string) => void;
  onUpdateProfile: (p: UserProfile) => void;
  onToggleTasteGenre: (g: string) => void;
  onSetPlayerLayout: (l: PlayerLayout) => void;
  onSetPlayerBg: (bg: PlayerBackground) => void;
  onSetVisualizer: (v: boolean) => void;
  onSetShowPlatformTag: (v: boolean) => void;
  onSetRestoreMode: (m: RestoreMode) => void;
  onToggleInsertPos: () => void;
  onSetContinueQueue: (v: boolean) => void;
  infinityQueue?: boolean;
  onToggleInfinityQueue?: () => void;
  onSetAccentColor: (c: string) => void;
  onSetCustomBg: (url: string) => void;
  onUploadCustomBg: (file: File) => void;
  onSetHomeHeroUrl: (url: string) => void;
  onUploadHomeHero: (file: File) => void;
  onResetHomeHero: () => void;
  onSetHomeHeaderUrl?: (url: string) => void;
  onUploadHomeHeader?: (file: File) => void;
  onClearHomeHeader?: () => void;
  onOpenLanguage: () => void;
  onOpenPlatformPicker: () => void;
  onOpenServices: () => void;
  onOpenEq: () => void;
  eqEnabled?: boolean;
  onClearHistory: () => void;
  onRestoreHidden?: () => void;
  onClearCache: () => void;
  onFactoryReset: () => void;
  onResetSelectedDefaults: (categories: {
    audio: boolean;
    display: boolean;
    playback: boolean;
    library: boolean;
  }) => void;
  onRescanLibrary: () => void;
  onCleanupLibrary: () => void;
  duplicateSummary?: { totalRemovable: number };
  onCleanDuplicates?: () => void;
  onSignOutAll: () => void;
  onExportData: () => void;
  onBuildBackupData?: () => unknown;
  onTriggerRestoreBackup: () => void;
  onTriggerFileImport: () => void;
  onOpenLinkImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onBack?: () => void;
  onToast: (msg: string) => void;
  initialSubpage?: SettingsSubpageKey | null;
  onConsumeInitialSubpage?: () => void;
  speedDialItems?: SpeedDialItem[];
  onToggleSpeedDialItem?: (item: SpeedDialItem) => void;
  onClearSpeedDial?: () => void;
  playlists?: Playlist[];
  allTracks?: Track[];
  subscriptions?: RemoteCollection[];
  onRemoveSubscription?: (sub: RemoteCollection) => void;
  onClearSubscriptions?: () => void;
  googleAccount?: GoogleAccount | null;
  googleSignedIn?: boolean;
  onGoogleAccountUpdated?: (acc: GoogleAccount) => void;
  onSignOutGoogle?: () => void | Promise<void>;
  onImportYtmTracks?: (tracks: Track[], sourceName: string) => void;
  onDeletePlaylist?: (playlistId: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  profile,
  platform,
  accentColor,
  customBg,
  homeHeroImage,
  homeHeaderImage = '',
  playerLayout,
  playerBg,
  visualizerEnabled,
  showPlatformTag,
  restoreMode,
  insertPos,
  continueQueue,
  stats,
  prefs,
  tasteGenres,
  audioSettings,
  displaySettings,
  streamingSettings,
  onUpdateAudioSettings,
  onUpdateDisplaySettings,
  onUpdateStreamingSettings,
  onTogglePref,
  onUpdateProfile,
  onToggleTasteGenre,
  onSetPlayerLayout,
  onSetPlayerBg,
  onSetVisualizer,
  onSetShowPlatformTag,
  onSetRestoreMode,
  onToggleInsertPos,
  onSetContinueQueue,
  infinityQueue = true,
  onToggleInfinityQueue,
  onSetAccentColor,
  onSetCustomBg,
  onUploadCustomBg,
  onSetHomeHeroUrl,
  onUploadHomeHero,
  onResetHomeHero,
  onSetHomeHeaderUrl,
  onUploadHomeHeader,
  onClearHomeHeader,
  onOpenLanguage,
  onOpenPlatformPicker,
  onOpenServices,
  onOpenEq,
  eqEnabled = false,
  onClearHistory,
  onRestoreHidden,
  onClearCache,
  onFactoryReset,
  onResetSelectedDefaults,
  onRescanLibrary,
  onCleanupLibrary,
  duplicateSummary,
  onCleanDuplicates,
  onSignOutAll,
  onExportData,
  onBuildBackupData,
  onTriggerRestoreBackup,
  onTriggerFileImport,
  onOpenLinkImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onBack,
  onToast,
  initialSubpage = null,
  onConsumeInitialSubpage,
  speedDialItems = [],
  onToggleSpeedDialItem,
  onClearSpeedDial,
  playlists = [],
  allTracks = [],
  subscriptions = [],
  onRemoveSubscription,
  onClearSubscriptions,
  googleAccount = null,
  googleSignedIn = false,
  onGoogleAccountUpdated,
  onSignOutGoogle,
  onImportYtmTracks,
  onDeletePlaylist,
}) => {
  const [subpage, setSubpage] = useState<SettingsSubpageKey | null>(initialSubpage);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [openSubMenuKey, setOpenSubMenuKey] = useState<string | null>(null);
  const [settingsQuery, setSettingsQuery] = useState('');
  const [settingsSearchOpen, setSettingsSearchOpen] = useState(false);
  const [searchGroupFilter, setSearchGroupFilter] = useState<'all' | SettingsSearchGroup>('all');
  const pendingFocusTextRef = useRef<string | null>(null);
  const [uiPrefs, setUiPrefs] = useState<InterfacePrefs>(() => loadInterfacePrefs());
  const [eqAdv, setEqAdv] = useState<EqAdvancedPrefs>(() => loadEqAdvancedPrefs());
  const updateEqAdv = (patch: Partial<EqAdvancedPrefs>) => {
    setEqAdv((prev) => {
      const next = { ...prev, ...patch };
      saveEqAdvancedPrefs(next);
      return next;
    });
  };
  const toggleBypassDevice = (device: string) => {
    setEqAdv((prev) => {
      const next = {
        ...prev,
        bypassDevices: { ...prev.bypassDevices, [device]: !prev.bypassDevices[device] },
      };
      saveEqAdvancedPrefs(next);
      return next;
    });
  };
  const settingsRootRef = useRef<HTMLDivElement | null>(null);
  const [ytmSession, setYtmSession] = useState<YtmSessionStatus | null>(null);
  const [metrolistSession, setMetrolistSession] = useState<MetrolistSessionStatus | null>(null);
  const [soundcloudStatus, setSoundcloudStatus] = useState<SoundCloudAuthStatus | null>(null);
  const [allowPreviews, setAllowPreviews] = useState<boolean>(() => getAllowPreviewsPref());
  const [quickRefreshing, setQuickRefreshing] = useState(false);
  const [quickRefreshTick, setQuickRefreshTick] = useState(0);
  const handleRefreshQuickAccess = async () => {
    setQuickRefreshing(true);
    try {
      setUiPrefs(loadInterfacePrefs());
      setEqAdv(loadEqAdvancedPrefs());
      const [scSt, ytmSt, mlSt] = await Promise.all([
        fetchSoundCloudStatus(),
        fetchYtmSessionStatus(),
        fetchMetrolistStatus(),
      ]);
      setSoundcloudStatus(scSt);
      setYtmSession(ytmSt);
      setMetrolistSession(mlSt);
      setQuickRefreshTick((n) => n + 1);
      onToast(
        resolveLanguage(lang) === 'es'
          ? 'Acceso rápido y ajustes actualizados'
          : 'Quick access and settings updated'
      );
    } catch {
      setQuickRefreshTick((n) => n + 1);
      onToast(
        resolveLanguage(lang) === 'es'
          ? 'Datos locales actualizados'
          : 'Local data refreshed'
      );
    } finally {
      setQuickRefreshing(false);
    }
  };
  useEffect(() => {
    void fetchSoundCloudStatus().then(setSoundcloudStatus);
    void fetchYtmSessionStatus().then(setYtmSession);
    void fetchMetrolistStatus().then(setMetrolistSession);
    const onPrevChange = (ev: Event) => {
      setAllowPreviews(Boolean((ev as CustomEvent<boolean>).detail));
    };
    const onYtmChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<YtmSessionStatus>).detail;
      if (detail) setYtmSession(detail);
      else void fetchYtmSessionStatus().then(setYtmSession);
    };
    const onMetrolistChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<MetrolistSessionStatus>).detail;
      if (detail) setMetrolistSession(detail);
      else void fetchMetrolistStatus().then(setMetrolistSession);
    };
    window.addEventListener('melodic-allow-previews-changed', onPrevChange);
    window.addEventListener('melodic-ytm-status-changed', onYtmChanged);
    window.addEventListener('melodic-metrolist-status-changed', onMetrolistChanged);
    return () => {
      window.removeEventListener('melodic-allow-previews-changed', onPrevChange);
      window.removeEventListener('melodic-ytm-status-changed', onYtmChanged);
      window.removeEventListener('melodic-metrolist-status-changed', onMetrolistChanged);
    };
  }, []);
  const updateUiPrefs = (patch: Partial<InterfacePrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveInterfacePrefs(next);
      return next;
    });
  };
  const resetUiPrefsKeys = (keys: Array<keyof InterfacePrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev };
      keys.forEach((k) => {
        (next as Record<string, unknown>)[k as string] = DEFAULT_INTERFACE_PREFS[k];
      });
      saveInterfacePrefs(next);
      return next;
    });
  };
  const cycleAccentPreset = () => {
    const idx = M3_THEME_SWATCHES.findIndex(
      (c) => c.toLowerCase() === accentColor.toLowerCase()
    );
    const nextColor = M3_THEME_SWATCHES[(idx + 1) % M3_THEME_SWATCHES.length];
    onSetAccentColor(nextColor);
    onToast(resolveLanguage(lang) === 'es' ? `Tema: ${nextColor.toUpperCase()}` : `Theme: ${nextColor.toUpperCase()}`);
  };
  useEffect(() => {
    if (initialSubpage) {
      setSubpage(initialSubpage);
      onConsumeInitialSubpage?.();
    }
  }, [initialSubpage, onConsumeInitialSubpage]);
  // Filter the settings list by text: hides non-matching rows and empty groups
  useEffect(() => {
    const root = settingsRootRef.current;
    if (!root) return;
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norm(settingsQuery.trim());
    root.querySelectorAll<HTMLElement>('.settings-group').forEach((group) => {
      const title = group.querySelector('.settings-group-title');
      const card = title?.nextElementSibling as HTMLElement | null;
      if (!card) return;
      const titleHit = !!q && norm(title?.textContent || '').includes(q);
      let visible = 0;
      Array.from(card.children).forEach((item) => {
        const el = item as HTMLElement;
        const hit = !q || titleHit || norm(el.textContent || '').includes(q);
        el.style.display = hit ? '' : 'none';
        if (hit) visible++;
      });
      group.style.display = visible ? '' : 'none';
    });
  });

  void YTM_STATUS_KEY;
  const [lfm, setLfm] = useState(() => loadLastFmConfig());
  const [lfmUser, setLfmUser] = useState('');
  const [lfmPass, setLfmPass] = useState('');
  const [lfmToken, setLfmToken] = useState(() => {
    try {
      return localStorage.getItem(LASTFM_PENDING_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [lfmShowPassLogin, setLfmShowPassLogin] = useState(false);
  const [lfmError, setLfmError] = useState<string | null>(null);
  const [lfmQueueCount, setLfmQueueCount] = useState(() => getPendingLastFmQueueCount());
  const [lfmBusy, setLfmBusy] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [draftTags, setDraftTags] = useState(profile.tags);
  const [draftApiOrigin, setDraftApiOrigin] = useState(() => getAndroidApiOrigin());
  const [draftBg, setDraftBg] = useState(() => (customBg.startsWith('http') ? customBg : ''));
  const [draftHero, setDraftHero] = useState(() => (homeHeroImage.startsWith('http') ? homeHeroImage : ''));
  const [draftHeader, setDraftHeader] = useState(() => (homeHeaderImage.startsWith('http') ? homeHeaderImage : ''));
  const [newNetFolder, setNewNetFolder] = useState('');
  const [resetTapAt, setResetTapAt] = useState(0);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [sliderStyleOpen, setSliderStyleOpen] = useState(false);
  const [miniBgOpen, setMiniBgOpen] = useState(false);
  const apkRuntime = isAndroidApkRuntime();
  const [batteryIgnored, setBatteryIgnored] = useState<boolean | null>(null);
  const [hasAutostartScreen, setHasAutostartScreen] = useState(false);
  const [deviceManufacturer, setDeviceManufacturer] = useState('');

  useEffect(() => {
    if (!apkRuntime) return;
    let active = true;
    const refreshStatus = () => {
      void getAndroidBackgroundSettingsStatus()
        .then((status) => {
          if (!active) return;
          setBatteryIgnored(status.batteryIgnored);
          setHasAutostartScreen(status.hasAutostartScreen);
          setDeviceManufacturer(status.manufacturer);
        })
        .catch(() => {
          void checkAndroidBatteryOptimizationIgnored().then((ignored) => {
            if (active) setBatteryIgnored(ignored);
          });
        });
    };
    refreshStatus();
    window.addEventListener('focus', refreshStatus);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshStatus);
    };
  }, [apkRuntime]);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetCats, setResetCats] = useState({
    audio: true,
    display: true,
    playback: true,
    library: false,
  });

  const es = resolveLanguage(lang) === 'es';

  const openWebOrExternal = (url: string) => {
    if (!apkRuntime) return;
    void openExternalUrl(url).catch(() => {
      onToast(es ? 'No se pudo abrir el navegador externo' : 'Could not open external browser');
    });
  };

  const completeLastFmWebToken = async (rawToken: string, silent = false) => {
    const token = rawToken.trim();
    const current = loadLastFmConfig();
    const apiKey = (lfm.apiKey || current.apiKey).trim();
    const secret = (lfm.secret || current.secret).trim();
    if (!token || !apiKey || !secret || current.sessionKey) return;
    setLfmError(null);
    setLfmBusy(true);
    try {
      const cfg = await lastFmCompleteSession(apiKey, secret, token);
      try {
        localStorage.removeItem(LASTFM_PENDING_TOKEN_KEY);
      } catch {
        // Ignore storage errors
      }
      setLfmToken('');
      setLfm(cfg);
      await flushLastFmQueue();
      setLfmQueueCount(getPendingLastFmQueueCount());
      onToast(es ? `Last.fm conectado como @${cfg.username}` : `Last.fm connected as @${cfg.username}`);
    } catch (err) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : 'Last.fm error';
        setLfmError(msg);
        onToast(msg);
      }
    } finally {
      setLfmBusy(false);
    }
  };

  useEffect(() => {
    if (subpage !== 'lastfm') return;
    setLfmQueueCount(getPendingLastFmQueueCount());
    const consumePending = () => {
      try {
        const pending = localStorage.getItem(LASTFM_PENDING_TOKEN_KEY) || '';
        if (pending && !loadLastFmConfig().sessionKey) {
          setLfmToken(pending);
          void completeLastFmWebToken(pending, true);
        }
      } catch {
        // Ignore storage errors
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === LASTFM_PENDING_TOKEN_KEY && e.newValue) {
        setLfmToken(e.newValue);
        void completeLastFmWebToken(e.newValue, false);
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; token?: string } | null;
      if (d?.type === 'LASTFM_AUTH_TOKEN' && typeof d.token === 'string' && d.token.trim()) {
        setLfmToken(d.token.trim());
        void completeLastFmWebToken(d.token.trim(), false);
      }
    };
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('melodic_lastfm_auth');
        bc.onmessage = (ev: MessageEvent) => {
          const d = ev.data as { type?: string; token?: string } | null;
          if (d?.type === 'LASTFM_AUTH_TOKEN' && typeof d.token === 'string' && d.token.trim()) {
            setLfmToken(d.token.trim());
            void completeLastFmWebToken(d.token.trim(), false);
          }
        };
      }
    } catch {
      bc = null;
    }
    const onFocus = () => consumePending();
    window.addEventListener('storage', onStorage);
    window.addEventListener('message', onMessage);
    window.addEventListener('focus', onFocus);
    const stopResume = apkRuntime ? onNativeAppResume(() => consumePending()) : () => {};
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('focus', onFocus);
      stopResume();
      try {
        bc?.close();
      } catch {
        // Ignore close errors
      }
    };
  });

  const getStorageKb = () => {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('melodic_')) {
        total += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
    }
    return (total / 1024).toFixed(1);
  };

  const Toggle = ({
    active,
    label,
    disabled = false,
    onClick,
  }: {
    active: boolean;
    label: string;
    disabled?: boolean;
    onClick: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`settings-toggle w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
        active ? '' : 'bg-zinc-700'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
      style={active ? { backgroundColor: accentColor } : undefined}
      aria-pressed={active}
      role="switch"
      aria-label={label}
    >
      <div
        className={`settings-toggle-thumb w-5 h-5 rounded-full bg-white shadow transition-transform ${
          active ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );

  const openSub = (k: SettingsSubpageKey) => {
    if (k === 'edit_profile') {
      setDraftName(profile.name);
      setDraftHandle(profile.handle);
      setDraftTags(profile.tags);
    }
    if (k === 'customization') {
      setDraftBg(customBg.startsWith('http') ? customBg : '');
      setDraftHero(homeHeroImage.startsWith('http') ? homeHeroImage : '');
      setDraftHeader(homeHeaderImage.startsWith('http') ? homeHeaderImage : '');
    }
    setSubpage(k);
  };

  const openPicker = (
    title: string,
    value: string,
    options: Array<OptionItem<string>>,
    onSelect: (v: string) => void
  ) => {
    setPicker({ title, value, options, onSelect });
  };

  const audioDriverLabel =
    audioSettings.audioDriver === 'webaudio'
      ? 'Web Audio API (32/64-bit)'
      : audioSettings.audioDriver === 'html5'
      ? 'Direct HTML5 Driver'
      : 'Direct PCM Engine';

  const audioFocusLabel =
    audioSettings.audioFocus === 'duck'
      ? es
        ? 'Atenuar y reanudar'
        : 'Duck & resume'
      : audioSettings.audioFocus === 'pause'
      ? es
        ? 'Pausar y reanudar'
        : 'Pause & resume'
      : es
      ? 'Ignorar foco'
      : 'Ignore focus';

  const langDetailLabel =
    lang === 'system'
      ? translate(lang, 'systemDefault')
      : lang === 'es'
      ? 'Español'
      : 'English';

  useEffect(() => {
    if (settingsSearchOpen || !subpage) return;
    const focusText = pendingFocusTextRef.current;
    if (!focusText) return;
    pendingFocusTextRef.current = null;
    const targetNorm = normalizeSearchText(focusText);

    const timer = window.setTimeout(() => {
      const root = document.querySelector('.settings-subpage');
      if (!root) return;

      // Expand any collapsed section that contains the matching text
      const sections = Array.from(root.querySelectorAll('.settings-group'));
      for (const sec of sections) {
        const titleBtn = sec.querySelector<HTMLButtonElement>('.settings-group-title');
        if (titleBtn && normalizeSearchText(titleBtn.textContent || '').includes(targetNorm)) {
          // If the section appears collapsed (only header controls rendered), open it automatically
          if (sec.querySelectorAll('p, label').length === 0 && sec.querySelectorAll('button').length <= 2) {
            titleBtn.click();
          }
          sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
          titleBtn.style.transition = 'box-shadow 220ms ease, background-color 220ms ease';
          titleBtn.style.borderRadius = '10px';
          titleBtn.style.boxShadow = `0 0 0 2px ${accentColor}`;
          window.setTimeout(() => {
            titleBtn.style.boxShadow = '';
          }, 1800);
          return;
        }
      }

      const candidates = Array.from(
        root.querySelectorAll<HTMLElement>('button, label, div.flex, p, span')
      );
      const exact = candidates.find((el) => {
        if (el.children.length > 3) return false;
        const txt = normalizeSearchText(el.textContent || '');
        return txt.length > 0 && txt.length < 140 && txt.includes(targetNorm);
      });
      if (exact) {
        const row = exact.closest<HTMLElement>('button, label, .settings-row, .rounded-2xl, .rounded-\\[20px\\]') || exact;
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const prevShadow = row.style.boxShadow;
        const prevRadius = row.style.borderRadius;
        row.style.transition = 'box-shadow 240ms ease';
        if (!prevRadius) row.style.borderRadius = '14px';
        row.style.boxShadow = `0 0 0 2px ${accentColor}`;
        window.setTimeout(() => {
          row.style.boxShadow = prevShadow;
          row.style.borderRadius = prevRadius;
        }, 1900);
      }
    }, 90);

    return () => window.clearTimeout(timer);
  }, [subpage, settingsSearchOpen, accentColor]);

  if (settingsSearchOpen) {
    const closeSearch = () => {
      setSettingsSearchOpen(false);
      setSettingsQuery('');
      setSearchGroupFilter('all');
    };

    const allEntries = buildSettingsSearchEntries({
      es,
      eqAdv,
      uiPrefs,
      audioDriverLabel,
      eqEnabled,
      langDetailLabel,
      storageKb: Number(getStorageKb()) || 0,
      subscriptionsCount: subscriptions.length,
      ytmConnected: Boolean(ytmSession?.connected || loadYtmCookie()),
      metrolistConnected: Boolean(metrolistSession?.connected),
      soundcloudLabel: soundcloudStatus?.connected
        ? soundcloudStatus.authMode === 'token'
          ? es
            ? 'Conectado · Token'
            : 'Connected · Token'
          : es
          ? 'Conectado · OAuth'
          : 'Connected · OAuth'
        : undefined,
      lastfmUsername: lfm.sessionKey ? lfm.username : undefined,
      apkRuntime,
      profileName: profile.name,
      profileHandle: profile.handle,
      outputDevices: OUTPUT_DEVICE_NAMES,
      openTarget: (targetSubpage, focusText) => {
        pendingFocusTextRef.current = focusText || null;
        closeSearch();
        openSub(targetSubpage);
      },
      toggleBypassDevice,
      onOpenEq: () => {
        closeSearch();
        onOpenEq();
      },
      onOpenServices: () => {
        closeSearch();
        onOpenServices();
      },
      onOpenLanguage: () => {
        closeSearch();
        onOpenLanguage();
      },
      onExportData: () => {
        closeSearch();
        onExportData();
      },
      onTriggerRestoreBackup: () => {
        closeSearch();
        onTriggerRestoreBackup();
      },
      onTriggerFileImport: () => {
        closeSearch();
        onTriggerFileImport();
      },
      onTriggerAudioImport: () => {
        closeSearch();
        onTriggerAudioImport();
      },
      onTriggerAudioFolderImport: () => {
        closeSearch();
        onTriggerAudioFolderImport();
      },
      onOpenLinkImport: () => {
        closeSearch();
        onOpenLinkImport();
      },
      onOpenResetDialog: () => {
        closeSearch();
        setSubpage(null);
        setResetDialogOpen(true);
      },
      onCycleAccent: () => {
        cycleAccentPreset();
      },
      onToast,
      onRescanLibrary,
      onCleanupLibrary,
      onCleanDuplicates,
    });

    const scoredEntries = allEntries
      .map((entry) => ({ entry, score: scoreSettingsEntry(entry, settingsQuery) }))
      .filter((item) => item.score > 0);

    const visibleEntries = scoredEntries
      .filter((item) => searchGroupFilter === 'all' || item.entry.group === searchGroupFilter)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry);

    const groupCounts = new Map<SettingsSearchGroup, number>();
    for (const item of scoredEntries) {
      groupCounts.set(item.entry.group, (groupCounts.get(item.entry.group) || 0) + 1);
    }

    const groupedSections = SETTINGS_SEARCH_GROUPS.map((g) => ({
      ...g,
      items: visibleEntries.filter((e) => e.group === g.key),
    })).filter((g) => g.items.length > 0);

    const renderEntryCard = (entry: (typeof allEntries)[number]) => (
      <button
        key={entry.id}
        type="button"
        onClick={entry.onSelect}
        className="w-full text-left bg-[#121316] hover:bg-white/[0.05] active:bg-white/[0.08] rounded-[20px] p-4 transition-colors space-y-1.5"
      >
        <p className="text-[16px] leading-[1.3] font-medium text-zinc-100">{entry.title}</p>
        <p className="text-[13.5px] leading-snug" style={{ color: accentColor }}>
          {entry.detail}
        </p>
        <p className="text-[12px] leading-snug italic text-zinc-300/90 pt-0.5">
          {entry.breadcrumb}
        </p>
      </button>
    );

    return (
      <div className="settings-view space-y-5 pb-10 max-w-2xl mx-auto px-1">
        <div className="sticky top-0 z-20 -mx-1 px-1 pt-1 pb-1 bg-black/95 backdrop-blur-md">
          <button
            type="button"
            onClick={closeSearch}
            className="w-11 h-11 rounded-full hover:bg-white/[0.08] active:bg-white/[0.12] flex items-center justify-center text-white transition-colors"
            aria-label={es ? 'Volver' : 'Back'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        </div>

        <M3BigTitle title={es ? 'Buscar ajustes' : 'Search settings'} />

        <div className="relative">
          <Search className="w-5 h-5 text-zinc-300 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            autoFocus
            value={settingsQuery}
            onChange={(e) => setSettingsQuery(e.target.value)}
            placeholder={
              es
                ? 'Buscar ajustes, carpetas o subcategorías'
                : 'Search settings, folders or subcategories'
            }
            aria-label={es ? 'Buscar ajustes' : 'Search settings'}
            className="w-full h-[52px] rounded-full bg-[#181a1f] pl-12 pr-12 text-[16px] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/20"
          />
          {settingsQuery && (
            <button
              type="button"
              onClick={() => setSettingsQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
              aria-label={es ? 'Limpiar búsqueda' : 'Clear search'}
            >
              <XCircle className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Folder / category quick filter chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSearchGroupFilter('all')}
            className={`shrink-0 h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors border ${
              searchGroupFilter === 'all'
                ? 'text-zinc-950 border-transparent'
                : 'bg-[#141518] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
            }`}
            style={searchGroupFilter === 'all' ? { backgroundColor: accentColor } : undefined}
          >
            {es ? 'Todo' : 'All'} ({scoredEntries.length})
          </button>
          {SETTINGS_SEARCH_GROUPS.map((g) => {
            const count = groupCounts.get(g.key) || 0;
            if (count === 0 && searchGroupFilter !== g.key) return null;
            const active = searchGroupFilter === g.key;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => setSearchGroupFilter(active ? 'all' : g.key)}
                className={`shrink-0 h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors border ${
                  active
                    ? 'text-zinc-950 border-transparent'
                    : 'bg-[#141518] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                }`}
                style={active ? { backgroundColor: accentColor } : undefined}
              >
                {es ? g.labelEs : g.labelEn} ({count})
              </button>
            );
          })}
        </div>

        {visibleEntries.length === 0 ? (
          <div className="rounded-[20px] bg-[#121316] px-5 py-10 text-center space-y-2">
            <p className="text-[15px] font-medium text-zinc-200">
              {es ? 'Sin resultados' : 'No results'}
            </p>
            <p className="text-[13px] text-zinc-400">
              {es
                ? 'Prueba con carpetas o términos como letras, USB, tema, descargas, red, artista o idioma.'
                : 'Try folders or terms like lyrics, USB, theme, downloads, network, artist or language.'}
            </p>
            {searchGroupFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSearchGroupFilter('all')}
                className="mt-2 inline-flex h-8 px-4 items-center rounded-full text-xs font-semibold text-zinc-950"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Ver en todas las categorías' : 'Search all categories'}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {groupedSections.map((section) => (
              <div key={section.key} className="space-y-2.5">
                <div className="flex items-center justify-between px-2">
                  <h2
                    className="text-[14px] font-semibold tracking-[-0.005em]"
                    style={{ color: accentColor }}
                  >
                    {es ? section.labelEs : section.labelEn}
                  </h2>
                  <span className="text-[12px] text-zinc-500 font-medium">
                    {section.items.length}
                  </span>
                </div>
                <div className="space-y-2.5">{section.items.map(renderEntryCard)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (subpage) {
    const titles: Record<SettingsSubpageKey, string> = {
      edit_profile: translate(lang, 'edit'),
      privacy: translate(lang, 'privacy'),
      subscription: translate(lang, 'subscription'),
      taste: translate(lang, 'taste'),
      statistics: translate(lang, 'statistics'),
      notifications: translate(lang, 'notifications'),
      general: translate(lang, 'general'),
      audio: translate(lang, 'audio'),
      cache: translate(lang, 'cache'),
      view: translate(lang, 'view'),
      player: translate(lang, 'playerSettings'),
      customization: translate(lang, 'customization'),
      import_menu: translate(lang, 'import'),
      network_folders: es ? 'Carpetas indexadas de red' : 'Network indexing folders',
      other_library: es ? 'Otros ajustes de biblioteca' : 'Other library settings',
      lastfm: 'Last.fm',
      ytmusic: 'YouTube Music',
      metrolist: 'Metrolist (Cookies)',
      soundcloud: 'SoundCloud',
      speed_dial: es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions',
      app_info: es ? 'Información de la app' : 'App Info',
      themes: es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors',
      navigation: es ? 'Navegación e inicio de medios' : 'Navigation & media start',
      media_lists: es ? 'Listas de medios' : 'Media lists',
      now_playing: es ? 'Pantallas de reproducción actual' : 'Now playing screens',
      page_home: es ? 'Página de inicio' : 'Home page',
      home_icon: es ? 'Icono de página de inicio' : 'Home page icon',
      page_library: es ? 'Página Biblioteca' : 'Library page',
      page_album: es ? 'Página Álbum' : 'Album page',
      page_artist: es ? 'Página Artista' : 'Artist page',
      page_genre: es ? 'Página Género' : 'Genre page',
      page_playlists: es ? 'Página Listas de reproducción' : 'Playlists page',
      page_search: es ? 'Buscar página' : 'Search page',
      advanced: es ? 'Avanzado' : 'Advanced',
      lyrics_settings: 'Lyrics and subtitles',
      downloads_storage: 'Downloads and storage',
    };

    const pickerModal = picker && (
      <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setPicker(null)} />
        <div className="relative z-10 w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#141518] border border-white/10 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
            <h3 className="font-display text-base font-bold text-white">{picker.title}</h3>
            <button
              type="button"
              onClick={() => setPicker(null)}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-[60vh] overflow-y-auto">
            {picker.options.map((opt) => {
              const selected = picker.value === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    picker.onSelect(opt.value);
                    setPicker(null);
                  }}
                  className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-white/[0.04]"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{opt.label}</p>
                    {opt.desc && <p className="text-xs text-zinc-400 mt-0.5">{opt.desc}</p>}
                  </div>
                  {selected && <span style={{ color: accentColor }}>✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );

    const sliderStyleModal = (
      <PlayerSliderStyleModal
        open={sliderStyleOpen}
        value={displaySettings.playerSliderStyle || 'neon_glow'}
        accentColor={accentColor}
        es={es}
        onSelect={(style) => {
          onUpdateDisplaySettings({ playerSliderStyle: style });
          onToast(
            `${es ? 'Estilo de barra:' : 'Slider style:'} ${getPlayerSliderStyleLabel(style)}`
          );
        }}
        onClose={() => setSliderStyleOpen(false)}
      />
    );

    const miniPlayerBgModal = (
      <MiniPlayerBgModal
        open={miniBgOpen}
        value={displaySettings.miniPlayerBgStyle || 'follow_theme'}
        accentColor={accentColor}
        es={es}
        onSelect={(style) => {
          onUpdateDisplaySettings({ miniPlayerBgStyle: style });
          onToast(es ? 'Fondo del minirreproductor actualizado' : 'Mini player background updated');
        }}
        onClose={() => setMiniBgOpen(false)}
      />
    );

    if (subpage === 'lyrics_settings') {
      return (
        <div className="settings-view settings-subpage max-w-2xl mx-auto px-1">
          <LyricsSubpage
            es={es}
            accentColor={accentColor}
            uiPrefs={uiPrefs}
            onUpdateUiPrefs={updateUiPrefs}
            onBack={() => setSubpage(null)}
            openPicker={openPicker}
            onToast={onToast}
          />
          {pickerModal}
        </div>
      );
    }

    if (subpage === 'downloads_storage') {
      const localCount = allTracks.filter((t) => t.platform === 'local').length;
      return (
        <div className="settings-view settings-subpage max-w-2xl mx-auto px-1">
          <DownloadsStorageSubpage
            es={es}
            accentColor={accentColor}
            uiPrefs={uiPrefs}
            offlineCount={localCount}
            storageKb={getStorageKb()}
            onUpdateUiPrefs={updateUiPrefs}
            onBack={() => setSubpage(null)}
            onClearSongCache={onClearCache}
            openPicker={openPicker}
            onToast={onToast}
          />
          {pickerModal}
        </div>
      );
    }

    if (INTERFACE_SUBPAGE_KEYS.has(subpage)) {
      const parentBack: Partial<Record<SettingsSubpageKey, SettingsSubpageKey>> = {
        home_icon: 'page_home',
      };
      return (
        <div className="settings-view settings-subpage max-w-2xl mx-auto px-1">
          <InterfaceSubpages
            subpage={subpage}
            es={es}
            accentColor={accentColor}
            uiPrefs={uiPrefs}
            onUpdateUiPrefs={updateUiPrefs}
            onResetUiPrefsKeys={resetUiPrefsKeys}
            displaySettings={displaySettings}
            onUpdateDisplaySettings={onUpdateDisplaySettings}
            streamingSettings={streamingSettings}
            platform={platform}
            playerLayout={playerLayout}
            playerBg={playerBg}
            visualizerEnabled={visualizerEnabled}
            showPlatformTag={showPlatformTag}
            continueQueue={continueQueue}
            infinityQueue={infinityQueue}
            restoreMode={restoreMode}
            insertPos={insertPos}
            customBg={customBg}
            homeHeroImage={homeHeroImage}
            homeHeaderImage={homeHeaderImage}
            draftBg={draftBg}
            draftHero={draftHero}
            draftHeader={draftHeader}
            onSetDraftBg={setDraftBg}
            onSetDraftHero={setDraftHero}
            onSetDraftHeader={setDraftHeader}
            onSetAccentColor={onSetAccentColor}
            onSetCustomBg={onSetCustomBg}
            onUploadCustomBg={onUploadCustomBg}
            onSetHomeHeroUrl={onSetHomeHeroUrl}
            onUploadHomeHero={onUploadHomeHero}
            onResetHomeHero={onResetHomeHero}
            onSetHomeHeaderUrl={onSetHomeHeaderUrl}
            onUploadHomeHeader={onUploadHomeHeader}
            onClearHomeHeader={onClearHomeHeader}
            onSetPlayerLayout={onSetPlayerLayout}
            onSetPlayerBg={onSetPlayerBg}
            onSetVisualizer={onSetVisualizer}
            onSetShowPlatformTag={onSetShowPlatformTag}
            onSetContinueQueue={onSetContinueQueue}
            onToggleInfinityQueue={onToggleInfinityQueue}
            onSetRestoreMode={onSetRestoreMode}
            onToggleInsertPos={onToggleInsertPos}
            onOpenLanguage={onOpenLanguage}
            onOpenPlatformPicker={onOpenPlatformPicker}
            onOpenEq={onOpenEq}
            onOpenSliderStyle={() => setSliderStyleOpen(true)}
            onOpenMiniPlayerBg={() => setMiniBgOpen(true)}
            onOpenSub={(k) => openSub(k)}
            onBack={() => setSubpage(parentBack[subpage] || null)}
            onCycleAccent={cycleAccentPreset}
            onExportData={onExportData}
            onTriggerRestoreBackup={onTriggerRestoreBackup}
            onTriggerAudioFolderImport={onTriggerAudioFolderImport}
            onRescanLibrary={onRescanLibrary}
            onCleanupLibrary={onCleanupLibrary}
            openPicker={openPicker}
            onToast={onToast}
            langLabel={langDetailLabel}
            subscriptionsCount={subscriptions.length}
            playlists={playlists}
            onDeletePlaylist={onDeletePlaylist}
            duplicateCount={duplicateSummary?.totalRemovable || 0}
            onCleanDuplicates={onCleanDuplicates}
          />
          {pickerModal}
          {sliderStyleModal}
          {miniPlayerBgModal}
        </div>
      );
    }

    return (
      <div className="settings-view settings-subpage space-y-6 pb-8 max-w-2xl mx-auto">
        <M3TopBar
          title={titles[subpage]}
          compactTitle
          onBack={() => setSubpage(null)}
          onSearchToggle={() => {
            setSettingsSearchOpen(true);
            setSearchGroupFilter('all');
          }}
          onHelp={() => onToast(es ? 'Ajustes de Melodic' : 'Melodic settings')}
        />

        {subpage === 'edit_profile' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{es ? 'Nombre' : 'Name'}</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Handle</label>
              <input
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Tags</label>
              <input
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateProfile({
                  name: draftName.trim() || 'Melodic User',
                  handle: draftHandle.trim() || '@melodic_user',
                  tags: draftTags.trim() || '#music',
                });
                setSubpage(null);
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        )}

        {subpage === 'privacy' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Modo incógnito' : 'Incognito mode'}</p>
                <p className="text-xs text-zinc-400">{es ? 'No guardar historial reciente' : 'Pause listening history'}</p>
              </div>
              <Toggle
                active={!!prefs.incognito}
                label={es ? 'Modo incógnito' : 'Incognito mode'}
                onClick={() => onTogglePref('incognito')}
              />
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-rose-400">{es ? 'Borrar historial reciente' : 'Clear recent history'}</p>
                <p className="text-xs text-zinc-400">{stats.recent} {translate(lang, 'tracks')}</p>
              </div>
              <Trash2 className="w-4 h-4 text-rose-400" />
            </button>
            {onRestoreHidden && (
              <button
                type="button"
                disabled={!stats.hidden}
                onClick={onRestoreHidden}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04] disabled:opacity-45"
              >
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Restaurar canciones retiradas' : 'Restore hidden songs'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {stats.hidden || 0} {translate(lang, 'tracks')}
                  </p>
                </div>
                <RotateCcw className="w-4 h-4 text-zinc-400" />
              </button>
            )}
            <button
              type="button"
              onClick={onSignOutAll}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Cerrar sesiones conectadas' : 'Sign out of connected services'}</p>
                <p className="text-xs text-zinc-400">{es ? 'Desconectar Google y otras cuentas' : 'Disconnect Google and other accounts'}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
          </div>
        )}

        {subpage === 'subscription' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-6 text-center space-y-4">
            <MelodicBrandMark
              variant="hd"
              alt="Melodic"
              className="w-20 h-20 mx-auto rounded-2xl border border-white/15 shadow-lg"
            />
            <div>
              <h3 className="font-display text-lg font-bold text-white">Melodic Open Edition</h3>
              <p className="text-xs text-zinc-400 mt-1">
                {es
                  ? 'Todas las funciones desbloqueadas localmente (EQ 32 bandas, YouTube Music, M3U/CSV).'
                  : 'All local features unlocked (32-band EQ, YouTube Music, M3U/CSV import).'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenServices}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'yourServices')}
            </button>
          </div>
        )}

        {subpage === 'ytmusic' && (
          <YouTubeMusicSettingsPanel
            es={es}
            accentColor={accentColor}
            googleAccount={googleAccount}
            googleSignedIn={googleSignedIn}
            onGoogleSignedIn={onGoogleAccountUpdated}
            onGoogleSignOut={onSignOutGoogle}
            onGoogleTracksSynced={onImportYtmTracks}
            onSessionChange={setYtmSession}
            onEnsureAddonInstalled={(st, gmailEmail) => {
              const existing = streamingSettings.plugins || [];
              if (existing.some((p) => p.pluginId === 'youtube_music')) return;
              const labelEmail = st?.accountEmail || gmailEmail || googleAccount?.email;
              onUpdateStreamingSettings({
                plugins: [
                  {
                    id: `plg_youtube_music_${Date.now()}`,
                    pluginId: 'youtube_music',
                    name: st?.accountName || (labelEmail ? `YouTube Music · ${labelEmail.split('@')[0]}` : 'YouTube Music'),
                    serverUrl: 'https://music.youtube.com',
                    username: labelEmail || undefined,
                    enabled: true,
                    addedAt: Date.now(),
                    lastSyncAt: Date.now(),
                  },
                  ...existing,
                ],
              });
            }}
            onToast={onToast}
          />
        )}

        {subpage === 'metrolist' && (
          <MetrolistSettingsPanel
            es={es}
            accentColor={accentColor}
            onTracksSynced={onImportYtmTracks}
            onSessionChange={setMetrolistSession}
            onEnsureAddonInstalled={(st) => {
              const existing = streamingSettings.plugins || [];
              if (existing.some((p) => p.pluginId === 'metrolist')) return;
              const labelEmail = st?.accountEmail;
              onUpdateStreamingSettings({
                plugins: [
                  {
                    id: `plg_metrolist_${Date.now()}`,
                    pluginId: 'metrolist',
                    name: st?.accountName || (labelEmail ? `Metrolist · ${labelEmail.split('@')[0]}` : 'Metrolist (Cookies)'),
                    serverUrl: 'https://music.youtube.com',
                    username: labelEmail || undefined,
                    enabled: true,
                    addedAt: Date.now(),
                    lastSyncAt: Date.now(),
                  },
                  ...existing,
                ],
              });
            }}
            onToast={onToast}
          />
        )}

        {subpage === 'soundcloud' && (
          <SoundCloudSettingsPanel
            es={es}
            accentColor={accentColor}
            onStatusChange={setSoundcloudStatus}
            onToast={onToast}
          />
        )}

        {subpage === 'lastfm' && (() => {
          const hasKeys = Boolean(lfm.apiKey.trim() && lfm.secret.trim());
          const webCallbackUrl =
            !apkRuntime && typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)
              ? `${window.location.origin}/api/lastfm/callback`
              : '';
          const directWebAuthUrl = hasKeys
            ? buildLastFmWebAuthUrl({
                apiKey: lfm.apiKey,
                callbackUrl: webCallbackUrl || undefined,
                token: !webCallbackUrl && lfmToken.trim() ? lfmToken.trim() : undefined,
              })
            : '';
          const generatedTokenUrl =
            lfm.apiKey.trim() && lfmToken.trim()
              ? buildLastFmWebAuthUrl({ apiKey: lfm.apiKey, token: lfmToken.trim() })
              : '';

          return (
            <div className="space-y-4">
              {lfm.sessionKey ? (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>
                          {es ? 'Conectado como' : 'Connected as'}{' '}
                          <span className="font-bold">@{lfm.username}</span>
                        </span>
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {lfmQueueCount > 0
                          ? es
                            ? `${lfmQueueCount} scrobbles pendientes en cola`
                            : `${lfmQueueCount} queued scrobbles waiting`
                          : es
                          ? 'Cola de scrobbling al día'
                          : 'Scrobble queue up to date'}
                      </p>
                    </div>
                    <a
                      href={`https://www.last.fm/user/${encodeURIComponent(lfm.username)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (apkRuntime) {
                          e.preventDefault();
                          openWebOrExternal(`https://www.last.fm/user/${encodeURIComponent(lfm.username)}`);
                        }
                      }}
                      className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{es ? 'Abrir perfil' : 'Open profile'}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={lfmBusy}
                    onClick={async () => {
                      setLfmBusy(true);
                      try {
                        await flushLastFmQueue();
                        const left = getPendingLastFmQueueCount();
                        setLfmQueueCount(left);
                        onToast(
                          left === 0
                            ? es
                              ? 'Scrobbles sincronizados con Last.fm'
                              : 'Scrobbles synced to Last.fm'
                            : es
                            ? `Quedan ${left} scrobbles en cola`
                            : `${left} scrobbles remaining in queue`
                        );
                      } finally {
                        setLfmBusy(false);
                      }
                    }}
                    className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-45"
                    style={{ backgroundColor: accentColor }}
                  >
                    <RefreshCw className={`w-4 h-4 ${lfmBusy ? 'animate-spin' : ''}`} />
                    <span>{es ? 'Sincronizar scrobbles ahora' : 'Sync scrobbles now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...lfm, enabled: !lfm.enabled };
                      saveLastFmConfig(next);
                      setLfm(next);
                    }}
                    className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-semibold"
                  >
                    {lfm.enabled
                      ? es
                        ? 'Scrobbling: activado'
                        : 'Scrobbling: on'
                      : es
                      ? 'Scrobbling: desactivado'
                      : 'Scrobbling: off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      lastFmLogout();
                      setLfm(loadLastFmConfig());
                      onToast(es ? 'Last.fm desconectado' : 'Last.fm disconnected');
                    }}
                    className="w-full h-11 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 text-rose-300 text-sm font-semibold"
                  >
                    {es ? 'Desconectar' : 'Disconnect'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Step 1: Web links to generate API Key & Shared Secret */}
                  <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-rose-400" />
                      <span>
                        {es
                          ? '1 · Generar API Key y Código Secreto (Shared Secret)'
                          : '1 · Generate API Key & Shared Secret'}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {es
                        ? 'Abre la web oficial de Last.fm para crear tu aplicación y copiar tu API Key y Shared Secret (código secreto).'
                        : 'Open the official Last.fm web page to create an API account and copy your API Key and Shared Secret.'}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <a
                        href={LASTFM_CREATE_API_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (apkRuntime) {
                            e.preventDefault();
                            openWebOrExternal(LASTFM_CREATE_API_URL);
                          }
                        }}
                        className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>{es ? 'Crear API Key y código secreto' : 'Create API Key & Secret'}</span>
                      </a>
                      <a
                        href={LASTFM_API_ACCOUNTS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (apkRuntime) {
                            e.preventDefault();
                            openWebOrExternal(LASTFM_API_ACCOUNTS_URL);
                          }
                        }}
                        className="h-10 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>{es ? 'Ver mis claves / Shared Secret' : 'View my API Keys / Secret'}</span>
                      </a>
                    </div>

                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        placeholder="API key"
                        value={lfm.apiKey}
                        onChange={(e) => {
                          const next = { ...lfm, apiKey: e.target.value };
                          setLfm(next);
                          saveLastFmConfig(next);
                        }}
                        autoCapitalize="none"
                        spellCheck={false}
                        className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white font-mono"
                      />
                      <input
                        type="password"
                        placeholder="Shared secret (código secreto)"
                        value={lfm.secret}
                        onChange={(e) => {
                          const next = { ...lfm, secret: e.target.value };
                          setLfm(next);
                          saveLastFmConfig(next);
                        }}
                        className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Step 2: Direct Web Auth Sync */}
                  <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {es
                          ? '2 · Enlace directo para sincronizar Last.fm'
                          : '2 · Direct link to sync Last.fm'}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {apkRuntime
                        ? es
                          ? 'Genera un token y abre Last.fm en tu navegador para autorizar el acceso. Al aceptar y volver a Melodic, se completará la sincronización.'
                          : 'Generate a token and open Last.fm in your browser to authorize access. After approving and returning to Melodic, sync completes automatically.'
                        : es
                        ? 'Abre la ventana web de autorización de Last.fm con tu API Key, acepta el acceso y Melodic se sincronizará automáticamente.'
                        : 'Open the Last.fm authorization window with your API Key, approve access, and Melodic will sync automatically.'}
                    </p>

                    {!apkRuntime && hasKeys && webCallbackUrl ? (
                      <a
                        href={directWebAuthUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          saveLastFmConfig(lfm);
                          setLfmError(null);
                          onToast(
                            es
                              ? 'Abriendo ventana web de Last.fm…'
                              : 'Opening Last.fm authorization window…'
                          );
                        }}
                        className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2"
                        style={{ backgroundColor: accentColor }}
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>
                          {es
                            ? 'Abrir ventana para sincronizar Last.fm'
                            : 'Open Last.fm sync window'}
                        </span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={lfmBusy || !hasKeys}
                        onClick={async () => {
                          setLfmError(null);
                          setLfmBusy(true);
                          try {
                            const token = await lastFmGetToken(lfm.apiKey, lfm.secret);
                            setLfmToken(token);
                            try {
                              localStorage.setItem(LASTFM_PENDING_TOKEN_KEY, token);
                            } catch {
                              // Ignore storage errors
                            }
                            const authUrl = buildLastFmWebAuthUrl({ apiKey: lfm.apiKey, token });
                            if (apkRuntime) {
                              await openExternalUrl(authUrl);
                              onToast(
                                es
                                  ? 'Autoriza en el navegador y vuelve a Melodic'
                                  : 'Authorize in your browser and return to Melodic'
                              );
                            } else {
                              onToast(
                                es
                                  ? 'Token generado · pulsa el enlace de abajo para abrir Last.fm'
                                  : 'Token generated · tap the link below to open Last.fm'
                              );
                            }
                          } catch (err) {
                            const msg = err instanceof Error ? err.message : 'Last.fm error';
                            setLfmError(msg);
                            onToast(msg);
                          } finally {
                            setLfmBusy(false);
                          }
                        }}
                        className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-40"
                        style={{ backgroundColor: accentColor }}
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>
                          {lfmBusy
                            ? '…'
                            : es
                            ? 'Generar token y abrir enlace Last.fm'
                            : 'Generate token & open Last.fm link'}
                        </span>
                      </button>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={lfmBusy || !hasKeys}
                        onClick={async () => {
                          setLfmError(null);
                          setLfmBusy(true);
                          try {
                            const token = await lastFmGetToken(lfm.apiKey, lfm.secret);
                            setLfmToken(token);
                            try {
                              localStorage.setItem(LASTFM_PENDING_TOKEN_KEY, token);
                            } catch {
                              // Ignore storage errors
                            }
                            onToast(
                              es ? 'Token generado correctamente' : 'Authorization token generated'
                            );
                          } catch (err) {
                            const msg = err instanceof Error ? err.message : 'Last.fm error';
                            setLfmError(msg);
                            onToast(msg);
                          } finally {
                            setLfmBusy(false);
                          }
                        }}
                        className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        {es ? 'Generar token manual' : 'Generate manual token'}
                      </button>

                      {generatedTokenUrl && (
                        <a
                          href={generatedTokenUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            if (apkRuntime) {
                              e.preventDefault();
                              openWebOrExternal(generatedTokenUrl);
                            }
                          }}
                          className="h-9 px-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{es ? 'Abrir enlace con token' : 'Open token auth link'}</span>
                        </a>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder={
                          es ? 'Token de autorización (?token=...)' : 'Authorization token (?token=...)'
                        }
                        value={lfmToken}
                        onChange={(e) => {
                          const v = e.target.value;
                          setLfmToken(v);
                          try {
                            if (v.trim()) localStorage.setItem(LASTFM_PENDING_TOKEN_KEY, v.trim());
                            else localStorage.removeItem(LASTFM_PENDING_TOKEN_KEY);
                          } catch {
                            // Ignore storage errors
                          }
                        }}
                        autoCapitalize="none"
                        spellCheck={false}
                        className="flex-1 h-10 rounded-xl bg-zinc-950 border border-white/10 px-3 text-xs text-white font-mono"
                      />
                      <button
                        type="button"
                        disabled={lfmBusy || !hasKeys || !lfmToken.trim()}
                        onClick={() => void completeLastFmWebToken(lfmToken, false)}
                        className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-semibold text-white disabled:opacity-40 shrink-0"
                      >
                        {es ? 'Completar sync' : 'Complete sync'}
                      </button>
                    </div>

                    {lfmError && (
                      <p role="alert" className="text-xs text-rose-400">
                        {lfmError}
                      </p>
                    )}

                    {/* Collapsible classic username & password login */}
                    <button
                      type="button"
                      onClick={() => setLfmShowPassLogin((v) => !v)}
                      className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1 pt-1"
                    >
                      {lfmShowPassLogin ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {es
                          ? 'Alternativa: iniciar sesión con usuario y contraseña'
                          : 'Alternative: sign in with username & password'}
                      </span>
                    </button>

                    {lfmShowPassLogin && (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          placeholder={es ? 'Usuario' : 'Username'}
                          value={lfmUser}
                          onChange={(e) => setLfmUser(e.target.value)}
                          autoCapitalize="none"
                          className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white"
                        />
                        <input
                          type="password"
                          placeholder={es ? 'Contraseña' : 'Password'}
                          value={lfmPass}
                          onChange={(e) => setLfmPass(e.target.value)}
                          className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white"
                        />
                        <button
                          type="button"
                          disabled={lfmBusy || !hasKeys || !lfmUser || !lfmPass}
                          onClick={async () => {
                            setLfmError(null);
                            setLfmBusy(true);
                            try {
                              const cfg = await lastFmLogin(lfm.apiKey, lfm.secret, lfmUser, lfmPass);
                              setLfm(cfg);
                              setLfmPass('');
                              void flushLastFmQueue();
                              onToast(es ? 'Last.fm conectado' : 'Last.fm connected');
                            } catch (err) {
                              const msg = err instanceof Error ? err.message : 'Last.fm error';
                              setLfmError(msg);
                              onToast(msg);
                            } finally {
                              setLfmBusy(false);
                            }
                          }}
                          className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/15 font-semibold text-xs text-white disabled:opacity-40"
                        >
                          {lfmBusy ? '…' : es ? 'Conectar con contraseña' : 'Connect with password'}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {subpage === 'taste' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
            <p className="text-xs font-medium text-zinc-400 mb-3">{es ? 'Géneros favoritos' : 'Favorite genres'}</p>
            <div className="flex flex-wrap gap-2">
              {['Pop', 'Rock', 'Electronic', 'Lo-Fi', 'Hip-Hop', 'Jazz', 'Indie', 'Synthwave', 'Latin', 'Classical'].map((g) => {
                const active = tasteGenres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onToggleTasteGenre(g)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors ${
                      active ? 'text-zinc-950' : 'bg-zinc-950 text-zinc-300 border border-white/10'
                    }`}
                    style={active ? { backgroundColor: accentColor } : undefined}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {subpage === 'statistics' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            {[
              [es ? 'Reproducciones totales' : 'Total plays', stats.plays],
              [translate(lang, 'favorites'), stats.liked],
              [translate(lang, 'playlists'), stats.playlists],
              [translate(lang, 'downloads'), stats.downloads],
              [es ? 'Catálogo total' : 'Total catalog', stats.catalog],
            ].map(([label, val]) => (
              <div key={String(label)} className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{label}</span>
                <span className="text-sm font-mono-tabular font-semibold text-white">{val}</span>
              </div>
            ))}
          </div>
        )}

        {subpage === 'notifications' && (
          <div className="space-y-4">
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5">
                <div>
                  <p className="text-sm font-semibold text-white">{es ? 'Controles del reproductor del sistema' : 'System media controls'}</p>
                  <p className="text-xs text-zinc-400">
                    {es ? 'Permitir reproducir y pausar desde la pantalla bloqueada' : 'Allow playback controls on the lock screen'}
                  </p>
                </div>
                <Toggle
                  active={prefs.notif_media !== false}
                  label={es ? 'Controles del reproductor del sistema' : 'System media controls'}
                  onClick={() => onTogglePref('notif_media')}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es
                      ? 'Segundo plano, Batería y Auto-arranque'
                      : 'Background playback, Battery & Autostart'}
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                    {es
                      ? 'Activa Batería sin restricciones y Auto-arranque (Inicio automático) para evitar que Android pause el audio al salir y permitir que reconecte al volver.'
                      : 'Enable unrestricted battery and Autostart so Android does not pause audio when exiting and can reconnect when returning.'}
                  </p>
                </div>
                {apkRuntime && batteryIgnored !== null && (
                  <span
                    className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      batteryIgnored
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {batteryIgnored
                      ? es
                        ? 'Sin restricciones'
                        : 'Unrestricted'
                      : es
                      ? 'Optimizada'
                      : 'Optimized'}
                  </span>
                )}
              </div>

              {apkRuntime ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void requestAndroidIgnoreBatteryOptimizations().then((res) => {
                          setBatteryIgnored(res.ignored);
                          if (res.ignored) {
                            onToast(es ? 'Batería ya sin restricciones' : 'Battery already unrestricted');
                          } else if (res.requested) {
                            onToast(
                              es
                                ? 'Selecciona "No optimizar" o "Sin restricciones"'
                                : 'Select "Don’t optimize" or "Unrestricted"'
                            );
                          }
                        });
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-black transition active:scale-95"
                      style={{ backgroundColor: accentColor }}
                    >
                      {batteryIgnored
                        ? es
                          ? 'Revisar estado de batería'
                          : 'Check battery status'
                        : es
                        ? 'Quitar límite de batería'
                        : 'Allow unrestricted playback'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void openAndroidAutostartSettings().then((res) => {
                          if (res.screen === 'autostart') {
                            onToast(
                              es
                                ? 'Activa "Inicio automático" o "Auto arranque" para Melodic'
                                : 'Enable "Autostart" / "Auto-launch" for Melodic'
                            );
                          } else if (res.screen === 'app_details') {
                            onToast(
                              es
                                ? 'Abre Batería / Inicio automático y permite actividad en segundo plano'
                                : 'Open Battery / Autostart and allow background activity'
                            );
                          } else {
                            onToast(
                              es
                                ? 'No se pudo abrir los ajustes de auto-arranque'
                                : 'Could not open autostart settings'
                            );
                          }
                        });
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-white/10 border border-white/15 hover:bg-white/15 transition active:scale-95"
                    >
                      {es ? 'Activar auto-arranque' : 'Enable autostart'}
                    </button>
                  </div>
                  {(hasAutostartScreen || deviceManufacturer) && (
                    <p className="text-[11px] text-zinc-400">
                      {es
                        ? `Dispositivo${deviceManufacturer ? ` (${deviceManufacturer})` : ''}: si el sistema bloquea el inicio automático, el audio se pausará al salir.`
                        : `Device${deviceManufacturer ? ` (${deviceManufacturer})` : ''}: if autostart is disabled, the system may pause audio on exit.`}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  {es
                    ? 'Disponible en la APK de Android instalada en tu móvil.'
                    : 'Available inside the installed Android APK.'}
                </p>
              )}
            </div>
          </div>
        )}

        {subpage === 'audio' && (
          <div className="space-y-6 pb-8">
            <PlaybackAudioPanel
              es={es}
              accentColor={accentColor}
              uiPrefs={uiPrefs}
              infinityQueue={infinityQueue}
              onToggleInfinityQueue={onToggleInfinityQueue}
              onUpdateUiPrefs={updateUiPrefs}
              onOpenEq={onOpenEq}
              openPicker={openPicker}
              onToast={onToast}
            />
            <M3Section title={es ? 'Controlador de audio' : 'Audio Driver'} accentColor={accentColor}>
              <M3Row
                icon={Speaker}
                label={es ? 'Controlador de audio' : 'Audio Driver'}
                value={audioDriverLabel}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    es ? 'Controlador de audio' : 'Audio Driver',
                    audioSettings.audioDriver,
                    [
                      { value: 'webaudio', label: 'Web Audio API (32/64-bit)' },
                      { value: 'html5', label: 'Direct HTML5 Driver' },
                      { value: 'direct', label: 'Direct PCM Engine' },
                    ],
                    (v) => onUpdateAudioSettings({ audioDriver: v as AudioEngineSettings['audioDriver'] })
                  )
                }
              />
              <M3Row
                icon={SlidersHorizontal}
                label={translate(lang, 'equalizer')}
                value={es ? 'DSP 32 bandas · 20 Hz – 20 kHz' : '32-band DSP · 20 Hz – 20 kHz'}
                accentColor={accentColor}
                onClick={onOpenEq}
              />
              <M3ToggleRow
                icon={Volume2}
                label={es ? 'Normalizar volumen' : 'Volume normalization'}
                active={!!prefs.norm}
                accentColor={accentColor}
                onToggle={() => onTogglePref('norm')}
              />
              <M3ToggleRow
                icon={Music2}
                label={es ? 'Evitar vistas previas (30s)' : 'Avoid 30s previews'}
                active={!allowPreviews}
                accentColor={accentColor}
                onToggle={() => {
                  const next = !allowPreviews;
                  setAllowPreviews(next);
                  setAllowPreviewsPref(next);
                  onToast(
                    next
                      ? es
                        ? 'Vistas previas de 30s activadas'
                        : '30s previews enabled'
                      : es
                      ? 'Vistas previas de 30s bloqueadas'
                      : '30s previews blocked'
                  );
                }}
              />
              <M3ToggleRow
                icon={Headphones}
                label="Fixed 16-bit"
                active={audioSettings.fixed16Bit}
                accentColor={accentColor}
                disabled={audioSettings.btExclusive}
                onToggle={() => onUpdateAudioSettings({ fixed16Bit: !audioSettings.fixed16Bit })}
              />
            </M3Section>

            <M3Section title="USB DAC Exclusive Mode" accentColor={accentColor} defaultOpen={false}>
              <M3ToggleRow
                icon={Usb}
                label="USB DAC Exclusive Mode"
                active={audioSettings.usbDacExclusive}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ usbDacExclusive: !audioSettings.usbDacExclusive })}
              />
              <M3Row
                icon={Gauge}
                label="USB Sample Rate"
                value={audioSettings.usbSampleRate}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'USB Sample Rate',
                    audioSettings.usbSampleRate,
                    ['44.1 kHz', '48 kHz', '88.2 kHz', '96 kHz', '176.4 kHz', '192 kHz', '384 kHz'].map((v) => ({
                      value: v,
                      label: v,
                    })),
                    (v) => onUpdateAudioSettings({ usbSampleRate: v as AudioEngineSettings['usbSampleRate'] })
                  )
                }
              />
              <M3Row
                icon={Sliders}
                label="USB Bit Depth"
                value={audioSettings.usbBitDepth}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'USB Bit Depth',
                    audioSettings.usbBitDepth,
                    ['16-bit', '24-bit', '32-bit'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ usbBitDepth: v as AudioEngineSettings['usbBitDepth'] })
                  )
                }
              />
              <M3Row
                icon={Cpu}
                label="DSD Mode"
                value={audioSettings.dsdMode}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'DSD Mode',
                    audioSettings.dsdMode,
                    ['PCM Conversion', 'DoP (DSD over PCM)', 'Native DSD'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ dsdMode: v as AudioEngineSettings['dsdMode'] })
                  )
                }
              />
            </M3Section>

            <M3Section title="Bluetooth Exclusive Mode" accentColor={accentColor} defaultOpen={false}>
              <M3ToggleRow
                icon={Bluetooth}
                label="Bluetooth Exclusive Mode"
                active={audioSettings.btExclusive}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ btExclusive: !audioSettings.btExclusive })}
              />
              <M3Row
                icon={Gauge}
                label="BT Output Sample Rate"
                value={audioSettings.btSampleRate}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'BT Output Sample Rate',
                    audioSettings.btSampleRate,
                    ['44100 Hz', '48000 Hz', '88200 Hz', '96000 Hz'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ btSampleRate: v as AudioEngineSettings['btSampleRate'] })
                  )
                }
              />
              <M3Row
                icon={AudioLines}
                label="BT Codec"
                value={audioSettings.btCodec}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'BT Codec',
                    audioSettings.btCodec,
                    ['SBC', 'AAC', 'aptX', 'aptX HD', 'LDAC', 'LHDC'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ btCodec: v as AudioEngineSettings['btCodec'] })
                  )
                }
              />
            </M3Section>

            <M3Section title="SoX Resampler & DSP" accentColor={accentColor} defaultOpen={false}>
              <M3Row
                icon={Cpu}
                label="Quality"
                value={audioSettings.soxQuality}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'SoX Quality',
                    audioSettings.soxQuality,
                    ['Quick', 'Low', 'Medium', 'High', 'Very High (slowest)'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ soxQuality: v as AudioEngineSettings['soxQuality'] })
                  )
                }
              />
              <M3Row
                icon={Waves}
                label="Phase Response"
                value={audioSettings.soxPhase}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'Phase Response',
                    audioSettings.soxPhase,
                    ['Minimum Phase', 'Intermediate Phase', 'Linear Phase'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ soxPhase: v as AudioEngineSettings['soxPhase'] })
                  )
                }
              />
              <M3Row
                icon={Sparkles}
                label="Dithering"
                value={audioSettings.soxDithering}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'Dithering',
                    audioSettings.soxDithering,
                    ['None', 'Rectangular', 'Triangular', 'Triangular (High-Pass)', 'Shibata'].map((v) => ({
                      value: v,
                      label: v,
                    })),
                    (v) => onUpdateAudioSettings({ soxDithering: v as AudioEngineSettings['soxDithering'] })
                  )
                }
              />
              <M3SliderRow
                label="Cutoff Ratio"
                value={audioSettings.soxCutoffRatio}
                min={1}
                max={100}
                unit="%"
                accentColor={accentColor}
                onChange={(v) => onUpdateAudioSettings({ soxCutoffRatio: v })}
              />
              <M3ToggleRow
                icon={Headphones}
                label="Mono Playback"
                active={audioSettings.monoPlayback}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ monoPlayback: !audioSettings.monoPlayback })}
              />
              <M3ToggleRow
                icon={Shuffle}
                label="Stereo Swap"
                active={audioSettings.stereoSwap}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ stereoSwap: !audioSettings.stereoSwap })}
              />
              <M3ToggleRow
                icon={Cpu}
                label="Enable 64-bit Process"
                active={audioSettings.process64Bit}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ process64Bit: !audioSettings.process64Bit })}
              />
              <M3ToggleRow
                icon={Folder}
                label="Play next folder"
                active={audioSettings.playNextFolder}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ playNextFolder: !audioSettings.playNextFolder })}
              />
              <M3Row
                icon={Smartphone}
                label="Audio focus"
                value={audioFocusLabel}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'Audio focus',
                    audioSettings.audioFocus,
                    [
                      { value: 'duck', label: es ? 'Atenuar y reanudar' : 'Duck & resume' },
                      { value: 'pause', label: es ? 'Pausar y reanudar' : 'Pause & resume' },
                      { value: 'ignore', label: es ? 'Ignorar foco' : 'Ignore focus' },
                    ],
                    (v) => onUpdateAudioSettings({ audioFocus: v as AudioEngineSettings['audioFocus'] })
                  )
                }
              />
            </M3Section>

            <M3Section
              title={es ? 'Avanzado · Procesamiento de audio y dispositivos' : 'Advanced · Audio processing & devices'}
              accentColor={accentColor}
            >
              <M3ToggleRow
                icon={Waves}
                label={es ? 'Modo experto del ecualizador' : 'Equalizer expert mode'}
                sub={
                  es
                    ? 'Activa el control total de las bandas del ecualizador (número y frecuencias) y ajustes adicionales para el compresor y el limitador.'
                    : 'Enables full control of equalizer bands (count and frequencies) and extra compressor and limiter settings.'
                }
                active={eqAdv.eqExpertMode}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ eqExpertMode: !eqAdv.eqExpertMode })}
              />
              <M3Row
                icon={SlidersHorizontal}
                label={es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size'}
                value={String(eqAdv.eqBlockSize)}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size',
                    String(eqAdv.eqBlockSize),
                    ['2048', '4096', '8192', '16384', '32768'].map((v) => ({
                      value: v,
                      label: v,
                    })),
                    (v) => updateEqAdv({ eqBlockSize: Number(v) })
                  )
                }
              />
              <M3Row
                icon={Trash2}
                label={es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database'}
                accentColor={accentColor}
                trailing="none"
                onClick={() =>
                  onToast(
                    es
                      ? 'Base de datos de AutoEQ restablecida'
                      : 'AutoEQ database reset'
                  )
                }
              />
              <M3ToggleRow
                icon={Usb}
                label={es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections'}
                sub={
                  es
                    ? 'Permite que Melodic gestione directamente dispositivos DAC USB compatibles al conectarlos.'
                    : 'Allows Melodic to directly manage compatible USB DAC devices when connected.'
                }
                active={eqAdv.manageUsbConnections}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ manageUsbConnections: !eqAdv.manageUsbConnections })}
              />
              <M3ToggleRow
                icon={Usb}
                label={es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions'}
                sub={
                  es
                    ? 'Melodic solicitará confirmación del sistema antes de abrir un dispositivo de audio USB.'
                    : 'Melodic will request system confirmation before opening a USB audio device.'
                }
                active={eqAdv.alwaysAskUsbPerms}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ alwaysAskUsbPerms: !eqAdv.alwaysAskUsbPerms })}
              />
              <M3ToggleRow
                icon={VolumeX}
                label={
                  es
                    ? 'Desactivar la protección de volumen exclusivo por USB'
                    : 'Disable USB exclusive volume protection'
                }
                active={eqAdv.disableUsbVolProtection}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ disableUsbVolProtection: !eqAdv.disableUsbVolProtection })
                }
              />
              <M3ToggleRow
                icon={Volume2}
                label={
                  es
                    ? 'Permitir volumen del software en exclusivo por USB'
                    : 'Allow software volume in USB exclusive mode'
                }
                active={eqAdv.allowUsbSoftwareVol}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ allowUsbSoftwareVol: !eqAdv.allowUsbSoftwareVol })}
              />
              <M3ToggleRow
                icon={RefreshCw}
                label={
                  es
                    ? 'Reiniciar el reproductor al cambiar de dispositivo'
                    : 'Restart player on output device change'
                }
                active={eqAdv.restartOnDeviceChange}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ restartOnDeviceChange: !eqAdv.restartOnDeviceChange })}
              />
              <M3ToggleRow
                icon={X}
                label={
                  es
                    ? 'No exponer nunca la cola de sesión de medios'
                    : 'Never expose media session queue'
                }
                active={eqAdv.neverExposeMediaQueue}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ neverExposeMediaQueue: !eqAdv.neverExposeMediaQueue })}
              />
              <M3ToggleRow
                icon={ListMusic}
                label={
                  es
                    ? 'Exponer cola de sesión de medios'
                    : 'Expose media session queue'
                }
                active={eqAdv.exposeMediaQueue}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ exposeMediaQueue: !eqAdv.exposeMediaQueue })}
              />
              <M3ToggleRow
                icon={ListOrdered}
                label={
                  es
                    ? 'Número de pista en la sesión de medios'
                    : 'Track number in media session'
                }
                sub={
                  es
                    ? 'Aviso: Podría romper scrobblers externos.'
                    : 'Warning: May break external scrobblers.'
                }
                active={eqAdv.trackNumberInMediaSession}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ trackNumberInMediaSession: !eqAdv.trackNumberInMediaSession })
                }
              />
              <M3ToggleRow
                icon={Info}
                label={
                  es
                    ? 'Símbolos explícitos en la sesión de medios'
                    : 'Explicit symbols in media session'
                }
                sub={
                  es
                    ? 'Aviso: Podría romper scrobblers externos.'
                    : 'Warning: May break external scrobblers.'
                }
                active={eqAdv.explicitSymbolsInMediaSession}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({
                    explicitSymbolsInMediaSession: !eqAdv.explicitSymbolsInMediaSession,
                  })
                }
              />
              <M3ToggleRow
                icon={RotateCcw}
                label={
                  es
                    ? 'Desactivar la restauración de la sesión de medios'
                    : 'Disable media session restoration'
                }
                active={eqAdv.disableMediaSessionRestore}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ disableMediaSessionRestore: !eqAdv.disableMediaSessionRestore })
                }
              />
              <M3StepperRow
                label={
                  es
                    ? 'Número máximo predeterminado de pistas que el flujo inteligente puede insertar'
                    : 'Default max tracks smart flow can insert'
                }
                value={eqAdv.maxSmartFlowTracks}
                min={1}
                max={50}
                accentColor={accentColor}
                onChange={(v) => updateEqAdv({ maxSmartFlowTracks: v })}
              />
              <M3ToggleRow
                icon={MessageSquareText}
                label={es ? 'Letras Bluetooth' : 'Bluetooth lyrics'}
                sub={
                  es
                    ? 'Muestra letras sincronizadas en dispositivos Bluetooth remotos.'
                    : 'Shows synchronized lyrics on remote Bluetooth devices.'
                }
                active={eqAdv.bluetoothLyrics}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ bluetoothLyrics: !eqAdv.bluetoothLyrics })}
              />
              <M3ToggleRow
                icon={Globe}
                label={es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1'}
                sub={
                  es
                    ? 'Fuerza HTTP/1.1 para la reproducción en dispositivo local.'
                    : 'Forces HTTP/1.1 for local device playback.'
                }
                active={eqAdv.forceHttp11}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ forceHttp11: !eqAdv.forceHttp11 })}
              />
              <M3ToggleRow
                icon={AlertCircle}
                label={
                  es
                    ? 'Ignorar errores del servidor sin conexión'
                    : 'Ignore offline server errors'
                }
                active={eqAdv.ignoreOfflineServerErrors}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ ignoreOfflineServerErrors: !eqAdv.ignoreOfflineServerErrors })
                }
              />
              <div className="p-2 bg-black">
                <M3ResetButton
                  label={
                    es ? 'Restaurar los valores predeterminados' : 'Restore default values'
                  }
                  onClick={() => {
                    setEqAdv(DEFAULT_EQ_ADVANCED_PREFS);
                    saveEqAdvancedPrefs(DEFAULT_EQ_ADVANCED_PREFS);
                    onToast(
                      es
                        ? 'Ajustes avanzados de audio restablecidos'
                        : 'Advanced audio settings restored'
                    );
                  }}
                />
              </div>
            </M3Section>

            <M3Section
              title={es ? 'Configuración de salida' : 'Output configuration'}
              accentColor={accentColor}
            >
              {OUTPUT_DEVICE_NAMES.map((device) => (
                <M3ToggleRow
                  key={device}
                  icon={device === 'Teléfono' ? Smartphone : AudioLines}
                  label={es ? 'Evitar procesamiento' : 'Bypass processing'}
                  sub={
                    es
                      ? `Desactiva ReplayGain, EQ, DSP de Android y el sistema ecualizador para esta salida. (${device})`
                      : `Disables ReplayGain, EQ, Android DSP and system equalizer for this output. (${device})`
                  }
                  active={!!eqAdv.bypassDevices[device]}
                  accentColor={accentColor}
                  onToggle={() => toggleBypassDevice(device)}
                />
              ))}
            </M3Section>
          </div>
        )}

        {subpage === 'cache' && (
          <div className="space-y-4">
            <StorageFoldersPanel
              lang={lang}
              accentColor={accentColor}
              onExportData={onExportData}
              onBuildBackupData={onBuildBackupData}
              onTriggerRestoreBackup={onTriggerRestoreBackup}
              onToast={onToast}
            />

            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{es ? 'Metadatos del navegador' : 'Browser metadata'}</span>
                <span className="text-sm font-mono-tabular text-white">{getStorageKb()} KB</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{translate(lang, 'downloads')}</span>
                <span className="text-sm font-mono-tabular text-white">{stats.downloads}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{translate(lang, 'recent')}</span>
                <span className="text-sm font-mono-tabular text-white">{stats.recent}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClearCache}
              className="w-full h-11 rounded-xl bg-zinc-900 border border-white/10 hover:bg-zinc-800 text-sm font-semibold text-white"
            >
              {es ? 'Borrar historial y elementos ocultos' : 'Clear history and hidden items'}
            </button>

            <button
              type="button"
              onClick={() => {
                const now = Date.now();
                if (now - resetTapAt > 4000) {
                  setResetTapAt(now);
                  onToast(es ? 'Pulsa otra vez para confirmar' : 'Tap again to confirm');
                  return;
                }
                setResetTapAt(0);
                onFactoryReset();
                setSubpage(null);
              }}
              className="w-full h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 text-sm font-semibold text-rose-300"
            >
              {es ? 'Restablecer todos los datos' : 'Reset all local data'}
            </button>
          </div>
        )}

        {subpage === 'view' && (
          <div className="space-y-4">
            <M3DisplayScaleCard
              es={es}
              value={displaySettings.uiScale}
              onChange={(v) => onUpdateDisplaySettings({ uiScale: v })}
            />
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-sm font-semibold text-white">{es ? 'Visualizador de fondo' : 'Audio visualizer'}</span>
              <Toggle
                active={visualizerEnabled}
                label={es ? 'Visualizador de fondo' : 'Background visualizer'}
                onClick={() => onSetVisualizer(!visualizerEnabled)}
              />
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-sm font-semibold text-white">{es ? 'Mostrar plataforma en búsqueda' : 'Show platform in search'}</span>
              <Toggle
                active={showPlatformTag}
                label={es ? 'Mostrar plataforma en búsqueda' : 'Show platform in search'}
                onClick={() => onSetShowPlatformTag(!showPlatformTag)}
              />
            </div>
            </div>
          </div>
        )}

        {subpage === 'player' && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">Layout</p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(['standard', 'vinyl', 'big'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onSetPlayerLayout(l)}
                    className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                  >
                    <span className="text-sm font-semibold text-white capitalize">{l}</span>
                    {playerLayout === l && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">Player Background</p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(['none', 'tint', 'unified', 'cover', 'color'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => onSetPlayerBg(b)}
                    className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                  >
                    <span className="text-sm font-semibold text-white capitalize">{b}</span>
                    {playerBg === b && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">
                {es ? 'Forma del minirreproductor' : 'Mini-player shape'}
              </p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(
                  [
                    ['capsule', es ? 'Cápsula (semitransparente)' : 'Capsule (translucent)'],
                    ['rectangular', es ? 'Rectangular (semitransparente)' : 'Rectangular (translucent)'],
                  ] as const
                ).map(([shape, label]) => {
                  const active = (displaySettings.miniPlayerShape || 'capsule') === shape;
                  return (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ miniPlayerShape: shape })}
                      className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                    >
                      <span className="text-sm font-semibold text-white">{label}</span>
                      {active && <span style={{ color: accentColor }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">
                {es ? 'Estilo de barra del reproductor' : 'Player slider style'}
              </p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSliderStyleOpen(true)}
                  className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                >
                  <span className="text-sm font-semibold text-white">
                    {es ? 'Player slider style' : 'Player slider style'}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-zinc-400">
                    <span>{getPlayerSliderStyleLabel(displaySettings.playerSliderStyle)}</span>
                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {subpage === 'general' && (
          <div className="space-y-4">
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={onOpenPlatformPicker}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
              >
                <div className="text-left">
                  <p className="text-sm font-semibold text-white">{translate(lang, 'platform')}</p>
                  <p className="text-xs text-zinc-400">{platform.toUpperCase()}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500" />
              </button>
              <button
                type="button"
                onClick={onToggleInsertPos}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
              >
                <span className="text-sm font-semibold text-white">{es ? 'Dónde colocar nuevas listas' : 'New playlist position'}</span>
                <span className="text-xs text-zinc-400">
                  {insertPos === 'start' ? (es ? 'Inicio' : 'Start') : es ? 'Final' : 'End'} ›
                </span>
              </button>
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm font-semibold text-white">{es ? 'Continuar la cola' : 'Continue queue'}</span>
                <Toggle
                  active={continueQueue}
                  label={es ? 'Continuar la cola' : 'Continue queue'}
                  onClick={() => onSetContinueQueue(!continueQueue)}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
              <p className="text-xs font-medium text-zinc-400 mb-3">{es ? 'Al iniciar, mostrar' : 'On startup, show'}</p>
              <div className="flex flex-wrap gap-2">
                {(['nothing', 'track'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSetRestoreMode(m)}
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                      restoreMode === m ? 'text-zinc-950' : 'bg-zinc-950 text-zinc-300 border border-white/10'
                    }`}
                    style={restoreMode === m ? { backgroundColor: accentColor } : undefined}
                    aria-pressed={restoreMode === m}
                  >
                    {m === 'nothing' ? (es ? 'Nada' : 'Nothing') : es ? 'Última pista' : 'Last track'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {subpage === 'customization' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-zinc-400">
                  {es ? 'Color de acento' : 'Accent color'}
                </p>
                <span className="text-[11px] font-mono-tabular uppercase text-zinc-300 px-2 py-0.5 rounded-md bg-zinc-950 border border-white/10">
                  {accentColor}
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {ACCENT_COLOR_SWATCHES.map((c) => {
                  const selected = accentColor.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onSetAccentColor(c)}
                      className={`w-9 h-9 rounded-full border-2 transition-transform ${
                        selected ? 'scale-110 border-white ring-2 ring-white/30' : 'border-white/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Select accent color ${c}`}
                      aria-pressed={selected}
                    />
                  );
                })}
                <label
                  className="relative w-9 h-9 rounded-full border-2 border-dashed border-white/35 hover:border-white/75 bg-zinc-950 flex items-center justify-center cursor-pointer transition-colors overflow-hidden"
                  title={es ? 'Elegir cualquier color' : 'Pick custom color'}
                >
                  <Palette className="w-4 h-4 text-zinc-200 pointer-events-none" />
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : '#f59e0b'}
                    onChange={(e) => onSetAccentColor(e.target.value)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label={es ? 'Elegir color personalizado' : 'Choose custom color'}
                  />
                </label>
              </div>
            </div>

            {(onUploadHomeHeader || onSetHomeHeaderUrl) && (
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {es ? 'Cabecera superior de Inicio (Imagen o GIF)' : 'Home top header (Image or GIF)'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {es
                        ? 'Cubre desde el borde superior hasta debajo de los filtros de género'
                        : 'Covers from the very top edge down to the genre filter chips'}
                    </p>
                  </div>
                  {homeHeaderImage && onClearHomeHeader && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearHomeHeader();
                        setDraftHeader('');
                      }}
                      className="min-h-[34px] px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{es ? 'Quitar' : 'Remove'}</span>
                    </button>
                  )}
                </div>

                {homeHeaderImage && (
                  <div className="h-28 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                    <img
                      src={homeHeaderImage}
                      alt=""
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                {onUploadHomeHeader && (
                  <label
                    className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                    style={{ backgroundColor: accentColor }}
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>{es ? 'Subir imagen o GIF (Cabecera)' : 'Upload image or GIF (Header)'}</span>
                    <input
                      type="file"
                      accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) onUploadHomeHeader(file);
                      }}
                    />
                  </label>
                )}

                {onSetHomeHeaderUrl && (
                  <div className="flex items-center gap-2">
                    <input
                      value={draftHeader}
                      onChange={(e) => setDraftHeader(e.target.value)}
                      placeholder={es ? 'O pega una URL (opcional)...' : 'Or paste image/GIF URL (optional)...'}
                      className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onSetHomeHeaderUrl(draftHeader.trim());
                        onToast(translate(lang, 'save'));
                      }}
                      className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                    >
                      {translate(lang, 'save')}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Imagen o GIF de pantalla principal' : 'Home screen image or GIF'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {es
                      ? 'Sube una imagen o GIF animado desde tu galería sin usar URL'
                      : 'Upload an image or animated GIF directly from your device'}
                  </p>
                </div>
                {homeHeroImage && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetHomeHero();
                      setDraftHero('');
                    }}
                    className="min-h-[34px] px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{es ? 'Restaurar' : 'Reset'}</span>
                  </button>
                )}
              </div>

              {homeHeroImage && (
                <div className="h-36 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                  <img
                    src={homeHeroImage}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <label
                className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <ImagePlus className="w-4 h-4" />
                <span>{es ? 'Subir imagen o GIF (Inicio)' : 'Upload image or GIF (Home)'}</span>
                <input
                  type="file"
                  accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onUploadHomeHero(file);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  value={draftHero}
                  onChange={(e) => setDraftHero(e.target.value)}
                  placeholder={es ? 'O pega una URL (opcional)...' : 'Or paste image/GIF URL (optional)...'}
                  className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSetHomeHeroUrl(draftHero.trim());
                    onToast(translate(lang, 'save'));
                  }}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                >
                  {translate(lang, 'save')}
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fondo personalizado (toda la app)' : 'Custom background (full app)'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {es ? 'Sube una imagen o GIF de fondo o usa un enlace' : 'Upload a background image/GIF or paste a link'}
                  </p>
                </div>
                {customBg && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetCustomBg('');
                      setDraftBg('');
                      onToast(es ? 'Fondo quitado' : 'Background cleared');
                    }}
                    className="min-h-[34px] px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{es ? 'Quitar' : 'Remove'}</span>
                  </button>
                )}
              </div>

              {customBg && (
                <div className="h-28 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                  <img
                    src={customBg}
                    alt=""
                    className="w-full h-full object-cover opacity-80"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <label className="w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 font-semibold text-sm text-white inline-flex items-center justify-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>{es ? 'Subir fondo desde galería (Img / GIF)' : 'Upload background (Img / GIF)'}</span>
                <input
                  type="file"
                  accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onUploadCustomBg(file);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  value={draftBg}
                  onChange={(e) => setDraftBg(e.target.value)}
                  placeholder="https://... (opcional)"
                  className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSetCustomBg(draftBg.trim());
                    onToast(translate(lang, 'save'));
                  }}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                >
                  {translate(lang, 'save')}
                </button>
              </div>
            </div>
          </div>
        )}

        {subpage === 'import_menu' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={onTriggerFileImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">JSON / TXT / M3U / CSV / ZIP</p>
                <p className="text-xs text-zinc-400">{es ? 'Importar archivo de playlist' : 'Import playlist file'}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onOpenLinkImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{translate(lang, 'importLink')}</p>
                <p className="text-xs text-zinc-400">{translate(lang, 'importLinkHint')}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onTriggerAudioImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{translate(lang, 'sheetFolder')}</p>
                <p className="text-xs text-zinc-400">MP3, M4A, FLAC, OGG, WAV + JPG/PNG + ZIP</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Carpeta de música y carátulas' : 'Music folder & covers'}
                </p>
                <p className="text-xs text-zinc-400">
                  {es ? 'Carga toda una carpeta de MP3s y portadas' : 'Load an entire folder of MP3s & cover art'}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={() => openSub('cache')}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Permisos y destino de copia de seguridad' : 'Storage permissions & backup destination'}
                </p>
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Concede permisos y elige dónde guardar tus backups'
                    : 'Grant permissions and choose where to save your backups'}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
          </div>
        )}

        {subpage === 'network_folders' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex gap-2">
              <input
                value={newNetFolder}
                onChange={(e) => setNewNetFolder(e.target.value)}
                placeholder="smb://192.168.1.50/Music"
                className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const v = newNetFolder.trim();
                  if (!v) return;
                  onUpdateStreamingSettings({
                    networkIndexingFolders: Array.from(new Set([v, ...streamingSettings.networkIndexingFolders])),
                  });
                  setNewNetFolder('');
                  onToast(es ? 'Carpeta añadida' : 'Folder added');
                }}
                className="px-4 h-10 rounded-xl font-semibold text-xs text-zinc-950"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Añadir' : 'Add'}
              </button>
            </div>
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              {streamingSettings.networkIndexingFolders.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-400">
                  {es ? 'No hay carpetas de red indexadas aún' : 'No network indexing folders yet'}
                </p>
              ) : (
                streamingSettings.networkIndexingFolders.map((folder) => (
                  <div key={folder} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-zinc-200 truncate">{folder}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStreamingSettings({
                          networkIndexingFolders: streamingSettings.networkIndexingFolders.filter((f) => f !== folder),
                        })
                      }
                      className="text-zinc-400 hover:text-rose-400 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {subpage === 'other_library' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Escaneo automático' : 'Auto-scan library'}</p>
                <p className="text-xs text-zinc-400">
                  {es ? 'Detectar cambios al iniciar' : 'Detect new local or network tracks on startup'}
                </p>
              </div>
              <Toggle
                active={streamingSettings.autoScanLibrary}
                label={es ? 'Escaneo automático' : 'Auto-scan library'}
                onClick={() => onUpdateStreamingSettings({ autoScanLibrary: !streamingSettings.autoScanLibrary })}
              />
            </div>

            <button
              type="button"
              onClick={() =>
                openPicker(
                  es ? 'Codificación de etiquetas' : 'Tag encoding',
                  streamingSettings.tagEncoding,
                  [
                    { value: 'UTF-8', label: 'UTF-8' },
                    { value: 'ISO-8859-1', label: 'ISO-8859-1 (Latin-1)' },
                    { value: 'Windows-1252', label: 'Windows-1252' },
                  ],
                  (val) =>
                    onUpdateStreamingSettings({
                      tagEncoding: val as StreamingSettings['tagEncoding'],
                    })
                )
              }
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Codificación de etiquetas' : 'Tag encoding'}</p>
                <p className="text-xs text-zinc-400">{streamingSettings.tagEncoding}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>

            <button
              type="button"
              onClick={onCleanupLibrary}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-rose-400">{es ? 'Reiniciar índice de biblioteca' : 'Reset library index'}</p>
                <p className="text-xs text-zinc-400">{es ? 'Limpia entradas inválidas y ocultas' : 'Purges invalid and hidden entries'}</p>
              </div>
              <RotateCcw className="w-4 h-4 text-rose-400" />
            </button>
          </div>
        )}

        {subpage === 'speed_dial' && (() => {
          const speedDialVisible = displaySettings.showSpeedDial !== false;
          const speedDialLimit = displaySettings.speedDialLimit || 9;
          const pinnedKeys = new Set(
            speedDialItems.map((it) => `${it.kind}:${String(it.id || it.title).toLowerCase()}`)
          );
          const artistSuggestions = Array.from(
            new Set(
              allTracks
                .map((t) => String(t.artist || '').trim())
                .filter((a) => a && a.length > 1)
            )
          ).slice(0, 20);
          const albumMap = new Map<string, { name: string; artist: string; cover?: string }>();
          for (const t of allTracks) {
            const name = String(t.album || '').trim();
            if (!name || name.toLowerCase() === 'singles') continue;
            const key = name.toLowerCase();
            if (!albumMap.has(key)) {
              albumMap.set(key, { name, artist: String(t.artist || '').trim(), cover: t.cover });
            }
          }
          const albumSuggestions = Array.from(albumMap.values()).slice(0, 16);

          const handleAutoFillSpeedDial = () => {
            if (!onToggleSpeedDialItem) return;
            let added = 0;
            for (const pl of playlists) {
              if (speedDialItems.length + added >= speedDialLimit) break;
              const k = `playlist:${pl.id.toLowerCase()}`;
              if (!pinnedKeys.has(k)) {
                onToggleSpeedDialItem({
                  id: pl.id,
                  kind: 'playlist',
                  title: pl.name,
                  subtitle: `${pl.tracks.length} ${es ? 'pistas' : 'tracks'}`,
                  cover: pl.tracks[0]?.cover,
                });
                added++;
              }
            }
            for (const artist of artistSuggestions) {
              if (speedDialItems.length + added >= speedDialLimit) break;
              const k = `artist:${artist.toLowerCase()}`;
              if (!pinnedKeys.has(k)) {
                onToggleSpeedDialItem({
                  id: artist,
                  kind: 'artist',
                  title: artist,
                });
                added++;
              }
            }
            onToast(
              added > 0
                ? es
                  ? `Acceso rápido actualizado (+${added})`
                  : `Quick access updated (+${added})`
                : es
                ? 'Tu acceso rápido ya está al día'
                : 'Quick access is already up to date'
            );
          };

          return (
            <div className="space-y-5">
              {/* Quick Access Header Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRefreshQuickAccess()}
                  disabled={quickRefreshing}
                  className="mix-neon-chip min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 mix-neon-icon ${quickRefreshing ? 'animate-spin' : ''}`} />
                  <span>{es ? 'Actualizar' : 'Refresh'}</span>
                </button>
                {onToggleSpeedDialItem && (
                  <button
                    type="button"
                    onClick={handleAutoFillSpeedDial}
                    className="mix-neon-chip min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 mix-neon-icon" />
                    <span>{es ? 'Rellenar con recientes' : 'Auto-fill recent'}</span>
                  </button>
                )}
              </div>

              {/* Show/Hide & Count */}
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {es ? 'Mostrar Marcador rápido en Inicio' : 'Show Speed dial on Home'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {es
                        ? 'Reemplaza la lista de selección rápida con accesos fijados en cuadrícula'
                        : 'Replaces quick picks with pinned grid shortcuts'}
                    </p>
                  </div>
                  <Toggle
                    active={speedDialVisible}
                    onClick={() =>
                      onUpdateDisplaySettings({ showSpeedDial: !speedDialVisible })
                    }
                    label={es ? 'Mostrar Marcador rápido' : 'Show Speed dial'}
                  />
                </div>

                <div className="px-4 py-3.5 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Cantidad de accesos' : 'Number of shortcuts'}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {([6, 9, 12] as const).map((cnt) => {
                      const active = speedDialLimit === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onUpdateDisplaySettings({ speedDialLimit: cnt })}
                          className={`min-h-[38px] rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-300 border-white/10 hover:text-white'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {cnt} {es ? 'cuadros' : 'tiles'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pinned items */}
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    {es ? `Fijados (${speedDialItems.length})` : `Pinned (${speedDialItems.length})`}
                  </p>
                  {speedDialItems.length > 0 && onClearSpeedDial && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearSpeedDial();
                        onToast(es ? 'Marcador rápido limpiado' : 'Speed dial cleared');
                      }}
                      className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                    >
                      {es ? 'Limpiar todos' : 'Clear all'}
                    </button>
                  )}
                </div>

                {speedDialItems.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {es
                      ? 'Sin elementos fijados manualmente: se muestran tus playlists y canciones recientes automáticamente.'
                      : 'No manually pinned items: your playlists and recent songs fill the grid automatically.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {speedDialItems.map((it) => (
                      <div
                        key={`${it.kind}_${it.id}_${it.title}`}
                        className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/70 border border-white/5 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{it.title}</p>
                          <p className="text-[11px] text-zinc-400 capitalize">{it.kind}</p>
                        </div>
                        {onToggleSpeedDialItem && (
                          <button
                            type="button"
                            onClick={() => onToggleSpeedDialItem(it)}
                            className="w-8 h-8 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 flex items-center justify-center shrink-0"
                            aria-label={es ? `Quitar ${it.title}` : `Remove ${it.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pin playlists */}
              {onToggleSpeedDialItem && playlists.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fijar playlists en Marcador rápido' : 'Pin playlists to Speed dial'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {playlists.map((pl) => {
                      const active = pinnedKeys.has(`playlist:${pl.id.toLowerCase()}`);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() =>
                            onToggleSpeedDialItem({
                              id: pl.id,
                              kind: 'playlist',
                              title: pl.name,
                              subtitle: `${pl.tracks.length} ${es ? 'pistas' : 'tracks'}`,
                              cover: pl.tracks[0]?.cover,
                            })
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-200 border-white/10 hover:border-white/25'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {pl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pin artists */}
              {onToggleSpeedDialItem && artistSuggestions.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fijar artistas en Marcador rápido' : 'Pin artists to Speed dial'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {artistSuggestions.map((artist) => {
                      const active = pinnedKeys.has(`artist:${artist.toLowerCase()}`);
                      return (
                        <button
                          key={artist}
                          type="button"
                          onClick={() =>
                            onToggleSpeedDialItem({
                              id: artist,
                              kind: 'artist',
                              title: artist,
                            })
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-200 border-white/10 hover:border-white/25'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {artist}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pin albums */}
              {onToggleSpeedDialItem && albumSuggestions.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fijar álbumes en Marcador rápido' : 'Pin albums to Speed dial'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {albumSuggestions.map((alb) => {
                      const active = pinnedKeys.has(`album:${alb.name.toLowerCase()}`);
                      return (
                        <button
                          key={alb.name}
                          type="button"
                          onClick={() =>
                            onToggleSpeedDialItem({
                              id: alb.name,
                              kind: 'album',
                              title: alb.name,
                              subtitle: alb.artist,
                              cover: alb.cover,
                            })
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-200 border-white/10 hover:border-white/25'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {alb.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Subscriptions management (delete individual or all) */}
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    {es ? `Suscripciones (${subscriptions.length})` : `Subscriptions (${subscriptions.length})`}
                  </p>
                  {subscriptions.length > 0 && (onClearSubscriptions || onRemoveSubscription) && (
                    confirmClearSubs ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (onClearSubscriptions) {
                              onClearSubscriptions();
                            } else if (onRemoveSubscription) {
                              subscriptions.forEach((s) => onRemoveSubscription(s));
                            }
                            setConfirmClearSubs(false);
                          }}
                          className="min-h-[30px] px-3 rounded-full bg-rose-500 text-[11px] font-bold text-white"
                        >
                          {es ? 'Sí, eliminar todas' : 'Yes, delete all'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearSubs(false)}
                          className="min-h-[30px] px-3 rounded-full bg-white/10 text-[11px] font-semibold text-zinc-200"
                        >
                          {es ? 'Cancelar' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearSubs(true)}
                        className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                      >
                        {es ? 'Eliminar todas' : 'Delete all'}
                      </button>
                    )
                  )}
                </div>

                {subscriptions.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {es ? 'No tienes suscripciones activas.' : 'You have no active subscriptions.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {subscriptions.map((sub) => {
                      const subKey = `${sub.kind}_${sub.id}`;
                      const menuOpen = openSubMenuKey === subKey;
                      return (
                        <div
                          key={subKey}
                          className="relative flex items-center justify-between gap-2 rounded-xl bg-zinc-950/70 border border-white/5 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{sub.title}</p>
                            <p className="text-[11px] text-zinc-400">
                              {sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                            </p>
                          </div>
                          {onRemoveSubscription && (
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                onClick={() => setOpenSubMenuKey((prev) => (prev === subKey ? null : subKey))}
                                className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
                                aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {menuOpen && (
                                <div className="absolute right-0 mt-1 w-44 rounded-2xl bg-[#141715]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenSubMenuKey(null);
                                      onRemoveSubscription(sub);
                                    }}
                                    className="w-full px-3 py-2 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 text-left transition-colors"
                                  >
                                    <Bell className="w-3.5 h-3.5 shrink-0" />
                                    <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {subpage === 'app_info' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MelodicBrandMark
                    variant="hd"
                    alt="Melodic HD Logo"
                    className="w-14 h-14 rounded-2xl border border-white/15 shadow-md shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold text-white truncate">Melodic Android APK</p>
                    <p className="text-xs text-zinc-400">app.melodic.player · Version 2.0.8 · SDK 24–35</p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                  {apkRuntime ? 'Android APK' : 'Web Preview'}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed pt-2">
                {es
                  ? 'Arquitectura nativa Capacitor para Android APK con acceso a almacenamiento de audio local, servicio de reproducción en primer plano, ecualizador DSP de 32 bandas, filtrado SoX y bóveda offline.'
                  : 'Native Capacitor Android APK shell with local media storage permissions, foreground playback service, 32-band DSP equalizer, SoX filtering, and offline vault.'}
              </p>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Servidor API para APK compilado' : 'API Server for compiled APK'}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {es
                    ? 'Dentro del APK instalado en Android, las búsquedas, emisoras y proxy de streaming se conectan a este servidor.'
                    : 'Inside the installed Android APK, search, radio, and stream proxy requests route to this host.'}
                </p>
              </div>
              <input
                type="url"
                value={draftApiOrigin}
                onChange={(e) => setDraftApiOrigin(e.target.value)}
                placeholder={DEFAULT_APK_API_ORIGIN}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const saved = setAndroidApiOrigin(draftApiOrigin);
                    setDraftApiOrigin(saved);
                    onToast(es ? 'Servidor API del APK actualizado' : 'APK API server updated');
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold hover:bg-amber-400 transition"
                >
                  {es ? 'Guardar URL' : 'Save URL'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const reset = setAndroidApiOrigin('');
                    setDraftApiOrigin(reset);
                    onToast(es ? 'URL por defecto restaurada' : 'Default URL restored');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 text-zinc-200 text-xs font-semibold hover:bg-white/15 transition"
                >
                  {es ? 'Restaurar' : 'Reset'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Abrir enlaces de YouTube / YTM en Melodic' : 'Open YouTube / YTM links in Melodic'}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {es
                    ? 'Configura Android para abrir music.youtube.com, youtube.com y youtu.be directamente dentro de Melodic al tocar cualquier enlace.'
                    : 'Configure Android to open music.youtube.com, youtube.com, and youtu.be links directly inside Melodic.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!apkRuntime) {
                    onToast(
                      es
                        ? 'Disponible en la APK de Android en Ajustes → Abrir de forma predeterminada.'
                        : 'Available inside the Android APK via Settings → Open by default.'
                    );
                    return;
                  }
                  void openAndroidDefaultLinksSettings().then((ok) => {
                    if (!ok) {
                      onToast(es ? 'No se pudo abrir Ajustes de enlaces.' : 'Could not open link settings.');
                    }
                  });
                }}
                className="w-full h-11 rounded-xl font-semibold text-xs text-zinc-950 flex items-center justify-center gap-2 transition hover:brightness-105"
                style={{ backgroundColor: accentColor }}
              >
                <ExternalLink className="w-4 h-4" />
                <span>
                  {es ? 'Configurar enlaces predeterminados en Android' : 'Configure default links in Android'}
                </span>
              </button>
            </div>

            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden text-xs text-zinc-300">
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>Capacitor Android</span>
                <span className="text-zinc-500">app.melodic.player</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>{es ? 'Permisos nativos' : 'Native permissions'}</span>
                <span className="text-zinc-500 text-right">READ_MEDIA_AUDIO · FOREGROUND_SERVICE</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>{es ? 'Compilación APK' : 'APK build'}</span>
                <span className="text-zinc-500 text-right">npm run cap:sync · Android Studio / CI</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>Web Audio DSP + React</span>
                <span className="text-zinc-500">32-Band EQ · MIT</span>
              </div>
            </div>
          </div>
        )}
        {pickerModal}
        {sliderStyleModal}
        {miniPlayerBgModal}
      </div>
    );
  }


  return (
    <div ref={settingsRootRef} className="settings-view space-y-6 pb-10 max-w-2xl mx-auto px-1">
      <M3TopBar
        onBack={onBack}
        onSearchToggle={() => {
          setSettingsSearchOpen((prev) => {
            if (prev) setSettingsQuery('');
            return !prev;
          });
        }}
        onHelp={() =>
          onToast(
            es
              ? 'Personaliza la interfaz, páginas, temas y motor de audio.'
              : 'Customize the interface, pages, themes, and audio engine.'
          )
        }
      />

      <M3BigTitle title={es ? 'Ajustes de interfaz' : 'Interface settings'} />

      {/* Estilo de aplicación (2x2 M3 Expressive grid) */}
      <M3Section title={es ? 'Estilo de aplicación' : 'Application style'} accentColor={accentColor}>
        <div className="bg-black">
          <M3StyleGrid
            es={es}
            onChange={cycleAccentPreset}
            onCatalog={() => openSub('themes')}
            onImport={onTriggerRestoreBackup}
            onSave={onExportData}
          />
        </div>
      </M3Section>

      {/* Acceso rápido a ajustes y actualización en vivo */}
      <section className="space-y-2.5" data-refresh-tick={quickRefreshTick}>
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
            {es ? 'Acceso rápido a ajustes' : 'Settings quick access'}
          </h2>
          <button
            type="button"
            onClick={() => void handleRefreshQuickAccess()}
            disabled={quickRefreshing}
            className="mix-neon-chip min-h-[30px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            aria-label={es ? 'Actualizar estado de ajustes' : 'Refresh settings status'}
          >
            <RefreshCw className={`w-3 h-3 mix-neon-icon ${quickRefreshing ? 'animate-spin' : ''}`} />
            <span>{es ? 'Actualizar' : 'Update'}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {[
            {
              id: 'qa_speed_dial',
              label: es ? 'Acceso rápido' : 'Quick access',
              sub: `${speedDialItems.length}/${displaySettings.speedDialLimit || 9} · ${subscriptions.length} ${es ? 'subs' : 'subs'}`,
              icon: Bookmark,
              onClick: () => openSub('speed_dial'),
            },
            {
              id: 'qa_audio',
              label: es ? 'Audio y EQ' : 'Audio & EQ',
              sub: eqEnabled ? (es ? `${audioDriverLabel} · Activo` : `${audioDriverLabel} · On`) : audioDriverLabel,
              icon: SlidersHorizontal,
              onClick: () => openSub('audio'),
            },
            {
              id: 'qa_lyrics',
              label: es ? 'Letras y Canvas' : 'Lyrics & Canvas',
              sub: uiPrefs.syncedLyrics ? (es ? 'Sincronizadas' : 'Synced') : (es ? 'Manual' : 'Manual'),
              icon: AlignLeft,
              onClick: () => openSub('lyrics_settings'),
            },
            {
              id: 'qa_library',
              label: es ? 'Biblioteca' : 'Library',
              sub: `${allTracks.length} ${es ? 'tracks' : 'tracks'}`,
              icon: Library,
              onClick: () => openSub('media_lists'),
            },
            {
              id: 'qa_themes',
              label: es ? 'Temas y color' : 'Themes & color',
              sub: accentColor.toUpperCase(),
              icon: Palette,
              onClick: () => openSub('themes'),
            },
            {
              id: 'qa_cache',
              label: es ? 'Descargas y caché' : 'Downloads & cache',
              sub: `${getStorageKb()} KB`,
              icon: HardDrive,
              onClick: () => openSub('downloads_storage'),
            },
          ].map((tile, idx) => {
            const TileIcon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={tile.onClick}
                className="mix-neon-card min-h-[66px] text-left"
                style={{ ['--mix-delay' as string]: `${-(idx * 0.45)}s` }}
              >
                <span className="mix-neon-border-layer" aria-hidden="true">
                  <span className="mix-neon-ring" />
                </span>
                <span className="mix-neon-inner flex items-center gap-3 px-3.5 py-3">
                  <TileIcon className="w-[22px] h-[22px] shrink-0 mix-neon-icon" strokeWidth={2} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-white truncate">
                      {tile.label}
                    </span>
                    <span className="block text-[11px] text-zinc-300/85 truncate font-mono-tabular">
                      {tile.sub}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* General */}
      <M3Section title={es ? 'General' : 'General'} accentColor={accentColor}>
        <M3Row
          icon={Palette}
          label={es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors'}
          accentColor={accentColor}
          onClick={() => openSub('themes')}
        />
        <M3Row
          icon={PanelTop}
          label={es ? 'Navegación e inicio de medios' : 'Navigation & media start'}
          accentColor={accentColor}
          onClick={() => openSub('navigation')}
        />
        <M3Row
          icon={List}
          label={es ? 'Listas de medios' : 'Media lists'}
          accentColor={accentColor}
          onClick={() => openSub('media_lists')}
        />
      </M3Section>

      {/* Reproducción actual */}
      <M3Section title={es ? 'Reproducción actual' : 'Now playing'} accentColor={accentColor}>
        <M3Row
          icon={Music}
          label={es ? 'Pantallas de reproducción actual' : 'Now playing screens'}
          accentColor={accentColor}
          onClick={() => openSub('now_playing')}
        />
        <M3Row
          icon={AlignLeft}
          label={es ? 'Letras y subtítulos' : 'Lyrics and subtitles'}
          accentColor={accentColor}
          onClick={() => openSub('lyrics_settings')}
        />
        <M3Row
          icon={SlidersHorizontal}
          label={translate(lang, 'equalizer')}
          value={eqEnabled ? (es ? 'Activo' : 'Active') : (es ? 'Inactivo' : 'Inactive')}
          accentColor={accentColor}
          onClick={onOpenEq}
        />
        <M3Row
          icon={HardDrive}
          label={es ? 'Descargas y almacenamiento' : 'Downloads and storage'}
          accentColor={accentColor}
          onClick={() => openSub('downloads_storage')}
        />
      </M3Section>

      {/* Opciones de páginas */}
      <M3Section title={es ? 'Opciones de páginas' : 'Page options'} accentColor={accentColor}>
        <M3Row
          icon={Home}
          label={es ? 'Página de inicio' : 'Home page'}
          accentColor={accentColor}
          onClick={() => openSub('page_home')}
        />
        <M3Row
          icon={Library}
          label={es ? 'Página Biblioteca' : 'Library page'}
          accentColor={accentColor}
          onClick={() => openSub('page_library')}
        />
        <M3Row
          icon={Disc}
          label={es ? 'Página Álbum' : 'Album page'}
          accentColor={accentColor}
          onClick={() => openSub('page_album')}
        />
        <M3Row
          icon={User}
          label={es ? 'Página Artista' : 'Artist page'}
          accentColor={accentColor}
          onClick={() => openSub('page_artist')}
        />
        <M3Row
          icon={SwatchBook}
          label={es ? 'Página Género' : 'Genre page'}
          accentColor={accentColor}
          onClick={() => openSub('page_genre')}
        />
        <M3Row
          icon={ListMusic}
          label={es ? 'Página Listas de reproducción' : 'Playlists page'}
          accentColor={accentColor}
          onClick={() => openSub('page_playlists')}
        />
        <M3Row
          icon={Search}
          label={es ? 'Buscar página' : 'Search page'}
          accentColor={accentColor}
          onClick={() => openSub('page_search')}
        />
      </M3Section>

      {/* Avanzado */}
      <M3Section title={es ? 'Avanzado' : 'Advanced'} accentColor={accentColor}>
        <M3Row
          icon={SlidersHorizontal}
          label={es ? 'Audio y ecualizador (Avanzado)' : 'Audio & equalizer (Advanced)'}
          value={es ? `${audioDriverLabel} · EQ · USB · Salidas` : `${audioDriverLabel} · EQ · USB · Outputs`}
          accentColor={accentColor}
          onClick={() => openSub('audio')}
        />
        <M3Row
          icon={LayoutGrid}
          label={es ? 'Ajustes avanzados' : 'Advanced settings'}
          accentColor={accentColor}
          onClick={() => openSub('advanced')}
        />
      </M3Section>

      {/* Audio, reproducción y cuentas (preserva todas las funciones existentes de Melodic) */}
      <M3Section
        title={es ? 'Audio, cuentas y respaldo' : 'Audio, accounts & backup'}
        accentColor={accentColor}
        defaultOpen={true}
      >
        <M3Row
          icon={User}
          label={profile.name || translate(lang, 'profile')}
          value={profile.handle}
          accentColor={accentColor}
          onClick={() => openSub('edit_profile')}
        />
        <M3Row
          icon={Radio}
          label={es ? 'Audio y ecualizador' : 'Audio & equalizer'}
          value={es ? `${audioDriverLabel} · EQ 32 bandas` : `${audioDriverLabel} · 32-band EQ`}
          accentColor={accentColor}
          onClick={() => openSub('audio')}
        />
        <M3Row
          icon={Bookmark}
          label={es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions'}
          value={`${subscriptions.length} ${es ? 'suscripciones' : 'subscriptions'}`}
          accentColor={accentColor}
          onClick={() => openSub('speed_dial')}
        />
        <M3Row
          icon={Music2}
          label="YouTube Music"
          value={
            ytmSession?.connected
              ? ytmSession.authMode === 'innertune'
                ? es
                  ? `Conectado · ${ytmSession.accountEmail || ytmSession.accountName || 'InnerTune'}`
                  : `Connected · ${ytmSession.accountEmail || ytmSession.accountName || 'InnerTune'}`
                : ytmSession.authMode === 'oauth'
                ? es
                  ? `Conectado · ${ytmSession.accountEmail || ytmSession.accountName || 'Google'}`
                  : `Connected · ${ytmSession.accountEmail || ytmSession.accountName || 'Google'}`
                : es
                ? `Conectado · ${ytmSession.accountEmail || 'Cookie'}`
                : `Connected · ${ytmSession.accountEmail || 'Cookie'}`
              : googleAccount?.email
              ? es
                ? `Conectado · ${googleAccount.email}`
                : `Connected · ${googleAccount.email}`
              : loadYtmCookie()
              ? es
                ? 'Cookie anterior'
                : 'Legacy cookie'
              : es
              ? 'Iniciar sesión'
              : 'Sign in'
          }
          accentColor={accentColor}
          onClick={() => openSub('ytmusic')}
        />
        <M3Row
          icon={Cookie}
          label="Metrolist (Cookies)"
          value={
            metrolistSession?.connected
              ? es
                ? `Conectado · ${metrolistSession.cookieCount || 'Cookies'}`
                : `Connected · ${metrolistSession.cookieCount || 'Cookies'}`
              : es
              ? 'Addon cookies'
              : 'Cookie addon'
          }
          accentColor={accentColor}
          onClick={() => openSub('metrolist')}
        />
        <M3Row
          icon={Music2}
          label="SoundCloud"
          value={
            soundcloudStatus?.connected
              ? soundcloudStatus.authMode === 'token'
                ? es
                  ? 'Conectado · Token'
                  : 'Connected · Token'
                : es
                ? 'Conectado · OAuth'
                : 'Connected · OAuth'
              : es
              ? 'Respaldo'
              : 'Backup'
          }
          accentColor={accentColor}
          onClick={() => openSub('soundcloud')}
        />
        <M3Row
          icon={Music2}
          label="Last.fm"
          value={lfm.sessionKey ? lfm.username : undefined}
          accentColor={accentColor}
          onClick={() => openSub('lastfm')}
        />
        <M3Row
          icon={Heart}
          label={translate(lang, 'taste')}
          accentColor={accentColor}
          onClick={() => openSub('taste')}
        />
        <M3Row
          icon={Activity}
          label={translate(lang, 'statistics')}
          accentColor={accentColor}
          onClick={() => openSub('statistics')}
        />
        <M3Row
          icon={Eye}
          label={translate(lang, 'privacy')}
          accentColor={accentColor}
          onClick={() => openSub('privacy')}
        />
        <M3Row
          icon={Bell}
          label={translate(lang, 'notifications')}
          accentColor={accentColor}
          onClick={() => openSub('notifications')}
        />
        <M3Row
          icon={Gem}
          label={translate(lang, 'subscription')}
          accentColor={accentColor}
          onClick={() => openSub('subscription')}
        />
        <M3Row
          icon={Sparkles}
          label={translate(lang, 'yourServices')}
          accentColor={accentColor}
          onClick={onOpenServices}
        />
        <M3Row
          icon={Globe}
          label={translate(lang, 'language')}
          value={langDetailLabel}
          accentColor={accentColor}
          onClick={onOpenLanguage}
        />
        <M3Row
          icon={HardDrive}
          label={translate(lang, 'cache')}
          value={`${getStorageKb()} KB`}
          accentColor={accentColor}
          onClick={() => openSub('cache')}
        />
        <M3Row
          icon={CloudUpload}
          label={es ? 'Respaldar y restaurar' : 'Backup & restore'}
          accentColor={accentColor}
          onClick={onExportData}
        />
        <M3Row
          icon={RotateCcw}
          label={es ? 'Restablecer valores predeterminados' : 'Reset to defaults'}
          accentColor={accentColor}
          onClick={() => setResetDialogOpen(true)}
        />
        <M3Row
          icon={Smartphone}
          label={es ? 'Android APK y servidor' : 'Android APK & server'}
          value={apkRuntime ? 'APK Native' : 'Version 2.0.8'}
          accentColor={accentColor}
          onClick={() => openSub('app_info')}
        />
      </M3Section>

      {/* Reusable Option Picker Modal */}
      {picker && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setPicker(null)} />
          <div className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#18181b] border border-white/15 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h3 className="font-display text-base font-bold text-white">{picker.title}</h3>
              <button
                type="button"
                onClick={() => setPicker(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-white/5 max-h-[60vh] overflow-y-auto">
              {picker.options.map((opt) => {
                const selected = picker.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      picker.onSelect(opt.value);
                      setPicker(null);
                    }}
                    className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-white/[0.04]"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{opt.label}</p>
                      {opt.desc && <p className="text-xs text-zinc-400 mt-0.5">{opt.desc}</p>}
                    </div>
                    {selected && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Selective Reset to Defaults Modal (Screenshot 8) */}
      {resetDialogOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setResetDialogOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-white">
              {es ? 'Restablecer valores predeterminados' : 'Reset to Defaults'}
            </h3>
            <p className="text-xs text-zinc-400">
              {es
                ? 'Selecciona qué categorías restaurar a sus valores iniciales:'
                : 'Select the items to restore to their default settings:'}
            </p>
            <div className="space-y-2">
              {(
                [
                  ['audio', es ? 'Controlador, USB DAC, Bluetooth y SoX' : 'Audio Driver, USB DAC, BT & SoX'],
                  ['display', es ? 'Pantalla, escala y tema' : 'Display, UI Scale & Theme'],
                  ['playback', es ? 'Reproducción y Ecualizador' : 'Playback & Equalizer'],
                  ['library', es ? 'Historial y caché de biblioteca' : 'Library History & Cache'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-900/70 border border-white/10 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={resetCats[key]}
                    onChange={(e) => setResetCats((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="w-4 h-4"
                    style={{ accentColor }}
                  />
                  <span className="text-xs font-medium text-white">{label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetDialogOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetSelectedDefaults(resetCats);
                  setResetDialogOpen(false);
                }}
                className="px-4 py-2 text-xs font-semibold text-zinc-950 rounded-xl"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Restablecer' : 'Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
