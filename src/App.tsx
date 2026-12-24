import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  AudioLines,
  Clock,
  Disc3,
  Download,
  FolderSync,
  Layers,
  ListEnd,
  ListMusic,
  ListPlus,
  Loader2,
  MoreVertical,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { CoverArt } from './components/CoverArt';
import { LikeStarsIcon } from './components/LikeStarsIcon';
import { ShareTrackModal } from './components/ShareTrackModal';
import { SlidingArtistText } from './components/SlidingArtistText';
import { YouTubeChannelModal } from './components/YouTubeChannelModal';
import { isYouTubeChannelId, parseYouTubeChannelQuery } from './lib/youtubeChannels';
import { syncStreamingPlugin } from './lib/streamingPlugins';
import {
  EMPTY_YTM_STATUS,
  YTM_STATUS_KEY,
  connectYtmGoogleSession,
  disconnectYtmSession,
  fetchYtmLibrary,
  fetchYtmSessionStatus,
  loadYtmCookie,
  syncYtmLibraryFromSession,
  syncYtmWithGoogleToken,
  type YtmLibrarySnapshot,
  type YtmSessionStatus,
} from './lib/ytmLibrary';
import { flushLastFmQueue, lastFmNowPlaying, lastFmScrobble } from './lib/lastfm';
import { PLATFORM_CATALOGS } from './data/catalog';
import { audioEngine } from './lib/audioEngine';
import { diversifyRadioTracks, hasCompatibleRadioGenre, hasExactOrRelatedGenre } from './lib/radio';
import { isUnavailableTrack, isUnavailableYouTubeError, removeUnavailableFromQueue } from './lib/unavailableTracks';
import {
  decodePlaylistBuffer,
  derivePlaylistNameFromFile,
  extractM3uPlaylistName,
  extractYouTubeId,
  formatTime,
  isArtistOnlyCsv,
  isGenericAlbumLabel,
  isGenericFallbackCover,
  normalizeImportedTrackItem,
  parseArtistsCsvContent,
  parseArtistsTxtContent,
  parseCsvContent,
  parseM3uContent,
  parseTxtTracksContent,
  resolveTrackCover,
  stripJsonBom,
} from './lib/importers';
import { extractAudioMetadata, fileToCoverDataUrl, parseTrackFromFilename } from './lib/audioMetadata';
import { extractZipMediaEntries, isZipFileCandidate } from './lib/zipImporter';
import {
  checkAndroidAudioPermission,
  consumeAndroidLaunchUrl,
  ensureLocalProxyOrigin,
  fetchAndroidLocalLyrics,
  fetchAndroidLocalMeta,
  fetchAndroidSafLyrics,
  fetchAndroidSafMeta,
  isAndroidApkRuntime,
  onAndroidIncomingUrl,
  openYouTubeVideo,
  scanAndroidDeviceAudio,
} from './lib/androidBridge';
import { saveCustomTrackLyrics } from './lib/lyrics';
import {
  fetchArtworkClient,
  fetchSimilarTracksClient,
  fetchTextClient,
  fetchYtOEmbedClient,
  isBackendDown,
  safeApiFetchJson,
  searchMusicDirectClient,
  supportsDirectBrowserCors,
} from './lib/directResolver';
import {
  clearCustomVisualBlob,
  clearLocalAudioTracks,
  clearOfflineDownloads,
  clearPlaylistsDb,
  findLocalAudioMatchByMeta,
  getOfflineDownload,
  isLiveSessionBlobUrl,
  isPersistentLocalUri,
  loadCustomVisualBlobUrl,
  loadFolderHandleRecords,
  loadLocalAudioTracks,
  loadOfflineDownloads,
  loadPlaylistsFromDb,
  loadKv,
  saveKv,
  removeFolderHandleRecord,
  removeLocalAudioTrack,
  resolveLocalAudioBlobUrl,
  saveCustomVisualBlob,
  saveFileHandleRecord,
  saveFolderHandleRecord,
  saveLocalAudioTrack,
  saveOfflineDownload,
  savePlaylistsToDb,
  updateLocalAudioTrackMetadata,
} from './lib/storage';
import {
  deriveTrackExportFileName,
  exportSingleCachedTrack,
  loadStorageFolderPrefs,
  saveBackupWithFolderSupport,
  writeBlobToConfiguredFolder,
} from './lib/folderStorage';
import { getGoogleYouTubeToken, initGoogleAuth, signInWithGoogle, signOutGoogle } from './lib/googleAuth';
import { getQuotaExceededMessage, isQuotaExceededError, testConnection } from './lib/firebase';
import {
  deleteCloudPlaylist,
  loadCloudUserData,
  resetCloudSyncCache,
  saveCloudProfile,
  saveCloudSettings,
  syncCloudPlaylists,
  syncCloudSubscriptions,
} from './lib/cloudSync';
import { EMPTY_DUPLICATE_SCAN, scanLibraryDuplicates } from './lib/dedupeTracks';
import { resolveLanguage, translate } from './i18n';
import type {
  AudioEngineSettings,
  DisplaySettings,
  EqPresetId,
  HomeSourceFilter,
  ImportedArtist,
  Language,
  LibrarySubtab,
  NavTab,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RegisteredFolder,
  RepeatMode,
  RestoreMode,
  SearchChip,
  SettingsSubpageKey,
  SortMode,
  SpeedDialItem,
  StreamingSettings,
  Track,
  UserProfile,
  GoogleAccount,
  RemoteCollection,
  YouTubeChannelSummary,
} from './types';
import { HomeView } from './components/HomeView';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { CollectionDetailTarget, CollectionDetailView } from './components/CollectionDetailView';
import { StreamingView } from './components/StreamingView';
import { SettingsView } from './components/SettingsView';
import { FullPlayerDrawer } from './components/FullPlayerDrawer';
import { ActiveSheet, SheetsAndModals } from './components/SheetsAndModals';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { MiniPlayerProgressBar } from './components/MiniPlayerProgressBar';
import {
  PlayerSliderStyleModal,
  getPlayerSliderStyleLabel,
} from './components/PlayerSliderStyleModal';
import {
  ExternalFolderPickerModal,
  type ExternalSafTrack,
  type StagedLocalFileEntry,
} from './components/ExternalFolderPickerModal';
import {
  MiniPlayerBgModal,
  getMiniPlayerBgLabel,
} from './components/settings/LyricsAndDownloadsSubpages';
import { MelodicBrandMark } from './components/MelodicBrandMark';
import { HomeNavIcon, LibraryFolderIcon, SearchNavIcon, SettingsHexIcon } from './components/NavIcons';

const DEFAULT_AUDIO_SETTINGS: AudioEngineSettings = {
  audioDriver: 'webaudio',
  fixed16Bit: false,
  usbDacExclusive: true,
  usbSampleRate: '192 kHz',
  usbBitDepth: '24-bit',
  usbPacketSize: '128 packets/URB',
  dsdMode: 'PCM Conversion',
  btExclusive: false,
  btDeviceName: '',
  btSampleRate: '44100 Hz',
  btBitDepth: '16-bit',
  btCodec: 'SBC',
  soxQuality: 'Very High (slowest)',
  soxPhase: 'Intermediate Phase',
  soxDithering: 'Triangular (High-Pass)',
  soxCutoffRatio: 57,
  monoPlayback: false,
  stereoSwap: false,
  process64Bit: false,
  extendedFlags: false,
  playNextFolder: false,
  audioFocus: 'duck',
  browserCaptureRate: '44.1 kHz',
};

const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  uiScale: 100,
  disableTabletLayout: false,
  usePreviousUi: false,
  reduceEffects: false,
  showNetworkAlbumArt: true,
  showSpeedDial: true,
  speedDialLimit: 9,
  miniPlayerShape: 'capsule',
  playerSliderStyle: 'neon_glow',
};

const DEFAULT_STREAMING_SETTINGS: StreamingSettings = {
  cloudStorages: [],
  networkStorages: [],
  plugins: [],
  dlnaMediaServer: false,
  dlnaUpnpRenderer: false,
  networkIndexingFolders: [],
  autoScanLibrary: true,
  tagEncoding: 'UTF-8',
};

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Ignore restricted/quota storage errors
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = readStorage(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    if (
      fallback !== null &&
      typeof fallback === 'object' &&
      !Array.isArray(fallback) &&
      (typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function isTrackHidden(t: Track | null | undefined, hiddenSet: Set<string>): boolean {
  if (!t) return true;
  if (hiddenSet.has(t.id)) return true;
  if (t.youtubeId && hiddenSet.has(t.youtubeId)) return true;
  return false;
}

function hashStableId(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function isAudioFileCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('audio/') || mime === 'application/ogg') return true;
  return /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$/i.test(file.name);
}

function isImageFileCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|ico|tiff?)$/i.test(file.name);
}

function isLyricsFileCandidate(file: File): boolean {
  if (typeof file.size === 'number' && (file.size <= 0 || file.size > 512 * 1024)) return false;
  return /\.(lrc|vtt|srt|txt)$/i.test(file.name);
}

async function decodeLyricsFile(file: File): Promise<string> {
  try {
    const raw = await file.text();
    return raw.replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

function isLocalTrackDisconnected(t: Track | null | undefined): boolean {
  if (!t || t.platform !== 'local') return false;
  const src = String(t.src || '');
  if (!src) return !isPersistentLocalUri(t.storageUri);
  if (src.startsWith('blob:')) {
    if (isLiveSessionBlobUrl(src)) return false;
    return !isPersistentLocalUri(t.storageUri);
  }
  return false;
}

function normalizeAudioMatchText(s?: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/^(?:\[?\d{1,3}\]?\s*[-._)]\s*|\d{1,3}\s+-\s+)/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => (readStorage('melodic_lang') as Language) || 'es');
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // Playback State
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [shuffledQueue, setShuffledQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);
  const [activeStationLabel, setActiveStationLabel] = useState<string | null>(null);
  const [stationLoading, setStationLoading] = useState(false);
  const [infinityQueue, setInfinityQueue] = useState<boolean>(() => readStorage('melodic_infinity') !== '0');
  const [infinityLoading, setInfinityLoading] = useState(false);
  const [ytBlocked, setYtBlocked] = useState(false);
  const [currentCodec, setCurrentCodec] = useState('');
  const [shareModalTrack, setShareModalTrack] = useState<Track | null>(null);
  const [openYtChannel, setOpenYtChannel] = useState<YouTubeChannelSummary | null>(null);
  const [ytChannelResults, setYtChannelResults] = useState<YouTubeChannelSummary[]>([]);
  const [ytChannelCont, setYtChannelCont] = useState<string | null>(null);
  const [ytChannelHasMore, setYtChannelHasMore] = useState(false);
  const [ytChannelLoading, setYtChannelLoading] = useState(false);

  // User Library & Catalog
  const [likedTrackIds, setLikedTrackIds] = useState<Set<string>>(
    () => new Set(readJson<string[]>('melodic_liked_ids', []))
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const raw = readJson<Array<Partial<Playlist> | null>>('melodic_playlists', []);
    return raw
      .filter((p): p is Partial<Playlist> => Boolean(p && typeof p === 'object'))
      .map((p, idx) => ({
        id: p.id || `pl_${p.created || idx}`,
        name: p.name || 'Playlist',
        desc: p.desc || '',
        tracks: Array.isArray(p.tracks) ? p.tracks.filter((t): t is Track => Boolean(t && t.id)) : [],
        created: p.created || Date.now(),
      }));
  });
  const [offlineDownloads, setOfflineDownloads] = useState<Track[]>([]);
  const [recentHistory, setRecentHistory] = useState<Track[]>(() => readJson<Track[]>('melodic_recent', []));
  const [hiddenTrackIds, setHiddenTrackIds] = useState<Set<string>>(
    () => new Set(readJson<string[]>('melodic_hidden_ids', []))
  );
  const [hiddenAlbumKeys, setHiddenAlbumKeys] = useState<Set<string>>(
    () => new Set(readJson<string[]>('melodic_hidden_albums', []))
  );
  const [unavailableVideoIds, setUnavailableVideoIds] = useState<Set<string>>(() => {
    // Reset stale unavailable flags so tracks recover cleanly with the updated audio pipeline
    if (!readStorage('melodic_unavail_reset_v3')) {
      writeStorage('melodic_unavail_reset_v3', '1');
      try {
        localStorage.removeItem('melodic_unavailable_ids');
      } catch {
        // Ignore restricted storage errors
      }
      return new Set<string>();
    }
    return new Set(readJson<string[]>('melodic_unavailable_ids', []));
  });
  const [subscriptions, setSubscriptions] = useState<RemoteCollection[]>(() =>
    readJson<RemoteCollection[]>('melodic_subscriptions', [])
  );
  const subscribedIds = useMemo(() => new Set(subscriptions.map((c) => c.id)), [subscriptions]);
  const subscribedTitles = useMemo(
    () => new Set(subscriptions.map((c) => String(c.title || '').trim().toLowerCase()).filter(Boolean)),
    [subscriptions]
  );
  const toggleSubscription = useCallback((item: RemoteCollection) => {
    setSubscriptions((prev) => {
      const titleKey = String(item.title || '').trim().toLowerCase();
      const exists = prev.some(
        (c) => c.id === item.id || (titleKey && c.kind === item.kind && String(c.title || '').trim().toLowerCase() === titleKey)
      );
      const next = exists
        ? prev.filter(
            (c) => !(c.id === item.id || (titleKey && c.kind === item.kind && String(c.title || '').trim().toLowerCase() === titleKey))
          )
        : [item, ...prev];
      try {
        localStorage.setItem('melodic_subscriptions', JSON.stringify(next));
      } catch {
        // Storage full or unavailable
      }
      return next;
    });
  }, []);
  const clearSubscriptions = useCallback(() => {
    setSubscriptions([]);
    try {
      localStorage.setItem('melodic_subscriptions', '[]');
    } catch {
      // Ignore
    }
  }, []);
  const [speedDialItems, setSpeedDialItems] = useState<SpeedDialItem[]>(() =>
    readJson<SpeedDialItem[]>('melodic_speed_dial', [])
  );
  const [pendingSettingsSubpage, setPendingSettingsSubpage] = useState<SettingsSubpageKey | null>(null);
  const toggleSpeedDialItem = useCallback((item: SpeedDialItem) => {
    setSpeedDialItems((prev) => {
      const key = `${item.kind}:${String(item.id || item.title).toLowerCase()}`;
      const exists = prev.some(
        (x) => `${x.kind}:${String(x.id || x.title).toLowerCase()}` === key
      );
      const next = exists
        ? prev.filter((x) => `${x.kind}:${String(x.id || x.title).toLowerCase()}` !== key)
        : [item, ...prev];
      try {
        localStorage.setItem('melodic_speed_dial', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);
  const clearSpeedDial = useCallback(() => {
    setSpeedDialItems([]);
    try {
      localStorage.setItem('melodic_speed_dial', '[]');
    } catch {
      // Ignore
    }
  }, []);
  const [remoteCollections, setRemoteCollections] = useState<RemoteCollection[]>([]);
  const unavailableVideoIdsRef = useRef(unavailableVideoIds);
  const ytFailureRef = useRef({ at: 0, count: 0 });
  const [importedTracks, setImportedTracks] = useState<Track[]>(() =>
    readJson<Track[]>('melodic_imported_tracks', [])
  );
  const [importedArtists, setImportedArtists] = useState<ImportedArtist[]>(() =>
    readJson<ImportedArtist[]>('melodic_imported_artists', [])
  );
  const [totalPlays, setTotalPlays] = useState<number>(() => readJson<{ plays?: number }>('melodic_stats', {}).plays || 0);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(() =>
    readJson<Record<string, number>>('melodic_play_counts', {})
  );
  const [registeredFolders, setRegisteredFolders] = useState<RegisteredFolder[]>(() =>
    readJson<RegisteredFolder[]>('melodic_registered_folders', [])
  );
  const [homeSourceFilter, setHomeSourceFilter] = useState<HomeSourceFilter>(
    () => (readStorage('melodic_home_filter') as HomeSourceFilter) || 'all'
  );
  const [audioSettings, setAudioSettings] = useState<AudioEngineSettings>(() => ({
    ...DEFAULT_AUDIO_SETTINGS,
    ...readJson<Partial<AudioEngineSettings>>('melodic_audio_settings', {}),
  }));
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(() => ({
    ...DEFAULT_DISPLAY_SETTINGS,
    ...readJson<Partial<DisplaySettings>>('melodic_display_settings', {}),
  }));
  const [streamingSettings, setStreamingSettings] = useState<StreamingSettings>(() => ({
    ...DEFAULT_STREAMING_SETTINGS,
    ...readJson<Partial<StreamingSettings>>('melodic_streaming_settings', {}),
  }));

  // Search State
  const [platform, setPlatform] = useState<PlatformId>(
    () => (readStorage('melodic_platform') as PlatformId) || 'youtube'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchChip, setSearchChip] = useState<SearchChip>('all');
  const [remoteSearchTracks, setRemoteSearchTracks] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchRefreshTick, setSearchRefreshTick] = useState(0);

  // Library UI State
  const [libSubtab, setLibSubtab] = useState<LibrarySubtab>('all');
  const [libSortMode, setLibSortMode] = useState<SortMode>(
    () => (readStorage('melodic_lib_sort') as SortMode) || 'recent'
  );
  const [libSortAsc, setLibSortAsc] = useState<boolean>(() => readStorage('melodic_lib_asc') !== '0');

  // Interface & Preferences
  const [profile, setProfile] = useState<UserProfile>(() => ({
    name: readStorage('melodic_profile_name') || 'Melodic Listener',
    handle: readStorage('melodic_profile_handle') || '@melodic_afterhours',
    tags: readStorage('melodic_profile_tags') || '#synthwave #lofi #vinyl',
  }));
  const [accentColor, setAccentColor] = useState(() => readStorage('melodic_accent_color') || '#f59e0b');
  const [customBg, setCustomBg] = useState(() => readStorage('melodic_custom_bg') || '');
  const [resolvedCustomBg, setResolvedCustomBg] = useState(() => {
    const saved = readStorage('melodic_custom_bg') || '';
    return saved.startsWith('customvisual://') ? '' : saved;
  });
  const [homeHero, setHomeHero] = useState(() => readStorage('melodic_home_hero') || '');
  const [resolvedHomeHero, setResolvedHomeHero] = useState(() => {
    const saved = readStorage('melodic_home_hero') || '';
    return saved.startsWith('customvisual://') ? '' : saved;
  });
  const [headerBanner, setHeaderBanner] = useState(() => readStorage('melodic_header_banner') || '');
  const [resolvedHeaderBanner, setResolvedHeaderBanner] = useState(() => {
    const saved = readStorage('melodic_header_banner') || '';
    return saved.startsWith('customvisual://') ? '' : saved;
  });
  const [playerLayout, setPlayerLayout] = useState<PlayerLayout>(
    () => (readStorage('melodic_player_layout') as PlayerLayout) || 'standard'
  );
  const [playerBg, setPlayerBg] = useState<PlayerBackground>(
    () => (readStorage('melodic_player_bg') as PlayerBackground) || 'tint'
  );
  const [visualizerEnabled, setVisualizerEnabled] = useState(
    () => readStorage('melodic_visualizer') !== '0'
  );
  const [showPlatformTag, setShowPlatformTag] = useState(
    () => readStorage('melodic_show_plat') !== '0'
  );
  const [restoreMode, setRestoreMode] = useState<RestoreMode>(() =>
    readStorage('melodic_restore') === 'nothing' ? 'nothing' : 'track'
  );
  const [insertPos, setInsertPos] = useState<'start' | 'end'>(
    () => (readStorage('melodic_insert_pos') as 'start' | 'end') || 'end'
  );
  const [continueQueue, setContinueQueue] = useState(() => readStorage('melodic_continue') !== '0');
  const [tasteGenres, setTasteGenres] = useState<string[]>(() =>
    readJson<string[]>('melodic_taste_genres', ['Lo-Fi', 'Synthwave', 'Electronic'])
  );
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => ({
    incognito: readStorage('melodic_incognito') === '1',
    notif_media: readStorage('melodic_notif_media') !== '0',
    norm: readStorage('melodic_norm') === '1',
  }));

  // Services
  const [connectedServices, setConnectedServices] = useState<string[]>(() =>
    readJson<string[]>('melodic_services', ['soundcloud'])
  );
  const [googleAccount, setGoogleAccount] = useState<GoogleAccount | null>(() =>
    readJson<GoogleAccount | null>('melodic_yt_account', null)
  );
  const [googleSignedIn, setGoogleSignedIn] = useState<boolean>(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const cloudHydratedRef = useRef<string | null>(null);
  const [ytmSession, setYtmSession] = useState<YtmSessionStatus | null>(null);

  // EQ State
  const [eqEnabled, setEqEnabled] = useState(audioEngine.eqEnabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(audioEngine.currentPreset);
  const [eqGains, setEqGains] = useState<number[]>(audioEngine.customGains);
  const [eqPreamp, setEqPreamp] = useState<number>(audioEngine.preampDb);

  // Sleep Timer
  const [sleepRemaining, setSleepRemaining] = useState<number>(0);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);

  // Sheets, Collection Detail Stack & Context
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [sliderStyleModalOpen, setSliderStyleModalOpen] = useState(false);
  const [miniBgModalOpen, setMiniBgModalOpen] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [detailStack, setDetailStack] = useState<CollectionDetailTarget[]>([]);
  const [pendingTrackForPlaylist, setPendingTrackForPlaylist] = useState<Track | null>(null);
  const [contextTrack, setContextTrack] = useState<Track | null>(null);
  const [importLinkError, setImportLinkError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [coverZoom, setCoverZoom] = useState<{
    title: string;
    artist: string;
    src?: string;
    track?: Partial<Track> | null;
  } | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const playerSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const playerSwipeAtRef = useRef(0);
  const [pullDistance, setPullDistance] = useState(0);
  const pullDistanceRef = useRef(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const pullTouchRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    mode: 'undecided' | 'pull' | 'ignore';
  }>({ active: false, startX: 0, startY: 0, mode: 'ignore' });
  const [localScanState, setLocalScanState] = useState<{
    active: boolean;
    scanned: number;
    total: number;
    currentFile: string;
    skipped: number;
    mode: 'import' | 'recover' | 'rescan';
  }>({
    active: false,
    scanned: 0,
    total: 0,
    currentFile: '',
    skipped: 0,
    mode: 'import',
  });
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [stagedFolderEntries, setStagedFolderEntries] = useState<StagedLocalFileEntry[]>([]);
  const [stagedFolderMeta, setStagedFolderMeta] = useState<{
    folderId?: string;
    name?: string;
    handle?: FileSystemDirectoryHandle;
  } | null>(null);
  const folderPickerOpenRef = useRef(false);
  useEffect(() => {
    folderPickerOpenRef.current = folderPickerOpen;
  }, [folderPickerOpen]);

  const fileImportRef = useRef<HTMLInputElement | null>(null);
  const artistImportRef = useRef<HTMLInputElement | null>(null);
  const audioImportRef = useRef<HTMLInputElement | null>(null);
  const audioFolderImportRef = useRef<HTMLInputElement | null>(null);
  const audioRecoverRef = useRef<HTMLInputElement | null>(null);
  const restoreBackupRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncAndroidDeviceAudioRef = useRef<
    ((requestPermission: boolean) => Promise<{ granted: boolean; count: number }>) | null
  >(null);
  const offlineDownloadPendingRef = useRef<Set<string>>(new Set());
  const searchRequestSeqRef = useRef<number>(0);
  const consecutivePlaybackFailuresRef = useRef<number>(0);
  const currentTrackRef = useRef<Track | null>(null);
  const queueRef = useRef<Track[]>([]);
  const shuffledQueueRef = useRef<Track[]>([]);
  const activeListRef = useRef<Track[]>([]);
  const currentIndexRef = useRef<number>(-1);
  const isShuffleRef = useRef<boolean>(false);
  const stationSeedRef = useRef<Track | null>(null);
  const stationRoundRef = useRef<number>(0);
  const infinityInFlightRef = useRef<boolean>(false);
  const lastAutoExtendKeyRef = useRef<string>('');
  const prewarmedArtistsRef = useRef<Set<string>>(new Set());
  const artworkInFlightRef = useRef<Set<string>>(new Set());
  const artworkAttemptedRef = useRef<Set<string>>(new Set());
  const [resolvedArtworkMap, setResolvedArtworkMap] = useState<
    Record<string, { cover: string; album?: string }>
  >(() => readJson<Record<string, { cover: string; album?: string }>>('melodic_cover_cache_v1', {}));
  const resolvedArtworkMapRef = useRef(resolvedArtworkMap);
  const [customCovers, setCustomCovers] = useState<Record<string, string>>({});
  const [discoverTracks, setDiscoverTracks] = useState<Track[]>([]);
  const [isLoadingMultimedia, setIsLoadingMultimedia] = useState(false);
  const discoverHydratedRef = useRef(false);
  const multimediaBootstrappedRef = useRef(false);
  const shuffleSessionRef = useRef<number>(0);
  const pendingCloudDriveRef = useRef<boolean>(false);

  useEffect(() => {
    resolvedArtworkMapRef.current = resolvedArtworkMap;
  }, [resolvedArtworkMap]);

  useEffect(() => {
    const el = audioFolderImportRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    shuffledQueueRef.current = shuffledQueue;
  }, [shuffledQueue]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    isShuffleRef.current = isShuffle;
  }, [isShuffle]);

  // Hydrate unlimited playlists from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadPlaylistsFromDb().then((stored) => {
      if (!active || !Array.isArray(stored) || !stored.length) return;
      const sanitized = stored
        .filter((p): p is Playlist => Boolean(p && typeof p === 'object'))
        .map((p, idx) => ({
          ...p,
          id: p.id || `pl_${p.created || idx}`,
          name: p.name || 'Playlist',
          desc: p.desc || '',
          tracks: Array.isArray(p.tracks) ? p.tracks.filter((t): t is Track => Boolean(t && t.id)) : [],
          created: p.created || Date.now(),
        }));
      if (!sanitized.length) return;
      setPlaylists((prev) => (sanitized.length >= prev.length ? sanitized : prev));
    });
    return () => {
      active = false;
    };
  }, []);

  // Library catalog and imported artists live in IndexedDB too (localStorage quota drops large libraries)
  const catalogHydratedRef = useRef(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      loadKv<Track[]>('imported_tracks'),
      loadKv<ImportedArtist[]>('imported_artists'),
      loadKv<Record<string, string>>('custom_covers_v1'),
      loadKv<Track[]>('discover_tracks_v1'),
    ]).then(([tracks, artists, savedCustomCovers, savedDiscover]) => {
      if (!active) return;
      if (tracks?.length) {
        const dbById = new Map(tracks.map((t) => [t.id, t]));
        setImportedTracks((prev) => {
          const seen = new Set<string>();
          const mergedPrev = prev.map((tr) => {
            seen.add(tr.id);
            const dbMatch = dbById.get(tr.id);
            if (!dbMatch) return tr;
            const trHasRealCover = Boolean(tr.cover && !isGenericFallbackCover(tr.cover));
            const dbHasRealCover = Boolean(dbMatch.cover && !isGenericFallbackCover(dbMatch.cover));
            return {
              ...dbMatch,
              ...tr,
              cover: trHasRealCover ? tr.cover : dbHasRealCover ? dbMatch.cover : tr.cover || dbMatch.cover,
              folder: tr.folder || dbMatch.folder,
              relativePath: tr.relativePath || dbMatch.relativePath,
              album: tr.album || dbMatch.album,
              artist: tr.artist || dbMatch.artist,
              lyrics: tr.lyrics || dbMatch.lyrics,
              duration: tr.duration || dbMatch.duration || 0,
              codec: tr.codec || dbMatch.codec,
            };
          });
          return [...mergedPrev, ...tracks.filter((t) => !seen.has(t.id))];
        });
      }
      if (artists?.length) {
        setImportedArtists((prev) => {
          const names = new Set(prev.map((a) => a.name.trim().toLowerCase()));
          return [...prev, ...artists.filter((a) => !names.has(a.name.trim().toLowerCase()))];
        });
      }
      if (savedCustomCovers && typeof savedCustomCovers === 'object') {
        setCustomCovers(savedCustomCovers);
      }
      if (Array.isArray(savedDiscover) && savedDiscover.length) {
        setDiscoverTracks(savedDiscover);
      }
      discoverHydratedRef.current = true;
      catalogHydratedRef.current = true;
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!catalogHydratedRef.current) return;
    const t = window.setTimeout(() => {
      const persistable = importedTracks
        .filter((x) => !String(x.src || '').startsWith('blob:') || isPersistentLocalUri(x.storageUri))
        .map((x) => (isPersistentLocalUri(x.storageUri) ? { ...x, src: x.storageUri! } : x));
      void saveKv('imported_tracks', persistable);
      void saveKv('imported_artists', importedArtists);
    }, 600);
    return () => window.clearTimeout(t);
  }, [importedTracks, importedArtists]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  useEffect(() => {
    const onCoverTap = (e: Event) => {
      const d = (
        e as CustomEvent<{
          title: string;
          artist: string;
          src?: string;
          track?: Partial<Track> | null;
        }>
      ).detail;
      if (d.src || d.track) setCoverZoom(d);
      else showToast(d.artist ? `${d.title} · ${d.artist}` : d.title);
    };
    window.addEventListener('melodic-cover-tap', onCoverTap);
    return () => window.removeEventListener('melodic-cover-tap', onCoverTap);
  }, [showToast]);

  // YouTube Music library sync (InnerTune server session, Gmail OAuth token, or legacy cookie)
  useEffect(() => {
    const applySnapshot = (lib: YtmLibrarySnapshot) => {
      const myChanItem: RemoteCollection | null = lib.myChannel
        ? {
            kind: 'channel',
            id: lib.myChannel.id,
            title: lib.myChannel.title,
            subtitle: lib.myChannel.subtitle || 'Mi canal de YouTube Music',
            cover: lib.myChannel.cover,
          }
        : null;
      const incomingCollections: RemoteCollection[] = [
        ...(myChanItem ? [myChanItem] : []),
        ...lib.artists,
        ...lib.playlists,
      ];
      if (incomingCollections.length) {
        setSubscriptions((prev) => {
          const map = new Map<string, RemoteCollection>();
          prev.forEach((c) => {
            if (c?.id) map.set(c.id, c);
          });
          incomingCollections.forEach((c) => {
            if (!c?.id) return;
            const prevItem = map.get(c.id);
            if (!prevItem || (myChanItem && c.id === myChanItem.id)) {
              map.set(c.id, { ...(prevItem || {}), ...c });
            }
          });
          const next = myChanItem
            ? [map.get(myChanItem.id)!, ...Array.from(map.values()).filter((c) => c.id !== myChanItem.id)]
            : Array.from(map.values());
          try {
            localStorage.setItem('melodic_subscriptions', JSON.stringify(next));
          } catch {
            // Storage full or unavailable
          }
          return next;
        });
      }
      if (lib.songs.length) {
        setImportedTracks((prev) => {
          const seenIds = new Set(prev.map((t) => t.id));
          const seenYt = new Set(prev.map((t) => t.youtubeId).filter(Boolean));
          const fresh = lib.songs.filter(
            (t) => t?.id && !seenIds.has(t.id) && (!t.youtubeId || !seenYt.has(t.youtubeId))
          );
          if (!fresh.length) return prev;
          const next = [...fresh, ...prev];
          persistImportedCatalog(next);
          return next;
        });
        setPlaylists((prev) => {
          const name = 'Me gusta';
          const existing = prev.find((p) => p.id === 'pl_ytm_liked' || p.name === name);
          const next = existing
            ? prev.map((p) => (p === existing ? { ...p, name, tracks: lib.songs } : p))
            : [{ id: 'pl_ytm_liked', name, desc: '', tracks: lib.songs, created: Date.now() }, ...prev];
          void savePlaylistsToDb(next);
          return next;
        });
      }
    };
    const report = (msg: string) => {
      try {
        localStorage.setItem(YTM_STATUS_KEY, msg);
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new CustomEvent('melodic-ytm-status', { detail: msg }));
      showToast(msg);
    };
    const onRequest = async () => {
      const es = resolveLanguage(lang) === 'es';
      const session = await fetchYtmSessionStatus();
      const ytToken = getGoogleYouTubeToken();
      const legacyCookie = loadYtmCookie();
      if (!session.connected && !ytToken && !legacyCookie) {
        report(
          es
            ? 'Conecta Gmail o añade un token InnerTune en YouTube Music'
            : 'Connect Gmail or add an InnerTune token in YouTube Music'
        );
        return;
      }
      showToast(es ? 'Sincronizando YouTube Music…' : 'Syncing YouTube Music…');
      let lib: YtmLibrarySnapshot = { playlists: [], artists: [], songs: [], errors: [] };
      try {
        if (session.connected) {
          lib = await syncYtmLibraryFromSession('all');
          const hasData = Boolean(
            lib.playlists.length || lib.artists.length || lib.songs.length || lib.myChannel
          );
          const hasAuthErr = lib.errors.some((e) => /401|403|expirad|expired|sesi/i.test(e));
          if ((!hasData || hasAuthErr) && ytToken) {
            const fallbackLib = await syncYtmWithGoogleToken(ytToken);
            if (
              fallbackLib.playlists.length ||
              fallbackLib.artists.length ||
              fallbackLib.songs.length ||
              fallbackLib.myChannel
            ) {
              lib = fallbackLib;
            }
          }
        } else if (ytToken) {
          lib = await syncYtmWithGoogleToken(ytToken);
        } else {
          lib = await fetchYtmLibrary(legacyCookie);
        }
      } catch (err) {
        lib.errors.push(err instanceof Error ? err.message : 'sync error');
      }
      applySnapshot(lib);
      const summary = es
        ? `${lib.artists.length} canales, ${lib.playlists.length} playlists, ${lib.songs.length} me gusta`
        : `${lib.artists.length} channels, ${lib.playlists.length} playlists, ${lib.songs.length} liked songs`;
      report(
        lib.errors.length
          ? `${summary} · ${lib.errors.join(' | ')}`
          : `${es ? 'Sincronizado' : 'Synced'}: ${summary}`
      );
    };
    const handler = () => void onRequest();
    const onData = (e: Event) => {
      const detail = (e as CustomEvent<YtmLibrarySnapshot>).detail;
      if (detail) applySnapshot(detail);
    };
    const onOpenChannel = (e: Event) => {
      const detail = (e as CustomEvent<YouTubeChannelSummary | string>).detail;
      if (!detail) return;
      if (typeof detail === 'string') {
        const ref = detail.trim();
        if (!ref) return;
        setOpenYtChannel({
          id: ref,
          title: ref.startsWith('@') ? ref : 'YouTube Music',
          cover: '',
          subtitle: 'Cargando canal…',
        });
      } else {
        setOpenYtChannel(detail);
      }
    };
    window.addEventListener('melodic-ytm-sync-request', handler);
    window.addEventListener('melodic-ytm-library-data', onData);
    window.addEventListener('melodic-open-yt-channel', onOpenChannel);
    return () => {
      window.removeEventListener('melodic-ytm-sync-request', handler);
      window.removeEventListener('melodic-ytm-library-data', onData);
      window.removeEventListener('melodic-open-yt-channel', onOpenChannel);
    };
  }, [lang, showToast]);

  const renamePlaylist = useCallback((plId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setPlaylists((prev) => {
      const next = prev.map((p) => (p.id === plId ? { ...p, name: trimmed } : p));
      void savePlaylistsToDb(next);
      return next;
    });
  }, []);

  const deletePlaylists = useCallback(
    (plIds: string[]) => {
      const idSet = new Set(plIds.filter(Boolean));
      if (!idSet.size) return;
      setPlaylists((prev) => {
        const next = prev.filter((p) => !idSet.has(p.id));
        void savePlaylistsToDb(next);
        return next;
      });
      setSpeedDialItems((prev) => {
        const next = prev.filter((item) => !(item.kind === 'playlist' && idSet.has(item.id)));
        if (next.length === prev.length) return prev;
        try {
          localStorage.setItem('melodic_speed_dial', JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
      if (firebaseUid) {
        for (const id of idSet) {
          void deleteCloudPlaylist(firebaseUid, id).catch(() => {});
        }
      }
      const es = resolveLanguage(lang) === 'es';
      showToast(
        idSet.size === 1
          ? es
            ? 'Playlist eliminada'
            : 'Playlist deleted'
          : es
          ? `${idSet.size} playlists eliminadas`
          : `${idSet.size} playlists deleted`
      );
    },
    [firebaseUid, lang, showToast]
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      loadOfflineDownloads().catch(() => [] as Track[]),
      loadLocalAudioTracks().catch(() => [] as Track[]),
      loadFolderHandleRecords().catch(() => []),
    ])
      .then(async ([downloads, localAudio, folderRecords]) => {
        if (!active) return;

        setOfflineDownloads(downloads);
        const legacy = readJson<Track[]>('melodic_downloads', []);
        if (legacy.length) {
          const playableLegacy = legacy.filter(
            (track) => track?.id && track?.src && !String(track.src).startsWith('blob:')
          );
          if (playableLegacy.length) {
            setRecentHistory((prev) => {
              const next = [
                ...playableLegacy,
                ...prev.filter((track) => !playableLegacy.some((legacyTrack) => legacyTrack.id === track.id)),
              ].slice(0, 30);
              localStorage.setItem('melodic_recent', JSON.stringify(next));
              return next;
            });
          }
          localStorage.removeItem('melodic_downloads');
        }

        // Hydrate & heal local tracks persisted in IndexedDB
        const byId = new Map<string, Track>();
        const byFile = new Map<string, Track>();
        const byTitle = new Map<string, Track>();
        [...localAudio, ...downloads].forEach((tr) => {
          if (!tr) return;
          byId.set(tr.id, tr);
          if (tr.fileName) byFile.set(tr.fileName.toLowerCase(), tr);
          if (tr.title) byTitle.set(normalizeAudioMatchText(tr.title), tr);
        });

        const healTrack = (tr: Track): Track => {
          if (tr.platform !== 'local') return tr;
          const match =
            byId.get(tr.id) ||
            (tr.fileName ? byFile.get(tr.fileName.toLowerCase()) : undefined) ||
            (tr.title ? byTitle.get(normalizeAudioMatchText(tr.title)) : undefined);
          if (match) {
            const trHasRealCover = Boolean(tr.cover && !isGenericFallbackCover(tr.cover));
            const matchHasRealCover = Boolean(match.cover && !isGenericFallbackCover(match.cover));
            return {
              ...tr,
              src: match.src || tr.src,
              storageUri: match.storageUri || tr.storageUri,
              cover: trHasRealCover ? tr.cover : matchHasRealCover ? match.cover : tr.cover,
              duration: tr.duration || match.duration || 0,
              codec: tr.codec || match.codec,
              fileName: tr.fileName || match.fileName,
              fileSize: tr.fileSize || match.fileSize,
              folder: tr.folder || match.folder,
              relativePath: tr.relativePath || match.relativePath,
            };
          }
          return tr;
        };

        if (localAudio.length) {
          setImportedTracks((prev) => {
            const seen = new Set<string>();
            const merged: Track[] = [];
            localAudio.forEach((tr) => {
              seen.add(tr.id);
              merged.push(tr);
            });
            prev.forEach((tr) => {
              if (seen.has(tr.id)) return;
              seen.add(tr.id);
              merged.push(healTrack(tr));
            });
            return merged;
          });
        }

        if (byId.size > 0) {
          setRecentHistory((prev) => {
            let changed = false;
            const next = prev.map((tr) => {
              const healed = healTrack(tr);
              if (healed !== tr) changed = true;
              return healed;
            });
            if (changed) {
              try {
                localStorage.setItem('melodic_recent', JSON.stringify(next));
              } catch {
                // Ignore
              }
            }
            return changed ? next : prev;
          });

          setPlaylists((prev) => {
            let changed = false;
            const next = prev.map((pl) => ({
              ...pl,
              tracks: pl.tracks.map((tr) => {
                const healed = healTrack(tr);
                if (healed !== tr) changed = true;
                return healed;
              }),
            }));
            if (changed) void savePlaylistsToDb(next);
            return changed ? next : prev;
          });
        }

        // Sync saved FileSystemDirectoryHandle records + permission status
        if (folderRecords.length) {
          const handleFolders = await Promise.all(
            folderRecords.map(async (rec) => {
              let needsPermission = false;
              try {
                const h = rec.handle as FileSystemDirectoryHandle & {
                  queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
                };
                if (h?.queryPermission) {
                  const perm = await h.queryPermission({ mode: 'read' });
                  needsPermission = perm !== 'granted';
                }
              } catch {
                needsPermission = true;
              }
              return {
                id: rec.id,
                name: rec.name,
                source: rec.source,
                addedAt: rec.addedAt,
                lastScannedAt: rec.lastScannedAt,
                trackCount: rec.trackCount,
                mode: 'handle' as const,
                needsPermission,
              } satisfies RegisteredFolder;
            })
          );
          if (!active) return;
          setRegisteredFolders((prev) => {
            const nextMap = new Map<string, RegisteredFolder>();
            handleFolders.forEach((f) => nextMap.set(f.id, f));
            prev.forEach((f) => {
              if (!nextMap.has(f.id)) nextMap.set(f.id, f);
            });
            const next = [...nextMap.values()];
            try {
              localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
        }
      })
      .catch((error: unknown) => {
        console.error('Local audio & offline downloads could not be restored', error);
      });

    if (isAndroidApkRuntime()) {
      void ensureLocalProxyOrigin().then((origin) => {
        if (!active || !origin) return;
        const patchLoopback = (tr: Track): Track => {
          if (tr.platform !== 'local') return tr;
          let nextSrc = tr.src;
          let nextCover = tr.cover;
          if (tr.storageUri?.startsWith('mediastore://')) {
            const mediaId = decodeURIComponent(tr.storageUri.slice('mediastore://'.length)).trim();
            if (mediaId) nextSrc = `${origin}/local-media?id=${encodeURIComponent(mediaId)}`;
          } else if (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(tr.src || ''))) {
            nextSrc = String(tr.src).replace(/^http:\/\/127\.0\.0\.1:\d+/, origin);
          }
          if (nextCover && /^http:\/\/127\.0\.0\.1:\d+\//.test(nextCover)) {
            nextCover = nextCover.replace(/^http:\/\/127\.0\.0\.1:\d+/, origin);
          }
          if (nextSrc !== tr.src || nextCover !== tr.cover) {
            return { ...tr, src: nextSrc, cover: nextCover };
          }
          return tr;
        };
        setImportedTracks((prev) => prev.map(patchLoopback));
        setRecentHistory((prev) => prev.map(patchLoopback));
        setPlaylists((prev) => prev.map((pl) => ({ ...pl, tracks: pl.tracks.map(patchLoopback) })));
        setCurrentTrack((prev) => (prev ? patchLoopback(prev) : prev));

        if (streamingSettings.autoScanLibrary) {
          void checkAndroidAudioPermission().then((granted) => {
            if (!active) return;
            if (granted) {
              void syncAndroidDeviceAudioRef.current?.(false);
            }
          });
        }
      });
    }

    return () => {
      active = false;
    };
  }, []);

  const shareTrackSafely = useCallback((t: Track) => {
    setShareModalTrack(t);
  }, []);

  // Combined catalog
  const allTracks = useMemo(() => {
    const map = new Map<string, Track>();
    const push = (rawTrack: Track) => {
      if (!rawTrack || !rawTrack.id || isTrackHidden(rawTrack, hiddenTrackIds) || isUnavailableTrack(rawTrack, unavailableVideoIds)) return;
      const customCover = customCovers[rawTrack.id];
      const cachedArt = resolvedArtworkMap[rawTrack.id];
      let t = rawTrack;
      if (customCover) {
        t = { ...rawTrack, cover: customCover };
      } else if (cachedArt?.cover && isGenericFallbackCover(rawTrack.cover)) {
        t = {
          ...rawTrack,
          cover: cachedArt.cover,
          album: isGenericAlbumLabel(rawTrack.album) && cachedArt.album ? cachedArt.album : rawTrack.album,
        };
      }
      if (!map.has(t.id)) map.set(t.id, t);
    };
    offlineDownloads.forEach(push);
    recentHistory.forEach(push);
    importedTracks.forEach(push);
    playlists.forEach((pl) => (Array.isArray(pl?.tracks) ? pl.tracks : []).forEach(push));
    discoverTracks.forEach(push);
    Object.values(PLATFORM_CATALOGS).forEach((arr) => arr.forEach(push));
    return Array.from(map.values());
  }, [recentHistory, importedTracks, offlineDownloads, playlists, discoverTracks, customCovers, hiddenTrackIds, unavailableVideoIds, resolvedArtworkMap]);

  const visiblePlaylists = useMemo(
    () => playlists.map((playlist) => ({
      ...playlist,
      tracks: (Array.isArray(playlist?.tracks) ? playlist.tracks : []).filter((track) => !isUnavailableTrack(track, unavailableVideoIds)),
    })),
    [playlists, unavailableVideoIds]
  );
  const visibleRecentHistory = useMemo(
    () => recentHistory.filter((track) => !isUnavailableTrack(track, unavailableVideoIds)),
    [recentHistory, unavailableVideoIds]
  );

  useEffect(() => {
    audioEngine.setMediaSessionEnabled(prefs.notif_media !== false);
  }, [prefs.notif_media]);

  // Sync CSS accent & display scale
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentColor);
    writeStorage('melodic_accent_color', accentColor);
  }, [accentColor]);

  useEffect(() => {
    const applyUiScale = () => {
      const rawScale = Number(displaySettings.uiScale);
      const scale = Math.max(80, Math.min(140, Number.isFinite(rawScale) ? Math.round(rawScale) : 100));
      const isCompactPhone = window.innerWidth <= 420;
      const effectiveScale =
        isCompactPhone && scale > 100
          ? Math.round(100 + (scale - 100) * 0.55)
          : scale;
      document.documentElement.style.fontSize = `${(effectiveScale / 100) * 16}px`;
      document.documentElement.style.setProperty('--ui-scale', String(effectiveScale / 100));
    };
    applyUiScale();
    window.addEventListener('resize', applyUiScale);
    return () => {
      window.removeEventListener('resize', applyUiScale);
      document.documentElement.style.fontSize = '';
      document.documentElement.style.removeProperty('--ui-scale');
    };
  }, [displaySettings.uiScale]);

  // Sync Web Audio DSP options
  useEffect(() => {
    audioEngine.setDspOptions({
      monoPlayback: audioSettings.monoPlayback,
      stereoSwap: audioSettings.stereoSwap,
      soxCutoffRatio: audioSettings.soxCutoffRatio,
      audioDriver: audioSettings.audioDriver,
    });
  }, [
    audioSettings.monoPlayback,
    audioSettings.stereoSwap,
    audioSettings.soxCutoffRatio,
    audioSettings.audioDriver,
  ]);

  useEffect(() => {
    if (!audioSettings.btExclusive) return;
    void audioEngine.detectOutputDevices().then((devices) => {
      const btDev = devices.find((d) => /bluetooth|airpods|buds|headset|wireless|sp-/i.test(d.label));
      const fallbackDev = devices.find((d) => d.label && !/^default$/i.test(d.label));
      const picked = btDev || fallbackDev;
      if (picked && picked.label !== audioSettings.btDeviceName) {
        setAudioSettings((prev) => {
          const next = { ...prev, btDeviceName: picked.label };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
      }
    });
  }, [audioSettings.btExclusive, audioSettings.btDeviceName]);

  // Restore last session on mount (resolving persistent localdb://, offline://, fshandle:// URIs cleanly)
  useEffect(() => {
    if (restoreMode === 'nothing') return;
    const last = readJson<Track | null>('melodic_last_track', null);
    if (!last) return;

    const persistentUri = isPersistentLocalUri(last.storageUri)
      ? last.storageUri!
      : isPersistentLocalUri(last.src)
      ? last.src
      : null;

    if (persistentUri) {
      if (persistentUri.startsWith('offline://')) {
        const id = decodeURIComponent(persistentUri.slice('offline://'.length));
        void getOfflineDownload(id).then((track) => {
          if (track) {
            setCurrentTrack(track);
            setQueue([track]);
            setCurrentIndex(0);
          }
        });
      } else {
        void resolveLocalAudioBlobUrl(persistentUri, { requestPermission: false }).then((blobUrl) => {
          if (blobUrl) {
            const restored: Track = { ...last, src: blobUrl, storageUri: persistentUri };
            setCurrentTrack(restored);
            setQueue([restored]);
            setCurrentIndex(0);
          } else {
            const fallback: Track = { ...last, src: persistentUri, storageUri: persistentUri };
            setCurrentTrack(fallback);
            setQueue([fallback]);
            setCurrentIndex(0);
          }
        });
      }
    } else if (last.src && !last.src.startsWith('blob:')) {
      setCurrentTrack(last);
      setQueue([last]);
      setCurrentIndex(0);
    } else if (last.platform === 'local') {
      void findLocalAudioMatchByMeta({
        id: last.id,
        title: last.title,
        artist: last.artist,
        fileName: last.fileName,
      }).then((match) => {
        if (match) {
          const restored: Track = { ...last, src: match.blobUrl, storageUri: match.storageUri };
          setCurrentTrack(restored);
          setQueue([restored]);
          setCurrentIndex(0);
        }
      });
    }
  }, []);

  // Sync Google account state, Firebase Firestore cloud sync & YouTube Music session state
  useEffect(() => {
    testConnection();
    void fetchYtmSessionStatus().then(setYtmSession);
    const onYtmStatusChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<YtmSessionStatus>).detail;
      if (detail) setYtmSession(detail);
      else void fetchYtmSessionStatus().then(setYtmSession);
    };
    window.addEventListener('melodic-ytm-status-changed', onYtmStatusChanged);
    const unsubAuth = initGoogleAuth(
      (user) => {
        setGoogleSignedIn(true);
        setFirebaseUid((prevUid) => {
          if (prevUid && prevUid !== user.uid) {
            cloudHydratedRef.current = null;
            resetCloudSyncCache();
          }
          return user.uid;
        });
        const acc: GoogleAccount = {
          email: user.email || undefined,
          name: user.displayName || undefined,
          photoUrl: user.photoURL || undefined,
          provider: 'google',
          connectedAt: Date.now(),
        };
        setGoogleAccount(acc);
        writeStorage('melodic_yt_account', JSON.stringify(acc));
        const ytTok = getGoogleYouTubeToken();
        if (ytTok) {
          void connectYtmGoogleSession({
            accessToken: ytTok,
            accountName: acc.name,
            accountEmail: acc.email,
            avatarUrl: acc.photoUrl,
          })
            .then((ytmRes) => {
              if (!ytmRes.ok || !ytmRes.status) return;
              setYtmSession(ytmRes.status);
              window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: ytmRes.status }));
            })
            .catch(() => {});
        }
      },
      () => {
        setGoogleSignedIn(false);
        setFirebaseUid(null);
        cloudHydratedRef.current = null;
        setCloudSyncStatus('idle');
        setCloudSyncError(null);
        resetCloudSyncCache();
      }
    );
    return () => {
      window.removeEventListener('melodic-ytm-status-changed', onYtmStatusChanged);
      unsubAuth();
    };
  }, []);

  // Hydrate Melodic state from Firestore once per authenticated Firebase session
  useEffect(() => {
    if (!firebaseUid || cloudHydratedRef.current === firebaseUid) return;
    let active = true;
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    void loadCloudUserData(firebaseUid)
      .then((cloud) => {
        if (!active || !cloud) return;
        if (cloud.profile) {
          const cp = cloud.profile;
          if (cp.name || cp.handle || cp.tags) {
            setProfile((prev) => {
              const next: UserProfile = {
                name: cp.name && prev.name === 'Melodic Listener' ? cp.name : prev.name || cp.name || 'Melodic Listener',
                handle: cp.handle && prev.handle === '@melodic_afterhours' ? cp.handle : prev.handle || cp.handle || '',
                tags: cp.tags && prev.tags === '#synthwave #lofi #vinyl' ? cp.tags : prev.tags || cp.tags || '',
              };
              writeStorage('melodic_profile_name', next.name);
              writeStorage('melodic_profile_handle', next.handle);
              writeStorage('melodic_profile_tags', next.tags);
              return next;
            });
          }
          if (cp.accentColor) {
            setAccentColor(cp.accentColor);
            writeStorage('melodic_accent_color', cp.accentColor);
          }
          if (cp.lang) {
            setLang(cp.lang);
            writeStorage('melodic_lang', cp.lang);
          }
          if (cp.tasteGenres?.length) {
            setTasteGenres((prev) => {
              const merged = Array.from(new Set([...cp.tasteGenres!, ...prev])).slice(0, 20);
              writeStorage('melodic_taste_genres', JSON.stringify(merged));
              return merged;
            });
          }
          if (cp.likedTrackIds?.length) {
            setLikedTrackIds((prev) => {
              const next = new Set([...prev, ...cp.likedTrackIds!]);
              writeStorage('melodic_liked_ids', JSON.stringify([...next]));
              return next;
            });
          }
          if (cp.hiddenTrackIds?.length) {
            setHiddenTrackIds((prev) => {
              const next = new Set([...prev, ...cp.hiddenTrackIds!]);
              writeStorage('melodic_hidden_ids', JSON.stringify([...next]));
              return next;
            });
          }
          if (cp.hiddenAlbumKeys?.length) {
            setHiddenAlbumKeys((prev) => {
              const next = new Set([...prev, ...cp.hiddenAlbumKeys!]);
              writeStorage('melodic_hidden_albums', JSON.stringify([...next]));
              return next;
            });
          }
          if (typeof cp.totalPlays === 'number' && cp.totalPlays > 0) {
            setTotalPlays((prev) => Math.max(prev, cp.totalPlays!));
          }
        }
        if (cloud.settings) {
          const cs = cloud.settings;
          if (cs.platform) setPlatform(cs.platform);
          if (cs.homeSourceFilter) setHomeSourceFilter(cs.homeSourceFilter);
          if (cs.playerLayout) setPlayerLayout(cs.playerLayout);
          if (cs.playerBg) setPlayerBg(cs.playerBg);
          if (typeof cs.visualizerEnabled === 'boolean') setVisualizerEnabled(cs.visualizerEnabled);
          if (typeof cs.showPlatformTag === 'boolean') setShowPlatformTag(cs.showPlatformTag);
          if (cs.restoreMode) setRestoreMode(cs.restoreMode);
          if (cs.insertPos) setInsertPos(cs.insertPos);
          if (typeof cs.continueQueue === 'boolean') setContinueQueue(cs.continueQueue);
          if (typeof cs.infinityQueue === 'boolean') setInfinityQueue(cs.infinityQueue);
          if (typeof cs.uiScale === 'number' || typeof cs.disableTabletLayout === 'boolean' || typeof cs.reduceEffects === 'boolean') {
            setDisplaySettings((prev) => ({
              ...prev,
              ...(typeof cs.uiScale === 'number' ? { uiScale: cs.uiScale } : {}),
              ...(typeof cs.disableTabletLayout === 'boolean' ? { disableTabletLayout: cs.disableTabletLayout } : {}),
              ...(typeof cs.reduceEffects === 'boolean' ? { reduceEffects: cs.reduceEffects } : {}),
            }));
          }
          if (typeof cs.eqEnabled === 'boolean') setEqEnabled(cs.eqEnabled);
          if (cs.eqPreset) setEqPreset(cs.eqPreset);
        }
        if (cloud.playlists.length) {
          setPlaylists((prev) => {
            const byId = new Map<string, Playlist>();
            for (const p of prev) byId.set(p.id, p);
            for (const cp of cloud.playlists) {
              const existing = byId.get(cp.id);
              if (!existing || cp.tracks.length > existing.tracks.length) {
                byId.set(cp.id, cp);
              }
            }
            const merged = [...byId.values()];
            void savePlaylistsToDb(merged);
            return merged;
          });
        }
        if (cloud.subscriptions.length) {
          setSubscriptions((prev) => {
            const byId = new Map<string, RemoteCollection>();
            for (const s of prev) byId.set(s.id, s);
            for (const cs of cloud.subscriptions) {
              if (!byId.has(cs.id)) byId.set(cs.id, cs);
            }
            const merged = [...byId.values()];
            writeStorage('melodic_subscriptions', JSON.stringify(merged));
            return merged;
          });
        }
        cloudHydratedRef.current = firebaseUid;
        setCloudSyncStatus('synced');
      })
      .catch((err: unknown) => {
        if (!active) return;
        const es = resolveLanguage(lang) === 'es';
        cloudHydratedRef.current = firebaseUid;
        setCloudSyncStatus('error');
        setCloudSyncError(
          isQuotaExceededError(err)
            ? getQuotaExceededMessage(es)
            : es
            ? 'No se pudo cargar tu biblioteca de Firebase.'
            : 'Could not load your Firebase library.'
        );
      });
    return () => {
      active = false;
    };
  }, [firebaseUid, lang]);

  const pushAllToFirebaseCloud = useCallback(
    async (uid: string, force = false): Promise<boolean> => {
      const es = resolveLanguage(lang) === 'es';
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        await saveCloudProfile(
          uid,
          {
            name: profile.name,
            handle: profile.handle,
            tags: profile.tags,
            email: googleAccount?.email,
            photoUrl: googleAccount?.photoUrl,
            lang,
            accentColor,
            tasteGenres,
            likedTrackIds: [...likedTrackIds],
            hiddenTrackIds: [...hiddenTrackIds],
            hiddenAlbumKeys: [...hiddenAlbumKeys],
            totalPlays,
          },
          force
        );
        await saveCloudSettings(
          uid,
          {
            platform,
            homeSourceFilter,
            playerLayout,
            playerBg,
            visualizerEnabled,
            showPlatformTag,
            restoreMode,
            insertPos,
            continueQueue,
            infinityQueue,
            uiScale: displaySettings.uiScale,
            disableTabletLayout: displaySettings.disableTabletLayout,
            reduceEffects: displaySettings.reduceEffects,
            eqEnabled,
            eqPreset,
          },
          force
        );
        await syncCloudPlaylists(uid, playlists, force);
        await syncCloudSubscriptions(uid, subscriptions, force);
        setCloudSyncStatus('synced');
        return true;
      } catch (err: unknown) {
        setCloudSyncStatus('error');
        setCloudSyncError(
          isQuotaExceededError(err)
            ? getQuotaExceededMessage(es)
            : es
            ? 'No se pudo sincronizar con Firebase.'
            : 'Could not sync with Firebase.'
        );
        return false;
      }
    },
    [
      accentColor,
      continueQueue,
      displaySettings.disableTabletLayout,
      displaySettings.reduceEffects,
      displaySettings.uiScale,
      eqEnabled,
      eqPreset,
      googleAccount?.email,
      googleAccount?.photoUrl,
      hiddenAlbumKeys,
      hiddenTrackIds,
      homeSourceFilter,
      infinityQueue,
      insertPos,
      lang,
      likedTrackIds,
      platform,
      playerBg,
      playerLayout,
      playlists,
      profile.handle,
      profile.name,
      profile.tags,
      restoreMode,
      showPlatformTag,
      subscriptions,
      tasteGenres,
      totalPlays,
      visualizerEnabled,
    ]
  );

  // Debounced auto-sync to Firestore whenever user library/preferences change
  useEffect(() => {
    if (!firebaseUid || cloudHydratedRef.current !== firebaseUid) return;
    const timer = window.setTimeout(() => {
      void pushAllToFirebaseCloud(firebaseUid, false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [firebaseUid, pushAllToFirebaseCloud]);

  const activeList = useMemo(() => (isShuffle ? shuffledQueue : queue), [isShuffle, shuffledQueue, queue]);

  useEffect(() => {
    activeListRef.current = activeList;
  }, [activeList]);

  const playTrackFromList = useCallback(
    (list: Track[], index: number, openDrawer = false) => {
      if (!list.length || index < 0 || index >= list.length) return;
      const rawTrack = list[index];
      const cachedArt = resolvedArtworkMapRef.current[rawTrack.id];
      const track: Track = {
        ...rawTrack,
        ...(cachedArt?.cover && isGenericFallbackCover(rawTrack.cover)
          ? {
              cover: cachedArt.cover,
              album:
                isGenericAlbumLabel(rawTrack.album) && cachedArt.album ? cachedArt.album : rawTrack.album,
            }
          : {}),
      };
      const recoveredYt = extractYouTubeId(track.youtubeId || track.src);
      if (recoveredYt) {
        track.youtubeId = recoveredYt;
        track.platform = 'youtube';
      }
      setCurrentIndex(index);
      setCurrentTrack(track);
      setCurrentCodec(track.codec || '');
      setCurrentTime(0);
      setDuration(track.duration || 0);

      const playTarget =
        isPersistentLocalUri(track.storageUri) && (!track.src || !isLiveSessionBlobUrl(track.src))
          ? track.storageUri!
          : track.youtubeId || track.src;

      void audioEngine.loadAndPlay(playTarget, {
        id: track.id,
        title: track.title,
        artist: track.artist,
        cover: resolveTrackCover(track),
        album: track.album || track.platform,
        codec: track.codec,
        mime: track.mime,
        storageUri: track.storageUri,
        duration: track.duration,
      });

      if (openDrawer && activeTab !== 'home') setFullPlayerOpen(true);

      if (!prefs.incognito) {
        const offlineMatch = offlineDownloads.find((item) => item.id === track.id);
        const persistentUri = isPersistentLocalUri(track.storageUri)
          ? track.storageUri!
          : isPersistentLocalUri(track.src)
          ? track.src
          : offlineMatch
          ? `offline://${encodeURIComponent(track.id)}`
          : null;

        const persistentTrack: Track | null = persistentUri
          ? {
              ...track,
              src: persistentUri,
              storageUri: persistentUri,
              // Trim huge embedded data-URI covers out of localStorage copies; IndexedDB keeps the full cover
              cover: track.cover && track.cover.length > 40000 ? undefined : track.cover,
            }
          : null;

        window.setTimeout(() => {
          setRecentHistory((prev) => {
            const historyTrack = persistentTrack || (track.src.startsWith('blob:') ? null : track);
            if (!historyTrack) return prev;
            const next = [historyTrack, ...prev.filter((t) => t.id !== track.id)].slice(0, 30);
            try {
              localStorage.setItem('melodic_recent', JSON.stringify(next));
            } catch {
              // Ignore localStorage quota overflow
            }
            return next;
          });
          if (persistentTrack) {
            try {
              localStorage.setItem('melodic_last_track', JSON.stringify(persistentTrack));
            } catch {
              // Ignore localStorage quota overflow
            }
          }
          setTotalPlays((p) => {
            const next = p + 1;
            try {
              localStorage.setItem('melodic_stats', JSON.stringify({ plays: next }));
            } catch {
              // Ignore storage limit
            }
            return next;
          });
          setPlayCounts((prev) => {
            const next = { ...prev, [track.id]: (prev[track.id] || 0) + 1 };
            try {
              localStorage.setItem('melodic_play_counts', JSON.stringify(next));
            } catch {
              // Ignore storage limit
            }
            return next;
          });
        }, 0);
      }
    },
    [prefs.incognito, offlineDownloads, activeTab]
  );

  const generateShuffled = useCallback((source: Track[], firstTrack?: Track): Track[] => {
    const copy = source.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    if (firstTrack) {
      const idx = copy.findIndex((t) => t.id === firstTrack.id);
      if (idx > 0) [copy[0], copy[idx]] = [copy[idx], copy[0]];
    }
    return copy;
  }, []);

  const startPlaybackQueue = useCallback(
    (tracks: Track[], startIndex = 0, keepStation = false) => {
      if (!tracks.length) return;
      consecutivePlaybackFailuresRef.current = 0;
      if (!keepStation) setActiveStationLabel(null);
      const clamped = Math.max(0, Math.min(tracks.length - 1, startIndex));
      if (isUnavailableTrack(tracks[clamped], unavailableVideoIds)) {
        showToast(resolveLanguage(lang) === 'es' ? 'Esta canción no está disponible' : 'This track is unavailable');
        return;
      }
      const playable = tracks.filter((track) => !isUnavailableTrack(track, unavailableVideoIds));
      const playableIndex = tracks.slice(0, clamped).filter((track) => !isUnavailableTrack(track, unavailableVideoIds)).length;
      if (!keepStation && tracks[clamped]) {
        stationSeedRef.current = tracks[clamped];
        stationRoundRef.current = 0;
        lastAutoExtendKeyRef.current = '';
      }
      setQueue(playable);
      if (isShuffle) {
        const shuf = generateShuffled(playable, tracks[clamped]);
        setShuffledQueue(shuf);
        playTrackFromList(shuf, 0, true);
      } else {
        playTrackFromList(playable, playableIndex, true);
      }
    },
    [isShuffle, generateShuffled, playTrackFromList, unavailableVideoIds, lang, showToast]
  );

  const getLocalSimilarTracks = useCallback(
    (seed: Track, excludeKeys: Set<string>) => {
      const seedArtist = (seed.artist || '').split(',')[0].trim().toLowerCase();
      const seedGenre = (seed.genre || '').trim().toLowerCase();
      const scored: Array<{ track: Track; score: number }> = [];

      for (const t of allTracks) {
        if (!t || isTrackHidden(t, hiddenTrackIds) || isUnavailableTrack(t, unavailableVideoIds)) continue;
        if (!hasCompatibleRadioGenre(seed, t)) continue;
        const yt = t.youtubeId || '';
        const meta = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
        if (excludeKeys.has(t.id) || (yt && excludeKeys.has(yt)) || excludeKeys.has(meta)) continue;

        const artistLower = (t.artist || '').split(',')[0].trim().toLowerCase();
        const isSameArtist = Boolean(seedArtist && artistLower === seedArtist);
        const isSameGenre = hasExactOrRelatedGenre(seed, t);
        let score = 0;

        if (isSameGenre && !isSameArtist) score += 12;
        else if (isSameGenre && isSameArtist) score += 5;
        else if (!seedGenre && !isSameArtist) score += 4;
        else if (!seedGenre && isSameArtist) score += 2;
        else if (!(t.genre || '').trim() && !isSameArtist) score += 3;

        if (!score) continue;
        score += Math.random() * 5;
        scored.push({ track: t, score });
      }

      scored.sort((a, b) => b.score - a.score);
      return scored.map((item) => item.track);
    },
    [allTracks, hiddenTrackIds, unavailableVideoIds]
  );

  const fetchSimilarBatch = useCallback(
    async (seed: Track, excludeSet: Set<string>, round = 0, limit = 36): Promise<Track[]> => {
      const params = new URLSearchParams();
      const yt = seed.youtubeId || extractYouTubeId(seed.src || '');
      if (yt) params.set('videoId', yt);
      if (seed.title) params.set('title', seed.title);
      if (seed.artist) params.set('artist', seed.artist);
      if (seed.genre) params.set('genre', seed.genre);
      params.set('limit', String(limit));
      params.set('round', String(round));

      const excludeList = Array.from(excludeSet)
        .filter((k) => !k.includes('::'))
        .slice(-180);
      if (excludeList.length) params.set('exclude', excludeList.join(','));


      let remoteTracks: Track[] = [];
      const radioData = await safeApiFetchJson<{ tracks?: Track[] }>(
        `/api/radio?${params.toString()}`,
        { timeoutMs: 4500 }
      );
      if (radioData?.tracks?.length) {
        remoteTracks = radioData.tracks.filter((t) => !isTrackHidden(t, hiddenTrackIds));
      } else {
        const directRadio = await fetchSimilarTracksClient(seed, excludeSet, round, limit);
        remoteTracks = directRadio.filter((t) => !isTrackHidden(t, hiddenTrackIds));
      }

      const localCandidates = getLocalSimilarTracks(seed, excludeSet);
      const seen = new Set<string>(excludeSet);
      const merged: Track[] = [];
      for (const t of [...remoteTracks, ...localCandidates]) {
        if (
          !t ||
          isTrackHidden(t, hiddenTrackIds) ||
          isUnavailableTrack(t, unavailableVideoIdsRef.current) ||
          !hasCompatibleRadioGenre(seed, t) ||
          t.codec?.toLowerCase().includes('preview')
        ) continue;
        const ytKey = t.youtubeId || '';
        const metaKey = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
        if (seen.has(t.id) || (ytKey && seen.has(ytKey)) || seen.has(metaKey)) continue;
        seen.add(t.id);
        if (ytKey) seen.add(ytKey);
        seen.add(metaKey);
        merged.push(t);
      }
      return diversifyRadioTracks(merged, seed).slice(0, limit);
    },
    [getLocalSimilarTracks, hiddenTrackIds, unavailableVideoIds]
  );

  const extendInfinityQueue = useCallback(
    async (autoPlayAdded = false, explicitSeed?: Track | null): Promise<number> => {
      if (infinityInFlightRef.current) return 0;
      const currentList = activeListRef.current;
      const seed =
        explicitSeed ||
        currentTrackRef.current ||
        stationSeedRef.current ||
        currentList[currentList.length - 1];
      if (!seed) return 0;

      infinityInFlightRef.current = true;
      setInfinityLoading(true);
      try {
        stationRoundRef.current += 1;
        const excludeSet = new Set<string>(hiddenTrackIds);
        const addKey = (t: Track) => {
          excludeSet.add(t.id);
          if (t.youtubeId) excludeSet.add(t.youtubeId);
          excludeSet.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
        };
        addKey(seed);
        queueRef.current.forEach(addKey);
        shuffledQueueRef.current.forEach(addKey);

        let additions: Track[] = [];
        try {
          additions = await fetchSimilarBatch(seed, excludeSet, stationRoundRef.current, 24);
        } catch {
          additions = [];
        }
        if (!additions.length) {
          additions = getLocalSimilarTracks(seed, excludeSet).slice(0, 18);
        }
        if (!additions.length) {
          // Final fallback: keep autoplay rolling using other available library tracks
          additions = allTracks
            .filter((t) => {
              if (!t || isTrackHidden(t, hiddenTrackIds) || isUnavailableTrack(t, unavailableVideoIdsRef.current)) {
                return false;
              }
              const yt = t.youtubeId || '';
              const meta = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
              return !excludeSet.has(t.id) && !(yt && excludeSet.has(yt)) && !excludeSet.has(meta);
            })
            .sort(() => Math.random() - 0.5)
            .slice(0, 18);
        }
        if (!additions.length) return 0;

        // Re-verify against latest queue state in case user modified queue during fetch
        const latestSeen = new Set<string>(hiddenTrackIds);
        const markSeen = (t: Track) => {
          latestSeen.add(t.id);
          if (t.youtubeId) latestSeen.add(t.youtubeId);
          latestSeen.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
        };
        queueRef.current.forEach(markSeen);
        shuffledQueueRef.current.forEach(markSeen);

        const fresh = additions.filter((t) => {
          if (isTrackHidden(t, hiddenTrackIds) || isUnavailableTrack(t, unavailableVideoIdsRef.current)) return false;
          const yt = t.youtubeId || '';
          const meta = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
          return !latestSeen.has(t.id) && !(yt && latestSeen.has(yt)) && !latestSeen.has(meta);
        });
        if (!fresh.length) return 0;

        const nextQueue = [...queueRef.current, ...fresh];
        const shuffledAdditions = isShuffleRef.current ? generateShuffled(fresh) : fresh;
        const nextShuffled = [...shuffledQueueRef.current, ...shuffledAdditions];
        const prevLen = activeListRef.current.length;

        setQueue(nextQueue);
        queueRef.current = nextQueue;
        setShuffledQueue(nextShuffled);
        shuffledQueueRef.current = nextShuffled;

        const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;
        activeListRef.current = nextActive;

        if (autoPlayAdded && nextActive.length > prevLen) {
          playTrackFromList(nextActive, prevLen);
        }
        return fresh.length;
      } finally {
        infinityInFlightRef.current = false;
        setInfinityLoading(false);
      }
    },
    [allTracks, fetchSimilarBatch, generateShuffled, getLocalSimilarTracks, hiddenTrackIds, unavailableVideoIds, playTrackFromList]
  );

  const handleToggleInfinityQueue = useCallback(() => {
    setInfinityQueue((prev) => {
      const next = !prev;
      localStorage.setItem('melodic_infinity', next ? '1' : '0');
      showToast(
        resolveLanguage(lang) === 'es'
          ? next
            ? 'Cola infinita activada · cargando música…'
            : 'Cola infinita desactivada'
          : next
          ? 'Infinity queue enabled · loading tracks…'
          : 'Infinity queue disabled'
      );
      if (next) {
        const seed = stationSeedRef.current || currentTrackRef.current;
        const remaining = activeListRef.current.length - 1 - Math.max(0, currentIndex);
        if (seed && remaining < 8) {
          void extendInfinityQueue(false, seed);
        }
      }
      return next;
    });
  }, [lang, showToast, currentIndex, extendInfinityQueue]);

  const handleLoadMoreSimilar = useCallback(async () => {
    const added = await extendInfinityQueue(false, stationSeedRef.current || currentTrackRef.current);
    if (added > 0) {
      showToast(
        resolveLanguage(lang) === 'es'
          ? `+${added} canciones similares añadidas`
          : `+${added} similar tracks added`
      );
    } else {
      showToast(
        resolveLanguage(lang) === 'es'
          ? 'No se encontraron más canciones similares por ahora'
          : 'No additional similar tracks found right now'
      );
    }
  }, [extendInfinityQueue, lang, showToast]);

  const handleDislikeAndRemoveTrack = useCallback(
    (target: Track) => {
      if (!target) return;
      const es = resolveLanguage(lang) === 'es';
      const targetYt = target.youtubeId || extractYouTubeId(target.src || '');
      const matchesTarget = (t: Track) =>
        t.id === target.id || (!!targetYt && (t.youtubeId === targetYt || t.id === targetYt));

      setHiddenTrackIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        if (targetYt) next.add(targetYt);
        localStorage.setItem('melodic_hidden_ids', JSON.stringify([...next]));
        return next;
      });

      setRecentHistory((prev) => {
        const next = prev.filter((t) => !matchesTarget(t));
        localStorage.setItem('melodic_recent', JSON.stringify(next));
        return next;
      });
      setRemoteSearchTracks((prev) => prev.filter((t) => !matchesTarget(t)));

      const oldQueue = queueRef.current;
      const oldShuffled = shuffledQueueRef.current;
      const oldActive = isShuffleRef.current ? oldShuffled : oldQueue;
      const oldIdx = currentIndexRef.current;

      const nextQueue = oldQueue.filter((t) => !matchesTarget(t));
      const nextShuffled = oldShuffled.filter((t) => !matchesTarget(t));
      const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;

      setQueue(nextQueue);
      queueRef.current = nextQueue;
      setShuffledQueue(nextShuffled);
      shuffledQueueRef.current = nextShuffled;
      activeListRef.current = nextActive;

      let removedBefore = 0;
      for (let i = 0; i < oldIdx && i < oldActive.length; i++) {
        if (matchesTarget(oldActive[i])) removedBefore++;
      }
      const adjustedIdx = Math.max(0, oldIdx - removedBefore);
      const removedCurrent =
        (currentTrackRef.current && matchesTarget(currentTrackRef.current)) ||
        (oldIdx >= 0 && oldIdx < oldActive.length && matchesTarget(oldActive[oldIdx]));

      if (removedCurrent) {
        if (nextActive.length > 0) {
          const nextPlayIdx = Math.min(adjustedIdx, nextActive.length - 1);
          playTrackFromList(nextActive, nextPlayIdx);
        } else {
          setCurrentIndex(-1);
          setCurrentTrack(null);
          setIsPlaying(false);
          audioEngine.pause();
          if (infinityQueue) {
            void extendInfinityQueue(true, stationSeedRef.current || target);
          }
        }
      } else if (oldIdx >= 0) {
        setCurrentIndex(nextActive.length ? Math.min(adjustedIdx, nextActive.length - 1) : -1);
      }

      showToast(es ? 'Canción retirada de la cola y recomendaciones' : 'Song removed from queue & recommendations');
    },
    [extendInfinityQueue, infinityQueue, lang, playTrackFromList, showToast]
  );

  const handleRemoveQueueIndex = useCallback(
    (idx: number) => {
      const es = resolveLanguage(lang) === 'es';
      const oldActive = activeListRef.current;
      if (idx < 0 || idx >= oldActive.length) return;
      const target = oldActive[idx];
      const oldIdx = currentIndexRef.current;

      let nextQueue: Track[];
      let nextShuffled: Track[];

      if (isShuffleRef.current) {
        nextShuffled = oldActive.filter((_, i) => i !== idx);
        const qIdx = queueRef.current.findIndex((t) => t.id === target.id);
        nextQueue = qIdx >= 0 ? queueRef.current.filter((_, i) => i !== qIdx) : queueRef.current;
      } else {
        nextQueue = oldActive.filter((_, i) => i !== idx);
        nextShuffled = shuffledQueueRef.current.filter((t, i, arr) =>
          i === arr.findIndex((x) => x.id === target.id) ? false : true
        );
      }

      const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;
      setQueue(nextQueue);
      queueRef.current = nextQueue;
      setShuffledQueue(nextShuffled);
      shuffledQueueRef.current = nextShuffled;
      activeListRef.current = nextActive;

      if (idx === oldIdx) {
        if (nextActive.length > 0) {
          playTrackFromList(nextActive, Math.min(idx, nextActive.length - 1));
        } else {
          setCurrentIndex(-1);
          setCurrentTrack(null);
          setIsPlaying(false);
          audioEngine.pause();
          if (infinityQueue) {
            void extendInfinityQueue(true, stationSeedRef.current || target);
          }
        }
      } else if (idx < oldIdx) {
        setCurrentIndex(Math.max(0, oldIdx - 1));
      }

      showToast(es ? 'Quitada de la cola' : 'Removed from queue');
    },
    [extendInfinityQueue, infinityQueue, lang, playTrackFromList, showToast]
  );

  const handleReorderQueueIndex = useCallback(
    (fromIdx: number, toIdx: number) => {
      const oldActive = activeListRef.current;
      if (
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= oldActive.length ||
        toIdx >= oldActive.length ||
        fromIdx === toIdx
      ) {
        return;
      }
      const nextList = oldActive.slice();
      const [moved] = nextList.splice(fromIdx, 1);
      nextList.splice(toIdx, 0, moved);

      if (isShuffleRef.current) {
        setShuffledQueue(nextList);
        shuffledQueueRef.current = nextList;
      } else {
        setQueue(nextList);
        queueRef.current = nextList;
      }
      activeListRef.current = nextList;

      const curIdx = currentIndexRef.current;
      if (curIdx === fromIdx) {
        setCurrentIndex(toIdx);
        currentIndexRef.current = toIdx;
      } else if (fromIdx < curIdx && toIdx >= curIdx) {
        setCurrentIndex(curIdx - 1);
        currentIndexRef.current = curIdx - 1;
      } else if (fromIdx > curIdx && toIdx <= curIdx) {
        setCurrentIndex(curIdx + 1);
        currentIndexRef.current = curIdx + 1;
      }
    },
    []
  );

  const handleClearUpcomingQueue = useCallback(() => {
    const es = resolveLanguage(lang) === 'es';
    const cur = currentTrackRef.current;
    if (!cur) {
      setQueue([]);
      queueRef.current = [];
      setShuffledQueue([]);
      shuffledQueueRef.current = [];
      activeListRef.current = [];
      setCurrentIndex(-1);
      currentIndexRef.current = -1;
      showToast(es ? 'Cola vaciada' : 'Queue cleared');
      return;
    }
    const kept = [cur];
    setQueue(kept);
    queueRef.current = kept;
    setShuffledQueue(kept);
    shuffledQueueRef.current = kept;
    activeListRef.current = kept;
    setCurrentIndex(0);
    currentIndexRef.current = 0;
    showToast(es ? 'Cola vaciada (pista actual conservada)' : 'Queue cleared (kept current track)');
  }, [lang, showToast]);

  const startTrackRadio = useCallback(
    async (seed: Track) => {
      if (!seed) return;
      const seedTrack: Track = { ...seed };
      const recoveredYt = extractYouTubeId(seedTrack.youtubeId || seedTrack.src);
      if (recoveredYt) {
        seedTrack.youtubeId = recoveredYt;
        seedTrack.platform = 'youtube';
      }

      const seedGenreLabel = (seedTrack.genre || '').trim();
      stationSeedRef.current = seedTrack;
      stationRoundRef.current = 0;
      lastAutoExtendKeyRef.current = '';
      setInfinityQueue(true);
      try {
        localStorage.setItem('melodic_infinity', '1');
      } catch {
        // Ignore storage errors
      }
      setActiveStationLabel(seedGenreLabel || seedTrack.title);
      setStationLoading(true);
      showToast(
        resolveLanguage(lang) === 'es'
          ? seedGenreLabel
            ? `Emisora ${seedGenreLabel} · Artistas aleatorios`
            : `Iniciando emisora: ${seedTrack.title}`
          : seedGenreLabel
          ? `Radio ${seedGenreLabel} · Random artists`
          : `Starting radio: ${seedTrack.title}`
      );

      // Local immediate tracks from random artists of the same genre so the station starts instantly
      const seedExcludes = new Set<string>(hiddenTrackIds);
      seedExcludes.add(seedTrack.id);
      if (seedTrack.youtubeId) seedExcludes.add(seedTrack.youtubeId);
      seedExcludes.add(`${String(seedTrack.title || '').toLowerCase()}::${String(seedTrack.artist || '').toLowerCase()}`);

      const localRelated = getLocalSimilarTracks(seedTrack, seedExcludes);
      const variedLocal = diversifyRadioTracks(localRelated, seedTrack);
      const initialQueue = [seedTrack, ...variedLocal.slice(0, 24)];

      const alreadyPlayingSeed = currentTrack?.id === seedTrack.id && isPlaying;
      setIsShuffle(false);
      isShuffleRef.current = false;
      setQueue(initialQueue);
      queueRef.current = initialQueue;
      setShuffledQueue(initialQueue);
      shuffledQueueRef.current = initialQueue;
      activeListRef.current = initialQueue;

      if (alreadyPlayingSeed) {
        setCurrentIndex(0);
        currentIndexRef.current = 0;
      } else {
        playTrackFromList(initialQueue, 0, true);
      }

      try {
        const similarTracks = await fetchSimilarBatch(seedTrack, seedExcludes, 0, 38);
        if (
          similarTracks.length &&
          stationSeedRef.current === seedTrack &&
          queueRef.current === initialQueue &&
          currentTrackRef.current?.id === seedTrack.id
        ) {
          const seedArtist = (seedTrack.artist || '').split(',')[0].trim().toLowerCase();
          const preferredRemote = similarTracks.filter(
            (t) => (t.artist || '').split(',')[0].trim().toLowerCase() !== seedArtist
          );
          const mergedPool = preferredRemote.length >= 6 ? [...preferredRemote, ...variedLocal] : [...similarTracks, ...variedLocal];
          const dedupSeen = new Set<string>([seedTrack.id]);
          const deduped: Track[] = [];
          for (const t of mergedPool) {
            if (!t || dedupSeen.has(t.id)) continue;
            dedupSeen.add(t.id);
            deduped.push(t);
          }
          const nextQueue = [seedTrack, ...diversifyRadioTracks(deduped, seedTrack).slice(0, 38)];
          setQueue(nextQueue);
          queueRef.current = nextQueue;
          setShuffledQueue(nextQueue);
          shuffledQueueRef.current = nextQueue;
          activeListRef.current = nextQueue;
          setCurrentIndex(0);
          currentIndexRef.current = 0;
        }
      } catch {
        // Keep local related station tracks if remote request fails
      } finally {
        setStationLoading(false);
      }
    },
    [
      currentTrack?.id,
      fetchSimilarBatch,
      getLocalSimilarTracks,
      hiddenTrackIds,
      isPlaying,
      lang,
      playTrackFromList,
      showToast,
    ]
  );

  // Auto-prefetch fresh similar tracks continuously before reaching the end when Infinity Queue is active
  useEffect(() => {
    if (!infinityQueue) return;
    if (!currentTrack && !activeList.length) return;
    const remaining = activeList.length - 1 - Math.max(0, currentIndex);
    if (activeList.length > 6 && remaining > 6) return;
    const triggerKey = `${currentTrack?.id || ''}_${activeList.length}`;
    if (lastAutoExtendKeyRef.current === triggerKey) return;
    lastAutoExtendKeyRef.current = triggerKey;
    void extendInfinityQueue(false);
  }, [infinityQueue, activeList.length, currentIndex, currentTrack?.id, currentTrack, extendInfinityQueue]);

  const playNextTrack = useCallback(
    (fromAutoEnd = false) => {
      if (repeatMode === 'one' && fromAutoEnd) {
        playTrackFromList(activeList, currentIndex);
        return;
      }
      if (!activeList.length) return;
      let nextIdx = currentIndex + 1;
      if (nextIdx >= activeList.length) {
        if (fromAutoEnd && audioSettings.playNextFolder && currentTrack) {
          const currFolder = currentTrack.folder || currentTrack.album || '';
          const folderGroups = new Map<string, Track[]>();
          allTracks.forEach((tr) => {
            if (isTrackHidden(tr, hiddenTrackIds) || isUnavailableTrack(tr, unavailableVideoIds)) return;
            const key = tr.folder || tr.album || '';
            if (!key) return;
            if (!folderGroups.has(key)) folderGroups.set(key, []);
            folderGroups.get(key)!.push(tr);
          });
          const keys = [...folderGroups.keys()];
          if (keys.length > 1) {
            const idx = keys.indexOf(currFolder);
            const nextKey = keys[(idx + 1) % keys.length];
            const nextFolderTracks = folderGroups.get(nextKey) || [];
            if (nextFolderTracks.length) {
              setQueue(nextFolderTracks);
              if (isShuffle) setShuffledQueue(nextFolderTracks);
              playTrackFromList(nextFolderTracks, 0);
              return;
            }
          }
        }
        if (infinityQueue && (repeatMode === 'off' || fromAutoEnd)) {
          const seed = currentTrack || stationSeedRef.current || activeList[activeList.length - 1];
          if (seed) {
            const excludeSet = new Set<string>(hiddenTrackIds);
            activeList.forEach((t) => {
              excludeSet.add(t.id);
              if (t.youtubeId) excludeSet.add(t.youtubeId);
              excludeSet.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
            });
            const instantLocal = getLocalSimilarTracks(seed, excludeSet).slice(0, 12);
            if (instantLocal.length) {
              const nextQueue = [...queue, ...instantLocal];
              const nextShuffled = [...shuffledQueue, ...(isShuffle ? generateShuffled(instantLocal) : instantLocal)];
              const nextActive = isShuffle ? nextShuffled : nextQueue;
              const startAt = activeList.length;
              setQueue(nextQueue);
              queueRef.current = nextQueue;
              setShuffledQueue(nextShuffled);
              shuffledQueueRef.current = nextShuffled;
              activeListRef.current = nextActive;
              playTrackFromList(nextActive, startAt);
              void extendInfinityQueue(false, seed);
              return;
            }
            void extendInfinityQueue(true, seed);
            return;
          }
        }
        if (repeatMode === 'all' || (fromAutoEnd && continueQueue)) {
          nextIdx = 0;
        } else {
          return;
        }
      }
      playTrackFromList(activeList, nextIdx);
    },
    [
      repeatMode,
      activeList,
      currentIndex,
      audioSettings.playNextFolder,
      currentTrack,
      allTracks,
      hiddenTrackIds,
      unavailableVideoIds,
      isShuffle,
      infinityQueue,
      getLocalSimilarTracks,
      queue,
      shuffledQueue,
      generateShuffled,
      extendInfinityQueue,
      continueQueue,
      playTrackFromList,
    ]
  );

  const playPrevTrack = useCallback(() => {
    if (audioEngine.getCurrentTime() > 4) {
      audioEngine.seek(0);
      return;
    }
    if (!activeList.length) return;
    const prevIdx = currentIndex - 1 < 0 ? activeList.length - 1 : currentIndex - 1;
    playTrackFromList(activeList, prevIdx);
  }, [activeList, currentIndex, playTrackFromList]);

  // Wire audioEngine callbacks
  useEffect(() => {
    audioEngine.onPlayStateChange = (playing) => {
      setIsPlaying(playing);
      if (playing) {
        consecutivePlaybackFailuresRef.current = 0;
      }
    };
    audioEngine.onYtAutoplayBlocked = (blocked) => setYtBlocked(blocked);
    audioEngine.onCodecChange = (codec) => setCurrentCodec(codec);
    audioEngine.onTimeUpdate = (t, d) => {
      setCurrentTime(t);
      setDuration(d);
    };
    audioEngine.onTrackEnd = () => {
      if (sleepEndOfTrack) {
        setSleepEndOfTrack(false);
        audioEngine.pause();
        showToast(resolveLanguage(lang) === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
        return;
      }
      playNextTrack(true);
    };
    audioEngine.onNextTrackAction = () => {
      consecutivePlaybackFailuresRef.current = 0;
      playNextTrack(false);
    };
    audioEngine.onPrevTrackAction = () => {
      consecutivePlaybackFailuresRef.current = 0;
      playPrevTrack();
    };
    audioEngine.onLocalRecoveryNeeded = async (failedSrc) => {
      if (isPersistentLocalUri(failedSrc)) {
        const directResolved = await resolveLocalAudioBlobUrl(failedSrc, { requestPermission: true });
        if (directResolved) return directResolved;
      }
      const tr = currentTrackRef.current;
      if (!tr) return null;
      if (isPersistentLocalUri(tr.storageUri)) {
        const resolved = await resolveLocalAudioBlobUrl(tr.storageUri!, { requestPermission: true });
        if (resolved) {
          setCurrentTrack((prev) => (prev && prev.id === tr.id ? { ...prev, src: resolved } : prev));
          return resolved;
        }
      }
      const match = await findLocalAudioMatchByMeta({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        fileName: tr.fileName,
      });
      if (match) {
        const patch = { src: match.blobUrl, storageUri: match.storageUri };
        setCurrentTrack((prev) => (prev && prev.id === tr.id ? { ...prev, ...patch } : prev));
        setImportedTracks((prev) =>
          prev.map((item) => (item.id === tr.id ? { ...item, ...patch } : item))
        );
        return match.blobUrl;
      }
      return null;
    };
    audioEngine.onError = (msg) => showToast(msg);
    audioEngine.onYtError = (videoId, code) => {
      const current = currentTrackRef.current;
      if (isUnavailableYouTubeError(code) && current && isUnavailableTrack(current, new Set([videoId]))) {
        // Transient failures are common, so never hide the song: just move on to the next one
        const now = Date.now();
        ytFailureRef.current = now - ytFailureRef.current.at < 6000
          ? { at: now, count: ytFailureRef.current.count + 1 }
          : { at: now, count: 1 };
        const list = activeListRef.current;
        const nextIdx = currentIndexRef.current + 1;
        if (ytFailureRef.current.count <= 3 && nextIdx < list.length) {
          playTrackFromList(list, nextIdx);
        }
        showToast(resolveLanguage(lang) === 'es'
          ? 'No se pudo reproducir esta canción; revisa tu conexión'
          : 'Could not play this song; check your connection');
        return;
      }
      showToast(
        resolveLanguage(lang) === 'es'
          ? 'No se pudo reproducir el vídeo de YouTube'
          : 'Could not play the YouTube video'
      );
    };
  }, [sleepEndOfTrack, lang, playNextTrack, playPrevTrack, playTrackFromList, activeList.length, showToast]);

  const handleTogglePlay = useCallback(() => {
    if (!audioEngine.hasActiveSource()) {
      if (currentTrack) {
        playTrackFromList(activeList.length ? activeList : [currentTrack], Math.max(0, currentIndex), false);
      } else if (allTracks.length) {
        startPlaybackQueue(allTracks, 0);
      }
      return;
    }
    audioEngine.togglePlay();
  }, [activeList, allTracks, currentIndex, currentTrack, playTrackFromList, startPlaybackQueue]);

  // Sleep Timer Countdown
  useEffect(() => {
    if (sleepRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev <= 1) {
          audioEngine.pause();
          showToast(resolveLanguage(lang) === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepRemaining, lang, showToast]);

  const sleepLabel = useMemo(() => {
    if (sleepEndOfTrack) return translate(lang, 'endOfTrack');
    if (sleepRemaining > 0) return formatTime(sleepRemaining);
    return null;
  }, [sleepEndOfTrack, sleepRemaining, lang]);

  // Live Remote Search (debounced via server /api/search with AbortController + stale guard)
  useEffect(() => {
    const q = String(searchQuery || '').trim();
    const wantsYtCapsule = searchChip === 'channels';
    const searchable =
      platform === 'youtube' ||
      platform === 'all' ||
      platform === 'yandex' ||
      platform === 'deezer' ||
      platform === 'soundcloud' ||
      platform === 'vk';

    const reqSeq = ++searchRequestSeqRef.current;

    if (!q || (!searchable && !wantsYtCapsule)) {
      setRemoteSearchTracks([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const searchTargetPlatform = !searchable && wantsYtCapsule ? 'youtube' : platform;

    const sanitizeSearchTracks = (raw: Track[] | undefined): Track[] => {
      if (!Array.isArray(raw)) return [];
      const fallbackLabel = searchTargetPlatform === 'soundcloud' ? 'SoundCloud' : 'YouTube Music';
      return raw
        .filter((t): t is Track => Boolean(t && (t.id || t.youtubeId || t.src) && !t.codec?.toLowerCase().includes('preview')))
        .map((t, idx) => ({
          ...t,
          id: String(t.id || t.youtubeId || `sr_${reqSeq}_${idx}`),
          title: String(t.title || 'Track'),
          artist: String(t.artist || fallbackLabel),
          album: String(t.album || fallbackLabel),
          platform: t.platform || (searchTargetPlatform === 'soundcloud' ? 'soundcloud' : 'youtube'),
          duration: Number(t.duration) || 0,
          src: String(t.src || t.youtubeId || ''),
        }));
    };

    const timer = window.setTimeout(async () => {
      try {
        const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/search?q=${encodeURIComponent(q)}&platform=${encodeURIComponent(searchTargetPlatform)}`,
          {
            signal: controller?.signal,
            timeoutMs: searchTargetPlatform === 'soundcloud' ? 6000 : 8000,
          }
        );
        if (reqSeq !== searchRequestSeqRef.current) return;
        let foundTracks = apiData?.tracks || [];
        if (!foundTracks.length) {
          foundTracks = await searchMusicDirectClient(q, 24, controller?.signal);
          if (reqSeq !== searchRequestSeqRef.current) return;
        }
        setRemoteSearchTracks(sanitizeSearchTracks(foundTracks));
      } catch {
        // Ignore aborted or failed remote search; keep local matches clean
      } finally {
        if (reqSeq === searchRequestSeqRef.current) {
          setIsSearching(false);
        }
      }
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [searchQuery, platform, searchChip, searchRefreshTick]);

  // Last.fm: now playing on track change, scrobble after 50% (or 4 min) of a 30s+ track
  const scrobbleStateRef = useRef<{ id: string; startedAt: number; done: boolean } | null>(null);
  useEffect(() => {
    if (!currentTrack) {
      scrobbleStateRef.current = null;
      return;
    }
    scrobbleStateRef.current = { id: currentTrack.id, startedAt: Math.floor(Date.now() / 1000), done: false };
    void lastFmNowPlaying(currentTrack);
    void flushLastFmQueue();
  }, [currentTrack?.id]);
  useEffect(() => {
    const st = scrobbleStateRef.current;
    if (!st || st.done || !currentTrack || st.id !== currentTrack.id) return;
    const total = duration || currentTrack.duration || 0;
    if (total < 30) return;
    if (currentTime >= Math.min(total / 2, 240)) {
      st.done = true;
      void lastFmScrobble(currentTrack, st.startedAt);
    }
  }, [currentTime, duration, currentTrack]);

  // Playlists / artists / YouTube Music capsule collections
  useEffect(() => {
    const q = String(searchQuery || '').trim();
    if (!q || (searchChip !== 'playlists' && searchChip !== 'artists' && searchChip !== 'channels')) {
      setRemoteCollections([]);
      return;
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const colType = searchChip === 'channels' ? 'playlists' : searchChip;
    const timer = window.setTimeout(async () => {
      const data = await safeApiFetchJson<{ items?: RemoteCollection[] }>(
        `/api/search-collections?q=${encodeURIComponent(q)}&type=${colType}`,
        { signal: controller?.signal, timeoutMs: 8000 }
      );
      setRemoteCollections(Array.isArray(data?.items) ? data!.items! : []);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [searchQuery, searchChip, searchRefreshTick]);

  // YouTube Channels search (Namida-style channel explorer)
  useEffect(() => {
    const q = String(searchQuery || '').trim();
    const wantsChannels =
      Boolean(q) && (searchChip === 'channels' || searchChip === 'all' || Boolean(parseYouTubeChannelQuery(q)));
    if (!wantsChannels) {
      setYtChannelResults([]);
      setYtChannelCont(null);
      setYtChannelHasMore(false);
      setYtChannelLoading(false);
      return;
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setYtChannelLoading(true);
    const timer = window.setTimeout(async () => {
      const data = await safeApiFetchJson<{
        items?: YouTubeChannelSummary[];
        continuation?: string | null;
        hasMore?: boolean;
      }>(
        `/api/yt-channel/search?q=${encodeURIComponent(q)}`,
        { signal: controller?.signal, timeoutMs: 9500 }
      );
      if (controller?.signal.aborted) return;
      setYtChannelResults(Array.isArray(data?.items) ? data!.items! : []);
      setYtChannelCont(data?.continuation || null);
      setYtChannelHasMore(Boolean(data?.hasMore && data?.continuation));
      setYtChannelLoading(false);
    }, searchChip === 'channels' ? 220 : 380);
    return () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [searchQuery, searchChip, searchRefreshTick]);

  const handleLoadMoreYtChannels = useCallback(async () => {
    if (!ytChannelCont || ytChannelLoading) return;
    setYtChannelLoading(true);
    try {
      const data = await safeApiFetchJson<{
        items?: YouTubeChannelSummary[];
        continuation?: string | null;
        hasMore?: boolean;
      }>(
        `/api/yt-channel/search?continuation=${encodeURIComponent(ytChannelCont)}`,
        { timeoutMs: 9500 }
      );
      const incoming = Array.isArray(data?.items) ? data!.items! : [];
      setYtChannelResults((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...incoming.filter((c) => c.id && !seen.has(c.id))];
      });
      setYtChannelCont(data?.continuation || null);
      setYtChannelHasMore(Boolean(data?.hasMore && data?.continuation && incoming.length > 0));
    } finally {
      setYtChannelLoading(false);
    }
  }, [ytChannelCont, ytChannelLoading]);

  const handleOpenYouTubeChannel = useCallback((channelOrRef: YouTubeChannelSummary | string) => {
    if (typeof channelOrRef === 'string') {
      const ref = channelOrRef.trim();
      if (!ref) return;
      setOpenYtChannel({
        id: ref,
        title: ref.startsWith('@') ? ref : 'YouTube',
        cover: '',
        subtitle: 'Cargando canal…',
      });
      return;
    }
    setOpenYtChannel(channelOrRef);
  }, []);

  const searchDisplayTracks = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    const localFiltered = allTracks.filter((t) => {
      if (!t) return false;
      const titleLower = String(t.title || '').toLowerCase();
      const artistLower = String(t.artist || '').toLowerCase();
      const albumLower = String(t.album || '').toLowerCase();
      const hit = !q || titleLower.includes(q) || artistLower.includes(q) || albumLower.includes(q);
      if (!hit) return false;
      if (searchChip === 'artists' && q) return artistLower.includes(q);
      if (searchChip === 'albums' && q) return albumLower.includes(q);
      return true;
    });

    const base = !q && platform !== 'all' ? localFiltered.filter((t) => t.platform === platform) : localFiltered;
    const seen = new Set(base.map((t) => t.youtubeId || t.id));
    const merged = [...base];
    remoteSearchTracks.forEach((t) => {
      if (!t || isTrackHidden(t, hiddenTrackIds) || isUnavailableTrack(t, unavailableVideoIds)) return;
      const k = t.youtubeId || t.id;
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(t);
      }
    });
    return merged;
  }, [allTracks, searchQuery, searchChip, platform, remoteSearchTracks, hiddenTrackIds, unavailableVideoIds]);

  const toggleLike = useCallback(
    (track: Track) => {
      setLikedTrackIds((prev) => {
        const next = new Set(prev);
        const liked = !next.has(track.id);
        if (liked) next.add(track.id);
        else next.delete(track.id);
        localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
        showToast(
          liked
            ? resolveLanguage(lang) === 'es'
              ? 'Añadido a favoritos'
              : 'Added to favorites'
            : resolveLanguage(lang) === 'es'
            ? 'Quitado de favoritos'
            : 'Removed from favorites'
        );
        return next;
      });
    },
    [lang, showToast]
  );

  const createPlaylist = useCallback(
    (name: string, desc: string, initialTracks: Track[] = []) => {
      const pl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        desc,
        tracks: initialTracks,
        created: Date.now(),
      };
      setPlaylists((prev) => {
        const next = insertPos === 'start' ? [pl, ...prev] : [...prev, pl];
        void savePlaylistsToDb(next);
        return next;
      });
      showToast(name);
      return pl;
    },
    [insertPos, showToast]
  );

  const persistImportedCatalog = useCallback((tracks: Track[]) => {
    const persistable = tracks
      .filter((t) => !String(t.src || '').startsWith('blob:') || isPersistentLocalUri(t.storageUri))
      .map((t) =>
        isPersistentLocalUri(t.storageUri)
          ? {
              ...t,
              src: t.storageUri!,
              cover: t.cover && t.cover.length > 160000 ? undefined : t.cover,
            }
          : t
      );
    try {
      localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable));
    } catch {
      // Keep recent subset in localStorage if quota exceeded; local_audio & playlists remain in IndexedDB
      try {
        localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable.slice(0, 150)));
      } catch {
        // Ignore
      }
    }
  }, []);

  // Removes tracks from the app library only; files on the device are never touched
  const removeLocalTracks = useCallback(
    (tracks: Track[]) => {
      const ids = new Set(tracks.map((t) => t.id));
      tracks.forEach((t) => {
        if (t.id.startsWith('local_db_')) void removeLocalAudioTrack(t.id);
      });
      setImportedTracks((prev) => {
        const next = prev.filter((t) => !ids.has(t.id));
        persistImportedCatalog(next);
        return next;
      });
      setRecentHistory((prev) => prev.filter((t) => !ids.has(t.id)));
      showToast(
        resolveLanguage(lang) === 'es'
          ? `${tracks.length} pistas eliminadas de la biblioteca`
          : `${tracks.length} tracks removed from library`
      );
    },
    [lang, persistImportedCatalog, showToast]
  );

  const hideLibraryAlbums = useCallback(
    (albumNames: string[]) => {
      const keys = albumNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean);
      if (!keys.length) return;
      setHiddenAlbumKeys((prev) => {
        const next = new Set(prev);
        keys.forEach((k) => next.add(k));
        try {
          localStorage.setItem('melodic_hidden_albums', JSON.stringify([...next]));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      showToast(
        resolveLanguage(lang) === 'es'
          ? keys.length === 1
            ? 'Álbum ocultado'
            : `${keys.length} álbumes ocultados`
          : keys.length === 1
          ? 'Album hidden'
          : `${keys.length} albums hidden`
      );
    },
    [lang, showToast]
  );

  const unhideLibraryAlbum = useCallback((albumKey: string) => {
    const key = String(albumKey || '').trim().toLowerCase();
    setHiddenAlbumKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      try {
        localStorage.setItem('melodic_hidden_albums', JSON.stringify([...next]));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const restoreAllHiddenAlbums = useCallback(() => {
    setHiddenAlbumKeys(new Set());
    try {
      localStorage.removeItem('melodic_hidden_albums');
    } catch {
      // Ignore storage error
    }
    showToast(
      resolveLanguage(lang) === 'es' ? 'Álbumes ocultos restaurados' : 'Hidden albums restored'
    );
  }, [lang, showToast]);

  const deleteLibraryAlbums = useCallback(
    (albumNames: string[], tracks: Track[]) => {
      const albumKeySet = new Set(
        albumNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
      );
      const ids = new Set(tracks.map((t) => t.id));
      tracks.forEach((t) => {
        if (t.id.startsWith('local_db_')) void removeLocalAudioTrack(t.id);
      });
      setImportedTracks((prev) => {
        const next = prev.filter((t) => !ids.has(t.id));
        persistImportedCatalog(next);
        return next;
      });
      setRecentHistory((prev) => {
        const next = prev.filter((t) => !ids.has(t.id));
        try {
          localStorage.setItem('melodic_recent', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      setHiddenTrackIds((prev) => {
        const next = new Set(prev);
        for (const t of tracks) {
          next.add(t.id);
          const yt = t.youtubeId || extractYouTubeId(t.src || '');
          if (yt) next.add(yt);
        }
        try {
          localStorage.setItem('melodic_hidden_ids', JSON.stringify([...next]));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      if (albumKeySet.size > 0) {
        setHiddenAlbumKeys((prev) => {
          const next = new Set([...prev].filter((k) => !albumKeySet.has(k)));
          try {
            localStorage.setItem('melodic_hidden_albums', JSON.stringify([...next]));
          } catch {
            // Ignore storage error
          }
          return next;
        });
      }
      showToast(
        resolveLanguage(lang) === 'es'
          ? `${albumNames.length === 1 ? 'Álbum eliminado' : `${albumNames.length} álbumes eliminados`} (${tracks.length} pistas)`
          : `${albumNames.length === 1 ? 'Album removed' : `${albumNames.length} albums removed`} (${tracks.length} tracks)`
      );
    },
    [lang, persistImportedCatalog, showToast]
  );

  const handleImportLink = async (rawUrl: string, titleOpt?: string, artistOpt?: string) => {
    const url = rawUrl.trim();
    setImportLinkError(null);
    if (!url) {
      const msg = resolveLanguage(lang) === 'es' ? 'Pega un enlace' : 'Paste a link';
      setImportLinkError(msg);
      showToast(msg);
      return;
    }


    // 1. Spotify links are disabled — guide user to YouTube Music or SoundCloud
    const isSpotifyLink = /open\.spotify\.com\/|^spotify:/i.test(url);
    if (isSpotifyLink) {
      const msg =
        resolveLanguage(lang) === 'es'
          ? 'Spotify ha sido inhabilitado. Usa enlaces de YouTube Music o SoundCloud.'
          : 'Spotify has been disabled. Use YouTube Music or SoundCloud links.';
      setImportLinkError(msg);
      showToast(msg);
      return;
    }

    // 2. YouTube Music playlist (handles both /playlist?list=... and watch?v=...&list=...)
    const listMatch = url.match(/[?&]list=([\w-]+)/i);
    const ytId = extractYouTubeId(url);

    if (listMatch) {
      const listId = listMatch[1];
      try {
        const params = new URLSearchParams({ listId });
        if (ytId) params.set('videoId', ytId);
        const res = await fetch(`/api/playlist?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { title?: string; tracks?: Track[] };
          const tracks = data.tracks || [];
          if (tracks.length) {
            createPlaylist(data.title || `YT ${listId}`, `${tracks.length} tracks`, tracks);
            startPlaybackQueue(tracks, 0);
            setActiveSheet(null);
            showToast(`Playlist: ${tracks.length}`);
            return;
          }
        }
        if (!ytId) {
          const msg =
            resolveLanguage(lang) === 'es'
              ? 'No se pudieron obtener pistas de esta lista (puede ser privada o no listada sin permiso).'
              : 'Could not load tracks from this playlist (it may be private).';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
      } catch {
        if (!ytId) {
          const msg = resolveLanguage(lang) === 'es' ? 'Error de red al importar la playlist' : 'Network error importing playlist';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
      }
    }

    // 3. Single YouTube Music track
    if (ytId) {
      let title = titleOpt?.trim() || `YouTube Music ${ytId}`;
      let artist = artistOpt?.trim() || 'YouTube Music';
      const oe = await safeApiFetchJson<{ title?: string; author_name?: string }>(
        `/api/oembed?videoId=${encodeURIComponent(ytId)}`,
        { timeoutMs: 2200 }
      );
      if (oe) {
        if (!titleOpt && oe.title) title = oe.title;
        if (!artistOpt && oe.author_name) artist = oe.author_name;
      } else {
        const directOe = await fetchYtOEmbedClient(ytId);
        if (!titleOpt && directOe.title) title = directOe.title;
        if (!artistOpt && directOe.artist) artist = directOe.artist;
      }
      const track: Track = {
        id: `link_yt_${ytId}_${Date.now()}`,
        title,
        artist,
        album: 'YouTube Music',
        platform: 'youtube',
        youtubeId: ytId,
        src: ytId,
        cover: `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`,
        duration: 0,
      };
      setImportedTracks((prev) => {
        const next = [track, ...prev];
        persistImportedCatalog(next);
        return next;
      });
      createPlaylist(resolveLanguage(lang) === 'es' ? 'Enlaces' : 'Links', '', [track]);
      startPlaybackQueue([track], 0);
      setActiveSheet(null);
      showToast(`OK · ${track.title}`);
      return;
    }

    // 4. M3U / M3U8 / PLS link
    if (/\.(m3u8?|pls)(\?|$)/i.test(url) || /\/(listen\.pls|playlist\.m3u)/i.test(url)) {
      try {
        const apiJson = await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          timeoutMs: 3200,
        });
        const text = apiJson?.text ?? (await fetchTextClient(url));
        if (!text) {
          const msg = resolveLanguage(lang) === 'es' ? 'No se pudo cargar la lista del stream' : 'Could not load stream playlist';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        const isPls = /\.pls(\?|$)/i.test(url) || /^\s*\[playlist\]/im.test(text);
        let tracks: Track[] = [];
        if (isPls) {
          const lines = text.split(/\r?\n/);
          const files = new Map<string, string>();
          const titles = new Map<string, string>();
          for (const rawLine of lines) {
            const line = rawLine.trim();
            const fMatch = line.match(/^File(\d+)\s*=\s*(https?:\/\/\S+)/i);
            if (fMatch) files.set(fMatch[1], fMatch[2].trim());
            const tMatch = line.match(/^Title(\d+)\s*=\s*(.+)$/i);
            if (tMatch) titles.set(tMatch[1], tMatch[2].trim());
          }
          let idx = 0;
          files.forEach((streamUrl, key) => {
            tracks.push({
              id: `pls_${Date.now()}_${idx++}`,
              title: titles.get(key) || titleOpt?.trim() || derivePlaylistNameFromFile(url, 'Radio Stream'),
              artist: artistOpt?.trim() || 'Stream',
              album: 'Radio',
              platform: 'radio',
              src: streamUrl,
              duration: 0,
            });
          });
        } else {
          tracks = parseM3uContent(text);
        }
        if (tracks.length) {
          const playlistName = extractM3uPlaylistName(text) || derivePlaylistNameFromFile(url, isPls ? 'PLS Stream' : 'M3U Import');
          createPlaylist(playlistName, '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`${playlistName}: ${tracks.length}`);
          return;
        }
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'La lista no contiene streams válidos' : 'No valid streams in playlist');
        return;
      } catch {
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'Error al descargar la lista del stream' : 'Failed to fetch stream playlist');
        return;
      }
    }

    // 5. CSV link
    if (/\.csv(\?|$)/i.test(url)) {
      try {
        const apiJson = await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          timeoutMs: 3200,
        });
        const text = apiJson?.text ?? (await fetchTextClient(url));
        if (!text) {
          setImportLinkError('CSV error');
          showToast('CSV error');
          return;
        }
        if (isArtistOnlyCsv(text)) {
          const count = importArtistsFromCsvText(text);
          if (count > 0) {
            setActiveSheet(null);
            return;
          }
        }
        const tracks = parseCsvContent(text);
        if (tracks.length) {
          const playlistName = derivePlaylistNameFromFile(url, 'CSV Import');
          createPlaylist(playlistName, '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`${playlistName}: ${tracks.length}`);
          return;
        }
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'CSV sin pistas ni artistas válidos' : 'No valid tracks or artists in CSV');
        return;
      } catch {
        setImportLinkError('CSV error');
        return;
      }
    }

    // 6. Direct Audio / Radio stream URL
    const cleanStreamUrl = url.trim();
    const urlPathLower = cleanStreamUrl.split('?')[0].split('#')[0].toLowerCase();
    const inferredMime = urlPathLower.endsWith('.flac')
      ? 'audio/flac'
      : urlPathLower.endsWith('.ogg') || urlPathLower.endsWith('.oga')
      ? 'audio/ogg'
      : urlPathLower.endsWith('.opus')
      ? 'audio/opus'
      : urlPathLower.endsWith('.aac') || urlPathLower.endsWith('.aacp')
      ? 'audio/aac'
      : urlPathLower.endsWith('.m4a') || urlPathLower.endsWith('.mp4')
      ? 'audio/mp4'
      : urlPathLower.endsWith('.wav')
      ? 'audio/wav'
      : urlPathLower.endsWith('.mp3')
      ? 'audio/mpeg'
      : undefined;
    const inferredCodec = urlPathLower.endsWith('.flac')
      ? 'FLAC'
      : urlPathLower.endsWith('.ogg') || urlPathLower.endsWith('.oga')
      ? 'OGG'
      : urlPathLower.endsWith('.opus')
      ? 'OPUS'
      : urlPathLower.endsWith('.aac') || urlPathLower.endsWith('.aacp')
      ? 'AAC'
      : urlPathLower.endsWith('.m4a') || urlPathLower.endsWith('.mp4')
      ? 'M4A'
      : urlPathLower.endsWith('.wav')
      ? 'WAV'
      : urlPathLower.endsWith('.mp3')
      ? 'MP3'
      : 'HTTP Stream';
    const rawTail = cleanStreamUrl.split('/').pop()?.split('?')[0] || 'Stream';
    let fallbackName = rawTail;
    try {
      fallbackName = decodeURIComponent(rawTail);
    } catch {
      fallbackName = rawTail;
    }
    const track: Track = {
      id: `link_${Date.now()}`,
      title: titleOpt?.trim() || fallbackName || 'Stream',
      artist: artistOpt?.trim() || 'Stream',
      album: 'Stream',
      platform: /^https?:\/\//i.test(cleanStreamUrl) ? 'radio' : 'local',
      src: cleanStreamUrl,
      codec: inferredCodec,
      mime: inferredMime,
      duration: 0,
    };
    track.cover = resolveTrackCover(track);
    setImportedTracks((prev) => {
      const next = [track, ...prev];
      persistImportedCatalog(next);
      return next;
    });
    createPlaylist(resolveLanguage(lang) === 'es' ? 'Enlaces' : 'Links', '', [track]);
    startPlaybackQueue([track], 0);
    setActiveSheet(null);
    showToast(`OK · ${track.title}`);
  };

  const prewarmArtistsCache = useCallback(
    async (artistNames: string[]) => {
      const pending = artistNames
        .map((n) => n.trim())
        .filter((n) => n && !prewarmedArtistsRef.current.has(n.toLowerCase()))
        .slice(0, 18);
      if (!pending.length) return;
      pending.forEach((n) => prewarmedArtistsRef.current.add(n.toLowerCase()));


      const BATCH_SIZE = 3;
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        const batch = pending.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          batch.map(async (artistName) => {
            try {
              const data = await safeApiFetchJson<{ tracks?: Track[] }>(
                `/api/search?q=${encodeURIComponent(artistName)}`,
                { timeoutMs: 2800 }
              );
              const rawFound = data?.tracks?.length
                ? data.tracks
                : await searchMusicDirectClient(artistName, 6);
              const found = rawFound.slice(0, 6).map((t) => ({
                ...t,
                artist: t.artist && !/^YouTube( Music)?$/.test(t.artist) ? t.artist : artistName,
              }));
              if (!found.length) return;
              setImportedTracks((prev) => {
                const seen = new Set(prev.map((x) => x.id));
                const fresh = found.filter((x) => !seen.has(x.id));
                if (!fresh.length) return prev;
                const next = [...fresh, ...prev].slice(0, 600);
                persistImportedCatalog(next);
                return next;
              });
              const cover = found[0]?.cover;
              if (cover) {
                setImportedArtists((prev) => {
                  let changed = false;
                  const next = prev.map((a) => {
                    if (a.name.toLowerCase() === artistName.toLowerCase() && !a.cover) {
                      changed = true;
                      return { ...a, cover };
                    }
                    return a;
                  });
                  if (changed) {
                    try {
                      localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                    } catch {
                      // Ignore storage limit errors
                    }
                  }
                  return changed ? next : prev;
                });
              }
            } catch {
              // Ignore single artist prewarm failure
            }
          })
        );
      }
    },
    [persistImportedCatalog]
  );

  // Pre-warm uncached CSV-imported artists in the background so tapping or shuffling starts instantaneously
  useEffect(() => {
    if (!importedArtists.length) return;
    const cachedArtists = new Set(
      allTracks.map((t) => (t.artist || '').trim().toLowerCase()).filter(Boolean)
    );
    const uncached = importedArtists
      .filter((a) => !cachedArtists.has(a.name.trim().toLowerCase()))
      .map((a) => a.name);
    if (uncached.length) {
      void prewarmArtistsCache(uncached);
    }
  }, [importedArtists, allTracks, prewarmArtistsCache]);

  const importArtists = useCallback(
    (parsed: Array<{ name: string; genre?: string; cover?: string }>): number => {
      if (!parsed.length) return 0;

      const now = Date.now();
      setImportedArtists((prev) => {
        const existingKeys = new Set(prev.map((a) => a.name.trim().toLowerCase()));
        const addedItems: ImportedArtist[] = parsed
          .filter((a) => !existingKeys.has(a.name.trim().toLowerCase()))
          .map((a, idx) => ({
            id: `art_csv_${now}_${idx}`,
            name: a.name.trim(),
            genre: a.genre,
            cover: a.cover,
            addedAt: now,
          }));
        if (!addedItems.length) return prev;
        const next = [...addedItems, ...prev];
        try {
          localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
        } catch {
          // Ignore storage limit errors
        }
        return next;
      });

      setActiveTab('library');
      setLibSubtab('artists');
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Artistas importados: ${parsed.length}`
          : `Imported artists: ${parsed.length}`
      );

      // Background pre-warm both covers and initial tracks for instant playback & shuffle
      void prewarmArtistsCache(parsed.map((a) => a.name));
      return parsed.length;
    },
    [lang, prewarmArtistsCache, showToast]
  );

  const importArtistsFromCsvText = useCallback(
    (content: string): number => importArtists(parseArtistsCsvContent(content)),
    [importArtists]
  );

  const handleImportArtistsFile = (file: File) => {
    const reader = new FileReader();
    reader.onerror = () => {
      showToast(
        resolveLanguage(lang) === 'es'
          ? 'No se pudo leer el archivo de artistas'
          : 'Could not read artists file'
      );
    };
    reader.onload = (e) => {
      try {
        const rawResult = e.target?.result;
        const content =
          rawResult instanceof ArrayBuffer ? decodePlaylistBuffer(rawResult) : String(rawResult || '');
        const clean = stripJsonBom(content);
        const trimmed = clean.trimStart();
        const name = file.name.toLowerCase();
        let parsed: Array<{ name: string; genre?: string; cover?: string }> = [];
        if (name.endsWith('.m3u') || name.endsWith('.m3u8') || trimmed.startsWith('#EXTM3U')) {
          const seen = new Set<string>();
          parsed = parseM3uContent(clean)
            .filter((track) => track.artist && !['import', 'm3u', 'unknown'].includes(track.artist.toLowerCase()))
            .filter((track) => {
              const key = track.artist.trim().toLowerCase();
              if (!key || seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .map((track) => ({ name: track.artist, cover: track.cover }));
        } else if (name.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
          const json: unknown = JSON.parse(clean);
          const isRecord = (value: unknown): value is Record<string, unknown> =>
            typeof value === 'object' && value !== null && !Array.isArray(value);
          const artistList = Array.isArray(json)
            ? json
            : isRecord(json) && Array.isArray(json.artists)
            ? json.artists
            : isRecord(json) && Array.isArray(json.importedArtists)
            ? json.importedArtists
            : [];
          parsed = artistList.flatMap((artist) => {
            if (typeof artist === 'string' && artist.trim()) return [{ name: artist.trim() }];
            if (!isRecord(artist)) return [];
            const rawName = artist.name ?? artist.artist ?? artist.artistName;
            if (typeof rawName !== 'string' || !rawName.trim()) return [];
            const genre = typeof artist.genre === 'string' ? artist.genre : undefined;
            const coverCandidate = artist.cover ?? artist.image ?? artist.photo;
            const cover =
              typeof coverCandidate === 'string' && /^https?:\/\//i.test(coverCandidate)
                ? coverCandidate
                : undefined;
            return [{ name: rawName.trim(), genre, cover }];
          });
          if (!parsed.length && isRecord(json)) {
            const seen = new Set<string>();
            const trackSources: unknown[] = [];
            for (const key of ['tracks', 'songs', 'items', 'data']) {
              if (Array.isArray(json[key])) trackSources.push(...(json[key] as unknown[]));
            }
            if (Array.isArray(json.playlists)) {
              for (const pl of json.playlists) {
                if (isRecord(pl) && Array.isArray(pl.tracks)) {
                  trackSources.push(...(pl.tracks as unknown[]));
                }
              }
            }
            for (const rawTrack of trackSources) {
              const normalized = normalizeImportedTrackItem(rawTrack, parsed.length, 'art');
              if (!normalized) continue;
              const artistName = normalized.artist.trim();
              const k = artistName.toLowerCase();
              if (!k || ['unknown', 'artist', 'artista', 'import', 'm3u'].includes(k) || seen.has(k)) continue;
              seen.add(k);
              parsed.push({ name: artistName, cover: normalized.cover });
            }
          }
        } else if (name.endsWith('.txt')) {
          parsed = parseArtistsTxtContent(clean);
        } else {
          parsed = parseArtistsCsvContent(clean);
        }
        const count = importArtists(parsed);
        if (!count) {
          showToast(resolveLanguage(lang) === 'es' ? 'El archivo no contiene artistas válidos' : 'File has no valid artists');
        }
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'Error al importar artistas' : 'Error importing artists');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCacheArtistTracks = useCallback(
    (artistName: string, tracks: Track[]) => {
      if (!tracks.length) return;
      setImportedTracks((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const fresh = tracks.filter((x) => !seen.has(x.id));
        if (!fresh.length) return prev;
        const next = [...fresh, ...prev].slice(0, 600);
        persistImportedCatalog(next);
        return next;
      });
      if (tracks[0]?.cover) {
        setImportedArtists((prev) => {
          const next = prev.map((a) =>
            a.name.toLowerCase() === artistName.toLowerCase() && !a.cover
              ? { ...a, cover: tracks[0].cover }
              : a
          );
          try {
            localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      }
    },
    [persistImportedCatalog]
  );

  const openCollectionDetail = useCallback((target: CollectionDetailTarget) => {
    setDetailStack([target]);
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const handleOpenRemoteCollection = useCallback(
    async (item: RemoteCollection) => {
      const es = resolveLanguage(lang) === 'es';
      if (item.kind === 'channel' || (item.kind === 'artist' && isYouTubeChannelId(item.id) && !item.id.startsWith('local_'))) {
        setOpenYtChannel({
          id: item.id,
          title: item.title || 'YouTube',
          subtitle: item.subtitle,
          cover: item.cover || '',
        });
        return;
      }
      if (item.id.startsWith('local_playlist:')) {
        const plId = item.id.slice('local_playlist:'.length);
        openCollectionDetail({ kind: 'playlist', playlistId: plId });
        return;
      }
      const normalizedTitle = String(item.title || '').trim().toLowerCase();
      const localMatches =
        item.kind === 'artist' && normalizedTitle
          ? allTracks.filter((t) => String(t.artist || '').trim().toLowerCase() === normalizedTitle)
          : [];
      if (item.id.startsWith('local_artist:') || localMatches.length > 0) {
        openCollectionDetail({
          kind: 'artist',
          title: item.title || (es ? 'Artista' : 'Artist'),
          subtitle: item.subtitle,
          cover: item.cover || localMatches[0]?.cover,
          tracks: localMatches,
        });
        return;
      }
      let tracks: Track[] = [];
      if (item.kind === 'playlist') {
        const data = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/playlist?listId=${encodeURIComponent(item.id)}`,
          { timeoutMs: 15000 }
        );
        tracks = data?.tracks || [];
      } else {
        const data = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/search?q=${encodeURIComponent(item.title)}`,
          { timeoutMs: 8000 }
        );
        tracks = data?.tracks || [];
      }
      tracks = tracks.filter((t) => !isTrackHidden(t, hiddenTrackIds) && !isUnavailableTrack(t, unavailableVideoIdsRef.current));
      if (!tracks.length) {
        showToast(es ? 'No se pudo cargar esta lista' : 'Could not load this collection');
        return;
      }
      openCollectionDetail({
        kind: 'artist',
        title: item.title || (item.id === 'LM' ? 'Me gusta' : item.kind === 'artist' ? 'Artista' : 'Playlist'),
        subtitle: item.subtitle,
        cover: item.cover || tracks[0]?.cover,
        tracks,
      });
    },
    [lang, allTracks, hiddenTrackIds, showToast, openCollectionDetail]
  );

  // Incoming URL / Default App Link Handler (YouTube / YouTube Music / melodic://)
  const lastHandledDeepLinkRef = useRef<{ url: string; at: number }>({ url: '', at: 0 });
  const handleIncomingDeepLinkUrl = useCallback(
    async (rawInput: string) => {
      let raw = String(rawInput || '').trim();
      if (!raw) return;

      const now = Date.now();
      if (lastHandledDeepLinkRef.current.url === raw && now - lastHandledDeepLinkRef.current.at < 2500) {
        return;
      }
      lastHandledDeepLinkRef.current = { url: raw, at: now };

      const es = resolveLanguage(lang) === 'es';

      // Unwrap melodic://open?url=... or query wrappers
      if (raw.startsWith('melodic://')) {
        try {
          const parsed = new URL(raw);
          const embedded = parsed.searchParams.get('url') || parsed.searchParams.get('u');
          if (embedded) {
            raw = embedded.trim();
          } else {
            const vidParam = parsed.searchParams.get('v');
            const listParam = parsed.searchParams.get('list');
            if (vidParam) raw = `https://music.youtube.com/watch?v=${encodeURIComponent(vidParam)}`;
            else if (listParam) raw = `https://music.youtube.com/playlist?list=${encodeURIComponent(listParam)}`;
          }
        } catch {
          // Ignore malformed melodic URI
        }
      }

      // Check channel link first (/@handle, /channel/UC..., /c/..., /user/...)
      const channelRef = parseYouTubeChannelQuery(raw);
      if (channelRef) {
        handleOpenYouTubeChannel(channelRef);
        showToast(es ? 'Abriendo canal en Melodic…' : 'Opening channel in Melodic…');
        return;
      }

      let parsedUrl: URL | null = null;
      try {
        parsedUrl = new URL(raw);
      } catch {
        parsedUrl = null;
      }

      const ytId =
        extractYouTubeId(raw) ||
        (parsedUrl?.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})\b/)?.[1] ?? null);
      const listId = parsedUrl?.searchParams.get('list')?.trim() || '';

      if (ytId) {
        showToast(es ? 'Abriendo canción de YouTube Music…' : 'Opening YouTube Music track…');
        let resolved: Track | null = null;
        const searchRes = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/search?q=${encodeURIComponent(ytId)}&platform=youtube`,
          { timeoutMs: 8000 }
        );
        const candidates = searchRes?.tracks || [];
        resolved = candidates.find((t) => (t.youtubeId || extractYouTubeId(t.src || '')) === ytId) || candidates[0] || null;
        if (!resolved) {
          const oembed = await fetchYtOEmbedClient(ytId);
          resolved = {
            id: `yt_${ytId}`,
            youtubeId: ytId,
            src: ytId,
            title: oembed?.title || 'YouTube Music',
            artist: oembed?.artist || 'YouTube Music',
            album: 'YouTube Music',
            cover: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            platform: 'youtube',
            duration: 0,
          };
        }
        startPlaybackQueue([resolved], 0);
        return;
      }

      if (listId) {
        showToast(es ? 'Cargando playlist de YouTube Music…' : 'Loading YouTube Music playlist…');
        const plData = await safeApiFetchJson<{ title?: string; tracks?: Track[] }>(
          `/api/playlist?listId=${encodeURIComponent(listId)}`,
          { timeoutMs: 15000 }
        );
        const tracks = (plData?.tracks || []).filter(
          (t) => !isTrackHidden(t, hiddenTrackIds) && !isUnavailableTrack(t, unavailableVideoIdsRef.current)
        );
        if (tracks.length) {
          openCollectionDetail({
            kind: 'artist',
            title: plData?.title || 'YouTube Music',
            cover: tracks[0]?.cover,
            tracks,
          });
          startPlaybackQueue(tracks, 0);
        } else {
          showToast(es ? 'No se pudo cargar esa playlist' : 'Could not load that playlist');
        }
      }
    },
    [lang, hiddenTrackIds, handleOpenYouTubeChannel, startPlaybackQueue, openCollectionDetail, showToast]
  );

  const handleIncomingDeepLinkUrlRef = useRef(handleIncomingDeepLinkUrl);
  handleIncomingDeepLinkUrlRef.current = handleIncomingDeepLinkUrl;

  useEffect(() => {
    let active = true;
    if (isAndroidApkRuntime()) {
      void consumeAndroidLaunchUrl().then((initialUrl) => {
        if (active && initialUrl) {
          void handleIncomingDeepLinkUrlRef.current(initialUrl);
        }
      });
    }
    const offIncoming = onAndroidIncomingUrl((incomingUrl) => {
      if (active && incomingUrl) {
        void handleIncomingDeepLinkUrlRef.current(incomingUrl);
      }
    });
    // Also support web ?url=... / ?v=... / ?list=... query params (ignoring OAuth params)
    try {
      const qs = new URLSearchParams(window.location.search);
      if (!qs.has('code') && !qs.has('state') && !qs.has('access_token')) {
        const qUrl = qs.get('url');
        const qV = qs.get('v');
        const qList = qs.get('list');
        if (qUrl) {
          void handleIncomingDeepLinkUrlRef.current(qUrl);
        } else if (qV) {
          void handleIncomingDeepLinkUrlRef.current(`https://music.youtube.com/watch?v=${encodeURIComponent(qV)}`);
        } else if (qList) {
          void handleIncomingDeepLinkUrlRef.current(`https://music.youtube.com/playlist?list=${encodeURIComponent(qList)}`);
        }
      }
    } catch {
      // Ignore invalid URL search
    }
    return () => {
      active = false;
      offIncoming();
    };
  }, []);

  const pushCollectionDetail = useCallback((target: CollectionDetailTarget) => {
    setDetailStack((prev) => [...prev, target]);
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const popCollectionDetail = useCallback(() => {
    setDetailStack((prev) => prev.slice(0, -1));
  }, []);

  const switchMainTab = useCallback((tab: NavTab) => {
    setDetailStack([]);
    setActiveTab(tab);
    if (tab === 'library') {
      setLibSubtab('all');
    }
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const openArtistProfile = useCallback(
    (artistName: string) => {
      const clean = artistName.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const matched = allTracks.filter((t) => {
        const norm = (t.artist || '').trim().toLowerCase();
        return norm === key || norm.split(/[,&/]/).some((part) => part.trim() === key);
      });
      const imp = importedArtists.find((a) => a.name.trim().toLowerCase() === key);
      setFullPlayerOpen(false);
      openCollectionDetail({
        kind: 'artist',
        title: clean,
        cover: imp?.cover || matched[0]?.cover,
        genre: imp?.genre,
        tracks: matched,
      });
    },
    [allTracks, importedArtists, openCollectionDetail]
  );

  const openAlbumProfile = useCallback(
    (albumTitle: string, fallbackTrack?: Track) => {
      const clean = albumTitle.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const matched = allTracks.filter(
        (t) => (t.album || t.platform || '').trim().toLowerCase() === key
      );
      setFullPlayerOpen(false);
      openCollectionDetail({
        kind: 'album',
        title: clean,
        artist: fallbackTrack?.artist || matched[0]?.artist,
        cover: fallbackTrack?.cover || matched[0]?.cover,
        year: fallbackTrack?.year || matched[0]?.year,
        genre: fallbackTrack?.genre || matched[0]?.genre,
        tracks: matched.length ? matched : fallbackTrack ? [fallbackTrack] : [],
      });
    },
    [allTracks, openCollectionDetail]
  );

  const handleShuffleAllArtists = useCallback(async () => {
    const sessionId = ++shuffleSessionRef.current;

    const artistMap = new Map<string, { name: string; tracks: Track[] }>();
    importedArtists.forEach((imp) => {
      const name = imp.name.trim();
      const key = name.toLowerCase();
      if (key && !artistMap.has(key)) {
        artistMap.set(key, { name, tracks: [] });
      }
    });
    allTracks.forEach((t) => {
      const name = (t.artist || '').trim() || 'Unknown';
      const key = name.toLowerCase();
      if (!artistMap.has(key)) {
        artistMap.set(key, { name, tracks: [] });
      }
      artistMap.get(key)!.tracks.push(t);
    });

    const entries = [...artistMap.values()];
    if (!entries.length) {
      showToast(resolveLanguage(lang) === 'es' ? 'No hay artistas en tu biblioteca' : 'No artists in your library');
      return;
    }

    // Shuffle artist order via Fisher-Yates
    const shuffledEntries = entries.slice();
    for (let i = shuffledEntries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledEntries[i], shuffledEntries[j]] = [shuffledEntries[j], shuffledEntries[i]];
    }

    // Round-robin interleave shuffled tracks per artist so consecutive tracks vary artists
    const buckets = shuffledEntries
      .filter((e) => e.tracks.length > 0)
      .map((e) => generateShuffled(e.tracks));

    const interleaved: Track[] = [];
    const seenTrackKeys = new Set<string>();
    const maxLen = buckets.reduce((acc, b) => Math.max(acc, b.length), 0);
    for (let round = 0; round < maxLen; round++) {
      for (const bucket of buckets) {
        const candidate = bucket[round];
        if (!candidate) continue;
        const dedupKey = candidate.youtubeId || candidate.id;
        if (seenTrackKeys.has(dedupKey)) continue;
        seenTrackKeys.add(dedupKey);
        interleaved.push(candidate);
      }
    }

    const uncachedArtists = shuffledEntries.filter((e) => e.tracks.length === 0).map((e) => e.name);
    const label = resolveLanguage(lang) === 'es' ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists';

    setIsShuffle(true);
    setActiveStationLabel(label);

    let started = false;
    if (interleaved.length > 0) {
      setQueue(interleaved);
      setShuffledQueue(interleaved);
      playTrackFromList(interleaved, 0, true);
      started = true;
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Aleatorio · ${shuffledEntries.length} artistas`
          : `Shuffling · ${shuffledEntries.length} artists`
      );
    } else {
      if (activeTab !== 'home') setFullPlayerOpen(true);
      setStationLoading(true);
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Cargando aleatorio · ${shuffledEntries.length} artistas...`
          : `Loading shuffle · ${shuffledEntries.length} artists...`
      );
    }

    if (!uncachedArtists.length) return;


    const targets = uncachedArtists.slice(0, 18);
    const BATCH_SIZE = 3;

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        if (shuffleSessionRef.current !== sessionId) return;
        const batch = targets.slice(i, i + BATCH_SIZE);
        const batchBuckets: Track[][] = [];

        await Promise.allSettled(
          batch.map(async (artistName) => {
            prewarmedArtistsRef.current.add(artistName.toLowerCase());
            try {
              const data = await safeApiFetchJson<{ tracks?: Track[] }>(
                `/api/search?q=${encodeURIComponent(artistName)}`,
                { timeoutMs: 2800 }
              );
              const rawTracks = data?.tracks?.length
                ? data.tracks
                : await searchMusicDirectClient(artistName, 4);
              const tracks = rawTracks.slice(0, 4).map((t) => ({
                ...t,
                artist: t.artist && !/^YouTube( Music)?$/.test(t.artist) ? t.artist : artistName,
              }));
              if (!tracks.length) return;

              batchBuckets.push(generateShuffled(tracks));

              setImportedTracks((prev) => {
                const seen = new Set(prev.map((x) => x.id));
                const fresh = tracks.filter((x) => !seen.has(x.id));
                if (!fresh.length) return prev;
                const next = [...fresh, ...prev].slice(0, 600);
                persistImportedCatalog(next);
                return next;
              });

              const cover = tracks[0]?.cover;
              if (cover) {
                setImportedArtists((prev) => {
                  let changed = false;
                  const next = prev.map((a) => {
                    if (a.name.toLowerCase() === artistName.toLowerCase() && !a.cover) {
                      changed = true;
                      return { ...a, cover };
                    }
                    return a;
                  });
                  if (changed) {
                    try {
                      localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                    } catch {
                      // Ignore
                    }
                  }
                  return changed ? next : prev;
                });
              }
            } catch {
              // Ignore single artist failure
            }
          })
        );

        if (shuffleSessionRef.current !== sessionId || !batchBuckets.length) continue;

        const batchInterleaved: Track[] = [];
        const batchMax = batchBuckets.reduce((acc, b) => Math.max(acc, b.length), 0);
        for (let r = 0; r < batchMax; r++) {
          for (const b of batchBuckets) {
            const c = b[r];
            if (!c) continue;
            const k = c.youtubeId || c.id;
            if (seenTrackKeys.has(k)) continue;
            seenTrackKeys.add(k);
            batchInterleaved.push(c);
          }
        }

        if (!batchInterleaved.length) continue;

        if (!started) {
          started = true;
          setStationLoading(false);
          setQueue(batchInterleaved);
          setShuffledQueue(batchInterleaved);
          playTrackFromList(batchInterleaved, 0, true);
        } else {
          const spliceUpcoming = (prev: Track[]) => {
            const existing = new Set(prev.map((x) => x.youtubeId || x.id));
            const extra = batchInterleaved.filter((x) => !existing.has(x.youtubeId || x.id));
            if (!extra.length) return prev;
            const insertAt = Math.min(prev.length, 2);
            return [...prev.slice(0, insertAt), ...extra, ...prev.slice(insertAt)];
          };
          setQueue(spliceUpcoming);
          setShuffledQueue(spliceUpcoming);
        }
      }
    } finally {
      if (shuffleSessionRef.current === sessionId) {
        setStationLoading(false);
      }
    }
  }, [
    allTracks,
    generateShuffled,
    importedArtists,
    lang,
    persistImportedCatalog,
    playTrackFromList,
    showToast,
  ]);

  const applyBackupPayload = useCallback(
    (rawParsed: unknown, fallbackPlaylistName = 'Imported Playlist'): boolean => {
      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        return false;
      }
      const parsed = rawParsed as Record<string, unknown>;
      const hasKnownKey =
        parsed.app === 'Melodic' ||
        Array.isArray(parsed.likedTrackIds) ||
        Array.isArray(parsed.playlists) ||
        Array.isArray(parsed.importedArtists) ||
        Array.isArray(parsed.registeredFolders) ||
        (Boolean(parsed.settings) && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings));
      if (!hasKnownKey) return false;

      let restoredSomething = false;

      if (Array.isArray(parsed.likedTrackIds)) {
        const cleanIds = parsed.likedTrackIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
        const next = new Set<string>(cleanIds);
        setLikedTrackIds(next);
        try {
          localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
        } catch {
          // Ignore quota error
        }
        restoredSomething = true;
      }
      if (Array.isArray(parsed.playlists)) {
        const cleanPlaylists: Playlist[] = parsed.playlists
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
          .map((p, i) => {
            const rawTracks = Array.isArray(p.tracks) ? p.tracks : [];
            const tracks = rawTracks
              .map((t, ti) => normalizeImportedTrackItem(t, ti, `bk_${i}`))
              .filter((t): t is Track => t !== null);
            return {
              id: typeof p.id === 'string' && p.id.trim() ? p.id : `imp_pl_${Date.now()}_${i}`,
              name: typeof p.name === 'string' && p.name.trim() ? p.name : fallbackPlaylistName,
              desc: typeof p.desc === 'string' ? p.desc : '',
              tracks,
              created: typeof p.created === 'number' && Number.isFinite(p.created) ? p.created : Date.now(),
            };
          });
        setPlaylists(cleanPlaylists);
        void savePlaylistsToDb(cleanPlaylists);
        restoredSomething = true;
      }
      if (Array.isArray(parsed.importedArtists)) {
        const cleanArtists: ImportedArtist[] = parsed.importedArtists
          .map((a, i): ImportedArtist | null => {
            if (typeof a === 'string' && a.trim()) {
              return { id: `art_bk_${Date.now()}_${i}`, name: a.trim(), addedAt: Date.now() };
            }
            if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
            const rec = a as Record<string, unknown>;
            const rawName = rec.name ?? rec.artist;
            if (typeof rawName !== 'string' || !rawName.trim()) return null;
            return {
              id: typeof rec.id === 'string' && rec.id.trim() ? rec.id : `art_bk_${Date.now()}_${i}`,
              name: rawName.trim(),
              genre: typeof rec.genre === 'string' ? rec.genre : undefined,
              cover: typeof rec.cover === 'string' ? rec.cover : undefined,
              addedAt: typeof rec.addedAt === 'number' && Number.isFinite(rec.addedAt) ? rec.addedAt : Date.now(),
            };
          })
          .filter((a): a is ImportedArtist => a !== null);
        setImportedArtists(cleanArtists);
        try {
          localStorage.setItem('melodic_imported_artists', JSON.stringify(cleanArtists));
        } catch {
          // Ignore quota error
        }
        restoredSomething = true;
      }
      if (Array.isArray(parsed.registeredFolders)) {
        const cleanFolders: RegisteredFolder[] = parsed.registeredFolders
          .filter((f): f is Record<string, unknown> =>
            Boolean(f && typeof f === 'object' && !Array.isArray(f) && typeof (f as Record<string, unknown>).name === 'string')
          )
          .map((f, i): RegisteredFolder => ({
            id: typeof f.id === 'string' && f.id.trim() ? f.id : `fld_bk_${Date.now()}_${i}`,
            name: String(f.name).trim(),
            source: typeof f.source === 'string' && f.source.trim() ? f.source : 'local',
            addedAt: typeof f.addedAt === 'number' && Number.isFinite(f.addedAt) ? f.addedAt : Date.now(),
            lastScannedAt: typeof f.lastScannedAt === 'number' && Number.isFinite(f.lastScannedAt) ? f.lastScannedAt : undefined,
            trackCount: typeof f.trackCount === 'number' && Number.isFinite(f.trackCount) ? f.trackCount : undefined,
            mode: f.mode === 'handle' || f.mode === 'indexeddb' ? f.mode : undefined,
            needsPermission: typeof f.needsPermission === 'boolean' ? f.needsPermission : undefined,
          }));
        setRegisteredFolders(cleanFolders);
        try {
          localStorage.setItem('melodic_registered_folders', JSON.stringify(cleanFolders));
        } catch {
          // Ignore quota error
        }
        restoredSomething = true;
      }

      const s = parsed.settings;
      if (s && typeof s === 'object' && !Array.isArray(s)) {
        const cfg = s as Record<string, unknown>;
        try {
          if (typeof cfg.lang === 'string') {
            setLang(cfg.lang as Language);
            localStorage.setItem('melodic_lang', cfg.lang);
          }
          if (typeof cfg.accentColor === 'string') {
            setAccentColor(cfg.accentColor);
          }
          if (typeof cfg.playerLayout === 'string') {
            setPlayerLayout(cfg.playerLayout as PlayerLayout);
            localStorage.setItem('melodic_player_layout', cfg.playerLayout);
          }
          if (typeof cfg.playerBg === 'string') {
            setPlayerBg(cfg.playerBg as PlayerBackground);
            localStorage.setItem('melodic_player_bg', cfg.playerBg);
          }
          if (typeof cfg.visualizerEnabled === 'boolean') {
            setVisualizerEnabled(cfg.visualizerEnabled);
            localStorage.setItem('melodic_visualizer', cfg.visualizerEnabled ? '1' : '0');
          }
          if (typeof cfg.showPlatformTag === 'boolean') {
            setShowPlatformTag(cfg.showPlatformTag);
            localStorage.setItem('melodic_show_plat', cfg.showPlatformTag ? '1' : '0');
          }
          if (typeof cfg.restoreMode === 'string') {
            setRestoreMode(cfg.restoreMode as RestoreMode);
            localStorage.setItem('melodic_restore', cfg.restoreMode);
          }
          if (cfg.insertPos === 'start' || cfg.insertPos === 'end') {
            setInsertPos(cfg.insertPos);
            localStorage.setItem('melodic_insert_pos', cfg.insertPos);
          }
          if (typeof cfg.continueQueue === 'boolean') {
            setContinueQueue(cfg.continueQueue);
            localStorage.setItem('melodic_continue', cfg.continueQueue ? '1' : '0');
          }
          if (cfg.prefs && typeof cfg.prefs === 'object' && !Array.isArray(cfg.prefs)) {
            const incomingPrefs = cfg.prefs as Record<string, unknown>;
            const cleanPrefs: Record<string, boolean> = {};
            for (const [k, v] of Object.entries(incomingPrefs)) {
              if (typeof v === 'boolean') {
                cleanPrefs[k] = v;
                localStorage.setItem(`melodic_${k}`, v ? '1' : '0');
              }
            }
            if (Object.keys(cleanPrefs).length) {
              setPrefs((prev) => ({ ...prev, ...cleanPrefs }));
            }
          }
          if (cfg.audioSettings && typeof cfg.audioSettings === 'object' && !Array.isArray(cfg.audioSettings)) {
            const nextAudio = { ...DEFAULT_AUDIO_SETTINGS, ...(cfg.audioSettings as Partial<AudioEngineSettings>) };
            setAudioSettings(nextAudio);
            localStorage.setItem('melodic_audio_settings', JSON.stringify(nextAudio));
          }
          if (cfg.displaySettings && typeof cfg.displaySettings === 'object' && !Array.isArray(cfg.displaySettings)) {
            const nextDisplay = { ...DEFAULT_DISPLAY_SETTINGS, ...(cfg.displaySettings as Partial<DisplaySettings>) };
            setDisplaySettings(nextDisplay);
            localStorage.setItem('melodic_display_settings', JSON.stringify(nextDisplay));
          }
          if (cfg.streamingSettings && typeof cfg.streamingSettings === 'object' && !Array.isArray(cfg.streamingSettings)) {
            const nextStream = { ...DEFAULT_STREAMING_SETTINGS, ...(cfg.streamingSettings as Partial<StreamingSettings>) };
            setStreamingSettings(nextStream);
            localStorage.setItem('melodic_streaming_settings', JSON.stringify(nextStream));
          }
          if (cfg.eq && typeof cfg.eq === 'object' && !Array.isArray(cfg.eq)) {
            const eq = cfg.eq as Record<string, unknown>;
            const validPresets: EqPresetId[] = ['flat', 'bass', 'pop', 'rock', 'electronic', 'vocal', 'jazz', 'custom'];
            if (typeof eq.enabled === 'boolean') {
              setEqEnabled(eq.enabled);
              audioEngine.setEqEnabled(eq.enabled);
            }
            if (typeof eq.preset === 'string' && validPresets.includes(eq.preset as EqPresetId)) {
              const preset = eq.preset as EqPresetId;
              setEqPreset(preset);
              audioEngine.setPreset(preset);
            }
            if (Array.isArray(eq.gains)) {
              audioEngine.setAllBandGains(
                eq.gains.map((g) => (typeof g === 'number' && Number.isFinite(g) ? g : 0)),
                eq.preset === 'custom'
              );
            }
            setEqGains([...audioEngine.customGains]);
            if (typeof eq.preamp === 'number' && Number.isFinite(eq.preamp)) {
              setEqPreamp(eq.preamp);
              audioEngine.setPreampDb(eq.preamp);
            }
          }
        } catch {
          // Ignore individual setting errors while preserving imported data
        }
        restoredSomething = true;
      }

      return restoredSomething;
    },
    []
  );

  const handleImportFile = (file: File) => {
    const es = resolveLanguage(lang) === 'es';
    if (isZipFileCandidate(file)) {
      void (async () => {
        try {
          showToast(es ? `Abriendo ZIP: ${file.name}...` : `Opening ZIP: ${file.name}...`);
          setLocalScanState({
            active: true,
            scanned: 0,
            total: 0,
            currentFile: file.name,
            skipped: 0,
            mode: 'import',
          });
          const extracted = await extractZipMediaEntries(file, {
            includeMedia: true,
            includePlaylists: true,
            onProgress: ({ current, total, fileName }) => {
              setLocalScanState((prev) => ({
                ...prev,
                active: true,
                scanned: current,
                total,
                currentFile: fileName,
              }));
            },
          });
          setLocalScanState((prev) => ({ ...prev, active: false }));

          if (!extracted.mediaEntries.length && !extracted.playlistEntries.length) {
            if (extracted.encryptedCount > 0) {
              showToast(
                es
                  ? 'El archivo ZIP está protegido con contraseña'
                  : 'The ZIP archive is password-protected'
              );
            } else {
              showToast(
                es
                  ? 'El ZIP no contiene audio, portadas ni listas compatibles'
                  : 'ZIP contains no compatible audio, covers, or playlists'
              );
            }
            return;
          }

          if (extracted.playlistEntries.length) {
            extracted.playlistEntries.forEach((entry) => handleImportFile(entry.file));
          }
          if (extracted.audioCount > 0 || extracted.imageCount > 0) {
            await ingestLocalFileEntries(extracted.mediaEntries, {
              mode: 'import',
              autoPlay: true,
            });
          } else if (extracted.playlistCount > 0) {
            showToast(
              es
                ? `ZIP importado · ${extracted.playlistCount} archivo(s) de lista`
                : `ZIP imported · ${extracted.playlistCount} playlist file(s)`
            );
          }

          if (extracted.truncatedByLimit) {
            showToast(
              es
                ? 'ZIP muy grande: se alcanzó el límite seguro de extracción'
                : 'Large ZIP: safe extraction limit reached'
            );
          }
        } catch {
          setLocalScanState((prev) => ({ ...prev, active: false }));
          showToast(
            es
              ? 'No se pudo descomprimir el archivo ZIP (puede estar dañado o cifrado)'
              : 'Could not extract ZIP archive (it may be corrupted or encrypted)'
          );
        }
      })();
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      showToast(es ? 'No se pudo leer el archivo seleccionado' : 'Could not read the selected file');
    };
    reader.onload = (e) => {
      try {
        const rawResult = e.target?.result;
        const content =
          rawResult instanceof ArrayBuffer ? decodePlaylistBuffer(rawResult) : String(rawResult || '');
        const cleanContent = stripJsonBom(content);
        const trimmed = cleanContent.trimStart();
        if (!trimmed) {
          showToast(es ? 'El archivo está vacío' : 'The file is empty');
          return;
        }
        const name = file.name.toLowerCase();
        const originalPlaylistName = derivePlaylistNameFromFile(file.name, 'Imported Playlist');
        const firstLineClean = (cleanContent.split(/\r?\n/)[0] || '').replace(/^["'\uFEFF]+/, '');

        // 1. M3U / M3U8
        if (name.endsWith('.m3u') || name.endsWith('.m3u8') || trimmed.startsWith('#EXTM3U')) {
          const tracks = parseM3uContent(cleanContent);
          if (tracks.length) {
            const m3uTitle = extractM3uPlaylistName(cleanContent) || originalPlaylistName;
            createPlaylist(m3uTitle, '', tracks);
            startPlaybackQueue(tracks, 0);
            void enrichTrackListArtwork(tracks, 24);
            showToast(`${m3uTitle} · ${tracks.length}`);
          } else {
            showToast(es ? 'El archivo M3U no contiene pistas válidas' : 'No valid tracks in M3U');
          }
          return;
        }

        // 2. JSON (Melodic backups, playlist objects, track arrays, artist arrays)
        const looksLikeJson = name.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
        if (looksLikeJson) {
          const imported: unknown = JSON.parse(cleanContent);
          if (Array.isArray(imported)) {
            const tracks = imported
              .map((t, i) => normalizeImportedTrackItem(t, i, `imp_${Date.now()}`))
              .filter((t): t is Track => t !== null);
            if (tracks.length) {
              createPlaylist(originalPlaylistName, `${tracks.length} tracks`, tracks);
              startPlaybackQueue(tracks, 0);
              void enrichTrackListArtwork(tracks, 24);
              showToast(`${originalPlaylistName} · ${tracks.length}`);
              return;
            }
            const artistItems = imported.flatMap((item) => {
              if (typeof item === 'string' && item.trim()) return [{ name: item.trim() }];
              if (item && typeof item === 'object' && !Array.isArray(item)) {
                const rec = item as Record<string, unknown>;
                const artistName = rec.name ?? rec.artist ?? rec.artistName;
                if (typeof artistName === 'string' && artistName.trim()) {
                  return [{ name: artistName.trim(), genre: typeof rec.genre === 'string' ? rec.genre : undefined }];
                }
              }
              return [];
            });
            if (artistItems.length) {
              importArtists(artistItems);
              return;
            }
            showToast(es ? 'El JSON no contiene pistas ni artistas válidos' : 'JSON has no valid tracks or artists');
            return;
          }

          if (imported && typeof imported === 'object') {
            const rec = imported as Record<string, unknown>;
            // Full Melodic backup
            if (
              rec.app === 'Melodic' ||
              rec.settings ||
              Array.isArray(rec.likedTrackIds) ||
              Array.isArray(rec.registeredFolders)
            ) {
              const ok = applyBackupPayload(rec, originalPlaylistName);
              showToast(
                ok
                  ? es
                    ? 'Copia restaurada correctamente'
                    : 'Backup restored successfully'
                  : es
                  ? 'Archivo de copia vacío o inválido'
                  : 'Empty or invalid backup file'
              );
              return;
            }

            // Multiple playlists object
            if (Array.isArray(rec.playlists) && rec.playlists.length) {
              const added = rec.playlists
                .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
                .map((p, i) => ({
                  id: typeof p.id === 'string' && p.id.trim() ? p.id : `imp_pl_${Date.now()}_${i}`,
                  name: typeof p.name === 'string' && p.name.trim() ? p.name : originalPlaylistName,
                  desc: typeof p.desc === 'string' ? p.desc : '',
                  tracks: (Array.isArray(p.tracks) ? p.tracks : [])
                    .map((t, ti) => normalizeImportedTrackItem(t, ti, `imp_${Date.now()}_${i}`))
                    .filter((t): t is Track => t !== null),
                  created: typeof p.created === 'number' && Number.isFinite(p.created) ? p.created : Date.now(),
                }));
              if (added.length) {
                setPlaylists((prev) => {
                  const next = [...prev, ...added];
                  void savePlaylistsToDb(next);
                  return next;
                });
                const firstTracks = added[0].tracks;
                if (firstTracks.length) {
                  void enrichTrackListArtwork(firstTracks, 24);
                }
                showToast(
                  es
                    ? `${added.length} ${added.length === 1 ? 'playlist importada' : 'playlists importadas'}`
                    : `${added.length} ${added.length === 1 ? 'playlist imported' : 'playlists imported'}`
                );
                return;
              }
            }

            // Single playlist object: { playlist: { name, tracks } }
            if (rec.playlist && typeof rec.playlist === 'object' && !Array.isArray(rec.playlist)) {
              const pl = rec.playlist as Record<string, unknown>;
              const plTracks = (Array.isArray(pl.tracks) ? pl.tracks : [])
                .map((t, ti) => normalizeImportedTrackItem(t, ti, `imp_${Date.now()}`))
                .filter((t): t is Track => t !== null);
              if (plTracks.length) {
                const plName = typeof pl.name === 'string' && pl.name.trim() ? pl.name.trim() : originalPlaylistName;
                createPlaylist(plName, typeof pl.desc === 'string' ? pl.desc : '', plTracks);
                startPlaybackQueue(plTracks, 0);
                void enrichTrackListArtwork(plTracks, 24);
                showToast(`${plName} · ${plTracks.length}`);
                return;
              }
            }

            // Object containing tracks/songs/items/data array
            for (const key of ['tracks', 'songs', 'items', 'data']) {
              if (Array.isArray(rec[key])) {
                const tracks = (rec[key] as unknown[])
                  .map((t, ti) => normalizeImportedTrackItem(t, ti, `imp_${Date.now()}`))
                  .filter((t): t is Track => t !== null);
                if (tracks.length) {
                  const plName =
                    typeof rec.name === 'string' && rec.name.trim()
                      ? rec.name.trim()
                      : typeof rec.title === 'string' && rec.title.trim()
                      ? rec.title.trim()
                      : originalPlaylistName;
                  createPlaylist(plName, `${tracks.length} tracks`, tracks);
                  startPlaybackQueue(tracks, 0);
                  void enrichTrackListArtwork(tracks, 24);
                  showToast(`${plName} · ${tracks.length}`);
                  return;
                }
              }
            }

            // Object containing artists/importedArtists
            const artistArr = Array.isArray(rec.artists)
              ? rec.artists
              : Array.isArray(rec.importedArtists)
              ? rec.importedArtists
              : null;
            if (artistArr) {
              const parsedArtists = artistArr.flatMap((a) => {
                if (typeof a === 'string' && a.trim()) return [{ name: a.trim() }];
                if (a && typeof a === 'object' && !Array.isArray(a)) {
                  const ar = a as Record<string, unknown>;
                  const an = ar.name ?? ar.artist ?? ar.artistName;
                  if (typeof an === 'string' && an.trim()) {
                    return [{ name: an.trim(), genre: typeof ar.genre === 'string' ? ar.genre : undefined }];
                  }
                }
                return [];
              });
              if (parsedArtists.length) {
                importArtists(parsedArtists);
                return;
              }
            }
          }

          showToast(es ? 'El JSON no tiene un formato compatible' : 'Unsupported JSON format');
          return;
        }

        // 3. CSV
        if (
          name.endsWith('.csv') ||
          (!name.endsWith('.txt') &&
            (cleanContent.includes(',') || cleanContent.includes(';') || cleanContent.includes('\t')) &&
            /^(title|t[ií]tulo|track|song|canci[oó]n|artist|artista|url|src|nombre|name)/i.test(firstLineClean))
        ) {
          if (isArtistOnlyCsv(cleanContent)) {
            const count = importArtistsFromCsvText(cleanContent);
            if (count > 0) return;
          }
          const tracks = parseCsvContent(cleanContent);
          if (tracks.length) {
            createPlaylist(originalPlaylistName, '', tracks);
            startPlaybackQueue(tracks, 0);
            void enrichTrackListArtwork(tracks, 24);
            showToast(`${originalPlaylistName} · ${tracks.length}`);
          } else {
            showToast(es ? 'El CSV no contiene pistas válidas' : 'No valid tracks in CSV');
          }
          return;
        }

        // 4. Plain TXT (exported Melodic *_canciones.txt, "Artist - Title", URLs, or artist list)
        const parsedTxt = parseTxtTracksContent(cleanContent);
        if (parsedTxt.tracks.length) {
          const plTitle = parsedTxt.title || originalPlaylistName;
          createPlaylist(plTitle, `${parsedTxt.tracks.length} tracks`, parsedTxt.tracks);
          startPlaybackQueue(parsedTxt.tracks, 0);
          void enrichTrackListArtwork(parsedTxt.tracks, 24);
          showToast(`${plTitle} · ${parsedTxt.tracks.length}`);
          return;
        }

        const parsedArtists = parseArtistsTxtContent(cleanContent);
        if (parsedArtists.length) {
          const count = importArtists(parsedArtists);
          if (count > 0) return;
        }

        showToast(es ? 'El archivo TXT no contiene canciones ni artistas válidos' : 'No valid songs or artists in TXT');
      } catch {
        showToast(
          es
            ? 'Error al importar el archivo (verifica que sea JSON, TXT, M3U o CSV válido)'
            : 'Import error (ensure file is valid JSON, TXT, M3U, or CSV)'
        );
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const ensureYtmAddonInstalled = useCallback(
    (st: YtmSessionStatus | null, gmailEmail?: string) => {
      setStreamingSettings((prev) => {
        const existing = prev.plugins || [];
        if (existing.some((p) => p.pluginId === 'youtube_music')) return prev;
        const labelEmail = st?.accountEmail || gmailEmail || googleAccount?.email;
        const next: StreamingSettings = {
          ...prev,
          plugins: [
            {
              id: `plg_youtube_music_${Date.now()}`,
              pluginId: 'youtube_music',
              name:
                st?.accountName ||
                (labelEmail ? `YouTube Music · ${labelEmail.split('@')[0]}` : 'YouTube Music'),
              serverUrl: 'https://music.youtube.com',
              username: labelEmail || undefined,
              enabled: true,
              addedAt: Date.now(),
              lastSyncAt: Date.now(),
            },
            ...existing,
          ],
        };
        try {
          localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    },
    [googleAccount?.email]
  );

  const handleSignOutGoogleAndYtm = useCallback(
    (toastText?: string) => {
      signOutGoogle().catch(() => {});
      disconnectYtmSession().catch(() => {});
      const off: YtmSessionStatus = EMPTY_YTM_STATUS;
      setYtmSession(off);
      window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: off }));
      setGoogleSignedIn(false);
      setFirebaseUid(null);
      cloudHydratedRef.current = null;
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
      resetCloudSyncCache();
      setGoogleAccount(null);
      try {
        localStorage.removeItem('melodic_yt_account');
      } catch {
        // Ignore storage errors
      }
      setConnectedServices((prev) => {
        const next = prev.filter((s) => s !== 'youtube_music');
        writeStorage('melodic_services', JSON.stringify(next));
        return next;
      });
      if (toastText) showToast(toastText);
    },
    [showToast]
  );

  const handleGoogleSignIn = useCallback(async (): Promise<boolean> => {
    setGoogleAuthError(null);
    try {
      const res = await signInWithGoogle();
      if (!res) return false; // Redirect flow initiated
      const { user, accessToken } = res;
      setGoogleSignedIn(true);
      const acc: GoogleAccount = {
        email: user.email || undefined,
        name: user.displayName || undefined,
        photoUrl: user.photoURL || undefined,
        provider: 'google',
        connectedAt: Date.now(),
      };
      setGoogleAccount(acc);
      writeStorage('melodic_yt_account', JSON.stringify(acc));
      if (pendingCloudDriveRef.current && user.email) {
        pendingCloudDriveRef.current = false;
        const emailLabel = user.email;
        setStreamingSettings((prev) => {
          const exists = prev.cloudStorages.some(
            (c) => c.provider === 'google_drive' && c.accountLabel === emailLabel
          );
          if (exists) return prev;
          const next: StreamingSettings = {
            ...prev,
            cloudStorages: [
              {
                id: `cloud_gd_${Date.now()}`,
                provider: 'google_drive',
                accountLabel: emailLabel,
                connectedAt: Date.now(),
              },
              ...prev.cloudStorages,
            ],
          };
          writeStorage('melodic_streaming_settings', JSON.stringify(next));
          return next;
        });
      }
      if (accessToken && res.hasYouTubeScope) {
        void connectYtmGoogleSession({
          accessToken,
          accountName: acc.name,
          accountEmail: acc.email,
          avatarUrl: acc.photoUrl,
        })
          .then((ytmRes) => {
            if (!ytmRes.ok || !ytmRes.status) return;
            setYtmSession(ytmRes.status);
            ensureYtmAddonInstalled(ytmRes.status, acc.email);
            window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: ytmRes.status }));
            if (ytmRes.status.myChannel) {
              window.dispatchEvent(
                new CustomEvent('melodic-ytm-library-data', {
                  detail: { playlists: [], artists: [], songs: [], errors: [], myChannel: ytmRes.status.myChannel },
                })
              );
            }
          })
          .catch(() => {});
        void syncYtmWithGoogleToken(accessToken)
          .then((snapshot) => {
            if (
              snapshot.playlists.length ||
              snapshot.artists.length ||
              snapshot.songs.length ||
              snapshot.myChannel
            ) {
              window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snapshot }));
            }
          })
          .catch(() => {});
      }
      showToast(`Google: ${user.displayName || user.email || 'OK'}`);
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : '';
      let msg =
        resolveLanguage(lang) === 'es' ? 'No se pudo completar el inicio de sesión.' : 'Could not complete Google sign-in.';
      if (code === 'auth/unauthorized-domain') {
        msg =
          resolveLanguage(lang) === 'es'
            ? `Este dominio (${window.location.hostname}) no está autorizado en Firebase Authentication.`
            : `Domain (${window.location.hostname}) is not authorized in Firebase Authentication.`;
      } else if (code === 'auth/popup-blocked') {
        msg =
          resolveLanguage(lang) === 'es'
            ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes.'
            : 'Browser blocked the Google sign-in popup.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = resolveLanguage(lang) === 'es' ? 'Inicio de sesión cancelado.' : 'Sign-in cancelled.';
      } else if (rawMsg) {
        msg = rawMsg;
      }
      setGoogleAuthError(msg);
      showToast(msg);
      return false;
    }
  }, [ensureYtmAddonInstalled, lang, showToast]);

  const patchTrackEverywhere = useCallback(
    (trackId: string, patch: Partial<Track>) => {
      if (currentTrackRef.current?.id === trackId) {
        audioEngine.updateMediaMetadata({
          title: patch.title,
          artist: patch.artist,
          album: patch.album,
          cover: patch.cover,
        });
      }
      setCurrentTrack((prev) => (prev && prev.id === trackId ? { ...prev, ...patch } : prev));
      setQueue((prev) =>
        prev.some((tr) => tr.id === trackId)
          ? prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr))
          : prev
      );
      setShuffledQueue((prev) =>
        prev.some((tr) => tr.id === trackId)
          ? prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr))
          : prev
      );
      setRecentHistory((prev) => {
        if (!prev.some((tr) => tr.id === trackId)) return prev;
        const next = prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr));
        try {
          localStorage.setItem('melodic_recent', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      setPlaylists((prev) => {
        if (!prev.some((pl) => pl.tracks.some((tr) => tr.id === trackId))) return prev;
        const next = prev.map((pl) => ({
          ...pl,
          tracks: pl.tracks.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr)),
        }));
        void savePlaylistsToDb(next);
        return next;
      });
      setImportedTracks((prev) => {
        if (!prev.some((tr) => tr.id === trackId)) return prev;
        const next = prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr));
        persistImportedCatalog(next);
        return next;
      });
      void updateLocalAudioTrackMetadata(trackId, patch);
    },
    [persistImportedCatalog]
  );

  const handleBulkUpdateCovers = useCallback(
    (trackIds: string[], coverUrl: string, _playlistId?: string) => {
      const cleanCover = (coverUrl || '').trim();
      const idSet = new Set(trackIds);
      if (!cleanCover || idSet.size === 0) return;

      if (currentTrackRef.current && idSet.has(currentTrackRef.current.id)) {
        audioEngine.updateMediaMetadata({ cover: cleanCover });
      }
      setCurrentTrack((prev) => (prev && idSet.has(prev.id) ? { ...prev, cover: cleanCover } : prev));
      setQueue((prev) =>
        prev.some((tr) => idSet.has(tr.id))
          ? prev.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr))
          : prev
      );
      setShuffledQueue((prev) =>
        prev.some((tr) => idSet.has(tr.id))
          ? prev.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr))
          : prev
      );
      setRecentHistory((prev) => {
        if (!prev.some((tr) => idSet.has(tr.id))) return prev;
        const next = prev.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr));
        try {
          localStorage.setItem('melodic_recent', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      setPlaylists((prev) => {
        if (!prev.some((pl) => pl.tracks.some((tr) => idSet.has(tr.id)))) return prev;
        const next = prev.map((pl) => ({
          ...pl,
          tracks: pl.tracks.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr)),
        }));
        void savePlaylistsToDb(next);
        return next;
      });
      setImportedTracks((prev) => {
        if (!prev.some((tr) => idSet.has(tr.id))) return prev;
        const next = prev.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr));
        persistImportedCatalog(next);
        return next;
      });
      setDiscoverTracks((prev) => {
        if (!prev.some((tr) => idSet.has(tr.id))) return prev;
        const next = prev.map((tr) => (idSet.has(tr.id) ? { ...tr, cover: cleanCover } : tr));
        void saveKv('discover_tracks_v1', next);
        return next;
      });
      setCustomCovers((prev) => {
        const next = { ...prev };
        idSet.forEach((id) => {
          next[id] = cleanCover;
        });
        void saveKv('custom_covers_v1', next);
        return next;
      });
      idSet.forEach((id) => {
        void updateLocalAudioTrackMetadata(id, { cover: cleanCover });
      });
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Carátulas actualizadas (${idSet.size} canciones)`
          : `Updated covers (${idSet.size} songs)`
      );
    },
    [lang, persistImportedCatalog, showToast]
  );

  const loadMultimediaCatalog = useCallback(
    async (forceMore = false) => {
      if (isLoadingMultimedia) return;
      setIsLoadingMultimedia(true);
      const queries = [
        'synthwave electronic hits',
        'deep house electronic',
        'techno melodic mix',
        'lofi chill beats',
        'indie pop hits',
        'retro 80s synth pop',
        'dance electronic club',
        'ambient electronic chill',
      ];
      try {
        const existingIds = new Set(allTracks.map((t) => t.id));
        const collected: Track[] = [];
        const targetNew = forceMore ? 40 : Math.max(0, 100 - allTracks.length);
        const startIdx = forceMore ? Math.floor(Math.random() * queries.length) : 0;

        for (let step = 0; step < queries.length && collected.length < targetNew; step++) {
          const q = queries[(startIdx + step) % queries.length];
          let batch: Track[] = [];
          const apiRes = await safeApiFetchJson<{ tracks?: Track[] }>(
            `/api/search?q=${encodeURIComponent(q)}`,
            { timeoutMs: 2800 }
          );
          if (apiRes?.tracks?.length) {
            batch = apiRes.tracks;
          } else {
            batch = await searchMusicDirectClient(q, 24);
          }
          for (const raw of batch) {
            if (!raw || !raw.id || existingIds.has(raw.id)) continue;
            if (raw.codec?.toLowerCase().includes('preview')) continue;
            existingIds.add(raw.id);
            collected.push({
              ...raw,
              id: String(raw.id),
              title: String(raw.title || 'Track'),
              artist: String(raw.artist || 'Melodic'),
              album: String(raw.album || 'Multimedia'),
              platform: raw.platform || 'youtube',
              duration: Number(raw.duration) || 0,
              src: String(raw.src || raw.youtubeId || ''),
              addedAt: raw.addedAt || Date.now() - collected.length * 1000,
            });
            if (collected.length >= targetNew) break;
          }
        }

        if (collected.length > 0) {
          setDiscoverTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const next = [...prev, ...collected.filter((t) => !seen.has(t.id))].slice(0, 220);
            void saveKv('discover_tracks_v1', next);
            return next;
          });
          if (forceMore) {
            showToast(
              resolveLanguage(lang) === 'es'
                ? `+${collected.length} canciones multimedia cargadas`
                : `+${collected.length} multimedia songs loaded`
            );
          }
        } else if (forceMore) {
          showToast(
            resolveLanguage(lang) === 'es'
              ? 'Catálogo multimedia al día'
              : 'Multimedia catalog is up to date'
          );
        }
      } finally {
        setIsLoadingMultimedia(false);
      }
    },
    [allTracks, isLoadingMultimedia, lang, showToast]
  );

  useEffect(() => {
    if (!discoverHydratedRef.current || multimediaBootstrappedRef.current) return;
    if (allTracks.length >= 100) {
      multimediaBootstrappedRef.current = true;
      return;
    }
    multimediaBootstrappedRef.current = true;
    const t = window.setTimeout(() => {
      void loadMultimediaCatalog(false);
    }, 450);
    return () => window.clearTimeout(t);
  }, [allTracks.length, loadMultimediaCatalog]);

  const resolveTrackArtworkNow = useCallback(
    async (track: Track, upgradeVideoThumb = false): Promise<void> => {
      if (!track || !track.id || !displaySettings.showNetworkAlbumArt) return;
      const existingCover = String(track.cover || '').trim();
      // Never overwrite authentic embedded ID3 / user folder bitmap artwork
      if (
        existingCover.startsWith('data:image/jpeg') ||
        existingCover.startsWith('data:image/png') ||
        existingCover.startsWith('data:image/webp')
      ) {
        return;
      }

      const cached = resolvedArtworkMapRef.current[track.id];
      if (cached?.cover) {
        if (existingCover !== cached.cover) {
          patchTrackEverywhere(track.id, {
            cover: cached.cover,
            ...(isGenericAlbumLabel(track.album) && cached.album ? { album: cached.album } : {}),
          });
        }
        return;
      }

      const needsLookup =
        isGenericFallbackCover(existingCover) ||
        (upgradeVideoThumb &&
          (/ytimg\.com/i.test(existingCover) || track.id.startsWith('sp_')) &&
          !!track.title &&
          !!track.artist);

      if (!needsLookup) return;

      const dedupeKey = `${track.id}|${upgradeVideoThumb ? 'up' : 'base'}`;
      if (artworkInFlightRef.current.has(track.id) || artworkAttemptedRef.current.has(dedupeKey)) {
        return;
      }
      artworkInFlightRef.current.add(track.id);
      artworkAttemptedRef.current.add(dedupeKey);

      try {
        const params = new URLSearchParams();
        if (track.artist) params.set('artist', track.artist);
        if (track.title) params.set('title', track.title);
        if (track.album && !isGenericAlbumLabel(track.album)) params.set('album', track.album);
        let data = await safeApiFetchJson<{ cover?: string | null; album?: string }>(
          `/api/artwork?${params.toString()}`,
          { timeoutMs: 2400 }
        );
        if (!data?.cover) {
          data = await fetchArtworkClient(
            track.artist || '',
            track.title || '',
            track.album && !isGenericAlbumLabel(track.album) ? track.album : undefined
          );
        }
        if (!data.cover) return;

        setResolvedArtworkMap((prev) => {
          const entries = Object.entries(prev);
          const trimmed = entries.length >= 400 ? Object.fromEntries(entries.slice(-320)) : { ...prev };
          trimmed[track.id] = { cover: data.cover!, album: data.album };
          try {
            localStorage.setItem('melodic_cover_cache_v1', JSON.stringify(trimmed));
          } catch {
            // Ignore cache storage limit
          }
          return trimmed;
        });

        const patch: Partial<Track> = { cover: data.cover };
        if (isGenericAlbumLabel(track.album) && data.album) {
          patch.album = data.album;
        }
        patchTrackEverywhere(track.id, patch);
      } catch {
        // Keep fallback artwork if lookup fails
      } finally {
        artworkInFlightRef.current.delete(track.id);
      }
    },
    [displaySettings.showNetworkAlbumArt, patchTrackEverywhere]
  );

  const enrichTrackListArtwork = useCallback(
    async (tracks: Track[], maxCount = 20) => {
      if (!displaySettings.showNetworkAlbumArt || !tracks.length) return;
      const targets = tracks
        .filter((tr) => isGenericFallbackCover(tr.cover) && !resolvedArtworkMapRef.current[tr.id]?.cover)
        .slice(0, maxCount);
      const BATCH = 3;
      for (let i = 0; i < targets.length; i += BATCH) {
        await Promise.allSettled(targets.slice(i, i + BATCH).map((tr) => resolveTrackArtworkNow(tr, false)));
      }
    },
    [displaySettings.showNetworkAlbumArt, resolveTrackArtworkNow]
  );

  // Immediately fetch crisp official album cover whenever the active playing song changes
  useEffect(() => {
    if (!currentTrack) return;
    void resolveTrackArtworkNow(currentTrack, true);
  }, [currentTrack?.id, resolveTrackArtworkNow]);

  // Enrich default catalog & visible tracks that still have generic placeholder covers
  useEffect(() => {
    if (!displaySettings.showNetworkAlbumArt) return;
    const genericCatalog = [
      ...PLATFORM_CATALOGS.youtube,
      ...importedTracks,
    ].filter((tr) => isGenericFallbackCover(tr.cover) && !resolvedArtworkMapRef.current[tr.id]?.cover);
    if (genericCatalog.length) {
      void enrichTrackListArtwork(genericCatalog, 16);
    }
  }, [displaySettings.showNetworkAlbumArt, importedTracks.length, enrichTrackListArtwork]);

  const brokenLocalCount = useMemo(() => {
    const seen = new Set<string>();
    let count = 0;
    const inspect = (tr: Track) => {
      if (!tr || seen.has(tr.id)) return;
      seen.add(tr.id);
      if (isLocalTrackDisconnected(tr)) count++;
    };
    importedTracks.forEach(inspect);
    recentHistory.forEach(inspect);
    playlists.forEach((pl) => pl.tracks.forEach(inspect));
    return count;
  }, [importedTracks, recentHistory, playlists]);

  const localTracksCount = useMemo(
    () => allTracks.filter((t) => t.platform === 'local').length,
    [allTracks]
  );

  const ingestLocalFileEntries = async (
    entries: Array<{
      file: File;
      relativePath?: string;
      folderId?: string;
      rootFolderName?: string;
      fileHandle?: FileSystemFileHandle;
    }>,
    options?: {
      recoverOnly?: boolean;
      mode?: 'import' | 'recover' | 'rescan';
      autoPlay?: boolean;
    }
  ): Promise<{ imported: Track[]; healed: number; skipped: number }> => {
    const es = resolveLanguage(lang) === 'es';
    const mode = options?.mode || (options?.recoverOnly ? 'recover' : 'import');
    const audioEntries = entries.filter((e) => isAudioFileCandidate(e.file));
    const imageEntries = entries.filter((e) => isImageFileCandidate(e.file));
    const lyricsEntries = entries.filter((e) => isLyricsFileCandidate(e.file));

    const getDirKey = (e: { file: File; relativePath?: string }) => {
      const rel =
        (
          e.relativePath ||
          (e.file as File & { webkitRelativePath?: string }).webkitRelativePath ||
          ''
        )
          .replace(/\\/g, '/')
          .replace(/^\/+/, '');
      const idx = rel.lastIndexOf('/');
      return idx > 0 ? rel.slice(0, idx).toLowerCase() : '';
    };
    const getAncestorDirs = (dir: string): string[] => {
      const dirs: string[] = [];
      let cur = dir;
      while (cur) {
        dirs.push(cur);
        const idx = cur.lastIndexOf('/');
        cur = idx > 0 ? cur.slice(0, idx) : '';
      }
      if (!dirs.includes('')) dirs.push('');
      return dirs;
    };
    const stripTrackPrefix = (name: string): string =>
      name.replace(/^\s*(?:\d{1,3}|[A-Za-z]?\d{1,2})\s*[-._)\]]+\s*/, '').trim();
    const normKey = normalizeAudioMatchText;
    const exactCoverRx =
      /^(cover|folder|front|album|albumart|albumartsmall|artwork|portada|caratula|carátula|jacket)$/i;
    const secondaryCoverRx = /^(thumb|thumbnail|disc|cd|booklet|sleeve|inlay)$/i;
    const containsCoverRx =
      /(cover|folder|front|portada|caratula|carátula|albumart|artwork|jacket)/i;
    const avoidCoverRx = /(back|rear|tray|matrix|obi|spine)/i;
    const scoreCoverCandidate = (rawBase: string, normalized: string): number => {
      if (exactCoverRx.test(rawBase) || exactCoverRx.test(normalized)) return 100;
      if (containsCoverRx.test(rawBase) && !avoidCoverRx.test(rawBase)) return 85;
      if (secondaryCoverRx.test(rawBase) || secondaryCoverRx.test(normalized)) return 70;
      if (/\b(disc|cd|album|booklet|sleeve|inlay)\b/i.test(rawBase) && !avoidCoverRx.test(rawBase)) {
        return 55;
      }
      if (avoidCoverRx.test(rawBase)) return 15;
      return 10;
    };

    const getLyricPriority = (name: string) => {
      const lower = name.toLowerCase();
      if (lower.endsWith('.lrc')) return 4;
      if (lower.endsWith('.vtt')) return 3;
      if (lower.endsWith('.srt')) return 2;
      return 1;
    };

    type LyricEntryRec = { raw: string; fileName: string; prio: number };
    const dirLyricsMap = new Map<string, Map<string, LyricEntryRec>>();
    const globalLyricsMap = new Map<string, LyricEntryRec>();
    const setLyricIfBetter = (map: Map<string, LyricEntryRec>, key: string, rec: LyricEntryRec) => {
      if (!key) return;
      const existing = map.get(key);
      if (!existing || rec.prio > existing.prio) {
        map.set(key, rec);
      }
    };

    for (const lyrEntry of lyricsEntries) {
      const raw = await decodeLyricsFile(lyrEntry.file);
      if (!raw) continue;
      const rec: LyricEntryRec = {
        raw,
        fileName: lyrEntry.file.name,
        prio: getLyricPriority(lyrEntry.file.name),
      };
      const dir = getDirKey(lyrEntry);
      const rawBase = lyrEntry.file.name.replace(/\.[^.]+$/, '').toLowerCase().trim();
      const normalized = normKey(rawBase);

      setLyricIfBetter(globalLyricsMap, rawBase, rec);
      setLyricIfBetter(globalLyricsMap, normalized, rec);

      if (!dirLyricsMap.has(dir)) dirLyricsMap.set(dir, new Map<string, LyricEntryRec>());
      const dMap = dirLyricsMap.get(dir)!;
      setLyricIfBetter(dMap, rawBase, rec);
      setLyricIfBetter(dMap, normalized, rec);
    }

    const globalImageMap = new Map<string, string>();
    const dirImagesMap = new Map<string, Map<string, string>>();
    const dirCoverMap = new Map<string, string>();
    const dirCoverScoreMap = new Map<string, number>();
    let globalFolderCover: string | undefined;
    let globalFolderCoverScore = -1;

    for (const imgEntry of imageEntries) {
      try {
        const dataUrl = await fileToCoverDataUrl(imgEntry.file);
        const dir = getDirKey(imgEntry);
        const rawBase = imgEntry.file.name.replace(/\.[^.]+$/, '').toLowerCase().trim();
        const normalized = normKey(rawBase);
        const noTrackNorm = normKey(stripTrackPrefix(rawBase));
        const folderNameKey = dir ? normKey(dir.split('/').pop() || '') : '';

        globalImageMap.set(rawBase, dataUrl);
        if (normalized) globalImageMap.set(normalized, dataUrl);
        if (noTrackNorm) globalImageMap.set(noTrackNorm, dataUrl);

        if (!dirImagesMap.has(dir)) dirImagesMap.set(dir, new Map<string, string>());
        const dMap = dirImagesMap.get(dir)!;
        dMap.set(rawBase, dataUrl);
        if (normalized) dMap.set(normalized, dataUrl);
        if (noTrackNorm) dMap.set(noTrackNorm, dataUrl);

        let coverScore = scoreCoverCandidate(rawBase, normalized);
        if (folderNameKey && normalized && (normalized === folderNameKey || normalized.includes(folderNameKey))) {
          coverScore = Math.max(coverScore, 90);
        }

        const prevDirScore = dirCoverScoreMap.get(dir) ?? -1;
        if (coverScore > prevDirScore) {
          dirCoverScoreMap.set(dir, coverScore);
          dirCoverMap.set(dir, dataUrl);
        }

        if (coverScore > globalFolderCoverScore) {
          globalFolderCoverScore = coverScore;
          globalFolderCover = dataUrl;
        }
      } catch {
        // Skip unreadable image file
      }
    }

    const lookupImageInDirHierarchy = (dir: string, keys: string[]): string | undefined => {
      for (const ancDir of getAncestorDirs(dir)) {
        const dImgs = dirImagesMap.get(ancDir);
        if (dImgs) {
          for (const k of keys) {
            if (!k) continue;
            const hit = dImgs.get(k);
            if (hit) return hit;
          }
        }
      }
      for (const ancDir of getAncestorDirs(dir)) {
        const cover = dirCoverMap.get(ancDir);
        if (cover) return cover;
      }
      return undefined;
    };

    // Applying selected cover image(s) directly to existing local tracks / current track
    if (!audioEntries.length && imageEntries.length) {
      let appliedCount = 0;
      const localCandidates = [
        ...(currentTrack ? [currentTrack] : []),
        ...importedTracks.filter((tr) => tr.platform === 'local'),
        ...queue.filter((tr) => tr.platform === 'local'),
      ];
      const seenIds = new Set<string>();
      for (const tr of localCandidates) {
        if (!tr || seenIds.has(tr.id)) continue;
        seenIds.add(tr.id);
        const tTitle = normKey(tr.title);
        const tAlbum = normKey(tr.album || '');
        const tFolder = normKey(tr.folder || '');
        const tCombo = normKey(`${tr.artist} - ${tr.title}`);
        const matched =
          globalImageMap.get(tTitle) ||
          (tAlbum ? globalImageMap.get(tAlbum) : undefined) ||
          (tFolder ? globalImageMap.get(tFolder) : undefined) ||
          globalImageMap.get(tCombo) ||
          (tr.id === currentTrack?.id ? globalFolderCover || globalImageMap.values().next().value : undefined);
        if (matched) {
          patchTrackEverywhere(tr.id, { cover: matched });
          appliedCount++;
        }
      }
      if (!appliedCount && currentTrack) {
        const fallbackCover = globalFolderCover || globalImageMap.values().next().value;
        if (fallbackCover) {
          patchTrackEverywhere(currentTrack.id, { cover: fallbackCover });
          appliedCount = 1;
        }
      }
      showToast(
        appliedCount > 0
          ? es
            ? `Portadas aplicadas: ${appliedCount}`
            : `Covers applied: ${appliedCount}`
          : es
          ? 'No se encontraron archivos de audio válidos'
          : 'No valid audio files found'
      );
      return { imported: [], healed: 0, skipped: 0 };
    }

    if (!audioEntries.length) {
      showToast(
        es
          ? 'No se encontraron audios compatibles (MP3, FLAC, M4A, AAC, OGG, WAV)'
          : 'No supported audio files found (MP3, FLAC, M4A, AAC, OGG, WAV)'
      );
      return { imported: [], healed: 0, skipped: 0 };
    }

    setLocalScanState({
      active: true,
      scanned: 0,
      total: audioEntries.length,
      currentFile: audioEntries[0]?.file.name || '',
      skipped: 0,
      mode,
    });

    const singleDirImport = dirImagesMap.size <= 1;
    let recoveredCovers = 0;
    let recoveredLyrics = 0;
    let skipped = 0;
    const needsArtworkLookupMap = new Map<string, Track>();
    const addedMetaMap = new Map<string, { dir: string; albumKey: string; hasRealCover: boolean }>();
    const dirEmbeddedCoverMap = new Map<string, string>();
    const albumEmbeddedCoverMap = new Map<string, string>();
    const added: Track[] = [];
    const CHUNK = 4;
    const maxIndexedDbBytes = 96 * 1024 * 1024;
    const probeFallback = audioEntries.length <= 35;

    try {
      for (let i = 0; i < audioEntries.length; i += CHUNK) {
        const slice = audioEntries.slice(i, i + CHUNK);
        const parsedChunk = await Promise.all(
          slice.map(async (entry, offset) => {
            const idx = i + offset;
            const file = entry.file;
            try {
              // Validate readability early so a bad Android URI never aborts the batch
              if (typeof file.size === 'number' && file.size === 0) {
                skipped++;
                return null;
              }
              const relPath =
                (
                  entry.relativePath ||
                  (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
                  file.name
                )
                  .replace(/\\/g, '/')
                  .replace(/^\/+/, '');
              const baseName = file.name.replace(/\.[^.]+$/, '');
              const baseLower = baseName.toLowerCase().trim();
              const baseNorm = normKey(baseName);
              const baseNoTrack = normKey(stripTrackPrefix(baseName));
              const dir = getDirKey(entry);
              const dirImgs = dirImagesMap.get(dir);

              const meta = await extractAudioMetadata(file, {
                encoding: streamingSettings.tagEncoding,
                probeDurationFallback: probeFallback,
              });
              const parsedFromFile = parseTrackFromFilename(baseName);
              const resolvedTitle = meta.title || parsedFromFile.title || baseName || `Audio ${idx + 1}`;
              const resolvedArtist =
                meta.artist || parsedFromFile.artist || (es ? 'Archivo local' : 'Local file');
              const folderAlbum = dir ? dir.split('/').pop() || '' : entry.rootFolderName || '';
              const resolvedAlbum = meta.album || folderAlbum || (es ? 'Archivos locales' : 'Local files');

              const albumKey = normKey(meta.album || folderAlbum);
              const artistAlbumKey = normKey(`${resolvedArtist} - ${meta.album || folderAlbum}`);
              const titleKey = normKey(resolvedTitle);
              const comboKey = normKey(`${resolvedArtist} - ${resolvedTitle}`);

              const matchKeys = [
                baseLower,
                baseNorm,
                baseNoTrack,
                titleKey,
                comboKey,
                artistAlbumKey,
                albumKey,
              ].filter(Boolean);

              const pairedImage =
                dirImgs?.get(baseLower) ||
                dirImgs?.get(baseNorm) ||
                dirImgs?.get(baseNoTrack) ||
                globalImageMap.get(baseLower) ||
                globalImageMap.get(baseNorm) ||
                (baseNoTrack ? globalImageMap.get(baseNoTrack) : undefined) ||
                (titleKey ? dirImgs?.get(titleKey) || globalImageMap.get(titleKey) : undefined) ||
                (albumKey ? dirImgs?.get(albumKey) || globalImageMap.get(albumKey) : undefined) ||
                dirImgs?.get(comboKey) ||
                lookupImageInDirHierarchy(dir, matchKeys) ||
                (singleDirImport ? globalFolderCover : undefined);

              const recoveredCover = meta.coverDataUrl || pairedImage;
              if (recoveredCover) {
                recoveredCovers++;
                if (dir && !dirEmbeddedCoverMap.has(dir)) dirEmbeddedCoverMap.set(dir, recoveredCover);
                if (albumKey && !albumEmbeddedCoverMap.has(albumKey)) {
                  albumEmbeddedCoverMap.set(albumKey, recoveredCover);
                }
              }

              const dirLyrs = dirLyricsMap.get(dir);
              const pairedLyric =
                dirLyrs?.get(baseLower) ||
                dirLyrs?.get(baseNorm) ||
                (baseNoTrack ? dirLyrs?.get(baseNoTrack) : undefined) ||
                (titleKey ? dirLyrs?.get(titleKey) : undefined) ||
                dirLyrs?.get(comboKey) ||
                globalLyricsMap.get(baseLower) ||
                globalLyricsMap.get(baseNorm) ||
                (titleKey ? globalLyricsMap.get(titleKey) : undefined);

              const resolvedLyrics = pairedLyric?.raw || meta.lyrics;

              const deterministicId = entry.folderId
                ? `local_fs_${entry.folderId}_${hashStableId(relPath.toLowerCase())}`
                : `local_db_${hashStableId(`${relPath.toLowerCase()}:${file.size}:${file.name.toLowerCase()}`)}`;

              if (resolvedLyrics && resolvedLyrics.trim()) {
                recoveredLyrics++;
                await saveCustomTrackLyrics(
                  deterministicId,
                  resolvedLyrics,
                  pairedLyric?.fileName || file.name
                );
              }

              let finalTrack: Track = {
                id: deterministicId,
                title: resolvedTitle,
                artist: resolvedArtist,
                album: resolvedAlbum,
                folder: folderAlbum || undefined,
                relativePath: relPath,
                fileName: file.name,
                fileSize: file.size,
                addedAt: Date.now(),
                year: meta.year,
                genre: meta.genre,
                albumArtist: meta.albumArtist,
                trackNumber: meta.trackNumber,
                discNumber: meta.discNumber,
                composer: meta.composer,
                comment: meta.comment,
                bpm: meta.bpm,
                lyrics: meta.lyrics,
                platform: 'local',
                src: '',
                mime: file.type || 'audio/*',
                codec: meta.codec,
                cover: recoveredCover,
                duration: meta.duration || 0,
              };
              finalTrack.cover = resolveTrackCover(finalTrack);

              // Persist file handle when mounted from Poweramp folder picker
              if (entry.fileHandle && entry.folderId) {
                await saveFileHandleRecord({
                  id: deterministicId,
                  folderId: entry.folderId,
                  relativePath: relPath,
                  handle: entry.fileHandle,
                });
                const fsUri = `fshandle://${encodeURIComponent(deterministicId)}`;
                finalTrack.storageUri = fsUri;
              }

              // Persist audio bytes in IndexedDB (files <= 96MB) so playback survives reloads & mobile quirks
              if (file.size <= maxIndexedDbBytes) {
                const persisted = await saveLocalAudioTrack(finalTrack, file);
                finalTrack = {
                  ...persisted,
                  storageUri: persisted.storageUri || finalTrack.storageUri,
                };
              } else if (finalTrack.storageUri?.startsWith('fshandle://')) {
                const liveUrl = URL.createObjectURL(file);
                finalTrack.src = liveUrl;
              } else {
                finalTrack.src = URL.createObjectURL(file);
              }

              addedMetaMap.set(finalTrack.id, {
                dir,
                albumKey,
                hasRealCover: Boolean(recoveredCover),
              });
              if (!recoveredCover) {
                needsArtworkLookupMap.set(finalTrack.id, finalTrack);
              }
              return finalTrack;
            } catch {
              skipped++;
              return null;
            }
          })
        );

        const valid = parsedChunk.filter((item): item is Track => !!item);
        added.push(...valid);
        setLocalScanState((prev) => ({
          ...prev,
          scanned: Math.min(audioEntries.length, i + slice.length),
          currentFile: slice[slice.length - 1]?.file.name || prev.currentFile,
          skipped,
        }));
        // Yield to main thread so active playback & UI gestures stay smooth in background
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }

      // Pass 2: Share embedded/folder covers across sibling tracks in the same folder hierarchy or album
      for (let i = 0; i < added.length; i++) {
        const tr = added[i];
        const info = addedMetaMap.get(tr.id);
        if (!info || info.hasRealCover) continue;
        let sharedCover: string | undefined;
        for (const anc of getAncestorDirs(info.dir)) {
          const c = dirEmbeddedCoverMap.get(anc) || dirCoverMap.get(anc);
          if (c) {
            sharedCover = c;
            break;
          }
        }
        if (!sharedCover && info.albumKey) {
          sharedCover = albumEmbeddedCoverMap.get(info.albumKey);
        }
        if (sharedCover) {
          added[i] = { ...tr, cover: sharedCover };
          needsArtworkLookupMap.delete(tr.id);
          recoveredCovers++;
          if ((tr.fileSize || 0) <= maxIndexedDbBytes) {
            void updateLocalAudioTrackMetadata(tr.id, { cover: sharedCover });
          }
        }
      }
    } finally {
      setLocalScanState((prev) => ({ ...prev, active: false }));
    }

    const needsArtworkLookup = Array.from(needsArtworkLookupMap.values());

    if (!added.length) {
      showToast(
        es
          ? `No se pudo leer ningún archivo (${skipped} con error de acceso)`
          : `Could not read any files (${skipped} access errors)`
      );
      return { imported: [], healed: 0, skipped };
    }

    // Build lookup index of newly persisted local tracks to heal broken/expired local tracks everywhere
    const addedById = new Map<string, Track>();
    const addedByFile = new Map<string, Track>();
    const addedByTitle = new Map<string, Track>();
    added.forEach((tr) => {
      addedById.set(tr.id, tr);
      if (tr.fileName) addedByFile.set(tr.fileName.toLowerCase(), tr);
      if (tr.title) addedByTitle.set(normKey(tr.title), tr);
    });

    const matchBrokenToAdded = (tr: Track): Track | undefined =>
      addedById.get(tr.id) ||
      (tr.fileName ? addedByFile.get(tr.fileName.toLowerCase()) : undefined) ||
      (tr.title ? addedByTitle.get(normKey(tr.title)) : undefined);

    const resolveSiblingCover = (tr: Track): string | undefined => {
      const rel = String(tr.relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
      const idx = rel.lastIndexOf('/');
      const dir = idx > 0 ? rel.slice(0, idx).toLowerCase() : '';
      if (dir) {
        for (const anc of getAncestorDirs(dir)) {
          const hit = dirCoverMap.get(anc) || dirEmbeddedCoverMap.get(anc);
          if (hit) return hit;
        }
      }
      const albKey = normKey(tr.album || '');
      if (albKey) {
        const hit = albumEmbeddedCoverMap.get(albKey) || globalImageMap.get(albKey);
        if (hit) return hit;
      }
      const fldKey = normKey(tr.folder || '');
      if (fldKey) {
        const hit = dirCoverMap.get(fldKey) || globalImageMap.get(fldKey);
        if (hit) return hit;
      }
      return undefined;
    };

    let healedCount = 0;
    const applyHealPatch = (tr: Track): Track => {
      if (tr.platform !== 'local') return tr;
      const replacement = matchBrokenToAdded(tr);
      const trHasRealCover = Boolean(tr.cover && !isGenericFallbackCover(tr.cover));
      const repHasRealCover = Boolean(replacement?.cover && !isGenericFallbackCover(replacement.cover));
      const siblingCover = !trHasRealCover && !repHasRealCover ? resolveSiblingCover(tr) : undefined;
      const healedCover = trHasRealCover
        ? tr.cover
        : repHasRealCover
        ? replacement!.cover
        : siblingCover || tr.cover;

      if (replacement) {
        if (
          isLocalTrackDisconnected(tr) ||
          tr.src !== replacement.src ||
          tr.storageUri !== replacement.storageUri ||
          (!trHasRealCover && Boolean(healedCover && !isGenericFallbackCover(healedCover)))
        ) {
          healedCount++;
          return {
            ...tr,
            src: replacement.src,
            storageUri: replacement.storageUri,
            cover: healedCover,
            duration: tr.duration || replacement.duration || 0,
            codec: tr.codec || replacement.codec,
            fileName: tr.fileName || replacement.fileName,
            fileSize: tr.fileSize || replacement.fileSize,
            relativePath: tr.relativePath || replacement.relativePath,
          };
        }
        return tr;
      }

      if (!trHasRealCover && siblingCover) {
        healedCount++;
        return { ...tr, cover: siblingCover };
      }
      return tr;
    };

    // Heal currentTrack, queues, playlists, recentHistory, and merge deduplicated importedTracks
    if (currentTrack && currentTrack.platform === 'local') {
      const healedCurrent = applyHealPatch(currentTrack);
      if (healedCurrent !== currentTrack) setCurrentTrack(healedCurrent);
    }
    setQueue((prev) => (prev.some((t) => t.platform === 'local') ? prev.map(applyHealPatch) : prev));
    setShuffledQueue((prev) => (prev.some((t) => t.platform === 'local') ? prev.map(applyHealPatch) : prev));

    setPlaylists((prev) => {
      if (!prev.some((pl) => pl.tracks.some((t) => t.platform === 'local'))) return prev;
      const next = prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map(applyHealPatch),
      }));
      void savePlaylistsToDb(next);
      return next;
    });

    setRecentHistory((prev) => {
      if (!prev.some((t) => t.platform === 'local')) return prev;
      const next = prev.map(applyHealPatch);
      try {
        localStorage.setItem(
          'melodic_recent',
          JSON.stringify(
            next.map((t) =>
              isPersistentLocalUri(t.storageUri) ? { ...t, src: t.storageUri! } : t
            )
          )
        );
      } catch {
        // Ignore
      }
      return next;
    });

    setImportedTracks((prev) => {
      const healedPrev = prev.map(applyHealPatch);
      const addedIds = new Set(added.map((t) => t.id));
      const addedFiles = new Set(added.map((t) => (t.fileName || '').toLowerCase()).filter(Boolean));
      const remaining = healedPrev.filter(
        (tr) => !addedIds.has(tr.id) && !(tr.platform === 'local' && tr.fileName && addedFiles.has(tr.fileName.toLowerCase()))
      );
      const next = options?.recoverOnly ? [...remaining, ...added] : [...added, ...remaining];
      persistImportedCatalog(next);
      return next;
    });

    const folderCounts = new Map<string, number>();
    added.forEach((tr) => {
      const fName = tr.folder || tr.album;
      if (fName) folderCounts.set(fName, (folderCounts.get(fName) || 0) + 1);
    });
    if (folderCounts.size > 0 && !options?.recoverOnly) {
      setRegisteredFolders((prev) => {
        const next = [...prev];
        folderCounts.forEach((count, name) => {
          const existingIdx = next.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              addedAt: Date.now(),
              lastScannedAt: Date.now(),
              trackCount: count,
              mode: next[existingIdx].mode || 'indexeddb',
            };
          } else {
            next.unshift({
              id: `fld_${hashStableId(name.toLowerCase())}`,
              name,
              source: `/${name}`,
              addedAt: Date.now(),
              lastScannedAt: Date.now(),
              trackCount: count,
              mode: 'indexeddb',
            });
          }
        });
        try {
          localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
    }

    if (options?.recoverOnly) {
      showToast(
        es
          ? `Recuperación lista · ${added.length} audios vinculados${skipped ? ` (${skipped} omitidos)` : ''}`
          : `Recovery complete · ${added.length} local files linked`
      );
    } else {
      showToast(
        es
          ? `Importados: ${added.length}${recoveredCovers ? ` · ${recoveredCovers} portadas` : ''}${recoveredLyrics ? ` · ${recoveredLyrics} letras` : ''}${skipped ? ` · ${skipped} omitidos` : ''}`
          : `Imported: ${added.length}${recoveredCovers ? ` · ${recoveredCovers} covers` : ''}${recoveredLyrics ? ` · ${recoveredLyrics} lyrics` : ''}${skipped ? ` · ${skipped} skipped` : ''}`
      );
    }

    if (options?.autoPlay !== false && !options?.recoverOnly) {
      startPlaybackQueue(added, 0);
    }

    // Fetch crisp official album art in background for local MP3s that had no embedded or folder cover
    if (needsArtworkLookup.length) {
      const lookupBatch = needsArtworkLookup.slice(0, 30);
      (async () => {
        const BATCH = 3;
        for (let i = 0; i < lookupBatch.length; i += BATCH) {
          const group = lookupBatch.slice(i, i + BATCH);
          await Promise.allSettled(
            group.map(async (tr) => {
              try {
                const params = new URLSearchParams();
                if (tr.artist) params.set('artist', tr.artist);
                if (tr.title) params.set('title', tr.title);
                if (tr.album) params.set('album', tr.album);
                let data = await safeApiFetchJson<{ cover?: string | null }>(
                  `/api/artwork?${params.toString()}`,
                  { timeoutMs: 2400 }
                );
                if (!data?.cover) {
                  data = await fetchArtworkClient(tr.artist || '', tr.title || '', tr.album);
                }
                if (data.cover) {
                  patchTrackEverywhere(tr.id, { cover: data.cover });
                }
              } catch {
                // Keep fallback cover if lookup fails
              }
            })
          );
        }
      })();
    }

    return { imported: added, healed: healedCount, skipped };
  };

  const handleLocalAudioFiles = async (
    files: FileList | File[],
    options?: { recoverOnly?: boolean; autoPlay?: boolean }
  ) => {
    const es = resolveLanguage(lang) === 'es';
    const groupName = isAndroidApkRuntime()
      ? es
        ? 'Música seleccionada'
        : 'Selected music'
      : '';
    const fileArr: Array<{ file: File; relativePath: string }> = [];
    const playlistFilesFromZip: File[] = [];
    let zipEncryptedCount = 0;
    let zipTruncated = false;
    let zipFailedCount = 0;

    for (const file of Array.from(files)) {
      if (isZipFileCandidate(file)) {
        try {
          showToast(es ? `Extrayendo ZIP: ${file.name}...` : `Extracting ZIP: ${file.name}...`);
          setLocalScanState({
            active: true,
            scanned: 0,
            total: 0,
            currentFile: file.name,
            skipped: 0,
            mode: options?.recoverOnly ? 'recover' : 'import',
          });
          const extracted = await extractZipMediaEntries(file, {
            includeMedia: true,
            includePlaylists: !options?.recoverOnly,
            onProgress: ({ current, total, fileName }) => {
              setLocalScanState((prev) => ({
                ...prev,
                active: true,
                scanned: current,
                total,
                currentFile: fileName,
              }));
            },
          });
          zipEncryptedCount += extracted.encryptedCount;
          if (extracted.truncatedByLimit) zipTruncated = true;
          extracted.mediaEntries.forEach((entry) => {
            fileArr.push({
              file: entry.file,
              relativePath: groupName ? `${groupName}/${entry.relativePath}` : entry.relativePath,
            });
          });
          extracted.playlistEntries.forEach((entry) => {
            playlistFilesFromZip.push(entry.file);
          });
        } catch {
          zipFailedCount++;
        } finally {
          setLocalScanState((prev) => ({ ...prev, active: false }));
        }
        continue;
      }

      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      fileArr.push({ file, relativePath: rel || (groupName ? `${groupName}/${file.name}` : file.name) });
    }

    if (playlistFilesFromZip.length && !options?.recoverOnly) {
      playlistFilesFromZip.forEach((plFile) => handleImportFile(plFile));
    }

    if (fileArr.length > 0) {
      await ingestLocalFileEntries(fileArr, {
        recoverOnly: options?.recoverOnly,
        mode: options?.recoverOnly ? 'recover' : 'import',
        autoPlay: options?.autoPlay,
      });
    } else if (!playlistFilesFromZip.length) {
      if (zipEncryptedCount > 0) {
        showToast(
          es
            ? 'El archivo ZIP está protegido con contraseña'
            : 'The ZIP archive is password-protected'
        );
      } else if (zipFailedCount > 0) {
        showToast(
          es
            ? 'No se pudo leer el archivo ZIP (puede estar dañado)'
            : 'Could not read ZIP archive (it may be corrupted)'
        );
      } else {
        showToast(
          es
            ? 'No se encontraron archivos multimedia compatibles'
            : 'No compatible media files found'
        );
      }
    }

    if (zipTruncated) {
      showToast(
        es
          ? 'ZIP muy grande: se alcanzó el límite seguro de extracción'
          : 'Large ZIP: safe extraction limit reached'
      );
    }
  };

  const collectDirectoryEntries = async (
    dirHandle: FileSystemDirectoryHandle,
    folderId: string
  ): Promise<{ collected: StagedLocalFileEntry[]; readErrors: number }> => {
    const collected: StagedLocalFileEntry[] = [];
    let readErrors = 0;

    const walkDir = async (handle: FileSystemDirectoryHandle, prefix: string) => {
      type IterHandle = FileSystemDirectoryHandle & {
        values?: () => AsyncIterable<FileSystemHandle>;
      };
      const iter = (handle as IterHandle).values?.();
      if (!iter) return;
      for await (const entry of iter) {
        try {
          if (entry.kind === 'directory') {
            await walkDir(entry as FileSystemDirectoryHandle, `${prefix}/${entry.name}`);
          } else if (entry.kind === 'file') {
            const fh = entry as FileSystemFileHandle;
            if (!/\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv|jpe?g|jfif|png|webp|gif|bmp|avif|svg|ico|tiff?|lrc|txt|vtt|srt|zip)$/i.test(entry.name)) continue;
            const file = await fh.getFile();
            if (isZipFileCandidate(file)) {
              const extracted = await extractZipMediaEntries(file, {
                includeMedia: true,
                includePlaylists: false,
              });
              extracted.mediaEntries.forEach((zEntry) => {
                collected.push({
                  file: zEntry.file,
                  relativePath: `${prefix}/${zEntry.relativePath}`,
                  folderId,
                  rootFolderName: dirHandle.name,
                });
              });
            } else if (isAudioFileCandidate(file) || isImageFileCandidate(file) || isLyricsFileCandidate(file)) {
              collected.push({
                file,
                relativePath: `${prefix}/${entry.name}`,
                folderId,
                rootFolderName: dirHandle.name,
                fileHandle: fh,
              });
            }
          }
        } catch {
          readErrors++;
        }
      }
    };

    await walkDir(dirHandle, dirHandle.name);
    return { collected, readErrors };
  };

  const scanDirectoryHandle = async (
    dirHandle: FileSystemDirectoryHandle,
    folderId: string,
    mode: 'import' | 'rescan' = 'import',
    precollected?: StagedLocalFileEntry[]
  ) => {
    let collected = precollected;
    let readErrors = 0;
    if (!collected) {
      const scanned = await collectDirectoryEntries(dirHandle, folderId);
      collected = scanned.collected;
      readErrors = scanned.readErrors;
    }

    const result = await ingestLocalFileEntries(collected, {
      mode,
      autoPlay: mode === 'import',
    });

    const folderRec = {
      id: folderId,
      name: dirHandle.name,
      source: `/${dirHandle.name}`,
      handle: dirHandle,
      addedAt: Date.now(),
      lastScannedAt: Date.now(),
      trackCount: result.imported.length,
    };
    await saveFolderHandleRecord(folderRec);
    setRegisteredFolders((prev) => {
      const nextEntry: RegisteredFolder = {
        id: folderId,
        name: dirHandle.name,
        source: `/${dirHandle.name}`,
        addedAt: folderRec.addedAt,
        lastScannedAt: folderRec.lastScannedAt,
        trackCount: result.imported.length,
        mode: 'handle',
        needsPermission: false,
      };
      const next = [nextEntry, ...prev.filter((f) => f.id !== folderId)];
      try {
        localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    if (readErrors > 0) {
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Escaneo completo (${readErrors} archivos protegidos omitidos)`
          : `Scan complete (${readErrors} protected files skipped)`
      );
    }
  };

  const syncAndroidDeviceAudio = useCallback(
    async (requestPermission: boolean): Promise<{ granted: boolean; count: number }> => {
      const es = resolveLanguage(lang) === 'es';
      setLocalScanState({
        active: true,
        scanned: 0,
        total: 0,
        currentFile: es ? 'Escaneando almacenamiento...' : 'Scanning device storage...',
        skipped: 0,
        mode: 'rescan',
      });
      try {
        const res = await scanAndroidDeviceAudio({ requestPermission });
        if (!res.granted) {
          if (requestPermission) {
            showToast(
              es
                ? 'Permiso de audio requerido para cargar tus canciones'
                : 'Audio permission required to load your songs'
            );
          }
          return { granted: false, count: 0 };
        }

        const scanned = res.tracks;
        const scannedById = new Map(scanned.map((t) => [t.id, t]));

        setImportedTracks((prev) => {
          const prevById = new Map(prev.map((t) => [t.id, t]));
          const mergedScanned = scanned.map((tr) => {
            const old = prevById.get(tr.id);
            if (!old) return tr;
            const keepOldCover =
              old.cover &&
              !isGenericFallbackCover(old.cover) &&
              !/^http:\/\/127\.0\.0\.1:\d+\/local-art/.test(old.cover);
            return {
              ...tr,
              cover: keepOldCover ? old.cover : tr.cover,
            };
          });
          const nonMediaStore = prev.filter(
            (t) => !t.storageUri?.startsWith('mediastore://') && !scannedById.has(t.id)
          );
          const next = [...mergedScanned, ...nonMediaStore];
          persistImportedCatalog(next);
          return next;
        });

        const folderCounts = new Map<string, number>();
        scanned.forEach((tr) => {
          const fName = tr.folder || 'Music';
          folderCounts.set(fName, (folderCounts.get(fName) || 0) + 1);
        });
        if (folderCounts.size > 0) {
          setRegisteredFolders((prev) => {
            const nonAndroid = prev.filter((f) => !f.id.startsWith('msfld_'));
            // Single grouped entry (like a picked folder on web); subfolders are browsed in the tree
            const androidFolders: RegisteredFolder[] = [
              {
                id: 'msfld_all',
                name: es ? 'Música del dispositivo' : 'Device music',
                source: es ? 'Almacenamiento interno' : 'Internal storage',
                addedAt: Date.now(),
                lastScannedAt: Date.now(),
                trackCount: scanned.length,
                mode: 'handle',
                needsPermission: false,
              },
            ];
            const next = [...androidFolders, ...nonAndroid];
            try {
              localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
        }

        if (requestPermission) {
          showToast(
            scanned.length
              ? es
                ? `Canciones cargadas: ${scanned.length}`
                : `Device songs loaded: ${scanned.length}`
              : es
              ? 'No se encontraron archivos de audio en el dispositivo'
              : 'No audio files found on device'
          );
        }
        return { granted: true, count: scanned.length };
      } finally {
        setLocalScanState((prev) => ({ ...prev, active: false }));
      }
    },
    [lang, persistImportedCatalog, showToast]
  );

  useEffect(() => {
    syncAndroidDeviceAudioRef.current = syncAndroidDeviceAudio;
  }, [syncAndroidDeviceAudio]);

  const importAndroidMediaStoreTracksInBackground = useCallback(
    async (
      selectedTracks: ExternalSafTrack[],
      safMeta?: { treeUri: string; treeName: string }
    ) => {
      if (!selectedTracks.length) return;
      const es = resolveLanguage(lang) === 'es';
      const cleanedTracks: Track[] = selectedTracks.map(
        ({ hasSidecarCover: _h, lyricsUri: _lu, lyricsFileName: _lf, ...rest }) => rest
      );
      const selectedById = new Map(cleanedTracks.map((t) => [t.id, t]));

      // Add selected tracks immediately so they appear right away
      setImportedTracks((prev) => {
        const prevById = new Map(prev.map((t) => [t.id, t]));
        const mergedSelected = cleanedTracks.map((tr) => {
          const old = prevById.get(tr.id);
          if (!old) return tr;
          const keepOldCover =
            old.cover &&
            !isGenericFallbackCover(old.cover) &&
            !/^http:\/\/127\.0\.0\.1:\d+\/(local-art|saf-art)/.test(old.cover);
          return { ...tr, cover: keepOldCover ? old.cover : tr.cover };
        });
        const rest = prev.filter((t) => !selectedById.has(t.id));
        const next = [...mergedSelected, ...rest];
        persistImportedCatalog(next);
        return next;
      });

      const folderNames = new Set(cleanedTracks.map((t) => t.folder || 'Music'));
      setRegisteredFolders((prev) => {
        if (safMeta?.treeUri) {
          const folderId = `saf_${hashStableId(safMeta.treeUri)}`;
          const entry: RegisteredFolder = {
            id: folderId,
            name: safMeta.treeName || (es ? 'Carpeta externa' : 'External folder'),
            source: es
              ? `${folderNames.size} subcarpetas externas`
              : `${folderNames.size} external subfolders`,
            addedAt: Date.now(),
            lastScannedAt: Date.now(),
            trackCount: cleanedTracks.length,
            mode: 'handle',
            needsPermission: false,
          };
          const next = [entry, ...prev.filter((f) => f.id !== folderId)];
          try {
            localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        }
        const nonMs = prev.filter((f) => !f.id.startsWith('msfld_'));
        const entry: RegisteredFolder = {
          id: 'msfld_all',
          name:
            folderNames.size === 1
              ? Array.from(folderNames)[0]
              : es
              ? 'Música del dispositivo'
              : 'Device music',
          source:
            folderNames.size === 1
              ? `/${Array.from(folderNames)[0]}`
              : es
              ? `${folderNames.size} carpetas seleccionadas`
              : `${folderNames.size} selected folders`,
          addedAt: Date.now(),
          lastScannedAt: Date.now(),
          trackCount: cleanedTracks.length,
          mode: 'handle',
          needsPermission: false,
        };
        const next = [entry, ...nonMs];
        try {
          localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      // Enrich extended ID3 metadata & external sidecar lyrics in background chunks
      setLocalScanState({
        active: true,
        scanned: 0,
        total: selectedTracks.length,
        currentFile: selectedTracks[0]?.title || selectedTracks[0]?.fileName || '',
        skipped: 0,
        mode: 'import',
      });

      let enrichedMeta = 0;
      let extractedCodecs = 0;
      let recoveredCovers = 0;
      let recoveredLyrics = 0;
      const needsArtworkLookup: Array<{ id: string; artist: string; title: string; album?: string }> = [];
      const CHUNK = 4;

      try {
        for (let i = 0; i < selectedTracks.length; i += CHUNK) {
          const slice = selectedTracks.slice(i, i + CHUNK);
          await Promise.allSettled(
            slice.map(async (tr) => {
              const rawStorage = String(tr.storageUri || '');
              let meta = null;
              let lyr = null;

              if (rawStorage.startsWith('content://')) {
                [meta, lyr] = await Promise.all([
                  fetchAndroidSafMeta(rawStorage),
                  tr.lyricsUri
                    ? fetchAndroidSafLyrics(tr.lyricsUri, tr.lyricsFileName || tr.fileName)
                    : Promise.resolve(null),
                ]);
              } else {
                const uriMatch = rawStorage.match(/^mediastore:\/\/(\d+)/);
                const mediaStoreId = uriMatch ? Number(uriMatch[1]) : -1;
                if (!Number.isFinite(mediaStoreId) || mediaStoreId < 0) return;
                [meta, lyr] = await Promise.all([
                  fetchAndroidLocalMeta(mediaStoreId),
                  fetchAndroidLocalLyrics(mediaStoreId),
                ]);
              }

              const hasLocalCover = Boolean(
                tr.hasSidecarCover || meta?.hasEmbeddedCover || meta?.sidecarCoverFile
              );
              if (hasLocalCover) {
                recoveredCovers++;
              } else if (needsArtworkLookup.length < 30) {
                needsArtworkLookup.push({
                  id: tr.id,
                  artist: meta?.artist || tr.artist || '',
                  title: meta?.title || tr.title || '',
                  album: meta?.album || tr.album,
                });
              }

              if (meta) {
                const patch: Partial<Track> = {};
                if (meta.title) patch.title = meta.title;
                if (meta.artist) patch.artist = meta.artist;
                if (meta.album) patch.album = meta.album;
                if (meta.albumArtist) patch.albumArtist = meta.albumArtist;
                if (meta.genre) patch.genre = meta.genre;
                if (meta.year) patch.year = meta.year;
                if (meta.composer) patch.composer = meta.composer;
                if (meta.trackNumber) patch.trackNumber = meta.trackNumber;
                if (meta.discNumber) patch.discNumber = meta.discNumber;
                if (meta.mimeType) patch.mime = meta.mimeType;
                if (meta.codec) {
                  patch.codec = meta.codec;
                  extractedCodecs++;
                }
                if (meta.duration && meta.duration > 0 && !tr.duration) patch.duration = meta.duration;
                if (Object.keys(patch).length > 0) {
                  patchTrackEverywhere(tr.id, patch);
                  enrichedMeta++;
                }
              }

              if (lyr?.raw) {
                await saveCustomTrackLyrics(tr.id, lyr.raw, lyr.fileName || tr.fileName);
                recoveredLyrics++;
              }
            })
          );

          setLocalScanState((prev) => ({
            ...prev,
            scanned: Math.min(selectedTracks.length, i + slice.length),
            currentFile: slice[slice.length - 1]?.title || prev.currentFile,
          }));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      } finally {
        setLocalScanState((prev) => ({ ...prev, active: false }));
      }

      // Fetch crisp official album art in background for external tracks lacking embedded/sidecar covers
      if (needsArtworkLookup.length) {
        (async () => {
          const BATCH = 3;
          for (let i = 0; i < needsArtworkLookup.length; i += BATCH) {
            const group = needsArtworkLookup.slice(i, i + BATCH);
            await Promise.allSettled(
              group.map(async (item) => {
                try {
                  const params = new URLSearchParams();
                  if (item.artist) params.set('artist', item.artist);
                  if (item.title) params.set('title', item.title);
                  if (item.album) params.set('album', item.album);
                  let data = await safeApiFetchJson<{ cover?: string | null }>(
                    `/api/artwork?${params.toString()}`,
                    { timeoutMs: 2400 }
                  );
                  if (!data?.cover) {
                    data = await fetchArtworkClient(item.artist, item.title, item.album);
                  }
                  if (data?.cover) {
                    patchTrackEverywhere(item.id, { cover: data.cover });
                  }
                } catch {
                  // Keep fallback cover if lookup fails
                }
              })
            );
          }
        })();
      }

      showToast(
        es
          ? `Importados: ${selectedTracks.length}${extractedCodecs ? ` · ${extractedCodecs} códecs` : enrichedMeta ? ` · ${enrichedMeta} ID3` : ''}${recoveredCovers ? ` · ${recoveredCovers} portadas` : ''}${recoveredLyrics ? ` · ${recoveredLyrics} letras` : ''}`
          : `Imported: ${selectedTracks.length}${extractedCodecs ? ` · ${extractedCodecs} codecs` : enrichedMeta ? ` · ${enrichedMeta} tags` : ''}${recoveredCovers ? ` · ${recoveredCovers} covers` : ''}${recoveredLyrics ? ` · ${recoveredLyrics} lyrics` : ''}`
      );
    },
    [lang, persistImportedCatalog, showToast]
  );

  const pickExternalFolderIntoTree = async () => {
    const es = resolveLanguage(lang) === 'es';
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (picker && !isAndroidApkRuntime()) {
      try {
        const dirHandle = await picker({ mode: 'read' });
        const folderId = `fs_${hashStableId(dirHandle.name.toLowerCase())}`;
        showToast(es ? `Leyendo carpeta ${dirHandle.name}…` : `Reading folder ${dirHandle.name}…`);
        const { collected } = await collectDirectoryEntries(dirHandle, folderId);
        if (!collected.length) {
          showToast(
            es
              ? 'No se encontraron audios, portadas ni letras en esa carpeta'
              : 'No audio, cover, or lyrics files found in that folder'
          );
          return;
        }
        setStagedFolderEntries(collected);
        setStagedFolderMeta({ folderId, name: dirHandle.name, handle: dirHandle });
        setFolderPickerOpen(true);
        return;
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name || '';
        if (name === 'AbortError') return;
        // Fallback to <input webkitdirectory>
      }
    }

    if (audioFolderImportRef.current) {
      audioFolderImportRef.current.click();
    } else {
      audioImportRef.current?.click();
    }
  };

  const handleStagePickedFiles = (files: FileList | File[], isFolderPick: boolean) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    const es = resolveLanguage(lang) === 'es';
    const mapped: StagedLocalFileEntry[] = arr
      .filter((f) => isAudioFileCandidate(f) || isImageFileCandidate(f) || isLyricsFileCandidate(f))
      .map((file) => {
        const rel =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
          (isFolderPick ? file.name : `${es ? 'Archivos seleccionados' : 'Selected files'}/${file.name}`);
        return {
          file,
          relativePath: rel,
        };
      });

    if (!mapped.length) {
      // Fall back to regular handler (supports ZIP / playlists)
      void handleLocalAudioFiles(arr);
      return;
    }

    const firstRel = mapped[0]?.relativePath || '';
    const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : undefined;
    setStagedFolderEntries((prev) => [...prev, ...mapped]);
    setStagedFolderMeta((prev) =>
      prev?.name ? prev : rootName ? { name: rootName } : null
    );
    setFolderPickerOpen(true);
  };

  const handlePowerampFolderImport = async () => {
    setFolderPickerOpen(true);
  };

  const handleRescanPowerampFolders = async () => {
    if (isAndroidApkRuntime()) {
      setFolderPickerOpen(true);
      return;
    }

    const es = resolveLanguage(lang) === 'es';
    const records = await loadFolderHandleRecords();
    if (!records.length) {
      if (importedTracks.some((t) => t.platform === 'local')) {
        handleRescanLibrary();
      } else {
        await handlePowerampFolderImport();
      }
      return;
    }

    let rescannedFolders = 0;
    for (const rec of records) {
      try {
        const permHandle = rec.handle as FileSystemDirectoryHandle & {
          queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
          requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
        };
        let perm: PermissionState = 'granted';
        if (permHandle.queryPermission) {
          perm = await permHandle.queryPermission({ mode: 'read' });
          if (perm !== 'granted' && permHandle.requestPermission) {
            perm = await permHandle.requestPermission({ mode: 'read' });
          }
        }
        if (perm === 'granted') {
          await scanDirectoryHandle(rec.handle, rec.id, 'rescan');
          rescannedFolders++;
        }
      } catch {
        // Continue next folder
      }
    }

    if (!rescannedFolders) {
      showToast(
        es
          ? 'Permiso de carpeta requerido · selecciona tu carpeta para re-escanear'
          : 'Folder permission required · pick your folder to rescan'
      );
      await handlePowerampFolderImport();
    }
  };

  const handleReauthorizeFolder = async (folderId: string) => {
    const records = await loadFolderHandleRecords();
    const rec = records.find((r) => r.id === folderId);
    if (!rec) {
      await handlePowerampFolderImport();
      return;
    }
    try {
      const permHandle = rec.handle as FileSystemDirectoryHandle & {
        requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
      };
      const perm = permHandle.requestPermission
        ? await permHandle.requestPermission({ mode: 'read' })
        : 'granted';
      if (perm === 'granted') {
        await scanDirectoryHandle(rec.handle, rec.id, 'rescan');
      } else {
        await handlePowerampFolderImport();
      }
    } catch {
      await handlePowerampFolderImport();
    }
  };

  const handleRecoverLocalPlayback = async () => {
    const es = resolveLanguage(lang) === 'es';
    // Step 1: Attempt silent / permission-based recovery from IndexedDB & mounted FileSystemHandles
    const [localDbTracks, dlTracks, folderRecords] = await Promise.all([
      loadLocalAudioTracks(),
      loadOfflineDownloads(),
      loadFolderHandleRecords(),
    ]);

    const pool = [...localDbTracks, ...dlTracks];
    if (pool.length) {
      const byId = new Map(pool.map((t) => [t.id, t]));
      const byFile = new Map(
        pool.filter((t) => t.fileName).map((t) => [t.fileName!.toLowerCase(), t])
      );
      const byTitle = new Map(
        pool.map((t) => [normalizeAudioMatchText(t.title), t])
      );
      let restoredCount = 0;

      const tryRestore = (tr: Track): Track => {
        if (tr.platform !== 'local' || !isLocalTrackDisconnected(tr)) return tr;
        const hit =
          byId.get(tr.id) ||
          (tr.fileName ? byFile.get(tr.fileName.toLowerCase()) : undefined) ||
          byTitle.get(normalizeAudioMatchText(tr.title));
        if (!hit) return tr;
        restoredCount++;
        return {
          ...tr,
          src: hit.src,
          storageUri: hit.storageUri,
          cover: tr.cover && !tr.cover.startsWith('data:image/svg') ? tr.cover : hit.cover,
          duration: tr.duration || hit.duration || 0,
        };
      };

      setImportedTracks((prev) => {
        const next = prev.map(tryRestore);
        persistImportedCatalog(next);
        return next;
      });
      setPlaylists((prev) => {
        const next = prev.map((pl) => ({ ...pl, tracks: pl.tracks.map(tryRestore) }));
        void savePlaylistsToDb(next);
        return next;
      });
      setRecentHistory((prev) => prev.map(tryRestore));

      if (restoredCount > 0) {
        showToast(
          es
            ? `Se restauraron ${restoredCount} pistas locales automáticamente`
            : `Automatically restored ${restoredCount} local tracks`
        );
        return;
      }
    }

    // Step 2: Try mounted Poweramp directory handles or Android MediaStore scan
    if (isAndroidApkRuntime()) {
      audioRecoverRef.current?.click();
      return;
    }

    if (folderRecords.length) {
      await handleRescanPowerampFolders();
      return;
    }

    // Step 3: Prompt user to select MP3/audio files from internal storage (works reliably on Android & desktop)
    showToast(
      es
        ? 'Selecciona tus archivos MP3/audio de almacenamiento interno para re-vincularlos'
        : 'Select your local audio files to re-link playback'
    );
    audioRecoverRef.current?.click();
  };

  const collectDroppedFiles = async (dataTransfer: DataTransfer): Promise<File[]> => {
    const items = Array.from(dataTransfer.items || []);
    type EntryLike = {
      isFile: boolean;
      isDirectory: boolean;
      file?: (cb: (f: File) => void) => void;
      createReader?: () => { readEntries: (cb: (entries: EntryLike[]) => void) => void };
      fullPath?: string;
    };
    const entries = items
      .map((it) => (it as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry?.())
      .filter((e): e is EntryLike => !!e);

    if (!entries.length) {
      return Array.from(dataTransfer.files || []);
    }

    const collected: File[] = [];
    const walkEntry = async (entry: EntryLike): Promise<void> => {
      if (entry.isFile && entry.file) {
        const file = await new Promise<File | null>((resolve) => {
          entry.file?.((f) => resolve(f));
        });
        if (file) {
          if (!((file as File & { webkitRelativePath?: string }).webkitRelativePath) && entry.fullPath) {
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: entry.fullPath.replace(/^\/+/, ''),
              });
            } catch {
              // Ignore readonly property
            }
          }
          collected.push(file);
        }
      } else if (entry.isDirectory && entry.createReader) {
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise<EntryLike[]>((resolve) => {
            reader.readEntries((list) => resolve(list || []));
          });
          if (!batch.length) break;
          for (const child of batch) {
            await walkEntry(child);
          }
        }
      }
    };

    for (const entry of entries) {
      await walkEntry(entry);
    }
    return collected.length ? collected : Array.from(dataTransfer.files || []);
  };

  const buildBackupData = () => ({
    app: 'Melodic',
    version: '2.0.8',
    exportedAt: Date.now(),
    likedTrackIds: [...likedTrackIds],
    playlists,
    importedArtists,
    registeredFolders,
    settings: {
      lang,
      accentColor,
      playerLayout,
      playerBg,
      visualizerEnabled,
      showPlatformTag,
      restoreMode,
      insertPos,
      continueQueue,
      prefs,
      audioSettings,
      displaySettings,
      streamingSettings,
      eq: {
        enabled: eqEnabled,
        preset: eqPreset,
        gains: eqGains,
        preamp: eqPreamp,
      },
    },
  });

  const handleExportData = () => {
    const es = resolveLanguage(lang) === 'es';
    try {
      const data = buildBackupData();
      const fileName = `Melodic_Backup_${Date.now()}.json`;
      void saveBackupWithFolderSupport(data, fileName)
        .then((res) => {
          if (res.cancelled) return;
          if (res.error && !res.savedToFolder && !res.location) {
            showToast(es ? `No se pudo exportar la copia: ${res.error}` : `Could not export backup: ${res.error}`);
            return;
          }
          showToast(
            res.savedToFolder
              ? es
                ? `Copia guardada en "${res.location}"`
                : `Backup saved to "${res.location}"`
              : es
              ? `Copia guardada en Descargas: ${res.fileName}`
              : `Backup saved to Downloads: ${res.fileName}`
          );
        })
        .catch(() => {
          showToast(es ? 'Error al exportar la copia de seguridad' : 'Error exporting backup');
        });
    } catch {
      showToast(es ? 'Error al preparar la copia de seguridad' : 'Error preparing backup');
    }
  };

  const handleRestoreBackupFile = (file: File) => {
    const es = resolveLanguage(lang) === 'es';
    const reader = new FileReader();
    reader.onerror = () => {
      showToast(es ? 'No se pudo leer el archivo de copia' : 'Could not read backup file');
    };
    reader.onload = (e) => {
      try {
        const rawResult = e.target?.result;
        const decoded =
          rawResult instanceof ArrayBuffer ? decodePlaylistBuffer(rawResult) : String(rawResult || '');
        const clean = stripJsonBom(decoded);
        if (!clean.trim()) {
          showToast(es ? 'El archivo de copia está vacío' : 'Backup file is empty');
          return;
        }
        const parsed: unknown = JSON.parse(clean);
        const ok = applyBackupPayload(parsed, derivePlaylistNameFromFile(file.name, 'Imported Playlist'));
        if (!ok) {
          showToast(es ? 'Archivo de copia inválido o sin datos de Melodic' : 'Invalid backup file or missing Melodic data');
          return;
        }
        showToast(es ? 'Copia restaurada' : 'Backup restored');
      } catch {
        showToast(es ? 'Archivo de copia inválido' : 'Invalid backup file');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleRescanLibrary = useCallback(() => {
    if (isAndroidApkRuntime()) {
      audioImportRef.current?.click();
      return;
    }
    setImportedTracks((prev) => {
      const next = prev.map((t) => ({ ...t, cover: resolveTrackCover(t) }));
      persistImportedCatalog(next);
      return next;
    });
    showToast(
      resolveLanguage(lang) === 'es'
        ? `Biblioteca reescaneada · ${allTracks.length} canciones`
        : `Library rescanned · ${allTracks.length} tracks`
    );
  }, [allTracks.length, lang, persistImportedCatalog, showToast, syncAndroidDeviceAudio]);

  const handleCleanupLibrary = useCallback(() => {
    let removed = hiddenTrackIds.size + hiddenAlbumKeys.size;
    setHiddenTrackIds(new Set());
    localStorage.removeItem('melodic_hidden_ids');
    setHiddenAlbumKeys(new Set());
    localStorage.removeItem('melodic_hidden_albums');
    setRecentHistory((prev) => {
      const filtered = prev.filter(
        (t) => t?.id && (isPersistentLocalUri(t.storageUri) || (t.src && !String(t.src).startsWith('blob:')))
      );
      removed += prev.length - filtered.length;
      localStorage.setItem('melodic_recent', JSON.stringify(filtered));
      return filtered;
    });
    setImportedTracks((prev) => {
      const seen = new Set<string>();
      const deduped = prev.filter((t) => {
        if (!t?.id || seen.has(t.id)) {
          removed++;
          return false;
        }
        seen.add(t.id);
        return true;
      });
      persistImportedCatalog(deduped);
      return deduped;
    });
    showToast(
      resolveLanguage(lang) === 'es'
        ? `Limpieza completada (${removed} entradas)`
        : `Library cleanup complete (${removed} entries)`
    );
  }, [hiddenTrackIds.size, hiddenAlbumKeys.size, lang, persistImportedCatalog, showToast]);

  const duplicateSummary = useMemo(() => {
    if (activeTab !== 'library' && activeTab !== 'settings') {
      return EMPTY_DUPLICATE_SCAN;
    }
    return scanLibraryDuplicates({
      importedTracks,
      offlineDownloads,
      recentHistory,
      playlists,
      likedTrackIds,
    });
  }, [activeTab, importedTracks, offlineDownloads, recentHistory, playlists, likedTrackIds]);

  const handleCleanDuplicates = useCallback(() => {
    const scan = scanLibraryDuplicates({
      importedTracks,
      offlineDownloads,
      recentHistory,
      playlists,
      likedTrackIds,
    });
    if (scan.totalRemovable === 0) {
      showToast(
        resolveLanguage(lang) === 'es'
          ? 'No se encontraron canciones duplicadas'
          : 'No duplicate tracks found'
      );
      return;
    }

    if (scan.libraryRemoved > 0) {
      setImportedTracks((prev) => {
        const seen = new Set<string>();
        const next: Track[] = [];
        for (const tr of prev) {
          if (!tr?.id) continue;
          const targetId = scan.remapIds.get(tr.id) || tr.id;
          if (seen.has(targetId)) continue;
          seen.add(targetId);
          next.push(scan.canonicalById.get(targetId) || tr);
        }
        persistImportedCatalog(next);
        return next;
      });
    }

    if (scan.downloadsRemoved > 0) {
      setOfflineDownloads((prev) => {
        const seen = new Set<string>();
        const next: Track[] = [];
        for (const tr of prev) {
          if (!tr?.id) continue;
          const targetId = scan.remapIds.get(tr.id) || tr.id;
          if (seen.has(targetId)) continue;
          seen.add(targetId);
          next.push(tr);
        }
        return next;
      });
    }

    if (scan.recentRemoved > 0) {
      setRecentHistory((prev) => {
        const seen = new Set<string>();
        const next: Track[] = [];
        for (const tr of prev) {
          if (!tr?.id) continue;
          const targetId = scan.remapIds.get(tr.id) || tr.id;
          if (seen.has(targetId)) continue;
          seen.add(targetId);
          next.push(scan.canonicalById.get(targetId) || tr);
        }
        try {
          localStorage.setItem('melodic_recent', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
    }

    if (scan.playlistChanges.length > 0) {
      const changeMap = new Map(scan.playlistChanges.map((c) => [c.playlistId, c.tracks]));
      setPlaylists((prev) => {
        const next = prev.map((pl) => {
          const updated = changeMap.get(pl.id);
          return updated ? { ...pl, tracks: updated } : pl;
        });
        void savePlaylistsToDb(next);
        return next;
      });
    }

    if (scan.remapIds.size > 0) {
      setLikedTrackIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        scan.remapIds.forEach((keepId, dupId) => {
          if (next.has(dupId)) {
            next.delete(dupId);
            next.add(keepId);
            changed = true;
          }
        });
        if (changed) {
          try {
            localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
          } catch {
            // Ignore storage error
          }
          return next;
        }
        return prev;
      });

      setCustomCovers((prev) => {
        let changed = false;
        const next = { ...prev };
        scan.remapIds.forEach((keepId, dupId) => {
          if (next[dupId] && !next[keepId]) {
            next[keepId] = next[dupId];
            changed = true;
          }
        });
        if (changed) {
          void saveKv('custom_covers_v1', next);
          return next;
        }
        return prev;
      });
    }

    const removed = scan.totalRemovable;
    showToast(
      resolveLanguage(lang) === 'es'
        ? removed === 1
          ? 'Se eliminó 1 canción duplicada'
          : `Se eliminaron ${removed} canciones duplicadas`
        : removed === 1
        ? 'Removed 1 duplicate track'
        : `Removed ${removed} duplicate tracks`
    );
  }, [importedTracks, offlineDownloads, recentHistory, playlists, likedTrackIds, lang, persistImportedCatalog, showToast]);

  const handleResetSelectedDefaults = useCallback(
    (cats: { audio: boolean; display: boolean; playback: boolean; library: boolean }) => {
      if (cats.audio) {
        setAudioSettings((prev) => {
          const next: AudioEngineSettings = {
            ...DEFAULT_AUDIO_SETTINGS,
            monoPlayback: cats.playback ? false : prev.monoPlayback,
            stereoSwap: cats.playback ? false : prev.stereoSwap,
            process64Bit: cats.playback ? false : prev.process64Bit,
            extendedFlags: cats.playback ? false : prev.extendedFlags,
            playNextFolder: cats.playback ? false : prev.playNextFolder,
            audioFocus: cats.playback ? 'duck' : prev.audioFocus,
          };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
        setEqEnabled(false);
        audioEngine.setEqEnabled(false);
        setEqPreset('flat');
        audioEngine.setPreset('flat');
        setEqGains([...audioEngine.customGains]);
        setEqPreamp(0);
        audioEngine.setPreampDb(0);
      } else if (cats.playback) {
        setAudioSettings((prev) => {
          const next: AudioEngineSettings = {
            ...prev,
            monoPlayback: false,
            stereoSwap: false,
            process64Bit: false,
            extendedFlags: false,
            playNextFolder: false,
            audioFocus: 'duck',
          };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
      }
      if (cats.display) {
        setDisplaySettings(DEFAULT_DISPLAY_SETTINGS);
        localStorage.setItem('melodic_display_settings', JSON.stringify(DEFAULT_DISPLAY_SETTINGS));
        setAccentColor('#f59e0b');
        setCustomBg('');
        setResolvedCustomBg('');
        localStorage.removeItem('melodic_custom_bg');
        void clearCustomVisualBlob('app_bg');
        setHomeHero('');
        setResolvedHomeHero('');
        localStorage.removeItem('melodic_home_hero');
        void clearCustomVisualBlob('home_hero');
        setHeaderBanner('');
        setResolvedHeaderBanner('');
        localStorage.removeItem('melodic_header_banner');
        void clearCustomVisualBlob('home_header');
        setPlayerBg('tint');
        localStorage.setItem('melodic_player_bg', 'tint');
        setVisualizerEnabled(true);
        localStorage.setItem('melodic_visualizer', '1');
      }
      if (cats.library) {
        setStreamingSettings(DEFAULT_STREAMING_SETTINGS);
        localStorage.setItem('melodic_streaming_settings', JSON.stringify(DEFAULT_STREAMING_SETTINGS));
        setRegisteredFolders([]);
        localStorage.removeItem('melodic_registered_folders');
      }
      showToast(resolveLanguage(lang) === 'es' ? 'Ajustes restablecidos' : 'Selected settings reset');
    },
    [lang, showToast]
  );

  const handlePullToRefresh = useCallback(async () => {
    if (isPullRefreshing) return;
    setIsPullRefreshing(true);
    setPullDistance(56);
    pullDistanceRef.current = 56;
    const startedAt = Date.now();
    const es = resolveLanguage(lang) === 'es';

    try {
      setRefreshTick((n) => n + 1);

      // 1. Sync any enabled streaming plugins in the background
      const activePlugins = (streamingSettings.plugins || []).filter((p) => p.enabled);
      if (activePlugins.length > 0) {
        const pluginResults = await Promise.all(
          activePlugins.map(async (plg) => ({ plg, res: await syncStreamingPlugin(plg) }))
        );
        const collectedFromPlugins: Track[] = [];
        const updatedStats = new Map<string, { count: number; syncedAt: number }>();
        for (const { plg, res } of pluginResults) {
          if (res.ok && res.tracks.length > 0) {
            collectedFromPlugins.push(...res.tracks);
            updatedStats.set(plg.id, { count: res.tracks.length, syncedAt: Date.now() });
          }
        }
        if (collectedFromPlugins.length > 0) {
          setImportedTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const fresh = collectedFromPlugins.filter((t) => !seen.has(t.id));
            if (!fresh.length) return prev;
            const next = [...fresh, ...prev];
            persistImportedCatalog(next);
            return next;
          });
        }
        if (updatedStats.size > 0) {
          setStreamingSettings((prev) => {
            const next: StreamingSettings = {
              ...prev,
              plugins: (prev.plugins || []).map((p) => {
                const st = updatedStats.get(p.id);
                return st ? { ...p, trackCount: st.count, lastSyncAt: st.syncedAt } : p;
              }),
            };
            try {
              localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
        }
      }

      // 2. Active-tab specific refresh
      if (detailStack.length === 0 && activeTab === 'home') {
        await loadMultimediaCatalog(true);
        if (loadYtmCookie()) {
          window.dispatchEvent(new CustomEvent('melodic-ytm-sync-request'));
        }
      } else if (detailStack.length === 0 && activeTab === 'library') {
        if (isAndroidApkRuntime()) {
          await syncAndroidDeviceAudioRef.current?.(false);
        } else if (registeredFolders.length > 0) {
          await handleRescanPowerampFolders();
        } else {
          await loadMultimediaCatalog(true);
        }
      } else if (detailStack.length === 0 && activeTab === 'search') {
        if (searchQuery.trim().length >= 2) {
          setSearchRefreshTick((n) => n + 1);
        } else {
          await loadMultimediaCatalog(true);
        }
      } else if (detailStack.length === 0 && activeTab === 'streaming') {
        if (activePlugins.length === 0) {
          await loadMultimediaCatalog(false);
        }
      } else {
        await loadMultimediaCatalog(false);
      }

      const elapsed = Date.now() - startedAt;
      if (elapsed < 420) {
        await new Promise((r) => window.setTimeout(r, 420 - elapsed));
      }

      if (detailStack.length === 0 && activeTab === 'home') {
        showToast(es ? 'Página principal actualizada' : 'Home refreshed');
      } else if (detailStack.length === 0 && activeTab === 'library') {
        showToast(es ? 'Biblioteca actualizada' : 'Library refreshed');
      } else if (detailStack.length === 0 && activeTab === 'search') {
        showToast(es ? 'Búsqueda actualizada' : 'Search refreshed');
      } else if (detailStack.length === 0 && activeTab === 'streaming') {
        showToast(es ? 'Streaming actualizado' : 'Streaming refreshed');
      } else {
        showToast(es ? 'Actualizado' : 'Refreshed');
      }
    } finally {
      setIsPullRefreshing(false);
      pullDistanceRef.current = 0;
      setPullDistance(0);
    }
  }, [
    activeTab,
    detailStack.length,
    isPullRefreshing,
    lang,
    loadMultimediaCatalog,
    persistImportedCatalog,
    registeredFolders.length,
    searchQuery,
    showToast,
    streamingSettings.plugins,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (homeHero === 'customvisual://home_hero') {
      void loadCustomVisualBlobUrl('home_hero').then((url) => {
        if (!cancelled && url) setResolvedHomeHero(url);
      });
    } else {
      setResolvedHomeHero(homeHero);
    }
    return () => {
      cancelled = true;
    };
  }, [homeHero]);

  useEffect(() => {
    let cancelled = false;
    if (customBg === 'customvisual://app_bg') {
      void loadCustomVisualBlobUrl('app_bg').then((url) => {
        if (!cancelled && url) setResolvedCustomBg(url);
      });
    } else {
      setResolvedCustomBg(customBg);
    }
    return () => {
      cancelled = true;
    };
  }, [customBg]);

  useEffect(() => {
    let cancelled = false;
    if (headerBanner === 'customvisual://home_header') {
      void loadCustomVisualBlobUrl('home_header').then((url) => {
        if (!cancelled && url) setResolvedHeaderBanner(url);
      });
    } else {
      setResolvedHeaderBanner(headerBanner);
    }
    return () => {
      cancelled = true;
    };
  }, [headerBanner]);

  const handleUploadHomeHero = useCallback(
    async (file: File) => {
      try {
        const url = await saveCustomVisualBlob('home_hero', file);
        setHomeHero('customvisual://home_hero');
        setResolvedHomeHero(url);
        localStorage.setItem('melodic_home_hero', 'customvisual://home_hero');
        showToast(resolveLanguage(lang) === 'es' ? 'Imagen / GIF principal actualizado' : 'Home image / GIF updated');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'No se pudo cargar la imagen' : 'Could not load image');
      }
    },
    [lang, showToast]
  );

  const handleSetHomeHeroUrl = useCallback(
    (url: string) => {
      const clean = url.trim();
      if (!clean) {
        void clearCustomVisualBlob('home_hero');
        setHomeHero('');
        setResolvedHomeHero('');
        localStorage.removeItem('melodic_home_hero');
        return;
      }
      void clearCustomVisualBlob('home_hero');
      setHomeHero(clean);
      setResolvedHomeHero(clean);
      localStorage.setItem('melodic_home_hero', clean);
    },
    []
  );

  const handleResetHomeHero = useCallback(() => {
    void clearCustomVisualBlob('home_hero');
    setHomeHero('');
    setResolvedHomeHero('');
    localStorage.removeItem('melodic_home_hero');
    showToast(resolveLanguage(lang) === 'es' ? 'Onda original restaurada' : 'Default wave restored');
  }, [lang, showToast]);

  const handleUploadCustomBg = useCallback(
    async (file: File) => {
      try {
        const url = await saveCustomVisualBlob('app_bg', file);
        setCustomBg('customvisual://app_bg');
        setResolvedCustomBg(url);
        localStorage.setItem('melodic_custom_bg', 'customvisual://app_bg');
        showToast(resolveLanguage(lang) === 'es' ? 'Fondo actualizado' : 'Background updated');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'No se pudo cargar el fondo' : 'Could not load background');
      }
    },
    [lang, showToast]
  );

  const handleUploadHeaderBanner = useCallback(
    async (file: File) => {
      try {
        const url = await saveCustomVisualBlob('home_header', file);
        setHeaderBanner('customvisual://home_header');
        setResolvedHeaderBanner(url);
        localStorage.setItem('melodic_header_banner', 'customvisual://home_header');
        showToast(resolveLanguage(lang) === 'es' ? 'Cabecera actualizada' : 'Top header updated');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'No se pudo cargar la imagen' : 'Could not load image');
      }
    },
    [lang, showToast]
  );

  const handleSetHeaderBannerUrl = useCallback((url: string) => {
    const clean = url.trim();
    if (!clean) {
      void clearCustomVisualBlob('home_header');
      setHeaderBanner('');
      setResolvedHeaderBanner('');
      localStorage.removeItem('melodic_header_banner');
      return;
    }
    void clearCustomVisualBlob('home_header');
    setHeaderBanner(clean);
    setResolvedHeaderBanner(clean);
    localStorage.setItem('melodic_header_banner', clean);
  }, []);

  const handleClearHeaderBanner = useCallback(() => {
    void clearCustomVisualBlob('home_header');
    setHeaderBanner('');
    setResolvedHeaderBanner('');
    localStorage.removeItem('melodic_header_banner');
    showToast(resolveLanguage(lang) === 'es' ? 'Cabecera restaurada' : 'Top header cleared');
  }, [lang, showToast]);

  const handleSaveOfflineTrack = useCallback(
    async (track: Track) => {
      if (offlineDownloads.some((download) => download.id === track.id)) {
        showToast(resolveLanguage(lang) === 'es' ? 'Ya está guardada sin conexión' : 'Already saved offline');
        return;
      }
      if (offlineDownloadPendingRef.current.has(track.id)) return;
      if (
        track.platform === 'radio' ||
        extractYouTubeId(track.youtubeId || track.src) ||
        !track.src ||
        track.src.startsWith('resolve://') ||
        track.src.startsWith('offline://')
      ) {
        showToast(
          resolveLanguage(lang) === 'es'
            ? 'Solo se pueden guardar archivos propios o enlaces directos autorizados'
            : 'Only your own files or authorized direct audio links can be saved'
        );
        return;
      }

      offlineDownloadPendingRef.current.add(track.id);
      showToast(resolveLanguage(lang) === 'es' ? 'Guardando para escuchar sin conexión…' : 'Saving for offline listening…');

      try {
        const source = new URL(track.src, window.location.href);
        const isRemote = /^https?:$/i.test(source.protocol) && source.origin !== window.location.origin;
        const preferDirect =
          !isRemote || supportsDirectBrowserCors(source.href) || isBackendDown();
        const primaryUrl = preferDirect
          ? track.src
          : `/api/audio-proxy?url=${encodeURIComponent(source.href)}`;
        let response = await fetch(primaryUrl).catch(() => null);
        if ((!response || !response.ok) && isRemote && !preferDirect) {
          response = await fetch(track.src).catch(() => null);
        }
        if (!response || !response.ok) {
          throw new Error(`HTTP ${response?.status || 'Network'}`);
        }

        const declaredSize = Number(response.headers.get('content-length') || 0);
        const maxDownloadSize = 512 * 1024 * 1024;
        if (declaredSize > maxDownloadSize) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const blob = await response.blob();
        if (!blob.size) throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo está vacío' : 'The audio file is empty');
        if (blob.size > maxDownloadSize) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const mime = response.headers.get('content-type')?.split(';')[0].trim() || blob.type || track.mime || '';
        const hasAudioExtension = /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)(?:$|[?#])/i.test(source.href);
        if (!mime.startsWith('audio/') && !track.mime?.startsWith('audio/') && !hasAudioExtension) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El enlace no parece ser un archivo de audio' : 'The link is not an audio file');
        }

        const savedTrack = await saveOfflineDownload({ ...track, mime }, blob);
        setOfflineDownloads((prev) => [savedTrack, ...prev.filter((item) => item.id !== savedTrack.id)]);
        const folderPrefs = loadStorageFolderPrefs();
        if (folderPrefs.cacheFolderName && folderPrefs.autoSaveCacheToFolder) {
          const fileName = deriveTrackExportFileName(savedTrack, mime);
          const copyRes = await writeBlobToConfiguredFolder('cache', fileName, blob, {
            requestPermission: false,
            fallbackDownload: false,
          });
          showToast(
            copyRes.savedToFolder
              ? resolveLanguage(lang) === 'es'
                ? `Guardada en caché y en "${copyRes.location}"`
                : `Saved to cache & "${copyRes.location}"`
              : resolveLanguage(lang) === 'es'
              ? 'Guardada para escuchar sin conexión'
              : 'Saved for offline listening'
          );
        } else {
          showToast(resolveLanguage(lang) === 'es' ? 'Guardada para escuchar sin conexión' : 'Saved for offline listening');
        }
      } catch (error) {
        console.error('Offline download failed', error);
        const reason = error instanceof Error ? error.message : String(error);
        showToast(
          resolveLanguage(lang) === 'es'
            ? `No se pudo guardar: ${reason}`
            : `Could not save audio: ${reason}`
        );
      } finally {
        offlineDownloadPendingRef.current.delete(track.id);
      }
    },
    [lang, offlineDownloads, showToast]
  );

  const selectedPlaylist = useMemo(
    () => visiblePlaylists.find((p) => p.id === selectedPlaylistId) || null,
    [visiblePlaylists, selectedPlaylistId]
  );

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ active?: boolean; className?: string }>;
  }> = [
    { id: 'home', label: translate(lang, 'home'), icon: HomeNavIcon },
    { id: 'library', label: translate(lang, 'library'), icon: LibraryFolderIcon },
    { id: 'search', label: translate(lang, 'search'), icon: SearchNavIcon },
  ];

  const forcePhone = displaySettings.disableTabletLayout;

  return (
    <div
      className={`melodic-app-shell h-full w-full max-w-full overflow-hidden flex ${
        forcePhone ? 'flex-col' : 'flex-col lg:flex-row'
      } ${displaySettings.reduceEffects ? 'melodic-reduce-effects' : ''} bg-black text-zinc-100 relative`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.files?.length && !e.dataTransfer?.items?.length) return;
        e.preventDefault();
        void collectDroppedFiles(e.dataTransfer).then((files) => {
          if (files.length) void handleLocalAudioFiles(files);
        });
      }}
    >
      {/* Custom Uploaded/Linked Full-App Background (supports animated GIFs) */}
      {resolvedCustomBg && (
        <img
          src={resolvedCustomBg}
          alt=""
          referrerPolicy="no-referrer"
          className="fixed inset-0 w-full h-full object-cover opacity-45 pointer-events-none z-0"
          aria-hidden="true"
        />
      )}

      {/* Subtle Background Particle Visualizer */}
      {visualizerEnabled && !displaySettings.reduceEffects && isPlaying && (
        <div className="fixed inset-0 pointer-events-none opacity-65 z-0">
          <VisualizerCanvas active={isPlaying} accentColor={accentColor} bars={48} className="w-full h-full" />
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileImportRef}
        type="file"
        accept=".json,.txt,.m3u,.m3u8,.csv,.zip,application/json,text/plain,text/csv,audio/x-mpegurl,application/vnd.apple.mpegurl,application/zip,application/x-zip-compressed"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleImportFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={restoreBackupRef}
        type="file"
        accept=".json,.txt,application/json,text/plain"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleRestoreBackupFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={artistImportRef}
        type="file"
        accept=".txt,text/plain,.csv,.json,.m3u,.m3u8,text/csv,application/json,audio/x-mpegurl,application/vnd.apple.mpegurl"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleImportArtistsFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={audioImportRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif,image/*,.lrc,.txt,.vtt,.srt,.zip,application/zip,application/x-zip-compressed"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            if (folderPickerOpenRef.current) {
              handleStagePickedFiles(e.target.files, false);
            } else {
              void handleLocalAudioFiles(e.target.files);
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={audioFolderImportRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif,image/*,.lrc,.txt,.vtt,.srt,.zip,application/zip,application/x-zip-compressed"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            handleStagePickedFiles(e.target.files, true);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={audioRecoverRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif,.zip,application/zip,application/x-zip-compressed"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleLocalAudioFiles(e.target.files, { recoverOnly: true, autoPlay: false });
          }
          e.target.value = '';
        }}
      />

      {/* Desktop Left Rail Navigation */}
      <aside
        className={`${
          forcePhone ? 'hidden' : 'hidden lg:flex lg:flex-col'
        } relative z-10 w-64 shrink-0 border-r border-white/[0.08] bg-[#070708]/90 backdrop-blur-xl p-5 justify-between`}
      >
        <div className="space-y-8">
          <div className="flex items-center px-2">
            <span className="font-display text-2xl font-extrabold tracking-tight text-white">Melodic</span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMainTab(item.id)}
                  className={`w-full min-h-[44px] flex items-center gap-3.5 px-3.5 rounded-xl text-sm font-medium transition-colors ${
                    active ? 'melodic-nav-active text-white' : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon active={active} className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Quick Playlists */}
          <div className="space-y-2 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-zinc-400">{translate(lang, 'playlists')}</span>
              <button
                type="button"
                onClick={() => setActiveSheet('libPlus')}
                className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
                aria-label={translate(lang, 'newPlaylist')}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlaylistId(pl.id);
                    openCollectionDetail({ kind: 'playlist', playlistId: pl.id });
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.04] truncate"
                >
                  {pl.name}
                </button>
              ))}
              {playlists.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-zinc-600">{translate(lang, 'emptyPlaylist')}</p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setPendingSettingsSubpage(null);
              switchMainTab('settings');
            }}
            className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors ${
              activeTab === 'settings'
                ? 'melodic-nav-active text-white'
                : 'bg-zinc-900/70 border border-white/10 hover:border-white/20 text-zinc-300'
            }`}
          >
            <SettingsHexIcon active={activeTab === 'settings'} className="w-4 h-4 shrink-0" />
            <span>{translate(lang, 'settings')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('eq')}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-between text-xs font-medium text-zinc-300"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4" style={{ color: accentColor }} />
              <span>{translate(lang, 'equalizer')}</span>
            </span>
            <span className="font-mono-tabular text-zinc-500">{eqEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('home')}
            aria-label="Melodic"
            className="w-full pt-3 mt-1 border-t border-white/[0.08] px-2 flex items-center gap-2.5 text-left transition-opacity hover:opacity-100 opacity-95"
          >
            <span
              className="mix-neon-card !rounded-xl w-9 h-9 flex items-center justify-center shrink-0"
              style={{ ['--mix-delay' as string]: '-0.4s' }}
            >
              <span className="mix-neon-border-layer" aria-hidden="true">
                <span className="mix-neon-ring" />
              </span>
              <MelodicBrandMark className="relative z-[1] w-[32px] h-[32px] rounded-[10px] shrink-0" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-white">
              Melodic
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area (Stack with translucent bottom overlay dock) */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <div
          className="fixed top-0 inset-x-0 z-20 pointer-events-none h-[max(2.6rem,calc(var(--safe-top)+1rem))]"
          style={{
            background:
              detailStack.length === 0 && activeTab === 'home'
                ? 'linear-gradient(180deg, color-mix(in srgb, var(--accent) 14%, rgba(5,5,7,0.22)) 0%, transparent 100%)'
                : 'linear-gradient(180deg, color-mix(in srgb, var(--accent) 16%, rgba(7,7,8,0.48)) 0%, color-mix(in srgb, var(--accent) 6%, rgba(7,7,8,0.18)) 55%, transparent 100%)',
          }}
          aria-hidden="true"
        />
        {(pullDistance > 8 || isPullRefreshing) && (
          <div
            className="fixed top-[max(0.85rem,calc(var(--safe-top)+0.45rem))] left-1/2 -translate-x-1/2 z-40 pointer-events-none"
            aria-live="polite"
          >
            <div className="px-3.5 py-2 rounded-full bg-zinc-950/92 backdrop-blur-xl border border-white/15 shadow-2xl flex items-center gap-2 text-xs font-semibold text-white">
              {isPullRefreshing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" style={{ color: accentColor }} />
              ) : (
                <ArrowDown
                  className="w-3.5 h-3.5 transition-transform duration-150"
                  style={{
                    color: pullDistance >= 56 ? accentColor : '#d4d4d8',
                    transform: pullDistance >= 56 ? 'rotate(180deg)' : 'rotate(0deg)',
                  }}
                />
              )}
              <span>
                {isPullRefreshing
                  ? resolveLanguage(lang) === 'es'
                    ? 'Actualizando…'
                    : 'Refreshing…'
                  : pullDistance >= 56
                  ? resolveLanguage(lang) === 'es'
                    ? 'Suelta para actualizar'
                    : 'Release to refresh'
                  : resolveLanguage(lang) === 'es'
                  ? 'Desliza para actualizar'
                  : 'Pull to refresh'}
              </span>
            </div>
          </div>
        )}
        <main
          ref={mainScrollRef}
          onTouchStart={(e) => {
            if (isPullRefreshing || e.touches.length !== 1) return;
            const el = mainScrollRef.current;
            if (!el || el.scrollTop > 2) return;
            const target = e.target as HTMLElement | null;
            if (
              target &&
              target.closest('input, textarea, select, [data-no-pull-refresh], .fixed')
            ) {
              return;
            }
            const t = e.touches[0];
            pullTouchRef.current = {
              active: true,
              startX: t.clientX,
              startY: t.clientY,
              mode: 'undecided',
            };
          }}
          onTouchMove={(e) => {
            const st = pullTouchRef.current;
            if (!st.active || st.mode === 'ignore' || e.touches.length !== 1) return;
            const el = mainScrollRef.current;
            const t = e.touches[0];
            const dx = t.clientX - st.startX;
            const dy = t.clientY - st.startY;
            if (st.mode === 'undecided') {
              if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
              if (dy <= 0 || Math.abs(dx) >= Math.abs(dy) * 0.9 || (el?.scrollTop ?? 0) > 2) {
                st.mode = 'ignore';
                if (pullDistanceRef.current !== 0) {
                  pullDistanceRef.current = 0;
                  setPullDistance(0);
                }
                return;
              }
              st.mode = 'pull';
            }
            if (dy <= 0 || (el?.scrollTop ?? 0) > 4) {
              if (pullDistanceRef.current !== 0) {
                pullDistanceRef.current = 0;
                setPullDistance(0);
              }
              return;
            }
            const dist = Math.min(96, Math.round(Math.pow(dy, 0.85) * 1.15));
            pullDistanceRef.current = dist;
            setPullDistance(dist);
          }}
          onTouchEnd={() => {
            const st = pullTouchRef.current;
            const wasPull = st.active && st.mode === 'pull';
            st.active = false;
            st.mode = 'ignore';
            if (wasPull && pullDistanceRef.current >= 56 && !isPullRefreshing) {
              void handlePullToRefresh();
            } else if (!isPullRefreshing && pullDistanceRef.current !== 0) {
              pullDistanceRef.current = 0;
              setPullDistance(0);
            }
          }}
          onTouchCancel={() => {
            pullTouchRef.current.active = false;
            pullTouchRef.current.mode = 'ignore';
            if (!isPullRefreshing && pullDistanceRef.current !== 0) {
              pullDistanceRef.current = 0;
              setPullDistance(0);
            }
          }}
          className={`flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden no-scrollbar px-4 sm:px-8 ${
            detailStack.length === 0 && activeTab === 'home' ? '' : 'pt-safe-top'
          } ${
            currentTrack
              ? displaySettings.slimNavBar
                ? 'pb-[calc(9.5rem+var(--safe-bottom))]'
                : 'pb-[calc(11rem+var(--safe-bottom))]'
              : displaySettings.slimNavBar
              ? 'pb-[calc(5.5rem+var(--safe-bottom))]'
              : 'pb-[calc(6.5rem+var(--safe-bottom))]'
          } max-w-7xl w-full mx-auto`}
        >
          <div
            className="transition-[height] duration-150 shrink-0"
            style={{
              height: isPullRefreshing
                ? 48
                : pullDistance > 0
                ? Math.round(pullDistance * 0.58)
                : 0,
            }}
            aria-hidden="true"
          />
          {detailStack.length > 0 ? (
            <CollectionDetailView
              target={detailStack[detailStack.length - 1]}
              canGoBack={detailStack.length > 1}
              lang={lang}
              accentColor={accentColor}
              allTracks={allTracks}
              playlists={visiblePlaylists}
              unavailableVideoIds={unavailableVideoIds}
              likedTrackIds={likedTrackIds}
              offlineDownloads={offlineDownloads}
              importedArtists={importedArtists}
              currentTrackId={currentTrack?.id}
              onBack={popCollectionDetail}
              onOpenTarget={pushCollectionDetail}
              onPlayQueue={startPlaybackQueue}
              onShuffleQueue={(tracks) => {
                if (!tracks.length) return;
                const shuffled = generateShuffled(tracks);
                startPlaybackQueue(shuffled, 0);
              }}
              onAddTracksToQueue={(tracks) => {
                const playable = tracks.filter((tr) => !isUnavailableTrack(tr, unavailableVideoIds));
                if (!playable.length) return;
                setQueue((prev) => [...prev, ...playable]);
                if (isShuffle) setShuffledQueue((prev) => [...prev, ...playable]);
                showToast(
                  resolveLanguage(lang) === 'es'
                    ? `${playable.length} añadida${playable.length === 1 ? '' : 's'} a la cola`
                    : `${playable.length} added to queue`
                );
              }}
              onPlayTracksNext={(tracks) => {
                const playable = tracks.filter((tr) => !isUnavailableTrack(tr, unavailableVideoIds));
                if (!playable.length) return;
                setQueue((prev) => {
                  const next = [...prev];
                  next.splice(Math.max(0, currentIndex + 1), 0, ...playable);
                  return next;
                });
                if (isShuffle) {
                  setShuffledQueue((prev) => {
                    const next = [...prev];
                    next.splice(Math.max(0, currentIndex + 1), 0, ...playable);
                    return next;
                  });
                }
                showToast(translate(lang, 'playNextToast'));
              }}
              onStartRadio={(t) => void startTrackRadio(t)}
              onToggleLike={toggleLike}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              onRemoveTrackFromPlaylist={(plId, trackId) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) =>
                    p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
                  );
                  void savePlaylistsToDb(next);
                  return next;
                });
              }}
              onRenamePlaylist={renamePlaylist}
              onBulkUpdateCovers={handleBulkUpdateCovers}
              onDeletePlaylist={(plId) => deletePlaylists([plId])}
              onCacheArtistTracks={handleCacheArtistTracks}
              onToast={showToast}
              subscribedIds={subscribedIds}
              subscribedTitles={subscribedTitles}
              onToggleSubscribe={(item) => {
                const titleKey = String(item.title || '').trim().toLowerCase();
                const wasSub =
                  subscribedIds.has(item.id) || (Boolean(titleKey) && subscribedTitles.has(titleKey));
                toggleSubscription(item);
                showToast(
                  wasSub
                    ? resolveLanguage(lang) === 'es'
                      ? 'Suscripción eliminada'
                      : 'Unsubscribed'
                    : resolveLanguage(lang) === 'es'
                    ? `Suscrito a ${item.title}`
                    : `Subscribed to ${item.title}`
                );
              }}
              onOpenSubscriptions={() => {
                setDetailStack([]);
                setActiveTab('library');
                setLibSubtab('subscriptions');
              }}
              onRemoveLocalTracks={removeLocalTracks}
            />
          ) : null}

          {detailStack.length === 0 && activeTab === 'home' && (
            <HomeView
              subscriptions={subscriptions}
              onOpenSubscription={(item) => void handleOpenRemoteCollection(item)}
              playlists={playlists}
              showSpeedDial={displaySettings.showSpeedDial !== false}
              speedDialLimit={displaySettings.speedDialLimit || 9}
              speedDialItems={speedDialItems}
              onOpenSpeedDialSettings={() => {
                setPendingSettingsSubpage('speed_dial');
                switchMainTab('settings');
              }}
              onOpenPlaylist={(playlistId) =>
                openCollectionDetail({ kind: 'playlist', playlistId })
              }
              onOpenArtist={(artistName, tracks) =>
                openCollectionDetail({ kind: 'artist', title: artistName, tracks })
              }
              onRenamePlaylist={renamePlaylist}
              onToggleSubscribe={(item) => {
                const titleKey = String(item.title || '').trim().toLowerCase();
                const wasSub =
                  subscribedIds.has(item.id) || (Boolean(titleKey) && subscribedTitles.has(titleKey));
                toggleSubscription(item);
                showToast(
                  wasSub
                    ? resolveLanguage(lang) === 'es'
                      ? 'Suscripción eliminada'
                      : 'Unsubscribed'
                    : resolveLanguage(lang) === 'es'
                    ? `Suscrito a ${item.title}`
                    : `Subscribed to ${item.title}`
                );
              }}
              lang={lang}
              allTracks={allTracks}
              recentHistory={visibleRecentHistory}
              likedTrackIds={likedTrackIds}
              playCounts={playCounts}
              sourceFilter={homeSourceFilter}
              usePreviousUi={displaySettings.usePreviousUi}
              reduceEffects={displaySettings.reduceEffects}
              currentTrack={currentTrack}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              accentColor={accentColor}
              tasteGenres={tasteGenres}
              onChangeSourceFilter={(f) => {
                setHomeSourceFilter(f);
                localStorage.setItem('melodic_home_filter', f);
              }}
              onPlayQueue={startPlaybackQueue}
              onTogglePlay={handleTogglePlay}
              onToggleLike={toggleLike}
              onOpenPlayer={() => setFullPlayerOpen(true)}
              onOpenSettings={() => {
                setPendingSettingsSubpage(null);
                switchMainTab('settings');
              }}
              eqEnabled={eqEnabled}
              onOpenEq={() => setActiveSheet('eq')}
              onStartRadio={(t) => void startTrackRadio(t)}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenFavorites={() => openCollectionDetail({ kind: 'favorites' })}
              onOpenMix={(mix) =>
                openCollectionDetail({
                  kind: 'mix',
                  title: mix.title,
                  subtitle: mix.subtitle,
                  cover: mix.cover,
                  tracks: mix.tracks,
                })
              }
              onCreateSmartPlaylist={(name, desc, tracks) => createPlaylist(name, desc, tracks)}
              onSeeAllLibrary={(sub) => {
                setDetailStack([]);
                setActiveTab('library');
                setLibSubtab(sub || 'songs');
              }}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              homeHeroImage={resolvedHomeHero}
              homeHeaderImage={resolvedHeaderBanner}
              customBgActive={Boolean(resolvedCustomBg)}
              onUploadHomeHero={(file) => void handleUploadHomeHero(file)}
              onResetHomeHero={handleResetHomeHero}
              onUploadHomeHeader={(file) => void handleUploadHeaderBanner(file)}
              onClearHomeHeader={handleClearHeaderBanner}
              onUploadCustomBg={(file) => void handleUploadCustomBg(file)}
              onClearCustomBg={() => {
                void clearCustomVisualBlob('app_bg');
                setCustomBg('');
                setResolvedCustomBg('');
                localStorage.removeItem('melodic_custom_bg');
                showToast(resolveLanguage(lang) === 'es' ? 'Fondo quitado' : 'Background removed');
              }}
              onLoadMoreMultimedia={() => void loadMultimediaCatalog(true)}
              isLoadingMultimedia={isLoadingMultimedia}
              onToast={showToast}
              onAddTracksToQueue={(tracksToAdd) => {
                setQueue((prev) => [...prev, ...tracksToAdd]);
                if (isShuffle) setShuffledQueue((prev) => [...prev, ...tracksToAdd]);
                showToast(translate(lang, 'addedQueue'));
              }}
              onPlayNextTracks={(tracksToInsert) => {
                if (!tracksToInsert.length) return;
                setQueue((prev) => {
                  const next = [...prev];
                  next.splice(Math.max(0, currentIndex + 1), 0, ...tracksToInsert);
                  return next;
                });
                if (isShuffle) {
                  setShuffledQueue((prev) => {
                    const next = [...prev];
                    next.splice(Math.max(0, currentIndex + 1), 0, ...tracksToInsert);
                    return next;
                  });
                }
                showToast(translate(lang, 'playNextToast'));
              }}
              onOpenStreaming={() => switchMainTab('streaming')}
              refreshTick={refreshTick}
            />
          )}

          {detailStack.length === 0 && activeTab === 'search' && (
            <SearchView
              lang={lang}
              query={searchQuery}
              platform={platform}
              activeChip={searchChip}
              isSearching={isSearching}
              tracks={searchDisplayTracks}
              playlists={visiblePlaylists}
              remoteCollections={remoteCollections}
              onOpenRemoteCollection={(item) => void handleOpenRemoteCollection(item)}
              subscribedIds={subscribedIds}
              onToggleSubscribe={(item) => {
                toggleSubscription(item);
                showToast(subscribedIds.has(item.id)
                  ? (resolveLanguage(lang) === 'es' ? 'Suscripción eliminada' : 'Unsubscribed')
                  : (resolveLanguage(lang) === 'es' ? 'Suscrito a ' + item.title : 'Subscribed to ' + item.title));
              }}
              currentTrackId={currentTrack?.id}
              showPlatformTag={showPlatformTag}
              accentColor={accentColor}
              onQueryChange={setSearchQuery}
              onChipChange={setSearchChip}
              onOpenPlatformPicker={() => setActiveSheet('platform')}
              onPlayQueue={startPlaybackQueue}
              onStartRadio={(t) => void startTrackRadio(t)}
              onOpenCollection={openCollectionDetail}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              allTracks={allTracks}
              youtubeChannels={ytChannelResults}
              youtubeChannelsLoading={ytChannelLoading}
              youtubeChannelsHasMore={ytChannelHasMore}
              onLoadMoreYouTubeChannels={() => void handleLoadMoreYtChannels()}
              onOpenYouTubeChannel={handleOpenYouTubeChannel}
              onAddTrackToPlaylist={(plId, tr) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) => {
                    if (p.id !== plId) return p;
                    const exists = p.tracks.some(
                      (x) => x.id === tr.id || (tr.youtubeId && x.youtubeId === tr.youtubeId)
                    );
                    return exists ? p : { ...p, tracks: [...p.tracks, tr] };
                  });
                  void savePlaylistsToDb(next);
                  return next;
                });
                showToast(resolveLanguage(lang) === 'es' ? 'Añadida a la playlist' : 'Added to playlist');
              }}
              onRemoveTrackFromPlaylist={(plId, trId) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) =>
                    p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trId) } : p
                  );
                  void savePlaylistsToDb(next);
                  return next;
                });
              }}
              onCreatePlaylist={(name) => createPlaylist(name, '', [])}
            />
          )}

          {detailStack.length === 0 && activeTab === 'library' && (
            <LibraryView
              lang={lang}
              subtab={libSubtab}
              sortMode={libSortMode}
              sortAsc={libSortAsc}
              allTracks={allTracks}
              likedTrackIds={likedTrackIds}
              offlineDownloads={offlineDownloads}
              playlists={visiblePlaylists}
              importedArtists={importedArtists}
              registeredFolders={registeredFolders}
              brokenLocalCount={brokenLocalCount}
              localTracksCount={localTracksCount}
              currentTrackId={currentTrack?.id}
              accentColor={accentColor}
              onSubtabChange={setLibSubtab}
              onCycleSort={() => {
                const modes: SortMode[] = ['recent', 'alpha', 'count'];
                const next = modes[(modes.indexOf(libSortMode) + 1) % modes.length];
                setLibSortMode(next);
                localStorage.setItem('melodic_lib_sort', next);
              }}
              onToggleAsc={() => {
                const next = !libSortAsc;
                setLibSortAsc(next);
                localStorage.setItem('melodic_lib_asc', next ? '1' : '0');
              }}
              onGoSearch={() => switchMainTab('search')}
              onCreatePlaylist={() => setActiveSheet('playlistModal')}
              onOpenPlusSheet={() => setActiveSheet('libPlus')}
              onTriggerArtistsImport={() => artistImportRef.current?.click()}
              onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
              onTriggerAudioFilesImport={() => audioImportRef.current?.click()}
              onRescanLocalFolders={() => void handleRescanPowerampFolders()}
              onRecoverLocalTracks={() => void handleRecoverLocalPlayback()}
              onReauthorizeFolder={(folderId) => void handleReauthorizeFolder(folderId)}
              onRemoveLocalTracks={removeLocalTracks}
              hiddenAlbumKeys={hiddenAlbumKeys}
              onHideAlbums={hideLibraryAlbums}
              onUnhideAlbum={unhideLibraryAlbum}
              onRestoreAllHiddenAlbums={restoreAllHiddenAlbums}
              onDeleteAlbums={deleteLibraryAlbums}
              onDeletePlaylists={deletePlaylists}
              onRenamePlaylist={renamePlaylist}
              duplicateSummary={duplicateSummary}
              onCleanDuplicates={handleCleanDuplicates}
              onRemoveRegisteredFolder={(folderId) => {
                void removeFolderHandleRecord(folderId);
                setRegisteredFolders((prev) => {
                  const next = prev.filter((f) => f.id !== folderId);
                  localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
                  return next;
                });
              }}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenServices={() => setActiveSheet('services')}
              ytmConnected={Boolean(ytmSession?.connected || googleSignedIn || googleAccount?.email || loadYtmCookie())}
              ytmAccountLabel={
                ytmSession?.accountEmail ||
                ytmSession?.accountName ||
                googleAccount?.email ||
                googleAccount?.name ||
                null
              }
              onPlayQueue={startPlaybackQueue}
              onOpenCollection={openCollectionDetail}
              onRemoveImportedArtist={(artistId) => {
                setImportedArtists((prev) => {
                  const next = prev.filter((a) => a.id !== artistId);
                  try {
                    localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              onToast={showToast}
              onAddTracksToQueue={(tracksToAdd) => {
                setQueue((prev) => [...prev, ...tracksToAdd]);
                if (isShuffle) setShuffledQueue((prev) => [...prev, ...tracksToAdd]);
                showToast(translate(lang, 'addedQueue'));
              }}
              onAddTrackToPlaylist={(plId, tr) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) => {
                    if (p.id !== plId) return p;
                    const exists = p.tracks.some(
                      (x) => x.id === tr.id || (tr.youtubeId && x.youtubeId === tr.youtubeId)
                    );
                    return exists ? p : { ...p, tracks: [...p.tracks, tr] };
                  });
                  void savePlaylistsToDb(next);
                  return next;
                });
                showToast(resolveLanguage(lang) === 'es' ? 'Añadida a la playlist' : 'Added to playlist');
              }}
              onRemoveTrackFromPlaylist={(plId, trId) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) =>
                    p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trId) } : p
                  );
                  void savePlaylistsToDb(next);
                  return next;
                });
              }}
              onCreatePlaylistWithReturn={(name) => createPlaylist(name, '', [])}
              subscriptions={subscriptions}
              onOpenSubscription={(item) => void handleOpenRemoteCollection(item)}
              onToggleSubscribe={(item) => {
                const titleKey = String(item.title || '').trim().toLowerCase();
                const wasSub =
                  subscribedIds.has(item.id) || (Boolean(titleKey) && subscribedTitles.has(titleKey));
                toggleSubscription(item);
                showToast(
                  wasSub
                    ? resolveLanguage(lang) === 'es'
                      ? 'Suscripción eliminada'
                      : 'Unsubscribed'
                    : resolveLanguage(lang) === 'es'
                    ? `Suscrito a ${item.title}`
                    : `Subscribed to ${item.title}`
                );
              }}
              onClearSubscriptions={() => {
                clearSubscriptions();
                showToast(resolveLanguage(lang) === 'es' ? 'Suscripciones eliminadas' : 'Subscriptions cleared');
              }}
              onOpenStreaming={() => switchMainTab('streaming')}
              onToggleLike={toggleLike}
              onPlayNextTracks={(tracksToInsert) => {
                if (!tracksToInsert.length) return;
                setQueue((prev) => {
                  const next = [...prev];
                  next.splice(Math.max(0, currentIndex + 1), 0, ...tracksToInsert);
                  return next;
                });
                if (isShuffle) {
                  setShuffledQueue((prev) => {
                    const next = [...prev];
                    next.splice(Math.max(0, currentIndex + 1), 0, ...tracksToInsert);
                    return next;
                  });
                }
                showToast(translate(lang, 'playNextToast'));
              }}
            />
          )}

          {detailStack.length === 0 && activeTab === 'streaming' && (
            <StreamingView
              lang={lang}
              accentColor={accentColor}
              streaming={streamingSettings}
              googleAccount={googleAccount}
              googleSignedIn={googleSignedIn}
              offlineDownloads={offlineDownloads}
              onUpdateStreaming={(patch) => {
                setStreamingSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onOpenBrowserLinkImport={() => setActiveSheet('importLink')}
              onOpenGoogleLogin={() => {
                pendingCloudDriveRef.current = true;
                setActiveSheet('googleLogin');
              }}
              onGoogleSignIn={() => {
                pendingCloudDriveRef.current = true;
                return handleGoogleSignIn();
              }}
              onGoogleAccountUpdated={(acc) => {
                setGoogleSignedIn(true);
                setGoogleAccount(acc);
                try {
                  localStorage.setItem('melodic_yt_account', JSON.stringify(acc));
                } catch {
                  // Ignore storage errors
                }
              }}
              onSignOutGoogle={() =>
                handleSignOutGoogleAndYtm(
                  resolveLanguage(lang) === 'es' ? 'Sesión de Google cerrada' : 'Google signed out'
                )
              }
              onImportStreamUrl={handleImportLink}
              onImportPluginTracks={(pluginTracks, sourceName) => {
                if (!pluginTracks.length) return;
                setImportedTracks((prev) => {
                  const seen = new Set(prev.map((t) => t.id));
                  const fresh = pluginTracks.filter((t) => !seen.has(t.id));
                  const next = [...fresh, ...prev];
                  persistImportedCatalog(next);
                  return next;
                });
                createPlaylist(sourceName, `${pluginTracks.length} tracks`, pluginTracks);
              }}
              onDriveTracksCached={(cachedTracks, folderName, addAsPlaylist) => {
                if (!cachedTracks.length) return;
                setOfflineDownloads((prev) => {
                  const seen = new Set(cachedTracks.map((t) => t.id));
                  return [...cachedTracks, ...prev.filter((item) => !seen.has(item.id))];
                });
                const folderPrefs = loadStorageFolderPrefs();
                if (folderPrefs.cacheFolderName && folderPrefs.autoSaveCacheToFolder && !addAsPlaylist) {
                  cachedTracks.forEach((tr) => {
                    void exportSingleCachedTrack(tr.id);
                  });
                }
                if (addAsPlaylist && folderName) {
                  createPlaylist(`Google Drive · ${folderName}`, `${cachedTracks.length} tracks`, cachedTracks);
                }
              }}
              onPlayTrack={(track) => playTrackFromList([track], 0, true)}
              onToast={showToast}
            />
          )}

          {detailStack.length === 0 && activeTab === 'settings' && (
            <SettingsView
              lang={lang}
              profile={profile}
              platform={platform}
              accentColor={accentColor}
              customBg={resolvedCustomBg}
              homeHeroImage={resolvedHomeHero}
              homeHeaderImage={resolvedHeaderBanner}
              playerLayout={playerLayout}
              playerBg={playerBg}
              visualizerEnabled={visualizerEnabled}
              showPlatformTag={showPlatformTag}
              restoreMode={restoreMode}
              insertPos={insertPos}
              continueQueue={continueQueue}
              infinityQueue={infinityQueue}
              onToggleInfinityQueue={handleToggleInfinityQueue}
              stats={{
                plays: totalPlays,
                liked: likedTrackIds.size,
                playlists: playlists.length,
                downloads: offlineDownloads.length,
                catalog: allTracks.length,
                recent: recentHistory.length,
                hidden: hiddenTrackIds.size + hiddenAlbumKeys.size,
              }}
              prefs={prefs}
              tasteGenres={tasteGenres}
              audioSettings={audioSettings}
              displaySettings={displaySettings}
              streamingSettings={streamingSettings}
              initialSubpage={pendingSettingsSubpage}
              onConsumeInitialSubpage={() => setPendingSettingsSubpage(null)}
              speedDialItems={speedDialItems}
              onToggleSpeedDialItem={toggleSpeedDialItem}
              onClearSpeedDial={clearSpeedDial}
              playlists={playlists}
              onDeletePlaylist={(plId) => deletePlaylists([plId])}
              allTracks={allTracks}
              subscriptions={subscriptions}
              onRemoveSubscription={(sub) => {
                toggleSubscription(sub);
                showToast(resolveLanguage(lang) === 'es' ? 'Suscripción eliminada' : 'Unsubscribed');
              }}
              onClearSubscriptions={() => {
                clearSubscriptions();
                showToast(resolveLanguage(lang) === 'es' ? 'Suscripciones eliminadas' : 'Subscriptions cleared');
              }}
              googleAccount={googleAccount}
              googleSignedIn={googleSignedIn}
              onGoogleAccountUpdated={(acc) => {
                setGoogleSignedIn(true);
                setGoogleAccount(acc);
                try {
                  localStorage.setItem('melodic_yt_account', JSON.stringify(acc));
                } catch {
                  // Ignore storage errors
                }
              }}
              onSignOutGoogle={() =>
                handleSignOutGoogleAndYtm(
                  resolveLanguage(lang) === 'es' ? 'Sesión de Google cerrada' : 'Google signed out'
                )
              }
              onImportYtmTracks={(ytTracks, sourceName) => {
                if (!ytTracks.length) return;
                setImportedTracks((prev) => {
                  const seen = new Set(prev.map((t) => t.id));
                  const fresh = ytTracks.filter((t) => !seen.has(t.id));
                  const next = [...fresh, ...prev];
                  persistImportedCatalog(next);
                  return next;
                });
                createPlaylist(sourceName, `${ytTracks.length} tracks`, ytTracks);
              }}
              onUpdateAudioSettings={(patch) => {
                setAudioSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onUpdateDisplaySettings={(patch) => {
                setDisplaySettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_display_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onUpdateStreamingSettings={(patch) => {
                setStreamingSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onTogglePref={(k) => {
                const nextVal = !prefs[k];
                localStorage.setItem(`melodic_${k}`, nextVal ? '1' : '0');
                setPrefs((prev) => ({ ...prev, [k]: nextVal }));
                if (k === 'norm') audioEngine.setVolume(audioEngine.getVolume());
              }}
              onUpdateProfile={(p) => {
                setProfile(p);
                localStorage.setItem('melodic_profile_name', p.name);
                localStorage.setItem('melodic_profile_handle', p.handle);
                localStorage.setItem('melodic_profile_tags', p.tags);
                showToast(translate(lang, 'save'));
              }}
              onToggleTasteGenre={(g) => {
                setTasteGenres((prev) => {
                  const next = prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g];
                  localStorage.setItem('melodic_taste_genres', JSON.stringify(next));
                  return next;
                });
              }}
              onSetPlayerLayout={(l) => {
                setPlayerLayout(l);
                localStorage.setItem('melodic_player_layout', l);
              }}
              onSetPlayerBg={(bg) => {
                setPlayerBg(bg);
                localStorage.setItem('melodic_player_bg', bg);
              }}
              onSetVisualizer={(v) => {
                setVisualizerEnabled(v);
                localStorage.setItem('melodic_visualizer', v ? '1' : '0');
              }}
              onSetShowPlatformTag={(v) => {
                setShowPlatformTag(v);
                localStorage.setItem('melodic_show_plat', v ? '1' : '0');
              }}
              onSetRestoreMode={(m) => {
                setRestoreMode(m);
                localStorage.setItem('melodic_restore', m);
              }}
              onToggleInsertPos={() => {
                const next = insertPos === 'end' ? 'start' : 'end';
                setInsertPos(next);
                localStorage.setItem('melodic_insert_pos', next);
              }}
              onSetContinueQueue={(v) => {
                setContinueQueue(v);
                localStorage.setItem('melodic_continue', v ? '1' : '0');
              }}
              onSetAccentColor={setAccentColor}
              onSetCustomBg={(url) => {
                const clean = url.trim();
                if (!clean) {
                  void clearCustomVisualBlob('app_bg');
                  setCustomBg('');
                  setResolvedCustomBg('');
                  localStorage.removeItem('melodic_custom_bg');
                } else {
                  void clearCustomVisualBlob('app_bg');
                  setCustomBg(clean);
                  setResolvedCustomBg(clean);
                  localStorage.setItem('melodic_custom_bg', clean);
                }
              }}
              onUploadCustomBg={(file) => void handleUploadCustomBg(file)}
              onSetHomeHeroUrl={handleSetHomeHeroUrl}
              onUploadHomeHero={(file) => void handleUploadHomeHero(file)}
              onResetHomeHero={handleResetHomeHero}
              onSetHomeHeaderUrl={handleSetHeaderBannerUrl}
              onUploadHomeHeader={(file) => void handleUploadHeaderBanner(file)}
              onClearHomeHeader={handleClearHeaderBanner}
              onOpenLanguage={() => setActiveSheet('language')}
              onOpenPlatformPicker={() => setActiveSheet('platform')}
              onOpenServices={() => setActiveSheet('services')}
              onOpenEq={() => setActiveSheet('eq')}
              eqEnabled={eqEnabled}
              onClearHistory={() => {
                setRecentHistory([]);
                localStorage.setItem('melodic_recent', '[]');
                showToast('OK');
              }}
              onRestoreHidden={() => {
                setHiddenTrackIds(new Set());
                localStorage.removeItem('melodic_hidden_ids');
                setHiddenAlbumKeys(new Set());
                localStorage.removeItem('melodic_hidden_albums');
                showToast(
                  resolveLanguage(lang) === 'es'
                    ? 'Elementos ocultos restaurados'
                    : 'Hidden items restored'
                );
              }}
              onClearCache={() => {
                setRecentHistory([]);
                setHiddenTrackIds(new Set());
                setHiddenAlbumKeys(new Set());
                localStorage.removeItem('melodic_recent');
                localStorage.removeItem('melodic_last_track');
                localStorage.removeItem('melodic_hidden_ids');
                localStorage.removeItem('melodic_hidden_albums');
                showToast(resolveLanguage(lang) === 'es' ? 'Datos temporales limpiados' : 'Temporary data cleared');
              }}
              onFactoryReset={() => {
                localStorage.clear();
                void clearPlaylistsDb();
                void clearLocalAudioTracks();
                void clearCustomVisualBlob('home_hero');
                void clearCustomVisualBlob('home_header');
                void clearCustomVisualBlob('app_bg');
                setCustomBg('');
                setResolvedCustomBg('');
                setHomeHero('');
                setResolvedHomeHero('');
                setHeaderBanner('');
                setResolvedHeaderBanner('');
                void clearOfflineDownloads().catch((error: unknown) => {
                  console.error('Offline downloads could not be cleared', error);
                });
                offlineDownloads.forEach((track) => {
                  if (track.src.startsWith('blob:')) URL.revokeObjectURL(track.src);
                });
                setLikedTrackIds(new Set());
                setPlaylists([]);
                setOfflineDownloads([]);
                setRecentHistory([]);
                setHiddenTrackIds(new Set());
                setHiddenAlbumKeys(new Set());
                setImportedTracks([]);
                setImportedArtists([]);
                setRegisteredFolders([]);
                setPlayCounts({});
                setAudioSettings(DEFAULT_AUDIO_SETTINGS);
                setDisplaySettings(DEFAULT_DISPLAY_SETTINGS);
                setStreamingSettings(DEFAULT_STREAMING_SETTINGS);
                showToast(resolveLanguage(lang) === 'es' ? 'Datos restablecidos' : 'Data reset');
              }}
              onResetSelectedDefaults={handleResetSelectedDefaults}
              onRescanLibrary={() => void handleRescanPowerampFolders()}
              onCleanupLibrary={handleCleanupLibrary}
              duplicateSummary={duplicateSummary}
              onCleanDuplicates={handleCleanDuplicates}
              onSignOutAll={() => {
                handleSignOutGoogleAndYtm();
                setConnectedServices([]);
                localStorage.setItem('melodic_services', '[]');
                showToast(resolveLanguage(lang) === 'es' ? 'Sesión cerrada' : 'Signed out');
              }}
              onExportData={handleExportData}
              onBuildBackupData={buildBackupData}
              onTriggerRestoreBackup={() => restoreBackupRef.current?.click()}
              onTriggerFileImport={() => fileImportRef.current?.click()}
              onOpenLinkImport={() => setActiveSheet('importLink')}
              onTriggerAudioImport={() => audioImportRef.current?.click()}
              onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
              onBack={() => switchMainTab('home')}
              onToast={showToast}
            />
          )}
        </main>

        <div
          className={`fixed ${
            forcePhone ? '' : 'lg:absolute'
          } bottom-0 left-0 right-0 z-30 flex flex-col pointer-events-none transform-gpu`}
          style={{ transform: 'translate3d(0, 0, 0)' }}
        >
          {/* Soft ambient bottom fade keeps transparent nav icons & labels razor-clean over scrolling text */}
          <div
            className="absolute inset-x-0 bottom-0 h-[calc(100%+2.5rem)] pointer-events-none -z-10"
            style={{
              background:
                'linear-gradient(to top, rgba(5,5,7,0.96) 0%, rgba(5,5,7,0.84) 44%, rgba(5,5,7,0.34) 76%, transparent 100%)',
            }}
            aria-hidden="true"
          />
          {currentTrack && (
            <div
              role="button"
              tabIndex={0}
              onTouchStart={(event) => {
                const touch = event.touches.length === 1 ? event.touches[0] : null;
                playerSwipeStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
              }}
              onTouchEnd={(event) => {
                const start = playerSwipeStartRef.current;
                playerSwipeStartRef.current = null;
                if (!start || event.changedTouches.length !== 1) return;
                const touch = event.changedTouches[0];
                const dx = touch.clientX - start.x;
                const dy = touch.clientY - start.y;
                if (dy < -32 && Math.abs(dy) > Math.abs(dx) * 1.15) {
                  playerSwipeAtRef.current = Date.now();
                  setFullPlayerOpen(true);
                }
              }}
              onTouchCancel={() => { playerSwipeStartRef.current = null; }}
              onClickCapture={(event) => {
                if (Date.now() - playerSwipeAtRef.current < 700) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              }}
              onClick={() => setFullPlayerOpen(true)}
              onKeyDown={(e) => { if (e.key === 'Enter') setFullPlayerOpen(true); }}
              className={`pointer-events-auto relative overflow-hidden flex items-center gap-2.5 sm:gap-3 cursor-pointer transition-all ${
                (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'pure_black'
                  ? 'bg-black border border-white/[0.12] shadow-[0_8px_28px_rgba(0,0,0,0.65)]'
                  : (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'transparent'
                  ? 'bg-black/30 border border-white/[0.16] backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.38)]'
                  : (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'blur'
                  ? 'backdrop-blur-2xl bg-white/[0.1] border border-white/[0.18] shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
                  : (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'gradient'
                  ? 'backdrop-blur-xl bg-gradient-to-r from-[#18181f]/90 via-[#101318]/85 to-black/90 border border-white/[0.14] shadow-[0_8px_28px_rgba(0,0,0,0.5)]'
                  : 'backdrop-blur-2xl bg-[#0c0c12]/78 border border-white/[0.14] shadow-[0_10px_30px_rgba(0,0,0,0.55)] active:bg-[#16161f]/85'
              } ${
                (displaySettings.miniPlayerShape || 'capsule') === 'capsule'
                  ? 'mx-3 mb-1.5 rounded-full pl-2 pr-2.5 py-1.5'
                  : 'mx-2 mb-1.5 rounded-2xl px-2.5 py-2'
              }`}
              style={
                (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'gradient'
                  ? {
                      backgroundImage: `linear-gradient(120deg, ${accentColor}33 0%, rgba(16,18,22,0.92) 55%, rgba(9,9,13,0.96) 100%)`,
                      borderColor: `${accentColor}44`,
                    }
                  : (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'transparent' ||
                    (displaySettings.miniPlayerBgStyle || 'follow_theme') === 'follow_theme'
                  ? { borderColor: `${accentColor}38` }
                  : undefined
              }
              aria-label={resolveLanguage(lang) === 'es' ? 'Abrir reproductor' : 'Open player'}
            >
              <CoverArt
                track={currentTrack}
                className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 ring-1 ring-white/15"
                rounded={(displaySettings.miniPlayerShape || 'capsule') === 'capsule' ? 'rounded-full' : 'rounded-xl'}
              />
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="text-sm font-semibold text-white truncate">{currentTrack.title}</p>
                <SlidingArtistText text={currentTrack.artist} className="text-xs text-zinc-300/90" />
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); toggleLike(currentTrack); }}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full text-zinc-200 hover:text-white flex items-center justify-center shrink-0"
                aria-label={translate(lang, 'favorites')}
              >
                <LikeStarsIcon
                  className="w-[19px] h-[19px]"
                  filled={likedTrackIds.has(currentTrack.id)}
                  style={likedTrackIds.has(currentTrack.id) ? { color: accentColor } : undefined}
                />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleTogglePlay(); }}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-black flex items-center justify-center shrink-0 shadow-md"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-[18px] h-[18px] sm:w-5 sm:h-5 fill-black" /> : <Play className="w-[18px] h-[18px] sm:w-5 sm:h-5 fill-black ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); playNextTrack(false); }}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full text-white flex items-center justify-center shrink-0"
                aria-label="Next"
              >
                <SkipForward className="w-[18px] h-[18px] sm:w-5 sm:h-5 fill-white" />
              </button>
              <MiniPlayerProgressBar
                style={displaySettings.playerSliderStyle || 'neon_glow'}
                progress={duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0}
                accentColor={accentColor}
                isPlaying={isPlaying}
                isCapsule={(displaySettings.miniPlayerShape || 'capsule') === 'capsule'}
              />
            </div>
          )}

          {/* Mobile Floating Transparent Bottom Nav Bar with multi-color gradient border & Más opciones */}
          {moreNavOpen && (
            <div
              className="fixed inset-0 z-[55] pointer-events-auto"
              onClick={() => setMoreNavOpen(false)}
              aria-hidden="true"
            />
          )}
          <div
            onTouchStart={(e) => e.stopPropagation()}
            className={`${
              forcePhone ? '' : 'lg:hidden'
            } pointer-events-auto relative z-[60] w-full px-3 pt-1 pb-[max(0.55rem,var(--safe-bottom))]`}
          >
            {moreNavOpen && (
              <div
                role="menu"
                aria-label="Más opciones"
                className="absolute right-3 bottom-[calc(100%+4px)] w-56 max-w-[calc(100vw-1.5rem)] rounded-[24px] border border-white/10 bg-[#0b0c10]/90 backdrop-blur-2xl shadow-[0_18px_48px_rgba(0,0,0,0.68)] overflow-hidden"
              >
                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setPendingSettingsSubpage(null);
                      switchMainTab('settings');
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-[16px] flex items-center gap-3 text-[13.5px] font-medium transition-colors ${
                      activeTab === 'settings'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-zinc-100 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span style={{ color: accentColor }} className="flex shrink-0">
                      <SettingsHexIcon active={activeTab === 'settings'} className="w-[18px] h-[18px]" />
                    </span>
                    <span>{translate(lang, 'settings')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setActiveSheet('eq');
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between text-[13.5px] font-medium transition-colors ${
                      eqEnabled
                        ? 'bg-white/[0.1] text-white'
                        : 'text-zinc-100 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <SlidersHorizontal className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
                      <span>{translate(lang, 'equalizer')}</span>
                    </span>
                    <span
                      className="text-[10.5px] font-mono-tabular px-2 py-0.5 rounded-full"
                      style={
                        eqEnabled
                          ? { backgroundColor: `${accentColor}26`, color: accentColor }
                          : { color: '#a1a1aa' }
                      }
                    >
                      {eqEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <div className="my-1 mx-2 border-b border-white/10" aria-hidden="true" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setPendingSettingsSubpage('themes');
                      switchMainTab('settings');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center gap-3 text-[13.5px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <Palette className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
                    <span>Temas y colores</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setSliderStyleModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between gap-2 text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <AudioLines className="w-[17px] h-[17px] shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">{resolveLanguage(lang) === 'es' ? 'Estilo de barra' : 'Slider style'}</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0 max-w-[78px] truncate">
                      {getPlayerSliderStyleLabel(displaySettings.playerSliderStyle)}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const nextShape = (displaySettings.miniPlayerShape || 'capsule') === 'capsule' ? 'rectangular' : 'capsule';
                      setDisplaySettings((prev) => {
                        const next = { ...prev, miniPlayerShape: nextShape as 'capsule' | 'rectangular' };
                        try {
                          localStorage.setItem('melodic_display_settings', JSON.stringify(next));
                        } catch {
                          // Ignore
                        }
                        return next;
                      });
                      showToast(
                        resolveLanguage(lang) === 'es'
                          ? `Mini reproductor: ${nextShape === 'capsule' ? 'Cápsula' : 'Rectangular'}`
                          : `Mini player: ${nextShape === 'capsule' ? 'Capsule' : 'Rectangular'}`
                      );
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between gap-2 text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Disc3 className="w-[17px] h-[17px] shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">{resolveLanguage(lang) === 'es' ? 'Modo mini' : 'Mini shape'}</span>
                    </span>
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                      style={{ backgroundColor: `${accentColor}26`, color: accentColor }}
                    >
                      {(displaySettings.miniPlayerShape || 'capsule') === 'capsule'
                        ? resolveLanguage(lang) === 'es' ? 'Cápsula' : 'Capsule'
                        : 'Rect'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setMiniBgModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between gap-2 text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="w-[17px] h-[17px] shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">{resolveLanguage(lang) === 'es' ? 'Fondo mini' : 'Mini bg'}</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0 max-w-[78px] truncate">
                      {getMiniPlayerBgLabel(displaySettings.miniPlayerBgStyle)}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const nextGlass = !(displaySettings.liquidGlass ?? true);
                      setDisplaySettings((prev) => {
                        const next = { ...prev, liquidGlass: nextGlass };
                        try {
                          localStorage.setItem('melodic_display_settings', JSON.stringify(next));
                        } catch {
                          // Ignore
                        }
                        return next;
                      });
                      showToast(
                        resolveLanguage(lang) === 'es'
                          ? `Barra inferior: ${nextGlass ? 'Cristal' : 'Transparente'}`
                          : `Bottom bar: ${nextGlass ? 'Glass' : 'Transparent'}`
                      );
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between gap-2 text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Layers className="w-[17px] h-[17px] shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">{resolveLanguage(lang) === 'es' ? 'Barra inferior' : 'Bottom bar'}</span>
                    </span>
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                      style={
                        (displaySettings.liquidGlass ?? true)
                          ? { backgroundColor: `${accentColor}26`, color: accentColor }
                          : { backgroundColor: 'rgba(255,255,255,0.08)', color: '#d4d4d8' }
                      }
                    >
                      {(displaySettings.liquidGlass ?? true)
                        ? resolveLanguage(lang) === 'es' ? 'Cristal' : 'Glass'
                        : resolveLanguage(lang) === 'es' ? 'Transp.' : 'Transp.'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setActiveSheet('queue');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center gap-3 text-[13.5px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <ListMusic className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
                    <span>Cola de reproducción</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      setActiveSheet('timer');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between text-[13.5px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <Clock className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
                      <span>{translate(lang, 'timer')}</span>
                    </span>
                    {sleepLabel && (
                      <span className="text-[10.5px] font-mono-tabular text-zinc-300">
                        {sleepLabel}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      switchMainTab('streaming');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[16px] flex items-center gap-3 text-[13.5px] font-medium text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  >
                    <Radio className="w-[18px] h-[18px] shrink-0" style={{ color: accentColor }} />
                    <span>{translate(lang, 'streaming')}</span>
                  </button>
                </div>
              </div>
            )}

            <nav
              className={`w-full grid grid-cols-5 items-center px-1.5 rounded-[28px] select-none touch-manipulation transition-all ${
                displaySettings.slimNavBar ? 'min-h-[52px] py-0.5' : 'min-h-[64px] py-1'
              } ${
                (displaySettings.liquidGlass ?? true) && !displaySettings.reduceEffects
                  ? 'bg-[#0e0f14]/55 backdrop-blur-2xl border border-white/[0.12] shadow-[0_10px_32px_rgba(0,0,0,0.45)]'
                  : (displaySettings.liquidGlass ?? true)
                  ? 'bg-[#0e0f14]/88 border border-white/[0.1]'
                  : 'bg-transparent border border-transparent shadow-none'
              }`}
              style={{ contain: 'layout style paint' }}
              aria-label="Mobile navigation"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMoreNavOpen(false);
                      switchMainTab(item.id);
                    }}
                    aria-label={item.label}
                    className={`${
                      displaySettings.slimNavBar ? 'min-h-[46px]' : 'min-h-[56px]'
                    } w-full min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 touch-manipulation`}
                  >
                    <span
                      className={`flex items-center justify-center transition-all pointer-events-none rounded-full ${
                        active ? 'px-2.5 sm:px-3.5 py-1.5' : 'px-2 sm:px-2.5 py-1'
                      }`}
                      style={{
                        color: active ? accentColor : `${accentColor}bf`,
                        backgroundColor: active ? `${accentColor}1f` : 'transparent',
                      }}
                    >
                      <Icon active={active} className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] shrink-0 pointer-events-none" />
                    </span>
                    <span
                      className="text-[10.5px] leading-none font-medium truncate max-w-full px-0.5 pointer-events-none"
                      style={{
                        color: active ? '#ffffff' : 'rgba(255,255,255,0.78)',
                        textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                      }}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMoreNavOpen((prev) => !prev)}
                aria-label="Más opciones"
                aria-expanded={moreNavOpen}
                className={`${
                  displaySettings.slimNavBar ? 'min-h-[46px]' : 'min-h-[56px]'
                } w-full min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 touch-manipulation`}
              >
                <span
                  className={`flex items-center justify-center transition-all pointer-events-none rounded-full ${
                    moreNavOpen || activeTab === 'settings' || activeTab === 'streaming'
                      ? 'px-2.5 sm:px-3.5 py-1.5'
                      : 'px-2 sm:px-2.5 py-1'
                  }`}
                  style={{
                    color:
                      moreNavOpen || activeTab === 'settings' || activeTab === 'streaming'
                        ? accentColor
                        : `${accentColor}bf`,
                    backgroundColor:
                      moreNavOpen || activeTab === 'settings' || activeTab === 'streaming'
                        ? `${accentColor}1f`
                        : 'transparent',
                  }}
                >
                  <MoreVertical className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] shrink-0 pointer-events-none" />
                </span>
                <span
                  className="text-[10.5px] leading-none font-medium truncate max-w-full px-0.5 pointer-events-none"
                  style={{
                    color:
                      moreNavOpen || activeTab === 'settings' || activeTab === 'streaming'
                        ? '#ffffff'
                        : 'rgba(255,255,255,0.78)',
                    textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                  }}
                >
                  Más
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreNavOpen(false);
                  switchMainTab('home');
                }}
                aria-label="Melodic"
                className={`${
                  displaySettings.slimNavBar ? 'min-h-[46px]' : 'min-h-[56px]'
                } w-full min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 touch-manipulation`}
              >
                <span
                  className="mix-neon-card !rounded-xl flex items-center justify-center pointer-events-none w-8 h-8"
                  style={{ ['--mix-delay' as string]: '-0.8s' }}
                >
                  <span className="mix-neon-border-layer" aria-hidden="true">
                    <span className="mix-neon-ring" />
                  </span>
                  <MelodicBrandMark className="relative z-[1] w-[28px] h-[28px] rounded-[10px] shrink-0 pointer-events-none" />
                </span>
                <span
                  className="font-display text-[10.5px] leading-none font-bold tracking-tight truncate max-w-full px-0.5 pointer-events-none"
                  style={{
                    color: '#ffffff',
                    textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                  }}
                >
                  Melodic
                </span>
              </button>
            </nav>
          </div>
        </div>
      </div>

      {/* Full Screen Vertical Audio Canvas Player */}
      <FullPlayerDrawer
        open={fullPlayerOpen}
        partial={false}
        lang={lang}
        track={currentTrack}
        isPlaying={isPlaying}
        isLiked={!!(currentTrack && likedTrackIds.has(currentTrack.id))}
        isShuffle={isShuffle}
        repeatMode={repeatMode}
        infinityQueue={infinityQueue}
        infinityLoading={infinityLoading}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        queueCount={activeList.length}
        sleepLabel={sleepLabel}
        activeStationLabel={activeStationLabel}
        stationLoading={stationLoading}
        ytBlocked={ytBlocked}
        overlayOpen={activeSheet !== null}
        codecLabel={currentCodec || currentTrack?.codec}
        backgroundMode={playerBg}
        sliderStyle={displaySettings.playerSliderStyle || 'neon_glow'}
        visualizerEnabled={visualizerEnabled}
        accentColor={accentColor}
        onClose={() => setFullPlayerOpen(false)}
        onTogglePlay={handleTogglePlay}
        onPrev={playPrevTrack}
        onNext={() => playNextTrack(false)}
        onSeek={(secs) => audioEngine.seek(secs)}
        onVolumeChange={(v) => {
          setVolume(v);
          audioEngine.setVolume(v);
        }}
        onToggleShuffle={() => {
          const next = !isShuffle;
          setIsShuffle(next);
          if (next && queue.length) {
            const shuf = generateShuffled(queue, currentTrack || undefined);
            setShuffledQueue(shuf);
            setCurrentIndex(0);
          } else if (!next && currentTrack) {
            const idx = queue.findIndex((t) => t.id === currentTrack.id);
            if (idx >= 0) setCurrentIndex(idx);
          }
        }}
        onToggleRepeat={() => {
          const modes: RepeatMode[] = ['off', 'all', 'one'];
          setRepeatMode(modes[(modes.indexOf(repeatMode) + 1) % modes.length]);
        }}
        onToggleInfinityQueue={handleToggleInfinityQueue}
        onToggleLike={() => currentTrack && toggleLike(currentTrack)}
        onStartRadio={() => {
          if (currentTrack) void startTrackRadio(currentTrack);
        }}
        onLoadMoreSimilar={() => {
          void handleLoadMoreSimilar();
        }}
        onDislikeCurrent={() => {
          if (currentTrack) handleDislikeAndRemoveTrack(currentTrack);
        }}
        onGoArtist={() => {
          if (currentTrack?.artist) openArtistProfile(currentTrack.artist);
        }}
        onOpenEq={() => setActiveSheet('eq')}
        onOpenQueue={() => setActiveSheet('queue')}
        onOpenTimer={() => setActiveSheet('timer')}
        onOpenEdit={() => setActiveSheet('editTrack')}
        onAddToPlaylist={() => {
          if (currentTrack) {
            setPendingTrackForPlaylist(currentTrack);
            setActiveSheet('playlistModal');
          }
        }}
        onDownload={() => {
          if (currentTrack) void handleSaveOfflineTrack(currentTrack);
        }}
        onShare={() => {
          if (currentTrack) void shareTrackSafely(currentTrack);
        }}
        onOpenMenu={() => setActiveSheet('playerMenu')}
        onOpenSliderStyle={() => setSliderStyleModalOpen(true)}
      />

      {/* Sheets & Modals */}
      <SheetsAndModals
        activeSheet={activeSheet}
        lang={lang}
        accentColor={accentColor}
        platform={platform}
        playlists={visiblePlaylists}
        selectedPlaylist={selectedPlaylist}
        pendingTrackForPlaylist={pendingTrackForPlaylist}
        contextTrack={contextTrack}
        currentTrack={currentTrack}
        queue={activeList}
        currentIndex={currentIndex}
        infinityQueue={infinityQueue}
        infinityLoading={infinityLoading}
        likedTrackIds={likedTrackIds}
        connectedServices={connectedServices}
        googleAccount={googleAccount}
        googleSignedIn={googleSignedIn}
        googleAuthError={googleAuthError}
        ytmSession={ytmSession}
        sleepLabel={sleepLabel}
        eqEnabled={eqEnabled}
        eqPreset={eqPreset}
        eqGains={eqGains}
        eqPreamp={eqPreamp}
        onClose={() => {
          setActiveSheet(null);
          setPendingTrackForPlaylist(null);
          setImportLinkError(null);
        }}
        onOpenSheet={(s) => {
          setImportLinkError(null);
          setActiveSheet(s);
        }}
        onCreatePlaylist={(name, desc) => {
          createPlaylist(name, desc, pendingTrackForPlaylist ? [pendingTrackForPlaylist] : []);
          setPendingTrackForPlaylist(null);
        }}
        onAddTrackToExistingPlaylist={(plId, track) => {
          setPlaylists((prev) => {
            const next = prev.map((p) =>
              p.id === plId ? { ...p, tracks: [...p.tracks, track] } : p
            );
            void savePlaylistsToDb(next);
            return next;
          });
          showToast(translate(lang, 'addedQueue'));
        }}
        onRemoveTrackFromPlaylist={(plId, trackId) => {
          setPlaylists((prev) => {
            const next = prev.map((p) =>
              p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
            );
            void savePlaylistsToDb(next);
            return next;
          });
        }}
        onRenamePlaylist={renamePlaylist}
              onDeletePlaylist={(plId) => deletePlaylists([plId])}
        onPlayQueue={startPlaybackQueue}
        onJumpToQueueIndex={(idx) => playTrackFromList(activeList, idx)}
        onRemoveFromQueueIndex={handleRemoveQueueIndex}
        onReorderQueue={handleReorderQueueIndex}
        onClearQueue={handleClearUpcomingQueue}
        isShuffle={isShuffle}
        repeatMode={repeatMode}
        currentTime={currentTime}
        duration={duration}
        activeStationLabel={activeStationLabel}
        subscriptions={subscriptions}
        onToggleShuffle={() => {
          const next = !isShuffle;
          setIsShuffle(next);
          if (next && queue.length) {
            const shuf = generateShuffled(queue, currentTrack || undefined);
            setShuffledQueue(shuf);
            setCurrentIndex(0);
          } else if (!next && currentTrack) {
            const idx = queue.findIndex((t) => t.id === currentTrack.id);
            if (idx >= 0) setCurrentIndex(idx);
          }
        }}
        onToggleRepeat={() => {
          const modes: RepeatMode[] = ['off', 'all', 'one'];
          setRepeatMode(modes[(modes.indexOf(repeatMode) + 1) % modes.length]);
        }}
        onSaveQueueAsPlaylist={(customName?: string) => {
          if (!activeList.length) return;
          const es = resolveLanguage(lang) === 'es';
          const fallbackName = activeStationLabel
            ? `${es ? 'Cola' : 'Queue'} · ${activeStationLabel}`
            : es
            ? `Cola (${activeList.length})`
            : `Queue (${activeList.length})`;
          const finalName = customName?.trim() || fallbackName;
          createPlaylist(finalName, `${activeList.length} ${es ? 'pistas' : 'tracks'}`, activeList);
        }}
        allTracks={allTracks}
        tasteGenres={tasteGenres}
        playCounts={playCounts}
        recentHistory={visibleRecentHistory}
        onCreateSmartPlaylist={(name, desc, tracks) => createPlaylist(name, desc, tracks)}
        onToggleInfinityQueue={handleToggleInfinityQueue}
        onLoadMoreSimilar={() => {
          void handleLoadMoreSimilar();
        }}
        onTriggerFileImport={() => fileImportRef.current?.click()}
        onTriggerArtistsImport={() => artistImportRef.current?.click()}
        onTriggerAudioImport={() => audioImportRef.current?.click()}
        onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
        onTriggerRecoverLocal={() => void handleRecoverLocalPlayback()}
        brokenLocalCount={brokenLocalCount}
        onComposeQuickMix={() => {
          const mixTracks = [...allTracks].sort(() => Math.random() - 0.5).slice(0, 10);
          createPlaylist(resolveLanguage(lang) === 'es' ? 'Mix rápido' : 'Quick mix', '', mixTracks);
          if (mixTracks.length) startPlaybackQueue(mixTracks, 0);
        }}
        importLinkError={importLinkError}
        onImportLink={handleImportLink}
        onSelectTimer={(val) => {
          if (val === 'off') {
            setSleepRemaining(0);
            setSleepEndOfTrack(false);
            showToast(resolveLanguage(lang) === 'es' ? 'Temporizador desactivado' : 'Timer off');
          } else if (val === 'end') {
            setSleepRemaining(0);
            setSleepEndOfTrack(true);
            showToast(resolveLanguage(lang) === 'es' ? 'Se detendrá al terminar la pista' : 'Stops at end of track');
          } else {
            setSleepEndOfTrack(false);
            setSleepRemaining(val * 60);
            showToast(`${val} min`);
          }
        }}
        onToggleEqEnabled={(on) => {
          setEqEnabled(on);
          audioEngine.setEqEnabled(on);
          showToast(on ? 'EQ ON' : 'EQ OFF');
        }}
        onSelectEqPreset={(p) => {
          setEqPreset(p);
          audioEngine.setPreset(p);
          setEqGains([...audioEngine.customGains]);
        }}
        onChangeEqBand={(idx, val) => {
          audioEngine.setBandGain(idx, val);
          setEqPreset('custom');
          setEqGains([...audioEngine.customGains]);
        }}
        onChangeEqAllBands={(gains) => {
          audioEngine.setAllBandGains(gains, true);
          setEqPreset('custom');
          setEqGains([...audioEngine.customGains]);
        }}
        onChangeEqPreamp={(db) => {
          setEqPreamp(db);
          audioEngine.setPreampDb(db);
        }}
        onSwitchToWebAudioDriver={() => {
          setAudioSettings((prev) => {
            const next = { ...prev, audioDriver: 'webaudio' as const };
            localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
            return next;
          });
          showToast('Web Audio DSP');
        }}
        onSelectPlatform={(p) => {
          setPlatform(p);
          localStorage.setItem('melodic_platform', p);
        }}
        onSelectLanguage={(l) => {
          setLang(l);
          localStorage.setItem('melodic_lang', l);
          showToast(
            l === 'system'
              ? translate(l, 'systemDefault')
              : l === 'es'
              ? 'Idioma: Español'
              : 'Language: English'
          );
        }}
        onToggleService={(s) => {
          setConnectedServices((prev) => {
            const exists = prev.includes(s);
            const next = exists ? prev.filter((x) => x !== s) : [...prev, s];
            localStorage.setItem('melodic_services', JSON.stringify(next));
            showToast(`${s} — ${exists ? translate(lang, 'disconnected') : translate(lang, 'connected')}`);
            return next;
          });
        }}
        onGoogleSignIn={async () => {
          await handleGoogleSignIn();
        }}
        onGoogleAccountUpdated={(acc) => {
          setGoogleSignedIn(true);
          setGoogleAccount(acc);
          try {
            localStorage.setItem('melodic_yt_account', JSON.stringify(acc));
          } catch {
            // Ignore storage errors
          }
        }}
        cloudSyncStatus={cloudSyncStatus}
        cloudSyncError={cloudSyncError}
        onSyncFirebaseCloud={
          firebaseUid
            ? async () => {
                const es = resolveLanguage(lang) === 'es';
                const ok = await pushAllToFirebaseCloud(firebaseUid, true);
                showToast(
                  ok
                    ? es
                      ? 'Biblioteca sincronizada con Firebase'
                      : 'Library synced to Firebase'
                    : es
                    ? 'No se pudo sincronizar con Firebase'
                    : 'Could not sync to Firebase'
                );
              }
            : undefined
        }
        onSignOutGoogle={() =>
          handleSignOutGoogleAndYtm(
            resolveLanguage(lang) === 'es' ? 'Sesión cerrada' : 'Signed out'
          )
        }
        onImportYtmTracks={(ytTracks, sourceName) => {
          if (!ytTracks.length) return;
          setImportedTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const fresh = ytTracks.filter((t) => !seen.has(t.id));
            const next = [...fresh, ...prev];
            persistImportedCatalog(next);
            return next;
          });
          createPlaylist(sourceName, `${ytTracks.length} tracks`, ytTracks);
        }}
        onYtmSessionChange={(st) => {
          setYtmSession(st);
          window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: st }));
        }}
        onEnsureYtmAddon={ensureYtmAddonInstalled}
        onContextPlayNext={(t) => {
          setQueue((prev) => {
            const next = [...prev];
            next.splice(Math.max(0, currentIndex + 1), 0, t);
            return next;
          });
          if (isShuffle) {
            setShuffledQueue((prev) => {
              const next = [...prev];
              next.splice(Math.max(0, currentIndex + 1), 0, t);
              return next;
            });
          }
          showToast(translate(lang, 'playNextToast'));
        }}
        onContextToQueue={(t) => {
          setQueue((prev) => [...prev, t]);
          if (isShuffle) setShuffledQueue((prev) => [...prev, t]);
          showToast(translate(lang, 'addedQueue'));
        }}
        onContextLike={toggleLike}
        onContextDownload={(t) => void handleSaveOfflineTrack(t)}
        onContextGoArtist={(t) => {
          if (t.artist) openArtistProfile(t.artist);
        }}
        onContextGoAlbum={(t) => {
          if (t.album) openAlbumProfile(t.album, t);
        }}
        onContextTaste={(t) => {
          void startTrackRadio(t);
        }}
        onContextNotInterested={(t) => {
          handleDislikeAndRemoveTrack(t);
        }}
        onContextShare={(t) => {
          void shareTrackSafely(t);
        }}
        onContextOpenYouTube={(t) => {
          const videoId = extractYouTubeId(t.youtubeId || t.src);
          if (!videoId) return;
          void openYouTubeVideo(videoId).catch(() => {
            showToast(resolveLanguage(lang) === 'es' ? 'No se pudo abrir YouTube' : 'Could not open YouTube');
          });
        }}
        onContextAddToPlaylist={(t) => {
          setPendingTrackForPlaylist(t);
          setActiveSheet('playlistModal');
        }}
        onSaveTrackEdits={(trackId, patch) => {
          patchTrackEverywhere(trackId, patch);
          showToast(resolveLanguage(lang) === 'es' ? 'Pista actualizada' : 'Track updated');
        }}
        onShowToast={showToast}
        playerSliderStyle={displaySettings.playerSliderStyle || 'neon_glow'}
        miniPlayerShape={displaySettings.miniPlayerShape || 'capsule'}
        miniPlayerBgStyle={displaySettings.miniPlayerBgStyle || 'follow_theme'}
        onOpenSliderStyle={() => setSliderStyleModalOpen(true)}
        onToggleMiniPlayerShape={() => {
          const nextShape = (displaySettings.miniPlayerShape || 'capsule') === 'capsule' ? 'rectangular' : 'capsule';
          setDisplaySettings((prev) => {
            const next = { ...prev, miniPlayerShape: nextShape as 'capsule' | 'rectangular' };
            try {
              localStorage.setItem('melodic_display_settings', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
          showToast(
            resolveLanguage(lang) === 'es'
              ? `Mini reproductor: ${nextShape === 'capsule' ? 'Cápsula' : 'Rectangular'}`
              : `Mini player: ${nextShape === 'capsule' ? 'Capsule' : 'Rectangular'}`
          );
        }}
        onOpenMiniPlayerBg={() => setMiniBgModalOpen(true)}
      />

      <ExternalFolderPickerModal
        open={folderPickerOpen}
        es={resolveLanguage(lang) === 'es'}
        accentColor={accentColor}
        isAndroidApk={isAndroidApkRuntime()}
        stagedEntries={stagedFolderEntries}
        stagedFolderMeta={stagedFolderMeta}
        onClearStaged={() => {
          setStagedFolderEntries([]);
          setStagedFolderMeta(null);
        }}
        onPickExternalFolder={() => void pickExternalFolderIntoTree()}
        onPickExternalFiles={() => audioImportRef.current?.click()}
        onImportStagedEntries={(entries, meta) => {
          setStagedFolderEntries([]);
          setStagedFolderMeta(null);
          if (meta?.handle && meta.folderId) {
            void scanDirectoryHandle(meta.handle, meta.folderId, 'import', entries);
          } else {
            void ingestLocalFileEntries(entries, { mode: 'import', autoPlay: false });
          }
        }}
        onImportMediaStoreTracks={(tracks, safMeta) => {
          void importAndroidMediaStoreTracksInBackground(tracks, safMeta);
        }}
        onClose={() => setFolderPickerOpen(false)}
      />

      {/* Poweramp-Style Local Scan Progress Card */}
      {localScanState.active && (
        <div className="fixed bottom-36 lg:bottom-24 left-1/2 -translate-x-1/2 z-[88] w-[min(92vw,380px)] rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 px-4 py-3 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                <span className="truncate flex items-center gap-1.5">
                  <FolderSync className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                  {localScanState.mode === 'recover'
                    ? resolveLanguage(lang) === 'es'
                      ? 'Recuperando audio local…'
                      : 'Recovering local audio…'
                    : resolveLanguage(lang) === 'es'
                    ? 'Escaneando carpetas…'
                    : 'Scanning folders…'}
                </span>
                <span className="font-mono-tabular text-zinc-300 shrink-0">
                  {localScanState.scanned}/{localScanState.total}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">{localScanState.currentFile}</p>
              <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${
                      localScanState.total > 0
                        ? Math.round((localScanState.scanned / localScanState.total) * 100)
                        : 10
                    }%`,
                    backgroundColor: accentColor,
                  }}
                />
              </div>
              {localScanState.skipped > 0 && (
                <p className="text-[10px] text-amber-400 flex items-center gap-1 mt-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>
                    {localScanState.skipped}{' '}
                    {resolveLanguage(lang) === 'es' ? 'archivos protegidos omitidos' : 'protected files skipped'}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {coverZoom &&
        typeof document !== 'undefined' &&
        (() => {
          const es = resolveLanguage(lang) === 'es';
          const matchedTrack = coverZoom.track?.id
            ? allTracks.find((t) => t.id === coverZoom.track?.id) || null
            : null;
          const resolvedTrack: Track | null =
            matchedTrack ||
            (coverZoom.track?.src
              ? {
                  id: coverZoom.track.id || `cover_${coverZoom.title}`,
                  title: coverZoom.track.title || coverZoom.title,
                  artist: coverZoom.track.artist || coverZoom.artist || (es ? 'Desconocido' : 'Unknown'),
                  platform: coverZoom.track.platform || 'youtube',
                  duration: typeof coverZoom.track.duration === 'number' ? coverZoom.track.duration : 0,
                  src: coverZoom.track.src,
                  ...coverZoom.track,
                }
              : null);
          const meta = resolvedTrack || coverZoom.track || null;
          const isLiked = resolvedTrack ? likedTrackIds.has(resolvedTrack.id) : false;
          const isOffline = resolvedTrack ? offlineDownloads.some((d) => d.id === resolvedTrack.id) : false;
          const durationLabel =
            typeof meta?.duration === 'number'
              ? meta.duration > 0
                ? formatTime(meta.duration)
                : meta.platform === 'radio'
                ? 'LIVE'
                : '—'
              : '—';
          const platformLabel = meta?.platform
            ? meta.platform === 'youtube'
              ? 'YT MUSIC'
              : meta.platform === 'local'
              ? es
                ? 'Archivo local'
                : 'Local file'
              : meta.platform.toUpperCase()
            : 'Melodic';
          const formatLabel = meta?.codec || meta?.mime || (meta?.platform === 'local' ? 'Audio' : 'Stream');
          const sizeLabel =
            typeof meta?.fileSize === 'number' && meta.fileSize > 0
              ? `${(meta.fileSize / (1024 * 1024)).toFixed(1)} MB`
              : '';
          const characteristics: Array<{ label: string; value: string }> = [
            { label: es ? 'Álbum' : 'Album', value: meta?.album || (es ? 'Sencillo' : 'Single') },
            { label: es ? 'Duración' : 'Duration', value: durationLabel },
            { label: es ? 'Fuente' : 'Source', value: platformLabel },
            { label: es ? 'Formato' : 'Format', value: formatLabel },
            ...(meta?.genre ? [{ label: es ? 'Género' : 'Genre', value: meta.genre }] : []),
            ...(meta?.year ? [{ label: es ? 'Año' : 'Year', value: meta.year }] : []),
            ...(sizeLabel ? [{ label: es ? 'Tamaño' : 'Size', value: sizeLabel }] : []),
            ...(meta?.folder ? [{ label: es ? 'Carpeta' : 'Folder', value: meta.folder }] : []),
            ...(meta?.bpm ? [{ label: 'BPM', value: meta.bpm }] : []),
          ];

          return createPortal(
            <div
              role="dialog"
              aria-label={coverZoom.title}
              className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-6"
              onClick={() => setCoverZoom(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-[#121216] border border-white/15 p-5 shadow-2xl space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                      {es ? 'Carátula y detalles' : 'Cover & details'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCoverZoom(null)}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center shrink-0 transition-colors"
                    aria-label={es ? 'Cerrar' : 'Close'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-col items-center text-center gap-3">
                  {coverZoom.src ? (
                    <img
                      src={coverZoom.src}
                      alt={coverZoom.title}
                      referrerPolicy="no-referrer"
                      className="w-56 h-56 sm:w-64 sm:h-64 rounded-2xl object-cover shadow-2xl border border-white/10 bg-zinc-900"
                    />
                  ) : (
                    <div className="w-52 h-52 rounded-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-white/10 flex items-center justify-center shadow-2xl">
                      <Disc3 className="w-20 h-20 text-zinc-500" />
                    </div>
                  )}

                  <div className="w-full min-w-0 space-y-1">
                    <p className="text-lg font-bold text-white truncate">{coverZoom.title}</p>
                    {coverZoom.artist && (
                      <p className="text-sm text-zinc-300 truncate">{coverZoom.artist}</p>
                    )}
                    <p className="text-[11px] text-zinc-500 truncate">
                      {[platformLabel, meta?.album, meta?.year].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {es ? 'Características' : 'Characteristics'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {characteristics.map((item) => (
                      <div
                        key={item.label}
                        className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3 py-2 min-w-0"
                      >
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500">{item.label}</p>
                        <p className="text-xs font-semibold text-white truncate mt-0.5">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {resolvedTrack && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      {es ? 'Opciones' : 'Options'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          startPlaybackQueue([resolvedTrack], 0);
                          setCoverZoom(null);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl text-black font-semibold text-xs flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                        style={{ backgroundColor: accentColor }}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>{es ? 'Reproducir' : 'Play'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setQueue((prev) => {
                            const next = [...prev];
                            next.splice(Math.max(0, currentIndex + 1), 0, resolvedTrack);
                            return next;
                          });
                          if (isShuffle) {
                            setShuffledQueue((prev) => {
                              const next = [...prev];
                              next.splice(Math.max(0, currentIndex + 1), 0, resolvedTrack);
                              return next;
                            });
                          }
                          showToast(translate(lang, 'playNextToast'));
                          setCoverZoom(null);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        <ListEnd className="w-4 h-4" />
                        <span className="truncate">{translate(lang, 'playNext')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setQueue((prev) => [...prev, resolvedTrack]);
                          if (isShuffle) setShuffledQueue((prev) => [...prev, resolvedTrack]);
                          showToast(translate(lang, 'addedQueue'));
                          setCoverZoom(null);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <ListPlus className="w-4 h-4" />
                        <span className="truncate">{es ? 'Añadir a la cola' : 'Add to queue'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleLike(resolvedTrack)}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <LikeStarsIcon
                          className="w-4 h-4"
                          filled={isLiked}
                          style={isLiked ? { color: accentColor } : undefined}
                        />
                        <span className="truncate">
                          {isLiked ? (es ? 'En favoritos' : 'Favorited') : translate(lang, 'favorites')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void startTrackRadio(resolvedTrack);
                          setCoverZoom(null);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <Radio className="w-4 h-4" />
                        <span className="truncate">{translate(lang, 'startRadio')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPendingTrackForPlaylist(resolvedTrack);
                          setCoverZoom(null);
                          setActiveSheet('playlistModal');
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="truncate">{es ? 'Añadir a playlist' : 'Add to playlist'}</span>
                      </button>

                      {resolvedTrack.artist && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverZoom(null);
                            openArtistProfile(resolvedTrack.artist);
                          }}
                          className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                        >
                          <User className="w-4 h-4" />
                          <span className="truncate">{es ? 'Ir al artista' : 'Go to artist'}</span>
                        </button>
                      )}

                      {resolvedTrack.album && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverZoom(null);
                            openAlbumProfile(resolvedTrack.album!, resolvedTrack);
                          }}
                          className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                        >
                          <Disc3 className="w-4 h-4" />
                          <span className="truncate">{es ? 'Ver álbum' : 'View album'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          void handleSaveOfflineTrack(resolvedTrack);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        <span className="truncate">
                          {isOffline ? (es ? 'Sin conexión' : 'Saved') : translate(lang, 'download')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void shareTrackSafely(resolvedTrack);
                        }}
                        className="min-h-[42px] px-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span className="truncate">{translate(lang, 'share')}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setContextTrack(resolvedTrack);
                        setCoverZoom(null);
                        setActiveSheet('trackContext');
                      }}
                      className="w-full min-h-[40px] px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 text-xs font-semibold transition-colors"
                    >
                      {es ? 'Más opciones y editar etiquetas' : 'More options & edit tags'}
                    </button>
                  </div>
                )}
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Quick Slider Style & Mini Player Background Modals */}
      <PlayerSliderStyleModal
        open={sliderStyleModalOpen}
        value={displaySettings.playerSliderStyle || 'neon_glow'}
        accentColor={accentColor}
        es={resolveLanguage(lang) === 'es'}
        onSelect={(style) => {
          setDisplaySettings((prev) => {
            const next = { ...prev, playerSliderStyle: style };
            try {
              localStorage.setItem('melodic_display_settings', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
          showToast(
            `${resolveLanguage(lang) === 'es' ? 'Estilo de barra:' : 'Slider style:'} ${getPlayerSliderStyleLabel(style)}`
          );
        }}
        onClose={() => setSliderStyleModalOpen(false)}
      />
      <MiniPlayerBgModal
        open={miniBgModalOpen}
        value={displaySettings.miniPlayerBgStyle || 'follow_theme'}
        accentColor={accentColor}
        es={resolveLanguage(lang) === 'es'}
        onSelect={(style) => {
          setDisplaySettings((prev) => {
            const next = { ...prev, miniPlayerBgStyle: style };
            try {
              localStorage.setItem('melodic_display_settings', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
          showToast(
            `${resolveLanguage(lang) === 'es' ? 'Fondo mini:' : 'Mini bg:'} ${getMiniPlayerBgLabel(style)}`
          );
        }}
        onClose={() => setMiniBgModalOpen(false)}
      />

      {/* Rich Social Share Modal (Cover Card + Details + Audio/Video) */}
      <ShareTrackModal
        track={shareModalTrack}
        lang={lang}
        accentColor={accentColor}
        onClose={() => setShareModalTrack(null)}
        onToast={showToast}
      />

      {/* YouTube Channel Explorer Modal (Namida-style full channel loader) */}
      <YouTubeChannelModal
        channel={openYtChannel}
        lang={lang}
        accentColor={accentColor}
        currentTrackId={currentTrack?.id}
        subscribedIds={subscribedIds}
        onToggleSubscribe={(item) => toggleSubscription(item)}
        onPlayQueue={(tracks, index) => {
          startPlaybackQueue(tracks, index);
        }}
        onOpenContext={(t) => {
          setContextTrack(t);
          setActiveSheet('trackContext');
        }}
        onStartRadio={(t) => void startTrackRadio(t)}
        onSaveAsPlaylist={(name, desc, tracks) => {
          createPlaylist(name, desc, tracks);
          showToast(
            resolveLanguage(lang) === 'es'
              ? `Playlist guardada (${tracks.length} pistas)`
              : `Playlist saved (${tracks.length} tracks)`
          );
        }}
        onToast={showToast}
        onClose={() => setOpenYtChannel(null)}
      />

      {/* Toast Notification */}
      {toastMsg &&
        (typeof document !== 'undefined'
          ? createPortal(
              <div
                role="status"
                className="fixed bottom-28 lg:bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-zinc-900 border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap"
              >
                {toastMsg}
              </div>,
              document.body
            )
          : (
              <div
                role="status"
                className="fixed bottom-28 lg:bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-zinc-900 border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap"
              >
                {toastMsg}
              </div>
            ))}
    </div>
  );
}
