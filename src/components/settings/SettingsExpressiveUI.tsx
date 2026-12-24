import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  FileInput,
  HelpCircle,
  Link2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Search,
  X,
  ZoomIn,
} from 'lucide-react';

export const UI_PREFS_STORAGE_KEY = 'melodic_ui_prefs_v1';

export interface HomeSectionItem {
  id: string;
  labelEs: string;
  labelEn: string;
  kindEs: string;
  kindEn: string;
  enabled: boolean;
  configurable?: boolean;
}

export const DEFAULT_HOME_SECTIONS: HomeSectionItem[] = [
  { id: 'home_icon', labelEs: 'Icono de página de inicio', labelEn: 'Home page icon', kindEs: 'Icono', kindEn: 'Icon', enabled: true, configurable: true },
  { id: 'quick_access', labelEs: 'Accesos rápidos (2)', labelEn: 'Quick access (2)', kindEs: 'Acceso directo', kindEn: 'Shortcut', enabled: true },
  { id: 'shortcuts', labelEs: 'Accesos directos', labelEn: 'Shortcuts', kindEs: 'Acceso directo', kindEn: 'Shortcut', enabled: true },
  { id: 'continue', labelEs: 'Continuar escuchando', labelEn: 'Continue listening', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'fav_playlists', labelEs: 'Listas de reproducción favoritas', labelEn: 'Favorite playlists', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'fav_albums', labelEs: 'Álbumes favoritos', labelEn: 'Favorite albums', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'fav_tracks', labelEs: 'Pistas favoritas', labelEn: 'Favorite tracks', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'fav_artists', labelEs: 'Artistas favoritos', labelEn: 'Favorite artists', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'fav_radios', labelEs: 'Radios de Internet favoritas', labelEn: 'Favorite internet radios', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'recent_albums', labelEs: 'Álbumes añadidos recientemente', labelEn: 'Recently added albums', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'rediscover', labelEs: 'Redescubrir álbumes', labelEn: 'Rediscover albums', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
  { id: 'last_played', labelEs: 'Últimos álbumes reproducidos', labelEn: 'Last played albums', kindEs: 'Fila predeterminada', kindEn: 'Default row', enabled: true },
];

export interface InterfacePrefs {
  // Themes
  themeMode: 'system_dark' | 'amoled' | 'dark' | 'light';
  iconPack: string;
  colorSource: string;
  playerColorSource: string;
  ignoreBgSurfaces: boolean;
  // Navigation & media start
  mainTabsLabel: string;
  sameTabsLandscape: boolean;
  portraitNavStyle: string;
  landscapeNavStyle: string;
  navLeftOnRight: boolean;
  navButtonBg: boolean;
  skipGenreDetails: string;
  skipArtistDetails: string;
  dragPlayNext: boolean;
  dragAddPlaylist: boolean;
  showPlaybackToasts: boolean;
  showSlowPrepToasts: boolean;
  defaultTrackAction: string;
  defaultAudiobookAction: string;
  defaultPlaylistAlbumAction: string;
  disableWeightedShuffle: boolean;
  autoExpandPlayer: boolean;
  // Now playing
  coverAccentExtraction: string;
  showChapterProgress: boolean;
  // Home icon
  homeIconMode: string;
  homeIconBanner: boolean;
  homeIconContainer: string;
  homeIconSize: number;
  homeIconAlignLeft: boolean;
  // Artist page
  artistPagePalette: string;
  artistPageBg: string;
  artistPageOverlay: boolean;
  artistHighlightShortcuts: boolean;
  artistTwoPaneLandscape: boolean;
  artistComposerFilter: boolean;
  artistContentOrder: string;
  artistPortraitHeader: 'Panorámico' | 'Compacto' | 'Solo texto';
  artistLandscapeHeader: 'Lateral' | 'Panorámico' | 'Compacto';
  artistShowTopTracks: boolean;
  artistShowAbout: boolean;
  artistShowContentHeaders: boolean;
  // Advanced
  appLogo: string;
  keepScreenOn: string;
  screenOrientation: string;
  forceInternalDisplay: string;
  forceExternalDisplay: string;
  cornerRadiusSize: number;
  showPreviewExitPrompt: boolean;
  showTrackNumbers: boolean;
  explicitSymbols: string;
  nowPlayingImageSource: string;
  fadeScrollingText: boolean;
  hideStatusBar: boolean;
  topBarBgMode: string;
  topBarColor: string;
  topBarTransparency: number;
  hideTopFilter: boolean;
  hideTopCast: boolean;
  showTopSearch: boolean;
  showChangelog: boolean;
  hideTipBadges: boolean;
  // Playback & audio sources
  audioSourceOrder: string[];
  audioSourceEnabled: Record<string, boolean>;
  wifiQuality: string;
  mobileQuality: string;
  autoLosslessByOutput: boolean;
  dolbyAtmos: boolean;
  outputPrecision: '16bit' | '32bit';
  preferUsbDac: boolean;
  loudnessNormalization: boolean;
  spatialAudio3d: boolean;
  swipePlayNext: boolean;
  convertVideoToAudio: boolean;
  noRepeatInSession: boolean;
  stopOnTaskRemove: boolean;
  // Appearance extras
  animatedVideoCanvas: boolean;
  systemDynamicIsland: boolean;
  defaultOpenTab: 'home' | 'library' | 'search' | 'settings';
  // Lyrics & subtitles
  syncedLyrics: boolean;
  lyricsSourcesLabel: string;
  lyricsTranslationLang: string;
  spotifyCanvasToken: string;
  lyricsTextPosition: 'Left' | 'Center' | 'Right';
  lyricsAnimationStyle: 'Classic Fade' | 'Kinetic Slide' | 'Bounce Glow' | 'Karaoke Wipe';
  lyricsGlowingEffect: boolean;
  lyricsTextSize: number;
  lyricsLineSpacing: number;
  lyricsTapToSeek: boolean;
  lyricsAutoScroll: boolean;
  lyricsRespectAgentPos: boolean;
  // Downloads & storage
  autoDownloadLiked: boolean;
  autoDownloadPlayed: boolean;
  downloadQuality: string;
  downloadNetwork: string;
  askQualityBeforeDownload: boolean;
  showCachedSongsFolder: boolean;
  songCacheLimitMb: number;
  imageCacheMb: number;
  // Home sections order
  homeSections: HomeSectionItem[];
}

export const DEFAULT_INTERFACE_PREFS: InterfacePrefs = {
  themeMode: 'system_dark',
  iconPack: 'Predeterminado',
  colorSource: 'Predeterminado',
  playerColorSource: 'Vibrante',
  ignoreBgSurfaces: false,
  mainTabsLabel: 'Inicio, Biblioteca, Buscar, Ajustes',
  sameTabsLandscape: true,
  portraitNavStyle: 'Barra de navegación inferior (Sin etiquetas)',
  landscapeNavStyle: 'Carril de navegación izquierdo (Sin etiquetas)',
  navLeftOnRight: false,
  navButtonBg: false,
  skipGenreDetails: 'Deshabilitado',
  skipArtistDetails: 'Deshabilitado',
  dragPlayNext: false,
  dragAddPlaylist: false,
  showPlaybackToasts: false,
  showSlowPrepToasts: true,
  defaultTrackAction: 'Reproducir',
  defaultAudiobookAction: 'Reanudar',
  defaultPlaylistAlbumAction: 'Reproducir',
  disableWeightedShuffle: false,
  autoExpandPlayer: false,
  coverAccentExtraction: 'Automático',
  showChapterProgress: false,
  homeIconMode: 'Personalizado',
  homeIconBanner: true,
  homeIconContainer: 'Ninguno',
  homeIconSize: 124,
  homeIconAlignLeft: false,
  artistPagePalette: 'Tema de la aplicación',
  artistPageBg: 'De la paleta',
  artistPageOverlay: false,
  artistHighlightShortcuts: true,
  artistTwoPaneLandscape: false,
  artistComposerFilter: true,
  artistContentOrder: 'Álbumes, Mejores pistas, Listas de reproducción, Acerca de',
  artistPortraitHeader: 'Panorámico',
  artistLandscapeHeader: 'Lateral',
  artistShowTopTracks: true,
  artistShowAbout: true,
  artistShowContentHeaders: true,
  appLogo: 'Predeterminado',
  keepScreenOn: 'Apagado',
  screenOrientation: 'Retrato (Vertical)',
  forceInternalDisplay: 'Predeterminado',
  forceExternalDisplay: 'Predeterminado',
  cornerRadiusSize: 8,
  showPreviewExitPrompt: true,
  showTrackNumbers: false,
  explicitSymbols: 'Antes del título',
  nowPlayingImageSource: 'Pista',
  fadeScrollingText: true,
  hideStatusBar: false,
  topBarBgMode: 'Sólido',
  topBarColor: 'Automático',
  topBarTransparency: 25,
  hideTopFilter: false,
  hideTopCast: false,
  showTopSearch: false,
  showChangelog: true,
  hideTipBadges: false,
  audioSourceOrder: ['monochrome', 'kuwo', 'netease'],
  audioSourceEnabled: { monochrome: true, kuwo: true, netease: true },
  wifiQuality: 'Alta',
  mobileQuality: 'Alta',
  autoLosslessByOutput: true,
  dolbyAtmos: true,
  outputPrecision: '16bit',
  preferUsbDac: false,
  loudnessNormalization: false,
  spatialAudio3d: true,
  swipePlayNext: false,
  convertVideoToAudio: true,
  noRepeatInSession: false,
  stopOnTaskRemove: false,
  animatedVideoCanvas: true,
  systemDynamicIsland: true,
  defaultOpenTab: 'home',
  syncedLyrics: true,
  lyricsSourcesLabel:
    'am-lyrics, lrc.red, LyricsPlus, BetterLyrics, QQ Music, Megalobiz, LRCLIB, YouTube captions, YouTube Music, KuGou, Unison, Genius',
  lyricsTranslationLang: 'Follows the app language',
  spotifyCanvasToken: 'Active (Cloud Key Synced)',
  lyricsTextPosition: 'Left',
  lyricsAnimationStyle: 'Classic Fade',
  lyricsGlowingEffect: false,
  lyricsTextSize: 12,
  lyricsLineSpacing: 1.2,
  lyricsTapToSeek: true,
  lyricsAutoScroll: true,
  lyricsRespectAgentPos: true,
  autoDownloadLiked: false,
  autoDownloadPlayed: false,
  downloadQuality: 'Sin pérdida',
  downloadNetwork: 'Wi-Fi & Mobile',
  askQualityBeforeDownload: false,
  showCachedSongsFolder: true,
  songCacheLimitMb: 512,
  imageCacheMb: 18,
  homeSections: DEFAULT_HOME_SECTIONS,
};

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_INTERFACE_PREFS;
    const parsed = JSON.parse(raw) as Partial<InterfacePrefs>;
    return {
      ...DEFAULT_INTERFACE_PREFS,
      ...parsed,
      homeSections:
        Array.isArray(parsed.homeSections) && parsed.homeSections.length > 0
          ? parsed.homeSections
          : DEFAULT_HOME_SECTIONS,
    };
  } catch {
    return DEFAULT_INTERFACE_PREFS;
  }
}

