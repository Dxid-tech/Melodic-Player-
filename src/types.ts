export type Language = 'system' | 'es' | 'en';
export type ResolvedLanguage = 'es' | 'en';
export type NavTab = 'home' | 'library' | 'search' | 'streaming' | 'settings';
export type PlatformId =
  | 'youtube'
  | 'soundcloud'
  | 'spotify'
  | 'deezer'
  | 'yandex'
  | 'vk'
  | 'radio'
  | 'all';
export type LibrarySubtab =
  | 'all'
  | 'songs'
  | 'folders'
  | 'albums'
  | 'artists'
  | 'subscriptions'
  | 'genres'
  | 'favorites'
  | 'playlists'
  | 'explorer';
export type SearchChip = 'all' | 'tracks' | 'albums' | 'artists' | 'playlists' | 'channels';
export type SortMode = 'recent' | 'alpha' | 'count';
export type RepeatMode = 'off' | 'all' | 'one';
export type PlayerLayout = 'standard' | 'vinyl' | 'big';
export type PlayerBackground = 'none' | 'tint' | 'unified' | 'cover' | 'color';
export type PlayerSliderStyle =
  | 'capsule'
  | 'material'
  | 'wavy'
  | 'squiggly'
  | 'slim'
  | 'neon_glow'
  | 'gradient_flow'
  | 'star_cosmic'
  | 'liquid_lava'
  | 'audio_visualizer'
  | 'retro_dot_matrix'
  | 'vinyl_groove'
  | 'cyber_beam';
export type MiniPlayerBgStyle =
  | 'follow_theme'
  | 'transparent'
  | 'blur'
  | 'gradient'
  | 'pure_black';
export type RestoreMode = 'nothing' | 'track';
export type EqPresetId = 'flat' | 'bass' | 'pop' | 'rock' | 'electronic' | 'vocal' | 'jazz' | 'custom';
export type HomeSourceFilter = 'all' | 'local' | 'network';

export interface AudioEngineSettings {
  audioDriver: 'webaudio' | 'html5' | 'direct';
  fixed16Bit: boolean;
  usbDacExclusive: boolean;
  usbSampleRate: '44.1 kHz' | '48 kHz' | '88.2 kHz' | '96 kHz' | '176.4 kHz' | '192 kHz' | '384 kHz';
  usbBitDepth: '16-bit' | '24-bit' | '32-bit';
  usbPacketSize: '32 packets/URB' | '64 packets/URB' | '128 packets/URB' | '256 packets/URB';
  dsdMode: 'PCM Conversion' | 'DoP (DSD over PCM)' | 'Native DSD';
  btExclusive: boolean;
  btDeviceName: string;
  btSampleRate: '44100 Hz' | '48000 Hz' | '88200 Hz' | '96000 Hz';
  btBitDepth: '16-bit' | '24-bit' | '32-bit';
  btCodec: 'SBC' | 'AAC' | 'aptX' | 'aptX HD' | 'LDAC' | 'LHDC';
  soxQuality: 'Quick' | 'Low' | 'Medium' | 'High' | 'Very High (slowest)';
  soxPhase: 'Minimum Phase' | 'Intermediate Phase' | 'Linear Phase';
  soxDithering: 'None' | 'Rectangular' | 'Triangular' | 'Triangular (High-Pass)' | 'Shibata';
  soxCutoffRatio: number;
  monoPlayback: boolean;
  stereoSwap: boolean;
  process64Bit: boolean;
  extendedFlags: boolean;
  playNextFolder: boolean;
  audioFocus: 'duck' | 'pause' | 'ignore';
  browserCaptureRate: '44.1 kHz' | '48 kHz';
}

export interface DisplaySettings {
  uiScale: number;
  disableTabletLayout: boolean;
  usePreviousUi: boolean;
  reduceEffects: boolean;
  showNetworkAlbumArt: boolean;
  showSpeedDial?: boolean;
  speedDialLimit?: 6 | 9 | 12;
  miniPlayerShape?: 'capsule' | 'rectangular';
  playerSliderStyle?: PlayerSliderStyle;
  miniPlayerBgStyle?: MiniPlayerBgStyle;
  slimNavBar?: boolean;
  liquidGlass?: boolean;
  showPlayRandomButton?: boolean;
  showLikedPlaylist?: boolean;
  showDownloadedPlaylist?: boolean;
}

export interface CloudStorageEntry {
  id: string;
  provider: 'google_drive' | 'onedrive';
  accountLabel: string;
  connectedAt: number;
}

export interface NetworkStorageEntry {
  id: string;
  protocol: 'SMB' | 'FTP' | 'SFTP' | 'WebDAV';
  name: string;
  host: string;
  username?: string;
  path?: string;
  addedAt: number;
}