export function saveInterfacePrefs(prefs: InterfacePrefs): void {
  try {
    localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export const M3_THEME_SWATCHES = [
  '#7ccbf0',
  '#b8cbd4',
  '#c4c1f0',
  '#0e5f76',
  '#4f626a',
  '#56527e',
  '#ffffff',
  '#1db954',
  '#f59e0b',
  '#fb7185',
] as const;

export const M3_SEGMENT_RADIUS = (index: number, total: number): string => {
  if (total <= 1) return 'rounded-[24px]';
  if (index === 0) return 'rounded-t-[24px] rounded-b-[6px]';
  if (index === total - 1) return 'rounded-t-[6px] rounded-b-[24px]';
  return 'rounded-[6px]';
};

export const M3TopBar: React.FC<{
  title?: string;
  onBack?: () => void;
  onSearchToggle?: () => void;
  onPreview?: () => void;
  onHelp?: () => void;
  compactTitle?: boolean;
}> = ({ title, onBack, onSearchToggle, onPreview, onHelp, compactTitle = false }) => (
  <div className="sticky top-0 z-20 -mx-4 sm:-mx-6 px-3 sm:px-5 pt-2 pb-2 bg-black/95 backdrop-blur-md">
    <div className="flex items-center justify-between gap-2 min-h-[48px]">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-white/[0.08] active:bg-white/[0.12] flex items-center justify-center text-white shrink-0 transition-colors"
            aria-label="Volver"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        {compactTitle && title && (
          <h1 className="font-display text-[20px] font-semibold text-white truncate tracking-[-0.01em]">
            {title}
          </h1>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {onSearchToggle && (
          <button
            type="button"
            onClick={onSearchToggle}
            className="w-10 h-10 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 transition-colors"
            aria-label="Buscar"
          >
            <Search className="w-[20px] h-[20px]" />
          </button>
        )}
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="w-10 h-10 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 transition-colors"
            aria-label="Vista previa"
          >
            <Eye className="w-[20px] h-[20px]" />
          </button>
        )}
        {onHelp && (
          <button
            type="button"
            onClick={onHelp}
            className="w-10 h-10 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 transition-colors"
            aria-label="Ayuda"
          >
            <HelpCircle className="w-[20px] h-[20px]" />
          </button>
        )}
      </div>
    </div>
  </div>
);

export const M3BigTitle: React.FC<{ title: string }> = ({ title }) => (
  <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.12] font-bold text-white tracking-[-0.025em] px-1 pt-2 pb-1 text-balance">
    {title}
  </h1>
);

export const M3Switch: React.FC<{
  active: boolean;
  accentColor: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}> = ({ active, accentColor, label, disabled = false, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    role="switch"
    aria-checked={active}
    aria-label={label}
    className={`relative w-[52px] h-[32px] rounded-full shrink-0 transition-colors flex items-center px-[3px] ${
      active ? '' : 'bg-[#1f2024] border-2 border-zinc-400/70'
    } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    style={active ? { backgroundColor: accentColor } : undefined}
  >
    <span
      className={`w-[24px] h-[24px] rounded-full flex items-center justify-center transition-transform duration-150 ${
        active ? 'translate-x-[22px] bg-[#07151a]' : 'translate-x-0 bg-zinc-400/90 text-[#121316]'
      }`}
    >
      {active ? (
        <Check className="w-3.5 h-3.5 stroke-[2.8]" style={{ color: accentColor }} />
      ) : (
        <X className="w-3.5 h-3.5 stroke-[2.8] text-[#121316]" />
      )}
    </span>
  </button>
);

export const M3Section: React.FC<{
  title: string;
  accentColor: string;
  defaultOpen?: boolean;
  onReset?: () => void;
  children: React.ReactNode;
}> = ({ title, accentColor, defaultOpen = true, onReset, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <section className="settings-group space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="settings-group-title flex-1 text-left text-[17px] leading-snug font-semibold tracking-[-0.01em] py-1"
          style={{ color: accentColor }}
        >
          {title}
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 transition-colors"
              aria-label={`Restablecer ${title}`}
            >
              <RotateCcw className="w-[18px] h-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            style={{ color: accentColor }}
            aria-label={open ? 'Contraer sección' : 'Expandir sección'}
          >
            {open ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="flex flex-col gap-[2px]">
          {items.map((child, idx) => (
            <div
              key={idx}
              className={`bg-[#121316] overflow-hidden ${M3_SEGMENT_RADIUS(idx, items.length)}`}
            >
              {child}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const M3IconCircle: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
}> = ({ icon: Icon }) => (
  <span className="w-10 h-10 rounded-full bg-white/[0.06] flex items-center justify-center text-zinc-100 shrink-0">
    <Icon className="w-[19px] h-[19px] stroke-[1.9]" />
  </span>
);

export const M3Row: React.FC<{
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string;
  sub?: string;
  accentColor: string;
  trailing?: 'chevron' | 'dropdown' | 'none';
  disabled?: boolean;
  onClick?: () => void;
}> = ({
  icon,
  label,
  value,
  sub,
  accentColor,
  trailing = 'chevron',
  disabled = false,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled || !onClick}
    onClick={onClick}
    className={`w-full min-h-[64px] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors ${
      onClick && !disabled ? 'hover:bg-white/[0.04] active:bg-white/[0.07]' : ''
    } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
  >
    <div className="flex items-center gap-3.5 min-w-0 flex-1">
      {icon ? <M3IconCircle icon={icon} /> : <span className="w-10 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className="text-[16px] leading-[1.3] font-medium text-zinc-100">{label}</p>
        {value && (
          <p className="text-[13px] leading-snug mt-0.5 truncate" style={{ color: accentColor }}>
            {value}
          </p>
        )}
        {sub && <p className="text-[12.5px] leading-snug text-zinc-400 mt-1">{sub}</p>}
      </div>
    </div>
    {trailing === 'chevron' && <ChevronRight className="w-5 h-5 text-zinc-300 shrink-0" />}
    {trailing === 'dropdown' && <ChevronDown className="w-5 h-5 text-zinc-300 shrink-0" />}
  </button>
);

export const M3ToggleRow: React.FC<{
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  sub?: string;
  active: boolean;
  accentColor: string;
  disabled?: boolean;
  onToggle: () => void;
}> = ({ icon, label, sub, active, accentColor, disabled = false, onToggle }) => (
  <div
    className={`w-full min-h-[64px] px-4 py-3.5 flex items-center justify-between gap-3 ${
      disabled ? 'opacity-45' : ''
    }`}
  >
    <div className="flex items-center gap-3.5 min-w-0 flex-1">
      {icon ? <M3IconCircle icon={icon} /> : <span className="w-10 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className="text-[16px] leading-[1.3] font-medium text-zinc-100">{label}</p>
        {sub && <p className="text-[12.5px] leading-snug text-zinc-400 mt-1">{sub}</p>}
      </div>
    </div>
    <M3Switch active={active} accentColor={accentColor} label={label} disabled={disabled} onClick={onToggle} />
  </div>
);

export const M3SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accentColor: string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', accentColor, onChange }) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1, max - min)) * 100));
  return (
    <div className="px-4 py-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[16px] font-medium text-zinc-100">{label}</p>
        <span className="text-[15px] font-mono-tabular font-semibold" style={{ color: accentColor }}>
          {value}
          {unit}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - step))}
          className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 shrink-0"
          aria-label={`Disminuir ${label}`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <div className="relative flex-1 h-7 flex items-center">
          <div className="w-full h-[14px] rounded-full bg-white/[0.12] overflow-hidden relative">
            <div
              className="h-full rounded-l-full"
              style={{
                width: `${Math.max(2, pct)}%`,
                backgroundColor: accentColor,
              }}
            />
            <span
              className="w-1.5 h-1.5 rounded-full absolute right-1.5 top-1/2 -translate-y-1/2"
              style={{ backgroundColor: accentColor }}
            />
          </div>
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[5px] h-7 rounded-full pointer-events-none"
            style={{ left: `${pct}%`, backgroundColor: accentColor }}
          />
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            aria-label={label}
          />
        </div>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + step))}
          className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 shrink-0"
          aria-label={`Aumentar ${label}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const M3DisplayScaleCard: React.FC<{
  es: boolean;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}> = ({ es, value, min = 80, max = 140, onChange }) => {
  const safeVal = Math.max(
    min,
    Math.min(max, Math.round(Number.isFinite(Number(value)) ? Number(value) : 100))
  );
  const pct = Math.max(0, Math.min(100, ((safeVal - min) / Math.max(1, max - min)) * 100));
  const titleText = es ? 'Escala de interfaz' : 'UI Scale';
  const headingText = es ? 'Pantalla' : 'Display';

  return (
    <section className="space-y-2.5" aria-label={headingText}>
      <h2 className="text-[17px] leading-snug font-semibold text-white px-1 tracking-[-0.01em]">
        {headingText}
      </h2>
      <div className="rounded-[22px] bg-[#1a1a1c] px-5 py-5 space-y-5">
        <div className="flex items-center gap-4">
          <ZoomIn className="w-6 h-6 text-white shrink-0 stroke-[2]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[18px] leading-tight font-medium text-white">
              {titleText}
            </p>
            <button
              type="button"
              onClick={() => onChange(100)}
              className="text-[14px] leading-snug text-zinc-200 font-mono-tabular mt-0.5 hover:text-white transition-colors"
              title={es ? 'Restablecer a 100%' : 'Reset to 100%'}
              aria-label={es ? `${safeVal}%. Pulsar para restablecer a 100%` : `${safeVal}%. Tap to reset to 100%`}
            >
              {safeVal}%
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3.5">
          <span className="text-[14px] font-semibold text-white font-mono-tabular shrink-0">
            {min}%
          </span>
          <div className="relative flex-1 h-7 flex items-center min-w-0">
            <div
              className="w-full h-[4px] rounded-full pointer-events-none"
              style={{
                background: `linear-gradient(to right, #ffffff 0%, #ffffff ${pct}%, #6b6b6f ${pct}%, #6b6b6f 100%)`,
              }}
            />
            <input
              type="range"
              min={min}
              max={max}
              step={1}
              value={safeVal}
              onChange={(e) => onChange(Number(e.target.value))}
              className="melodic-ui-scale-range absolute inset-0 w-full h-full m-0"
              aria-label={titleText}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={safeVal}
              aria-valuetext={`${safeVal}%`}
            />
          </div>
          <span className="text-[14px] font-semibold text-white font-mono-tabular shrink-0">
            {max}%
          </span>
        </div>
      </div>
    </section>
  );
};

export const M3StyleGrid: React.FC<{
  es: boolean;
  onChange: () => void;
  onCatalog: () => void;
  onImport: () => void;
  onSave: () => void;
}> = ({ es, onChange, onCatalog, onImport, onSave }) => (
  <div className="flex flex-col gap-[2px]">
    <div className="grid grid-cols-2 bg-[#121316] rounded-t-[24px] rounded-b-[6px] overflow-hidden divide-x divide-white/[0.08]">
      <button
        type="button"
        onClick={onChange}
        className="flex items-center gap-3 px-4 py-4 hover:bg-white/[0.04] active:bg-white/[0.07] text-left transition-colors"
      >
        <M3IconCircle icon={ArrowLeftRight} />
        <span className="text-[15.5px] font-medium text-zinc-100 truncate">
          {es ? 'Cambiar' : 'Switch'}
        </span>
      </button>
      <button
        type="button"
        onClick={onCatalog}
        className="flex items-center gap-3 px-4 py-4 hover:bg-white/[0.04] active:bg-white/[0.07] text-left transition-colors"
      >
        <M3IconCircle icon={Link2} />
        <span className="text-[15.5px] font-medium text-zinc-100 truncate">
          {es ? 'Catalogar' : 'Catalog'}
        </span>
      </button>
    </div>
    <div className="grid grid-cols-2 bg-[#121316] rounded-t-[6px] rounded-b-[24px] overflow-hidden divide-x divide-white/[0.08]">
      <button
        type="button"
        onClick={onImport}
        className="flex items-center gap-3 px-4 py-4 hover:bg-white/[0.04] active:bg-white/[0.07] text-left transition-colors"
      >
        <M3IconCircle icon={FileInput} />
        <span className="text-[15.5px] font-medium text-zinc-100 truncate">
          {es ? 'Importar' : 'Import'}
        </span>
      </button>
      <button
        type="button"
        onClick={onSave}
        className="flex items-center gap-3 px-4 py-4 hover:bg-white/[0.04] active:bg-white/[0.07] text-left transition-colors"
      >
        <M3IconCircle icon={Save} />
        <span className="text-[15.5px] font-medium text-zinc-100 truncate">
          {es ? 'Guardar' : 'Save'}
        </span>
      </button>
    </div>
  </div>
);

export const M3SwatchRow: React.FC<{
  label: string;
  selectedColor: string;
  onSelect: (color: string) => void;
}> = ({ label, selectedColor, onSelect }) => (
  <div className="px-4 py-4 space-y-3">
    <p className="text-[16px] font-medium text-zinc-100">{label}</p>
    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1">
      {M3_THEME_SWATCHES.map((hex) => {
        const selected = selectedColor.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            onClick={() => onSelect(hex)}
            className={`rounded-full shrink-0 flex items-center justify-center transition-transform ${
              selected ? 'w-11 h-11 ring-2 ring-white/80 scale-105' : 'w-10 h-10 hover:scale-105'
            }`}
            style={{ backgroundColor: hex }}
            aria-label={`Color ${hex}`}
            aria-pressed={selected}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                hex.toLowerCase() === '#0e5f76' || hex.toLowerCase() === '#56527e'
                  ? 'bg-white'
                  : 'bg-[#0b1418]'
              }`}
            />
          </button>
        );
      })}
    </div>
  </div>
);

export const M3ResetButton: React.FC<{
  label: string;
  onClick: () => void;
}> = ({ label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full min-h-[64px] px-4 py-4 rounded-[24px] bg-[#121316] hover:bg-white/[0.04] active:bg-white/[0.07] flex items-center gap-3.5 text-left transition-colors"
  >
    <M3IconCircle icon={RotateCcw} />
    <span className="text-[16px] font-medium text-zinc-100">{label}</span>
  </button>
);

export const M3StepperRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  accentColor: string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, accentColor, onChange }) => (
  <div className="w-full min-h-[64px] px-4 py-4 flex items-center justify-between gap-4">
    <div className="flex items-center gap-3.5 min-w-0 flex-1">
      <span className="w-10 shrink-0" aria-hidden="true" />
      <p className="text-[16px] leading-[1.3] font-medium text-zinc-100">{label}</p>
    </div>
    <div className="flex items-center gap-3 shrink-0">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - step))}
        className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 transition-colors"
        aria-label={`Disminuir ${label}`}
      >
        <Minus className="w-4 h-4" />
      </button>
      <span
        className="min-w-[24px] text-center text-[14.5px] font-mono-tabular font-semibold"
        style={{ color: accentColor }}
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + step))}
        className="w-8 h-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 transition-colors"
        aria-label={`Aumentar ${label}`}
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  </div>
);

export const EQ_ADVANCED_STORAGE_KEY = 'melodic_eq_advanced_v1';

export const OUTPUT_DEVICE_NAMES = [
  'COOL_Bastard',
  'DAEWOO DW2023',
  'JML4209',
  'SP-WTUBE',
  'Teléfono',
  'TWS',
] as const;

export interface EqAdvancedPrefs {
  eqExpertMode: boolean;
  eqBlockSize: number;
  manageUsbConnections: boolean;
  alwaysAskUsbPerms: boolean;
  disableUsbVolProtection: boolean;
  allowUsbSoftwareVol: boolean;
  restartOnDeviceChange: boolean;
  neverExposeMediaQueue: boolean;
  exposeMediaQueue: boolean;
  trackNumberInMediaSession: boolean;
  explicitSymbolsInMediaSession: boolean;
  disableMediaSessionRestore: boolean;
  maxSmartFlowTracks: number;
  bluetoothLyrics: boolean;
  forceHttp11: boolean;
  ignoreOfflineServerErrors: boolean;
  bypassDevices: Record<string, boolean>;
}

export const DEFAULT_EQ_ADVANCED_PREFS: EqAdvancedPrefs = {
  eqExpertMode: false,
  eqBlockSize: 8192,
  manageUsbConnections: false,
  alwaysAskUsbPerms: false,
  disableUsbVolProtection: false,
  allowUsbSoftwareVol: true,
  restartOnDeviceChange: false,
  neverExposeMediaQueue: false,
  exposeMediaQueue: false,
  trackNumberInMediaSession: false,
  explicitSymbolsInMediaSession: false,
  disableMediaSessionRestore: false,
  maxSmartFlowTracks: 12,
  bluetoothLyrics: false,
  forceHttp11: false,
  ignoreOfflineServerErrors: false,
  bypassDevices: {
    COOL_Bastard: false,
    'DAEWOO DW2023': false,
    JML4209: false,
    'SP-WTUBE': false,
    'Teléfono': false,
    TWS: false,
  },
};

export function loadEqAdvancedPrefs(): EqAdvancedPrefs {
  try {
    const raw = localStorage.getItem(EQ_ADVANCED_STORAGE_KEY);
    if (!raw) return DEFAULT_EQ_ADVANCED_PREFS;
    const parsed = JSON.parse(raw) as Partial<EqAdvancedPrefs>;
    return {
      ...DEFAULT_EQ_ADVANCED_PREFS,
      ...parsed,
      bypassDevices: {
        ...DEFAULT_EQ_ADVANCED_PREFS.bypassDevices,
        ...(parsed.bypassDevices || {}),
      },
    };
  } catch {
    return DEFAULT_EQ_ADVANCED_PREFS;
  }
}

export function saveEqAdvancedPrefs(prefs: EqAdvancedPrefs): void {
  try {
    localStorage.setItem(EQ_ADVANCED_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