export interface RegisteredFolder {
  id: string;
  name: string;
  source: string;
  addedAt: number;
  lastScannedAt?: number;
  trackCount?: number;
  mode?: 'handle' | 'indexeddb';
  needsPermission?: boolean;
}

export type StreamingPluginId =
  | 'youtube_music'
  | 'metrolist'
  | 'navidrome'
  | 'subsonic'
  | 'opensubsonic'
  | 'monochrome'
  | 'airsonic'
  | 'jellyfin'
  | 'plex'
  | 'ampache'
  | 'funkwhale'
  | 'radio_browser'
  | 'internet_archive'
  | 'custom_m3u';

export interface StreamingPluginEntry {
  id: string;
  pluginId: StreamingPluginId;
  name: string;
  serverUrl: string;
  username?: string;
  tokenOrPassword?: string;
  enabled: boolean;
  trackCount?: number;
  lastSyncAt?: number;
  addedAt: number;
}

export interface StreamingSettings {
  cloudStorages: CloudStorageEntry[];
  networkStorages: NetworkStorageEntry[];
  plugins?: StreamingPluginEntry[];
  dlnaMediaServer: boolean;
  dlnaUpnpRenderer: boolean;
  networkIndexingFolders: string[];
  autoScanLibrary: boolean;
  tagEncoding: 'UTF-8' | 'ISO-8859-1' | 'Windows-1252';
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  folder?: string;
  platform: 'youtube' | 'soundcloud' | 'spotify' | 'deezer' | 'vk' | 'yandex' | 'radio' | 'local';
  cover?: string;
  duration: number;
  youtubeId?: string | null;
  src: string;
  storageUri?: string;
  relativePath?: string;
  fileName?: string;
  fileSize?: number;
  year?: string;
  genre?: string;
  mime?: string;
  codec?: string;
  addedAt?: number;
  // Extended ID3 metadata (optional)
  albumArtist?: string;
  trackNumber?: string;
  discNumber?: string;
  composer?: string;
  comment?: string;
  lyrics?: string;
  bpm?: string;
  unresolvedImport?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  desc?: string;
  tracks: Track[];
  created: number;
}

export interface ImportedArtist {
  id: string;
  name: string;
  genre?: string;
  cover?: string;
  addedAt: number;
}

export interface UserProfile {
  name: string;
  handle: string;
  tags: string;
}

export interface GoogleAccount {
  email?: string;
  name?: string;
  photoUrl?: string;
  provider?: string;
  connectedAt: number;
}

export type SettingsSubpageKey =
  | 'edit_profile'
  | 'privacy'
  | 'subscription'
  | 'taste'
  | 'statistics'
  | 'notifications'
  | 'general'
  | 'audio'
  | 'cache'
  | 'view'
  | 'player'
  | 'customization'
  | 'import_menu'
  | 'network_folders'
  | 'other_library'
  | 'lastfm'
  | 'ytmusic'
  | 'metrolist'
  | 'soundcloud'
  | 'speed_dial'
  | 'app_info'
  | 'themes'
  | 'navigation'
  | 'media_lists'
  | 'now_playing'
  | 'page_home'
  | 'home_icon'
  | 'page_library'
  | 'page_album'
  | 'page_artist'
  | 'page_genre'
  | 'page_playlists'
  | 'page_search'
  | 'advanced'
  | 'lyrics_settings'
  | 'downloads_storage';

export interface SpeedDialItem {
  id: string;
  kind: 'playlist' | 'artist' | 'album' | 'track';
  title: string;
  subtitle?: string;
  cover?: string;
}

export interface RemoteCollection {
  kind: 'playlist' | 'artist' | 'channel';
  id: string;
  title: string;
  subtitle: string;
  cover: string;
}

export type YouTubeChannelTabId = 'videos' | 'shorts' | 'streams' | 'playlists' | 'about';

export interface YouTubeChannelSummary {
  id: string;
  title: string;
  handle?: string;
  subtitle?: string;
  subscribers?: string;
  videoCount?: string;
  cover: string;
  banner?: string;
  description?: string;
  verified?: boolean;
  joinedText?: string;
  country?: string;
  url?: string;
}

export interface YouTubeChannelPlaylist {
  id: string;
  title: string;
  subtitle?: string;
  cover: string;
  videoCount?: string;
}

export interface YouTubeChannelContentResponse {
  channel: YouTubeChannelSummary | null;
  tab: YouTubeChannelTabId;
  items: Track[];
  playlists: YouTubeChannelPlaylist[];
  continuation?: string | null;
  hasMore: boolean;
  availableTabs?: YouTubeChannelTabId[];
}
