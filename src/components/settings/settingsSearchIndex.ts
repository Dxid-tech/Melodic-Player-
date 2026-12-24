import type { SettingsSubpageKey } from '../../types';
import type { EqAdvancedPrefs, InterfacePrefs } from './SettingsExpressiveUI';

export type SettingsSearchGroup =
  | 'style_general'
  | 'now_playing'
  | 'pages'
  | 'playback_audio'
  | 'output'
  | 'advanced'
  | 'accounts_library';

export interface SettingsSearchEntry {
  id: string;
  group: SettingsSearchGroup;
  title: string;
  detail: string;
  breadcrumb: string;
  keywords: string;
  /** Target subpage if navigating inside SettingsView */
  targetSubpage?: SettingsSubpageKey;
  /** Text snippet to scroll & briefly highlight once the target subpage opens */
  focusText?: string;
  onSelect: () => void;
}

export interface SettingsSearchGroupMeta {
  key: SettingsSearchGroup;
  labelEs: string;
  labelEn: string;
}

export const SETTINGS_SEARCH_GROUPS: SettingsSearchGroupMeta[] = [
  { key: 'style_general', labelEs: 'Estilo y general', labelEn: 'Style & general' },
  { key: 'now_playing', labelEs: 'Reproducción actual y letras', labelEn: 'Now playing & lyrics' },
  { key: 'pages', labelEs: 'Opciones de páginas', labelEn: 'Page options' },
  { key: 'playback_audio', labelEs: 'Audio, EQ y reproducción', labelEn: 'Audio, EQ & playback' },
  { key: 'output', labelEs: 'Configuración de salida', labelEn: 'Output configuration' },
  { key: 'advanced', labelEs: 'Ajustes avanzados', labelEn: 'Advanced settings' },
  {
    key: 'accounts_library',
    labelEs: 'Cuentas, descargas, carpetas y respaldo',
    labelEn: 'Accounts, downloads, folders & backup',
  },
];

export interface BuildSettingsSearchContext {
  es: boolean;
  eqAdv: EqAdvancedPrefs;
  uiPrefs: InterfacePrefs;
  audioDriverLabel: string;
  eqEnabled: boolean;
  langDetailLabel: string;
  storageKb: number;
  subscriptionsCount: number;
  ytmConnected: boolean;
  metrolistConnected?: boolean;
  soundcloudLabel?: string;
  lastfmUsername?: string;
  apkRuntime: boolean;
  profileName?: string;
  profileHandle?: string;
  outputDevices: readonly string[];
  openTarget: (subpage: SettingsSubpageKey, focusText?: string) => void;
  toggleBypassDevice: (device: string) => void;
  onOpenEq: () => void;
  onOpenServices: () => void;
  onOpenLanguage: () => void;
  onExportData: () => void;
  onTriggerRestoreBackup: () => void;
  onTriggerFileImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onOpenLinkImport: () => void;
  onOpenResetDialog: () => void;
  onCycleAccent: () => void;
  onToast: (msg: string) => void;
  onRescanLibrary?: () => void;
  onCleanupLibrary?: () => void;
  onCleanDuplicates?: () => void;
}

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreSettingsEntry(entry: SettingsSearchEntry, rawQuery: string): number {
  const q = normalizeSearchText(rawQuery);
  if (!q) return 1;
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length === 0) return 1;

  const title = normalizeSearchText(entry.title);
  const breadcrumb = normalizeSearchText(entry.breadcrumb);
  const detail = normalizeSearchText(entry.detail);
  const keywords = normalizeSearchText(entry.keywords);
  const haystack = `${title} ${breadcrumb} ${detail} ${keywords}`;

  // Require every query token to appear somewhere in the entry
  for (const tok of tokens) {
    if (!haystack.includes(tok)) return 0;
  }

  let score = 10;
  if (title === q) score += 120;
  else if (title.startsWith(q)) score += 80;
  else if (title.includes(q)) score += 50;

  if (breadcrumb.includes(q)) score += 25;
  if (detail.includes(q)) score += 15;
  if (keywords.includes(q)) score += 10;

  // Reward individual token title matches
  for (const tok of tokens) {
    if (title.includes(tok)) score += 12;
    else if (breadcrumb.includes(tok)) score += 6;
  }
  return score;
}

export function buildSettingsSearchEntries(ctx: BuildSettingsSearchContext): SettingsSearchEntry[] {
  const { es, eqAdv, uiPrefs, openTarget } = ctx;
  const onOff = (v: boolean) => (v ? (es ? 'Activado' : 'Enabled') : es ? 'Desactivado' : 'Disabled');

  const nav = (subpage: SettingsSubpageKey, focusText?: string) => () => openTarget(subpage, focusText);

  const bc = {
    style: es ? 'Ajustes de interfaz • Estilo de aplicación' : 'Interface settings • Application style',
    themes: es ? 'Ajustes de interfaz • General • Temas, iconos, fuentes y colores' : 'Interface settings • General • Themes, icons, fonts & colors',
    navigation: es ? 'Ajustes de interfaz • General • Navegación e inicio de medios' : 'Interface settings • General • Navigation & media start',
    mediaLists: es ? 'Ajustes de interfaz • General • Listas de medios' : 'Interface settings • General • Media lists',
    nowPlaying: es ? 'Ajustes de interfaz • Reproducción actual • Pantallas' : 'Interface settings • Now playing • Screens',
    lyrics: es ? 'Ajustes de interfaz • Reproducción actual • Letras y subtítulos' : 'Interface settings • Now playing • Lyrics and subtitles',
    downloads: es ? 'Ajustes de interfaz • Reproducción actual • Descargas y almacenamiento' : 'Interface settings • Now playing • Downloads and storage',
    pageHome: es ? 'Ajustes de interfaz • Opciones de páginas • Página de inicio' : 'Interface settings • Page options • Home page',
    homeIcon: es ? 'Ajustes de interfaz • Opciones de páginas • Página de inicio • Icono' : 'Interface settings • Page options • Home page • Icon',
    pageLibrary: es ? 'Ajustes de interfaz • Opciones de páginas • Página Biblioteca' : 'Interface settings • Page options • Library page',
    pageAlbum: es ? 'Ajustes de interfaz • Opciones de páginas • Página Álbum' : 'Interface settings • Page options • Album page',
    pageArtist: es ? 'Ajustes de interfaz • Opciones de páginas • Página Artista' : 'Interface settings • Page options • Artist page',
    pageGenre: es ? 'Ajustes de interfaz • Opciones de páginas • Página Género' : 'Interface settings • Page options • Genre page',
    pagePlaylists: es ? 'Ajustes de interfaz • Opciones de páginas • Página Listas de reproducción' : 'Interface settings • Page options • Playlists page',
    pageSearch: es ? 'Ajustes de interfaz • Opciones de páginas • Buscar página' : 'Interface settings • Page options • Search page',
    audioMain: es ? 'Ajustes de reproducción • Motor de audio y EQ' : 'Playback settings • Audio engine & EQ',
    audioUsb: es ? 'Ajustes de reproducción • USB DAC Exclusive Mode' : 'Playback settings • USB DAC Exclusive Mode',
    audioBt: es ? 'Ajustes de reproducción • Bluetooth Exclusive Mode' : 'Playback settings • Bluetooth Exclusive Mode',
    audioSox: es ? 'Ajustes de reproducción • SoX Resampler & DSP' : 'Playback settings • SoX Resampler & DSP',
    audioAdv: es ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos' : 'Playback settings • Advanced • Audio processing & devices',
    advanced: es ? 'Ajustes de interfaz • Avanzado • Ajustes avanzados' : 'Interface settings • Advanced • Advanced settings',
    advancedSys: es ? 'Ajustes de interfaz • Avanzado • Interfaz del sistema y miscelánea' : 'Interface settings • Advanced • System interface & misc',
    accounts: es ? 'Audio, cuentas y respaldo' : 'Audio, accounts & backup',
    privacy: es ? 'Audio, cuentas y respaldo • Privacidad' : 'Audio, accounts & backup • Privacy',
    notifications: es ? 'Audio, cuentas y respaldo • Notificaciones' : 'Audio, accounts & backup • Notifications',
    cache: es ? 'Audio, cuentas y respaldo • Caché y almacenamiento' : 'Audio, accounts & backup • Cache & storage',
    importMenu: es ? 'Audio, cuentas y respaldo • Importar y carpetas' : 'Audio, accounts & backup • Import & folders',
    networkFolders: es ? 'General • Listas de medios • Carpetas indexadas de red' : 'General • Media lists • Network indexing folders',
    otherLibrary: es ? 'General • Listas de medios • Otros ajustes de biblioteca' : 'General • Media lists • Other library settings',
    customization: es ? 'Ajustes de interfaz • Personalización y fondos' : 'Interface settings • Customization & backgrounds',
    appInfo: es ? 'Audio, cuentas y respaldo • Android APK y servidor' : 'Audio, accounts & backup • Android APK & server',
  };

  const entries: SettingsSearchEntry[] = [
    // =========================================================================
    // 1. ESTILO Y GENERAL
    // =========================================================================
    {
      id: 'style_cycle_accent',
      group: 'style_general',
      title: es ? 'Cambiar color de acento rápido' : 'Quick change accent color',
      detail: es ? 'Alterna entre los colores del tema Material 3' : 'Cycle through Material 3 theme colors',
      breadcrumb: bc.style,
      keywords: 'color acento tema paleta estilo cambiar rapido swatch',
      onSelect: ctx.onCycleAccent,
    },
    {
      id: 'folder_themes',
      group: 'style_general',
      title: es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors',
      detail: es ? 'Personalizar apariencia completa de Melodic' : 'Customize overall Melodic appearance',
      breadcrumb: bc.themes,
      keywords: 'carpeta tema colores fuentes iconos apariencia estilo general catalogo',
      targetSubpage: 'themes',
      onSelect: nav('themes'),
    },
    {
      id: 'theme_mode',
      group: 'style_general',
      title: es ? 'Modo de tema' : 'Theme mode',
      detail: String(uiPrefs.themeMode || (es ? 'Oscuro' : 'Dark')),
      breadcrumb: bc.themes,
      keywords: 'modo tema oscuro claro amoled sistema dark light',
      targetSubpage: 'themes',
      focusText: es ? 'Modo de tema' : 'Theme mode',
      onSelect: nav('themes', es ? 'Modo de tema' : 'Theme mode'),
    },
    {
      id: 'theme_icon_pack',
      group: 'style_general',
      title: es ? 'Pack de iconos' : 'Icon pack',
      detail: es ? 'Estilo de los iconos en la app' : 'Icon style across the app',
      breadcrumb: bc.themes,
      keywords: 'pack iconos icon estilo apariencia',
      targetSubpage: 'themes',
      focusText: es ? 'Pack de iconos' : 'Icon pack',
      onSelect: nav('themes', es ? 'Pack de iconos' : 'Icon pack'),
    },
    {
      id: 'theme_catalog',
      group: 'style_general',
      title: es ? 'Explorar catálogo de temas' : 'Browse theme catalog',
      detail: es ? 'Ver combinaciones y paletas prediseñadas' : 'Browse preset palettes and themes',
      breadcrumb: bc.themes,
      keywords: 'catalogo explorar temas paletas presets',
      targetSubpage: 'themes',
      focusText: es ? 'Explorar catálogo' : 'Browse catalog',
      onSelect: nav('themes', es ? 'Explorar catálogo' : 'Browse catalog'),
    },
    {
      id: 'theme_color_source',
      group: 'style_general',
      title: es ? 'Fuente de color predeterminada' : 'Default color source',
      detail: es ? 'Origen del color principal de la interfaz' : 'Source for primary UI color',
      breadcrumb: bc.themes,
      keywords: 'fuente color predeterminada dinamico portada monet',
      targetSubpage: 'themes',
      focusText: es ? 'Fuente de color predeterminada' : 'Default color source',
      onSelect: nav('themes', es ? 'Fuente de color predeterminada' : 'Default color source'),
    },
    {
      id: 'theme_selected_colors',
      group: 'style_general',
      title: es ? 'Colores de tema seleccionados' : 'Selected theme colors',
      detail: es ? 'Selector manual y color personalizado' : 'Manual swatch and custom color picker',
      breadcrumb: bc.themes,
      keywords: 'colores seleccionados personalizado hex picker',
      targetSubpage: 'themes',
      focusText: es ? 'Colores de tema seleccionados' : 'Selected theme colors',
      onSelect: nav('themes', es ? 'Colores de tema seleccionados' : 'Selected theme colors'),
    },
    {
      id: 'theme_now_playing_source',
      group: 'style_general',
      title: es ? 'Fuente de color de la reproducción actual' : 'Now playing color source',
      detail: es ? 'Colores derivados del reproductor' : 'Player derived colors',
      breadcrumb: bc.themes,
      keywords: 'fuente color reproduccion actual derivados portada reproductor',
      targetSubpage: 'themes',
      focusText: es ? 'Fuente de color de la reproducción actual' : 'Now playing color source',
      onSelect: nav('themes', es ? 'Fuente de color de la reproducción actual' : 'Now playing color source'),
    },
    {
      id: 'theme_ignore_bg',
      group: 'style_general',
      title: es ? 'Ignorar fondo y superficies' : 'Ignore background & surfaces',
      detail: es ? 'Mantiene el fondo oscuro puro' : 'Keep pure dark surfaces',
      breadcrumb: bc.themes,
      keywords: 'ignorar fondo superficies negro amoled',
      targetSubpage: 'themes',
      focusText: es ? 'Ignorar fondo y superficies' : 'Ignore background & surfaces',
      onSelect: nav('themes', es ? 'Ignorar fondo y superficies' : 'Ignore background & surfaces'),
    },
    {
      id: 'theme_ui_scale',
      group: 'style_general',
      title: es ? 'Escala de interfaz' : 'UI Scale',
      detail: es ? 'Pantalla · 80%–140% (también en ajustes de barra inferior)' : 'Display · 80%–140% (also in bottom bar settings)',
      breadcrumb: bc.themes,
      keywords: 'escala interfaz tamano zoom ui scale fuente pantalla display barra inferior',
      targetSubpage: 'themes',
      focusText: es ? 'Escala de interfaz' : 'UI Scale',
      onSelect: nav('themes', es ? 'Escala de interfaz' : 'UI Scale'),
    },
    {
      id: 'theme_reduce_fx',
      group: 'style_general',
      title: es ? 'Reducir efectos visuales' : 'Reduce visual effects',
      detail: es ? 'Menos desenfoque y animaciones para ahorrar batería' : 'Lower blur and motion to save battery',
      breadcrumb: bc.themes,
      keywords: 'reducir efectos visuales animaciones blur rendimiento bateria',
      targetSubpage: 'themes',
      focusText: es ? 'Reducir efectos visuales' : 'Reduce visual effects',
      onSelect: nav('themes', es ? 'Reducir efectos visuales' : 'Reduce visual effects'),
    },
    {
      id: 'customization_backgrounds',
      group: 'style_general',
      title: es ? 'Imágenes y GIF de fondo personalizados' : 'Custom background images & GIFs',
      detail: es ? 'Fondo de la app, cabecera y portada de inicio' : 'App wallpaper, hero banner and header image',
      breadcrumb: bc.customization,
      keywords: 'personalizacion imagen gif fondo wallpaper portada inicio banner url subir',
      targetSubpage: 'customization',
      onSelect: nav('customization'),
    },
    // Navegación
    {
      id: 'folder_navigation',
      group: 'style_general',
      title: es ? 'Navegación e inicio de medios' : 'Navigation & media start',
      detail: es ? 'Barra inferior, gestos y acciones predeterminadas' : 'Bottom bar, gestures and default actions',
      breadcrumb: bc.navigation,
      keywords: 'carpeta navegacion inicio barra gestos acciones general',
      targetSubpage: 'navigation',
      onSelect: nav('navigation'),
    },
    {
      id: 'nav_main_entries',
      group: 'style_general',
      title: es ? 'Entradas de navegación principal' : 'Main navigation entries',
      detail: String(uiPrefs.mainTabsLabel || 'Inicio, Biblioteca, Buscar, Ajustes'),
      breadcrumb: bc.navigation,
      keywords: 'entradas pestanas tabs navegacion principal barra inferior orden',
      targetSubpage: 'navigation',
      focusText: es ? 'Entradas de navegación principal' : 'Main navigation entries',
      onSelect: nav('navigation', es ? 'Entradas de navegación principal' : 'Main navigation entries'),
    },
    {
      id: 'nav_same_landscape',
      group: 'style_general',
      title: es ? 'Mismas entradas en modo apaisado' : 'Same entries in landscape',
      detail: es ? 'Sincronizar pestañas en orientación horizontal' : 'Keep tabs synced in landscape',
      breadcrumb: bc.navigation,
      keywords: 'apaisado landscape horizontal entradas navegacion',
      targetSubpage: 'navigation',
      focusText: es ? 'Mismas entradas en modo apaisado' : 'Same entries in landscape',
      onSelect: nav('navigation', es ? 'Mismas entradas en modo apaisado' : 'Same entries in landscape'),
    },
    {
      id: 'nav_styles',
      group: 'style_general',
      title: es ? 'Estilo de navegación retrato y apaisado' : 'Portrait & landscape navigation style',
      detail: es ? 'Apariencia de barra inferior y menú lateral' : 'Bottom bar and rail appearance',
      breadcrumb: bc.navigation,
      keywords: 'estilo navegacion retrato apaisado inferior apariencia menu izquierdo derecha fondo botones',
      targetSubpage: 'navigation',
      focusText: es ? 'Estilo de navegación retrato' : 'Portrait navigation style',
      onSelect: nav('navigation', es ? 'Estilo de navegación retrato' : 'Portrait navigation style'),
    },
    {
      id: 'nav_skip_details',
      group: 'style_general',
      title: es ? 'Saltar páginas de detalles de género y artista' : 'Skip genre & artist details pages',
      detail: es ? 'Exploración y gestos rápidos' : 'Quick browsing and gestures',
      breadcrumb: bc.navigation,
      keywords: 'saltar pagina detalles genero artista exploracion gestos',
      targetSubpage: 'navigation',
      focusText: es ? 'Saltar página de detalles' : 'Skip genre details page',
      onSelect: nav('navigation', es ? 'Saltar página de detalles' : 'Skip genre details page'),
    },
    {
      id: 'nav_drag_targets',
      group: 'style_general',
      title: es ? 'Objetivos de arrastre (Reproducir siguiente / Añadir)' : 'Drag targets (Play next / Add to playlist)',
      detail: es ? 'Zonas al arrastrar pistas' : 'Drop zones when dragging tracks',
      breadcrumb: bc.navigation,
      keywords: 'arrastre drag reproducir siguiente anadir lista destino objetivo',
      targetSubpage: 'navigation',
      focusText: es ? 'Reproducir siguiente' : 'Play next',
      onSelect: nav('navigation', es ? 'Reproducir siguiente' : 'Play next'),
    },
    {
      id: 'nav_playback_messages',
      group: 'style_general',
      title: es ? 'Mostrar mensajes de reproducción y preparación lenta' : 'Show playback & slow media messages',
      detail: es ? 'Avisos y toasts durante la carga' : 'Toast messages while preparing media',
      breadcrumb: bc.navigation,
      keywords: 'mensajes reproduccion preparacion lenta toasts avisos',
      targetSubpage: 'navigation',
      focusText: es ? 'Mostrar mensajes de reproducción' : 'Show playback messages',
      onSelect: nav('navigation', es ? 'Mostrar mensajes de reproducción' : 'Show playback messages'),
    },
    {
      id: 'nav_autoplay_tap',
      group: 'style_general',
      title: es ? 'Reproducción automática al tocar canción' : 'Autoplay when tapping a song',
      detail: es ? 'Comportamiento predeterminado al seleccionar una pista' : 'Default behavior on track tap',
      breadcrumb: bc.navigation,
      keywords: 'reproduccion automatica tocar cancion autoplay accion',
      targetSubpage: 'navigation',
      focusText: es ? 'Reproducción automática al tocar canción' : 'Autoplay when tapping a song',
      onSelect: nav('navigation', es ? 'Reproducción automática al tocar canción' : 'Autoplay when tapping a song'),
    },
    {
      id: 'nav_continue_queue',
      group: 'style_general',
      title: es ? 'Continuar cola automáticamente' : 'Continue queue automatically',
      detail: es ? 'Seguir reproduciendo pistas relacionadas' : 'Keep playing related tracks',
      breadcrumb: bc.navigation,
      keywords: 'continuar cola automaticamente queue infinita autoplay',
      targetSubpage: 'navigation',
      focusText: es ? 'Continuar cola automáticamente' : 'Continue queue automatically',
      onSelect: nav('navigation', es ? 'Continuar cola automáticamente' : 'Continue queue automatically'),
    },
    {
      id: 'nav_default_actions',
      group: 'style_general',
      title: es ? 'Acciones por defecto de pista, audiolibro y álbum' : 'Default track, audiobook & album actions',
      detail: es ? 'Qué hacer al pulsar elementos en listas' : 'Action when tapping items in lists',
      breadcrumb: bc.navigation,
      keywords: 'accion defecto predeterminada pista audiolibro album lista reproduccion',
      targetSubpage: 'navigation',
      focusText: es ? 'Acción por defecto de la pista' : 'Default track action',
      onSelect: nav('navigation', es ? 'Acción por defecto de la pista' : 'Default track action'),
    },
    {
      id: 'nav_weighted_shuffle',
      group: 'style_general',
      title: es ? 'Desactivar mezcla ponderada' : 'Disable weighted shuffle',
      detail: es ? 'Mezcla totalmente aleatoria en la cola' : 'Pure random queue shuffling',
      breadcrumb: bc.navigation,
      keywords: 'mezcla ponderada shuffle aleatorio cola',
      targetSubpage: 'navigation',
      focusText: es ? 'Desactivar mezcla ponderada' : 'Disable weighted shuffle',
      onSelect: nav('navigation', es ? 'Desactivar mezcla ponderada' : 'Disable weighted shuffle'),
    },
    {
      id: 'nav_auto_expand_player',
      group: 'style_general',
      title: es ? 'Expandir el reproductor automáticamente' : 'Auto-expand player',
      detail: es ? 'Abre el reproductor completo al reproducir' : 'Opens full player on playback',
      breadcrumb: bc.navigation,
      keywords: 'expandir reproductor automaticamente abrir completo',
      targetSubpage: 'navigation',
      focusText: es ? 'Expandir el reproductor automáticamente' : 'Auto-expand player',
      onSelect: nav('navigation', es ? 'Expandir el reproductor automáticamente' : 'Auto-expand player'),
    },
    {
      id: 'nav_search_platform',
      group: 'style_general',
      title: es ? 'Plataforma de búsqueda por defecto' : 'Default search platform',
      detail: es ? 'Fuente inicial al abrir el buscador' : 'Initial source when searching',
      breadcrumb: bc.navigation,
      keywords: 'plataforma busqueda defecto youtube soundcloud local',
      targetSubpage: 'navigation',
      focusText: es ? 'Plataforma de búsqueda por defecto' : 'Default search platform',
      onSelect: nav('navigation', es ? 'Plataforma de búsqueda por defecto' : 'Default search platform'),
    },
    {
      id: 'nav_new_playlist_pos',
      group: 'style_general',
      title: es ? 'Posición de nuevas listas' : 'New playlist position',
      detail: es ? 'Al principio o al final de tus listas' : 'Top or bottom of your playlists',
      breadcrumb: bc.navigation,
      keywords: 'posicion nuevas listas playlists orden',
      targetSubpage: 'navigation',
      focusText: es ? 'Posición de nuevas listas' : 'New playlist position',
      onSelect: nav('navigation', es ? 'Posición de nuevas listas' : 'New playlist position'),
    },
    {
      id: 'nav_startup',
      group: 'style_general',
      title: es ? 'Al iniciar, mostrar' : 'On startup, show',
      detail: es ? 'Pantalla inicial al abrir Melodic' : 'Start screen when opening Melodic',
      breadcrumb: bc.navigation,
      keywords: 'iniciar mostrar startup pantalla inicial abrir',
      targetSubpage: 'navigation',
      focusText: es ? 'Al iniciar, mostrar' : 'On startup, show',
      onSelect: nav('navigation', es ? 'Al iniciar, mostrar' : 'On startup, show'),
    },
    // Listas de medios
    {
      id: 'folder_media_lists',
      group: 'style_general',
      title: es ? 'Listas de medios' : 'Media lists',
      detail: es ? 'Biblioteca, carpetas indexadas y escaneo' : 'Library, indexing folders and scanning',
      breadcrumb: bc.mediaLists,
      keywords: 'carpeta listas medios biblioteca indexado escaneo canciones caraturas red',
      targetSubpage: 'media_lists',
      onSelect: nav('media_lists'),
    },
    {
      id: 'media_rescan',
      group: 'style_general',
      title: es ? 'Buscar nuevas canciones y reescanear biblioteca' : 'Find new songs & rescan library',
      detail: es ? 'Actualiza el índice de música local' : 'Refresh local music index',
      breadcrumb: bc.mediaLists,
      keywords: 'buscar nuevas canciones reescanear biblioteca scan actualizar carpetas',
      targetSubpage: 'media_lists',
      focusText: es ? 'Buscar nuevas canciones' : 'Find new songs',
      onSelect: () => {
        if (ctx.onRescanLibrary) ctx.onRescanLibrary();
        openTarget('media_lists', es ? 'Buscar nuevas canciones' : 'Find new songs');
      },
    },
    {
      id: 'media_cleanup',
      group: 'style_general',
      title: es ? 'Limpieza de biblioteca' : 'Library cleanup',
      detail: es ? 'Elimina entradas huérfanas o rotas' : 'Remove missing or orphaned entries',
      breadcrumb: bc.mediaLists,
      keywords: 'limpieza biblioteca limpiar duplicados rotos',
      targetSubpage: 'media_lists',
      focusText: es ? 'Limpieza de biblioteca' : 'Library cleanup',
      onSelect: () => {
        if (ctx.onCleanupLibrary) ctx.onCleanupLibrary();
        openTarget('media_lists', es ? 'Limpieza de biblioteca' : 'Library cleanup');
      },
    },
    {
      id: 'media_dedupe',
      group: 'style_general',
      title: es ? 'Limpiar música duplicada' : 'Clean duplicate music',
      detail: es ? 'Elimina copias repetidas sin borrar archivos' : 'Remove duplicate copies without deleting files',
      breadcrumb: bc.mediaLists,
      keywords: 'duplicados duplicada repetidas limpiar musica biblioteca canciones playlists',
      targetSubpage: 'media_lists',
      focusText: es ? 'Limpiar música duplicada' : 'Clean duplicate music',
      onSelect: () => {
        openTarget('media_lists', es ? 'Limpiar música duplicada' : 'Clean duplicate music');
      },
    },
    {
      id: 'media_network_art',
      group: 'style_general',
      title: es ? 'Mostrar carátulas en red' : 'Show network album art',
      detail: es ? 'Carga portadas en carpetas compartidas' : 'Load covers from network folders',
      breadcrumb: bc.mediaLists,
      keywords: 'caratulas portadas red smb nas carpetas album art',
      targetSubpage: 'media_lists',
      focusText: es ? 'Mostrar carátulas en red' : 'Show network album art',
      onSelect: nav('media_lists', es ? 'Mostrar carátulas en red' : 'Show network album art'),
    },

    // =========================================================================
    // 2. REPRODUCCIÓN ACTUAL Y LETRAS
    // =========================================================================
    {
      id: 'folder_now_playing',
      group: 'now_playing',
      title: es ? 'Pantallas de reproducción actual' : 'Now playing screens',
      detail: es ? 'Diseño, reproductor compacto, ampliado y cola' : 'Layout, mini player, expanded player and queue',
      breadcrumb: bc.nowPlaying,
      keywords: 'carpeta pantallas reproduccion actual reproductor now playing mini ampliado cola',
      targetSubpage: 'now_playing',
      onSelect: nav('now_playing'),
    },
    {
      id: 'np_slider_style',
      group: 'now_playing',
      title: es ? 'Estilo de barra del reproductor' : 'Player slider style',
      detail: es ? 'Forma y animación de la barra de progreso' : 'Progress bar style and glow',
      breadcrumb: bc.nowPlaying,
      keywords: 'barra progreso slider estilo reproductor neon onda',
      targetSubpage: 'now_playing',
      focusText: 'Player slider style',
      onSelect: nav('now_playing', 'Player slider style'),
    },
    {
      id: 'np_cover_accent',
      group: 'now_playing',
      title: es ? 'Extracción del color de acento de la portada' : 'Cover accent extraction',
      detail: es ? 'Adapta el reproductor a los colores del álbum' : 'Adapt player colors to album art',
      breadcrumb: bc.nowPlaying,
      keywords: 'extraccion color acento portada album dinamico',
      targetSubpage: 'now_playing',
      focusText: es ? 'Extracción del color de acento de la portada' : 'Cover accent extraction',
      onSelect: nav('now_playing', es ? 'Extracción del color de acento de la portada' : 'Cover accent extraction'),
    },
    {
      id: 'np_compact_player',
      group: 'now_playing',
      title: es ? 'Reproductor compacto y fondo del minirreproductor' : 'Compact player & mini player background',
      detail: es ? 'Estilo y fondo de la barra inferior de reproducción' : 'Mini player bar look and background',
      breadcrumb: bc.nowPlaying,
      keywords: 'reproductor compacto minirreproductor mini player fondo',
      targetSubpage: 'now_playing',
      focusText: es ? 'Reproductor compacto' : 'Compact player',
      onSelect: nav('now_playing', es ? 'Reproductor compacto' : 'Compact player'),
    },
    {
      id: 'np_expanded',
      group: 'now_playing',
      title: es ? 'Reproductor ampliado (Retrato y Apaisado)' : 'Expanded player (Portrait & Landscape)',
      detail: es ? 'Distribución de portada, controles y video' : 'Artwork, controls and video layout',
      breadcrumb: bc.nowPlaying,
      keywords: 'reproductor ampliado retrato apaisado vertical horizontal pantalla completa video',
      targetSubpage: 'now_playing',
      focusText: es ? 'Reproductor ampliado' : 'Expanded player',
      onSelect: nav('now_playing', es ? 'Reproductor ampliado' : 'Expanded player'),
    },
    {
      id: 'np_queue_chapter',
      group: 'now_playing',
      title: es ? 'Cola actual y progreso del capítulo' : 'Current queue & chapter progress',
      detail: es ? 'Opciones de visualización de la cola' : 'Queue display options',
      breadcrumb: bc.nowPlaying,
      keywords: 'cola actual progreso capitulo audiolibro queue',
      targetSubpage: 'now_playing',
      focusText: es ? 'Cola actual' : 'Current queue',
      onSelect: nav('now_playing', es ? 'Cola actual' : 'Current queue'),
    },
    {
      id: 'np_visualizer',
      group: 'now_playing',
      title: es ? 'Visualizador de fondo' : 'Background visualizer',
      detail: es ? 'Ondas reactivas al audio en el reproductor' : 'Audio-reactive background waves',
      breadcrumb: bc.nowPlaying,
      keywords: 'visualizador fondo ondas espectro audio visualizer',
      targetSubpage: 'now_playing',
      focusText: es ? 'Visualizador de fondo' : 'Background visualizer',
      onSelect: nav('now_playing', es ? 'Visualizador de fondo' : 'Background visualizer'),
    },
    {
      id: 'player_classic_settings',
      group: 'now_playing',
      title: es ? 'Ajustes clásicos del reproductor' : 'Classic player settings',
      detail: es ? 'Layout y fondo del reproductor' : 'Player layout and background mode',
      breadcrumb: es ? 'Ajustes • Reproductor' : 'Settings • Player',
      keywords: 'reproductor clasico layout fondo player',
      targetSubpage: 'player',
      onSelect: nav('player'),
    },
    // Letras y subtítulos
    {
      id: 'folder_lyrics',
      group: 'now_playing',
      title: es ? 'Letras y subtítulos' : 'Lyrics and subtitles',
      detail: es ? 'Sincronización, fuentes, traducción y efectos' : 'Sync, sources, translation and effects',
      breadcrumb: bc.lyrics,
      keywords: 'carpeta letras subtitulos lyrics lrc sincronizadas traduccion canvas',
      targetSubpage: 'lyrics_settings',
      onSelect: nav('lyrics_settings'),
    },
    {
      id: 'lyrics_sync',
      group: 'now_playing',
      title: es ? 'Letras sincronizadas' : 'Synced lyrics',
      detail: es ? 'Activa el seguimiento línea por línea' : 'Enable line-by-line timed lyrics',
      breadcrumb: bc.lyrics,
      keywords: 'letras sincronizadas lrc tiempo real lyrics',
      targetSubpage: 'lyrics_settings',
      focusText: 'Letras sincronizadas',
      onSelect: nav('lyrics_settings', 'Letras sincronizadas'),
    },
    {
      id: 'lyrics_sources',
      group: 'now_playing',
      title: es ? 'Fuentes de letras' : 'Lyrics sources',
      detail: es ? 'Proveedores y prioridad de búsqueda de letras' : 'Lyrics providers and priority',
      breadcrumb: bc.lyrics,
      keywords: 'fuentes letras proveedores lrclib genius musixmatch',
      targetSubpage: 'lyrics_settings',
      focusText: 'Fuentes de letras',
      onSelect: nav('lyrics_settings', 'Fuentes de letras'),
    },
    {
      id: 'lyrics_translation',
      group: 'now_playing',
      title: es ? 'Idioma de traducción de letras' : 'Lyrics translation language',
      detail: es ? 'Traduce las letras al idioma elegido' : 'Translate lyrics to target language',
      breadcrumb: bc.lyrics,
      keywords: 'idioma traduccion letras subtitles translation',
      targetSubpage: 'lyrics_settings',
      focusText: 'Translation language',
      onSelect: nav('lyrics_settings', 'Translation language'),
    },
    {
      id: 'lyrics_glow_size',
      group: 'now_playing',
      title: es ? 'Efecto brillante y tamaño de texto de letras' : 'Glowing lyrics effect & text size',
      detail: es ? 'Brillo, alineación y escala de letras' : 'Glow, alignment and lyrics font size',
      breadcrumb: bc.lyrics,
      keywords: 'brillante glow tamano texto letras fuente lyrics text size',
      targetSubpage: 'lyrics_settings',
      focusText: 'Lyrics text size',
      onSelect: nav('lyrics_settings', 'Lyrics text size'),
    },
    {
      id: 'lyrics_behavior',
      group: 'now_playing',
      title: es ? 'Tocar línea para buscar y desplazamiento automático' : 'Tap lyric line to seek & auto-scroll',
      detail: es ? 'Interacción y posicionamiento de agente' : 'Interaction and agent positioning',
      breadcrumb: bc.lyrics,
      keywords: 'tocar linea buscar seek desplazamiento auto-scroll agente',
      targetSubpage: 'lyrics_settings',
      focusText: 'Tap lyric line to seek',
      onSelect: nav('lyrics_settings', 'Tap lyric line to seek'),
    },

    // =========================================================================
    // 3. OPCIONES DE PÁGINAS
    // =========================================================================
    {
      id: 'page_home',
      group: 'pages',
      title: es ? 'Página de inicio' : 'Home page',
      detail: es ? 'Ordena, muestra u oculta secciones del inicio' : 'Order, show or hide home sections',
      breadcrumb: bc.pageHome,
      keywords: 'carpeta inicio home pagina secciones orden ocultar mostrar accesos',
      targetSubpage: 'page_home',
      onSelect: nav('page_home'),
    },
    {
      id: 'home_icon',
      group: 'pages',
      title: es ? 'Icono de página de inicio' : 'Home page icon',
      detail: es ? 'Icono personalizado, banner, contenedor y tamaño' : 'Custom icon, banner, container and size',
      breadcrumb: bc.homeIcon,
      keywords: 'icono pagina inicio personalizado banner contenedor tamano alinear izquierda',
      targetSubpage: 'home_icon',
      onSelect: nav('home_icon'),
    },
    {
      id: 'page_library',
      group: 'pages',
      title: es ? 'Página Biblioteca' : 'Library page',
      detail: es ? 'Colores, diseño compacto y gestión de carpetas' : 'Colors, compact layout and folder management',
      breadcrumb: bc.pageLibrary,
      keywords: 'carpeta pagina biblioteca library diseno compacto carpetas escaneo',
      targetSubpage: 'page_library',
      onSelect: nav('page_library'),
    },
    {
      id: 'page_album',
      group: 'pages',
      title: es ? 'Página Álbum' : 'Album page',
      detail: es ? 'Tema, diseño compacto y carátulas de álbum' : 'Theme, compact layout and album artwork',
      breadcrumb: bc.pageAlbum,
      keywords: 'carpeta pagina album caratulas tema diseno',
      targetSubpage: 'page_album',
      onSelect: nav('page_album'),
    },
    {
      id: 'page_artist',
      group: 'pages',
      title: es ? 'Página Artista' : 'Artist page',
      detail: es ? 'Paleta, fondo, encabezado, dos paneles y orden' : 'Palette, background, header, two panes and order',
      breadcrumb: bc.pageArtist,
      keywords: 'carpeta pagina artista paleta fondo encabezado dos paneles albumes listas mejores pistas acerca compositor',
      targetSubpage: 'page_artist',
      onSelect: nav('page_artist'),
    },
    {
      id: 'page_genre',
      group: 'pages',
      title: es ? 'Página Género' : 'Genre page',
      detail: es ? 'Apariencia y diseño de la vista de géneros' : 'Appearance and layout for genre view',
      breadcrumb: bc.pageGenre,
      keywords: 'carpeta pagina genero genre tema diseno',
      targetSubpage: 'page_genre',
      onSelect: nav('page_genre'),
    },
    {
      id: 'page_playlists',
      group: 'pages',
      title: es ? 'Página Listas de reproducción' : 'Playlists page',
      detail: es ? 'Colores, diseño y posición de nuevas listas' : 'Colors, layout and new playlist position',
      breadcrumb: bc.pagePlaylists,
      keywords: 'carpeta pagina listas reproduccion playlists orden nuevas',
      targetSubpage: 'page_playlists',
      onSelect: nav('page_playlists'),
    },
    {
      id: 'page_search',
      group: 'pages',
      title: es ? 'Buscar página' : 'Search page',
      detail: es ? 'Mostrar plataforma en búsqueda y diseño compacto' : 'Show platform in search and compact layout',
      breadcrumb: bc.pageSearch,
      keywords: 'carpeta buscar pagina search plataforma resultados diseno',
      targetSubpage: 'page_search',
      onSelect: nav('page_search'),
    },

    // =========================================================================
    // 4. AUDIO, EQ Y REPRODUCCIÓN
    // =========================================================================
    {
      id: 'open_equalizer',
      group: 'playback_audio',
      title: es ? 'Ecualizador (32 bandas)' : 'Equalizer (32-band)',
      detail: ctx.eqEnabled ? (es ? 'Activo' : 'Active') : es ? 'Inactivo' : 'Inactive',
      breadcrumb: bc.audioMain,
      keywords: 'ecualizador eq 32 bandas bajos agudos preamp presets graves abrir',
      onSelect: ctx.onOpenEq,
    },
    {
      id: 'core_audio',
      group: 'playback_audio',
      title: es ? 'Audio y ecualizador' : 'Audio & equalizer',
      detail: es ? `${ctx.audioDriverLabel} · EQ 32 bandas` : `${ctx.audioDriverLabel} · 32-band EQ`,
      breadcrumb: bc.audioMain,
      keywords: 'carpeta audio ecualizador eq controlador driver dither sox usb bluetooth',
      targetSubpage: 'audio',
      onSelect: nav('audio'),
    },
    {
      id: 'audio_driver',
      group: 'playback_audio',
      title: es ? 'Controlador de audio' : 'Audio Driver',
      detail: ctx.audioDriverLabel,
      breadcrumb: bc.audioMain,
      keywords: 'controlador driver motor audio aaudiO opensl web audio hi-res',
      targetSubpage: 'audio',
      focusText: es ? 'Controlador de audio' : 'Audio Driver',
      onSelect: nav('audio', es ? 'Controlador de audio' : 'Audio Driver'),
    },
    {
      id: 'audio_norm_vol',
      group: 'playback_audio',
      title: es ? 'Normalizar volumen' : 'Volume normalization',
      detail: es ? 'Nivela el volumen entre canciones' : 'Matches loudness across tracks',
      breadcrumb: bc.audioMain,
      keywords: 'normalizar volumen loudness replaygain nivelacion',
      targetSubpage: 'audio',
      focusText: es ? 'Normalizar volumen' : 'Volume normalization',
      onSelect: nav('audio', es ? 'Normalizar volumen' : 'Volume normalization'),
    },
    {
      id: 'audio_avoid_previews',
      group: 'playback_audio',
      title: es ? 'Evitar vistas previas (30s)' : 'Avoid 30s previews',
      detail: es ? 'Prioriza pistas completas frente a fragmentos' : 'Prefer full tracks over 30s previews',
      breadcrumb: bc.audioMain,
      keywords: 'vistas previas 30s previews soundcloud completas',
      targetSubpage: 'audio',
      focusText: es ? 'Evitar vistas previas' : 'Avoid 30s previews',
      onSelect: nav('audio', es ? 'Evitar vistas previas' : 'Avoid 30s previews'),
    },
    {
      id: 'audio_fixed_16',
      group: 'playback_audio',
      title: 'Fixed 16-bit',
      detail: es ? 'Salida fija a 16 bits para máxima compatibilidad' : 'Force 16-bit output precision',
      breadcrumb: bc.audioMain,
      keywords: 'fixed 16 bit precision profundidad salida audio',
      targetSubpage: 'audio',
      focusText: 'Fixed 16-bit',
      onSelect: nav('audio', 'Fixed 16-bit'),
    },
    {
      id: 'audio_usb_dac',
      group: 'playback_audio',
      title: 'USB DAC Exclusive Mode',
      detail: es ? 'Sample Rate, Bit Depth y modo DSD' : 'Sample Rate, Bit Depth and DSD mode',
      breadcrumb: bc.audioUsb,
      keywords: 'usb dac exclusivo sample rate bit depth dsd hi-res lossless',
      targetSubpage: 'audio',
      focusText: 'USB DAC Exclusive Mode',
      onSelect: nav('audio', 'USB DAC Exclusive Mode'),
    },
    {
      id: 'audio_bt_exclusive',
      group: 'playback_audio',
      title: 'Bluetooth Exclusive Mode',
      detail: es ? 'Frecuencia de muestreo y códec Bluetooth (LDAC/aptX)' : 'BT output sample rate and codec (LDAC/aptX)',
      breadcrumb: bc.audioBt,
      keywords: 'bluetooth exclusivo codec ldac aptx aac sample rate bt',
      targetSubpage: 'audio',
      focusText: 'Bluetooth Exclusive Mode',
      onSelect: nav('audio', 'Bluetooth Exclusive Mode'),
    },
    {
      id: 'audio_sox_dsp',
      group: 'playback_audio',
      title: 'SoX Resampler & DSP',
      detail: es ? 'Quality, Phase Response, Dithering, Cutoff Ratio, Mono, Stereo Swap, 64-bit' : 'Quality, Phase Response, Dithering, Cutoff Ratio, Mono, Stereo Swap, 64-bit',
      breadcrumb: bc.audioSox,
      keywords: 'sox resampler dsp quality phase dithering cutoff mono stereo swap 64-bit audio focus',
      targetSubpage: 'audio',
      focusText: 'SoX Resampler & DSP',
      onSelect: nav('audio', 'SoX Resampler & DSP'),
    },
    {
      id: 'audio_play_next_folder',
      group: 'playback_audio',
      title: es ? 'Reproducir siguiente carpeta (Play next folder)' : 'Play next folder',
      detail: es ? 'Continúa automáticamente con la siguiente carpeta' : 'Automatically continue to next folder',
      breadcrumb: bc.audioSox,
      keywords: 'carpeta folder siguiente play next reproduccion',
      targetSubpage: 'audio',
      focusText: 'Play next folder',
      onSelect: nav('audio', 'Play next folder'),
    },
    {
      id: 'audio_focus',
      group: 'playback_audio',
      title: es ? 'Foco de audio (Audio focus)' : 'Audio focus',
      detail: es ? 'Comportamiento al recibir llamadas o notificaciones' : 'Behavior on calls or notifications',
      breadcrumb: bc.audioSox,
      keywords: 'audio focus foco pausa segundo plano notificaciones llamadas',
      targetSubpage: 'audio',
      focusText: 'Audio focus',
      onSelect: nav('audio', 'Audio focus'),
    },
    {
      id: 'eq_expert',
      group: 'playback_audio',
      title: es ? 'Modo experto del ecualizador' : 'Equalizer expert mode',
      detail: es
        ? 'Activa el control total de las bandas del ecualizador y ajustes de compresor/limitador.'
        : 'Enables full control of equalizer bands and extra compressor/limiter settings.',
      breadcrumb: bc.audioAdv,
      keywords: 'ecualizador equalizer eq experto bandas compresor limitador',
      targetSubpage: 'audio',
      focusText: es ? 'Modo experto del ecualizador' : 'Equalizer expert mode',
      onSelect: nav('audio', es ? 'Modo experto del ecualizador' : 'Equalizer expert mode'),
    },
    {
      id: 'eq_block',
      group: 'playback_audio',
      title: es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size',
      detail: String(eqAdv.eqBlockSize),
      breadcrumb: bc.audioAdv,
      keywords: 'ecualizador equalizer eq bloque block size buffer',
      targetSubpage: 'audio',
      focusText: es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size',
      onSelect: nav('audio', es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size'),
    },
    {
      id: 'autoeq_reset',
      group: 'playback_audio',
      title: es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database',
      detail: es ? 'Restaura perfiles AutoEQ integrados' : 'Restores built-in AutoEQ profiles',
      breadcrumb: bc.audioAdv,
      keywords: 'autoeq eq ecualizador base de datos restablecer',
      targetSubpage: 'audio',
      focusText: es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database',
      onSelect: nav('audio', es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database'),
    },
    {
      id: 'usb_manage',
      group: 'playback_audio',
      title: es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections',
      detail: onOff(eqAdv.manageUsbConnections),
      breadcrumb: bc.audioAdv,
      keywords: 'usb dac audio conexiones melodic',
      targetSubpage: 'audio',
      focusText: es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections',
      onSelect: nav('audio', es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections'),
    },
    {
      id: 'usb_perms',
      group: 'playback_audio',
      title: es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions',
      detail: onOff(eqAdv.alwaysAskUsbPerms),
      breadcrumb: bc.audioAdv,
      keywords: 'usb permisos dac melodic',
      targetSubpage: 'audio',
      focusText: es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions',
      onSelect: nav('audio', es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions'),
    },
    {
      id: 'usb_vol_prot',
      group: 'playback_audio',
      title: es ? 'Desactivar la protección de volumen exclusivo por USB' : 'Disable USB exclusive volume protection',
      detail: onOff(eqAdv.disableUsbVolProtection),
      breadcrumb: bc.audioAdv,
      keywords: 'usb volumen exclusivo proteccion',
      targetSubpage: 'audio',
      focusText: es ? 'Desactivar la protección de volumen exclusivo por USB' : 'Disable USB exclusive volume protection',
      onSelect: nav('audio', es ? 'Desactivar la protección de volumen exclusivo por USB' : 'Disable USB exclusive volume protection'),
    },
    {
      id: 'usb_sw_vol',
      group: 'playback_audio',
      title: es ? 'Permitir volumen del software en exclusivo por USB' : 'Allow software volume in USB exclusive mode',
      detail: onOff(eqAdv.allowUsbSoftwareVol),
      breadcrumb: bc.audioAdv,
      keywords: 'usb volumen software exclusivo',
      targetSubpage: 'audio',
      focusText: es ? 'Permitir volumen del software en exclusivo por USB' : 'Allow software volume in USB exclusive mode',
      onSelect: nav('audio', es ? 'Permitir volumen del software en exclusivo por USB' : 'Allow software volume in USB exclusive mode'),
    },
    {
      id: 'restart_device',
      group: 'playback_audio',
      title: es ? 'Reiniciar el reproductor al cambiar de dispositivo' : 'Restart player on output device change',
      detail: onOff(eqAdv.restartOnDeviceChange),
      breadcrumb: bc.audioAdv,
      keywords: 'reiniciar reproductor dispositivo salida bluetooth auriculares',
      targetSubpage: 'audio',
      focusText: es ? 'Reiniciar el reproductor al cambiar de dispositivo' : 'Restart player on output device change',
      onSelect: nav('audio', es ? 'Reiniciar el reproductor al cambiar de dispositivo' : 'Restart player on output device change'),
    },
    {
      id: 'never_expose_queue',
      group: 'playback_audio',
      title: es ? 'No exponer nunca la cola de sesión de medios' : 'Never expose media session queue',
      detail: onOff(eqAdv.neverExposeMediaQueue),
      breadcrumb: bc.audioAdv,
      keywords: 'sesion medios cola queue no exponer',
      targetSubpage: 'audio',
      focusText: es ? 'No exponer nunca la cola de sesión de medios' : 'Never expose media session queue',
      onSelect: nav('audio', es ? 'No exponer nunca la cola de sesión de medios' : 'Never expose media session queue'),
    },
    {
      id: 'expose_queue',
      group: 'playback_audio',
      title: es ? 'Exponer cola de sesión de medios' : 'Expose media session queue',
      detail: onOff(eqAdv.exposeMediaQueue),
      breadcrumb: bc.audioAdv,
      keywords: 'sesion medios cola queue android auto bluetooth',
      targetSubpage: 'audio',
      focusText: es ? 'Exponer cola de sesión de medios' : 'Expose media session queue',
      onSelect: nav('audio', es ? 'Exponer cola de sesión de medios' : 'Expose media session queue'),
    },
    {
      id: 'track_num_session',
      group: 'playback_audio',
      title: es ? 'Número de pista en la sesión de medios' : 'Track number in media session',
      detail: es ? 'Aviso: Podría romper scrobblers externos.' : 'Warning: May break external scrobblers.',
      breadcrumb: bc.audioAdv,
      keywords: 'numero pista sesion medios scrobbler',
      targetSubpage: 'audio',
      focusText: es ? 'Número de pista en la sesión de medios' : 'Track number in media session',
      onSelect: nav('audio', es ? 'Número de pista en la sesión de medios' : 'Track number in media session'),
    },
    {
      id: 'explicit_session',
      group: 'playback_audio',
      title: es ? 'Símbolos explícitos en la sesión de medios' : 'Explicit symbols in media session',
      detail: es ? 'Aviso: Podría romper scrobblers externos.' : 'Warning: May break external scrobblers.',
      breadcrumb: bc.audioAdv,
      keywords: 'explicitos simbolos sesion medios scrobbler',
      targetSubpage: 'audio',
      focusText: es ? 'Símbolos explícitos en la sesión de medios' : 'Explicit symbols in media session',
      onSelect: nav('audio', es ? 'Símbolos explícitos en la sesión de medios' : 'Explicit symbols in media session'),
    },
    {
      id: 'disable_restore',
      group: 'playback_audio',
      title: es ? 'Desactivar la restauración de la sesión de medios' : 'Disable media session restoration',
      detail: onOff(eqAdv.disableMediaSessionRestore),
      breadcrumb: bc.audioAdv,
      keywords: 'restauracion sesion medios',
      targetSubpage: 'audio',
      focusText: es ? 'Desactivar la restauración de la sesión de medios' : 'Disable media session restoration',
      onSelect: nav('audio', es ? 'Desactivar la restauración de la sesión de medios' : 'Disable media session restoration'),
    },
    {
      id: 'smart_flow_max',
      group: 'playback_audio',
      title: es
        ? 'Número máximo predeterminado de pistas que el flujo inteligente puede insertar'
        : 'Default max tracks smart flow can insert',
      detail: String(eqAdv.maxSmartFlowTracks),
      breadcrumb: bc.audioAdv,
      keywords: 'flujo inteligente smart flow pistas maximo',
      targetSubpage: 'audio',
      focusText: es ? 'flujo inteligente' : 'smart flow',
      onSelect: nav('audio', es ? 'flujo inteligente' : 'smart flow'),
    },
    {
      id: 'bt_lyrics',
      group: 'playback_audio',
      title: es ? 'Letras Bluetooth' : 'Bluetooth lyrics',
      detail: es
        ? 'Muestra letras sincronizadas en dispositivos Bluetooth remotos.'
        : 'Shows synchronized lyrics on remote Bluetooth devices.',
      breadcrumb: bc.audioAdv,
      keywords: 'letras bluetooth lyrics sincronizadas coche',
      targetSubpage: 'audio',
      focusText: es ? 'Letras Bluetooth' : 'Bluetooth lyrics',
      onSelect: nav('audio', es ? 'Letras Bluetooth' : 'Bluetooth lyrics'),
    },
    {
      id: 'force_http11',
      group: 'playback_audio',
      title: es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1',
      detail: es ? 'Fuerza HTTP/1.1 para la reproducción en dispositivo local.' : 'Forces HTTP/1.1 for local device playback.',
      breadcrumb: bc.audioAdv,
      keywords: 'http 1.1 red local reproduccion',
      targetSubpage: 'audio',
      focusText: es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1',
      onSelect: nav('audio', es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1'),
    },
    {
      id: 'ignore_offline_err',
      group: 'playback_audio',
      title: es ? 'Ignorar errores del servidor sin conexión' : 'Ignore offline server errors',
      detail: onOff(eqAdv.ignoreOfflineServerErrors),
      breadcrumb: bc.audioAdv,
      keywords: 'errores servidor sin conexion offline',
      targetSubpage: 'audio',
      focusText: es ? 'Ignorar errores del servidor sin conexión' : 'Ignore offline server errors',
      onSelect: nav('audio', es ? 'Ignorar errores del servidor sin conexión' : 'Ignore offline server errors'),
    },

    // =========================================================================
    // 5. CONFIGURACIÓN DE SALIDA
    // =========================================================================
    ...ctx.outputDevices.map((device) => ({
      id: `bypass_${device}`,
      group: 'output' as const,
      title: `${es ? 'Evitar procesamiento' : 'Bypass processing'} · ${device}`,
      detail: es
        ? `${eqAdv.bypassDevices[device] ? 'Activado' : 'Desactivado'} · Desactiva ReplayGain, EQ y DSP para esta salida.`
        : `${eqAdv.bypassDevices[device] ? 'Enabled' : 'Disabled'} · Disables ReplayGain, EQ and DSP for this output.`,
      breadcrumb: es
        ? `Ajustes de reproducción • Configuración de salida • ${device} • Procesamiento y decodificación`
        : `Playback settings • Output configuration • ${device} • Processing & decoding`,
      keywords: `ecualizador eq dsp replaygain salida bypass evitar procesamiento ${device}`,
      onSelect: () => {
        ctx.toggleBypassDevice(device);
        const nextVal = !eqAdv.bypassDevices[device];
        ctx.onToast(
          es
            ? `${device}: Evitar procesamiento ${nextVal ? 'activado' : 'desactivado'}`
            : `${device}: Bypass processing ${nextVal ? 'enabled' : 'disabled'}`
        );
      },
    })),

    // =========================================================================
    // 6. AJUSTES AVANZADOS
    // =========================================================================
    {
      id: 'folder_advanced',
      group: 'advanced',
      title: es ? 'Ajustes avanzados' : 'Advanced settings',
      detail: es ? 'Apariencia del dispositivo, barra superior y sistema' : 'Device appearance, top bar and system',
      breadcrumb: bc.advanced,
      keywords: 'carpeta ajustes avanzados advanced sistema pantalla miscelanea',
      targetSubpage: 'advanced',
      onSelect: nav('advanced'),
    },
    {
      id: 'adv_language',
      group: 'advanced',
      title: es ? 'Idioma de la aplicación' : 'App language',
      detail: ctx.langDetailLabel,
      breadcrumb: bc.advanced,
      keywords: 'idioma lenguaje language espanol ingles cambiar',
      onSelect: ctx.onOpenLanguage,
    },
    {
      id: 'adv_logo',
      group: 'advanced',
      title: es ? 'Logotipo de la aplicación' : 'App logo',
      detail: es ? 'Cambia el icono/logotipo de Melodic' : 'Change Melodic app logo',
      breadcrumb: bc.advanced,
      keywords: 'logotipo logo icono app aplicacion',
      targetSubpage: 'advanced',
      focusText: es ? 'Logotipo de la aplicación' : 'App logo',
      onSelect: nav('advanced', es ? 'Logotipo de la aplicación' : 'App logo'),
    },
    {
      id: 'adv_keep_screen_on',
      group: 'advanced',
      title: es ? 'Mantener la pantalla encendida' : 'Keep screen on',
      detail: es ? 'Evita que el dispositivo apague la pantalla' : 'Prevent screen timeout',
      breadcrumb: bc.advanced,
      keywords: 'mantener pantalla encendida wake lock reposo',
      targetSubpage: 'advanced',
      focusText: es ? 'Mantener la pantalla encendida' : 'Keep screen on',
      onSelect: nav('advanced', es ? 'Mantener la pantalla encendida' : 'Keep screen on'),
    },
    {
      id: 'adv_orientation',
      group: 'advanced',
      title: es ? 'Orientación de la pantalla' : 'Screen orientation',
      detail: es ? 'Vertical, horizontal o automática' : 'Portrait, landscape or auto',
      breadcrumb: bc.advanced,
      keywords: 'orientacion pantalla vertical horizontal rotacion portrait landscape',
      targetSubpage: 'advanced',
      focusText: es ? 'Orientación de la pantalla' : 'Screen orientation',
      onSelect: nav('advanced', es ? 'Orientación de la pantalla' : 'Screen orientation'),
    },
    {
      id: 'adv_display_mode',
      group: 'advanced',
      title: es ? 'Forzar modo de visualización interno/externo' : 'Force internal/external display mode',
      detail: es ? 'Control de pantalla integrada o externa' : 'Control built-in or external display',
      breadcrumb: bc.advanced,
      keywords: 'forzar modo visualizacion interno externo pantalla monitor',
      targetSubpage: 'advanced',
      focusText: es ? 'Forzar modo de visualización interno' : 'Force internal display mode',
      onSelect: nav('advanced', es ? 'Forzar modo de visualización interno' : 'Force internal display mode'),
    },
    {
      id: 'adv_rounded_corners',
      group: 'advanced',
      title: es ? 'Tamaño de esquina redondeada' : 'Rounded corner size',
      detail: es ? 'Radio de bordes en tarjetas y portadas' : 'Corner radius for cards and artwork',
      breadcrumb: bc.advanced,
      keywords: 'esquina redondeada radio bordes tarjetas',
      targetSubpage: 'advanced',
      focusText: es ? 'Tamaño de esquina redondeada' : 'Rounded corner size',
      onSelect: nav('advanced', es ? 'Tamaño de esquina redondeada' : 'Rounded corner size'),
    },
    {
      id: 'adv_track_explicit',
      group: 'advanced',
      title: es ? 'Mostrar número de pista y símbolos explícitos' : 'Show track number & explicit symbols',
      detail: es ? 'Metadatos visibles en listas y reproductor' : 'Visible metadata in lists and player',
      breadcrumb: bc.advanced,
      keywords: 'numero pista simbolos explicitos E etiquetas',
      targetSubpage: 'advanced',
      focusText: es ? 'Mostrar el número de pista' : 'Show track number',
      onSelect: nav('advanced', es ? 'Mostrar el número de pista' : 'Show track number'),
    },
    {
      id: 'adv_np_image_source',
      group: 'advanced',
      title: es ? 'Fuente de la imagen de reproducción actual' : 'Now playing image source',
      detail: es ? 'Carátula incrustada, álbum o artista' : 'Embedded art, album or artist image',
      breadcrumb: bc.advanced,
      keywords: 'fuente imagen reproduccion actual portada caratula',
      targetSubpage: 'advanced',
      focusText: es ? 'Fuente de la imagen de reproducción actual' : 'Now playing image source',
      onSelect: nav('advanced', es ? 'Fuente de la imagen de reproducción actual' : 'Now playing image source'),
    },
    {
      id: 'adv_status_bar',
      group: 'advanced',
      title: es ? 'Ocultar la barra de estado' : 'Hide status bar',
      detail: es ? 'Modo inmersivo en la interfaz del sistema' : 'Immersive system UI mode',
      breadcrumb: bc.advancedSys,
      keywords: 'ocultar barra estado status bar inmersivo pantalla completa',
      targetSubpage: 'advanced',
      focusText: es ? 'Ocultar la barra de estado' : 'Hide status bar',
      onSelect: nav('advanced', es ? 'Ocultar la barra de estado' : 'Hide status bar'),
    },
    {
      id: 'adv_top_bar',
      group: 'advanced',
      title: es ? 'Barra superior: fondo, color, transparencia y botones' : 'Top bar: background, color, transparency & buttons',
      detail: es ? 'Ocultar filtro, emisión (Cast) o búsqueda' : 'Hide filter, cast or search button',
      breadcrumb: bc.advancedSys,
      keywords: 'barra superior fondo color transparencia ocultar filtro emision cast busqueda',
      targetSubpage: 'advanced',
      focusText: es ? 'Fondo de la barra superior' : 'Top bar background',
      onSelect: nav('advanced', es ? 'Fondo de la barra superior' : 'Top bar background'),
    },
    {
      id: 'adv_changelog_tips',
      group: 'advanced',
      title: es ? 'Registro de cambios e insignias de propina' : 'Changelog & tip badges',
      detail: es ? 'Avisos de actualización y ayudas en ajustes' : 'Update changelog and settings tips',
      breadcrumb: bc.advancedSys,
      keywords: 'registro cambios actualizaciones changelog insignias propina tips',
      targetSubpage: 'advanced',
      focusText: es ? 'Mostrar registro de cambios' : 'Show changelog on updates',
      onSelect: nav('advanced', es ? 'Mostrar registro de cambios' : 'Show changelog on updates'),
    },
    {
      id: 'adv_fade_text',
      group: 'advanced',
      title: es ? 'Desvanecer bordes del texto desplazable' : 'Fade edges of scrolling text',
      detail: es ? 'Suaviza el inicio y final de títulos largos' : 'Soft fade on marquee titles',
      breadcrumb: bc.advanced,
      keywords: 'desvanecer bordes texto desplazamiento marquee fade',
      targetSubpage: 'advanced',
      focusText: 'Fade edges of scrolling text',
      onSelect: nav('advanced', 'Fade edges of scrolling text'),
    },

    // =========================================================================
    // 7. CUENTAS, DESCARGAS, CARPETAS Y RESPALDO
    // =========================================================================
    {
      id: 'folder_downloads',
      group: 'accounts_library',
      title: es ? 'Descargas y almacenamiento' : 'Downloads and storage',
      detail: es ? 'Descarga automática, red, calidad y caché' : 'Auto-download, network, quality and cache',
      breadcrumb: bc.downloads,
      keywords: 'carpeta descargas almacenamiento offline guardar calidad red wifi cache',
      targetSubpage: 'downloads_storage',
      onSelect: nav('downloads_storage'),
    },
    {
      id: 'dl_auto',
      group: 'accounts_library',
      title: es ? 'Descarga automática (Me gusta y reproducidas)' : 'Auto-download (Liked & played songs)',
      detail: es ? 'Guarda canciones automáticamente para uso offline' : 'Automatically save tracks offline',
      breadcrumb: bc.downloads,
      keywords: 'descarga automatica me gusta reproducidas offline auto-download',
      targetSubpage: 'downloads_storage',
      focusText: 'Auto-download liked songs',
      onSelect: nav('downloads_storage', 'Auto-download liked songs'),
    },
    {
      id: 'dl_network_quality',
      group: 'accounts_library',
      title: es ? 'Red de descarga y preguntar calidad' : 'Download network & ask quality',
      detail: es ? 'Solo Wi-Fi o datos y selector de calidad' : 'Wi-Fi only or data and quality prompt',
      breadcrumb: bc.downloads,
      keywords: 'red descarga wifi datos preguntar calidad mp3 flac bitrate',
      targetSubpage: 'downloads_storage',
      focusText: 'Download network',
      onSelect: nav('downloads_storage', 'Download network'),
    },
    {
      id: 'dl_cache_folder',
      group: 'accounts_library',
      title: es ? 'Mostrar carpeta de canciones en caché' : 'Show cached songs folder',
      detail: es ? 'Gestión de carpetas y archivos offline' : 'Manage offline folders and files',
      breadcrumb: bc.downloads,
      keywords: 'carpeta canciones cache folder descargas archivos',
      targetSubpage: 'downloads_storage',
      focusText: 'Show cached songs folder',
      onSelect: nav('downloads_storage', 'Show cached songs folder'),
    },
    {
      id: 'dl_clear_cache',
      group: 'accounts_library',
      title: es ? 'Límite y borrado de caché (canciones e imágenes)' : 'Cache limit & clear (songs & images)',
      detail: `${ctx.storageKb} KB`,
      breadcrumb: bc.downloads,
      keywords: 'borrar limpiar limite cache canciones imagenes espacio almacenamiento',
      targetSubpage: 'downloads_storage',
      focusText: 'Borrar caché de canciones',
      onSelect: nav('downloads_storage', 'Borrar caché de canciones'),
    },
    {
      id: 'folder_network_folders',
      group: 'accounts_library',
      title: es ? 'Carpetas indexadas de red (SMB / NAS)' : 'Network indexing folders (SMB / NAS)',
      detail: es ? 'Añade carpetas compartidas en red local' : 'Add shared network folders',
      breadcrumb: bc.networkFolders,
      keywords: 'carpeta carpetas indexadas red smb nas servidor compartir musica local',
      targetSubpage: 'network_folders',
      onSelect: nav('network_folders'),
    },
    {
      id: 'folder_other_library',
      group: 'accounts_library',
      title: es ? 'Otros ajustes de biblioteca' : 'Other library settings',
      detail: es ? 'Escaneo automático y codificación de etiquetas' : 'Auto-scan and tag encoding',
      breadcrumb: bc.otherLibrary,
      keywords: 'carpeta otros ajustes biblioteca escaneo automatico codificacion etiquetas tags utf8 id3',
      targetSubpage: 'other_library',
      onSelect: nav('other_library'),
    },
    {
      id: 'folder_import_menu',
      group: 'accounts_library',
      title: es ? 'Importar listas, archivos y carpetas' : 'Import playlists, files & folders',
      detail: es ? 'JSON / M3U / CSV, enlace o carpeta de audio' : 'JSON / M3U / CSV, link or audio folder',
      breadcrumb: bc.importMenu,
      keywords: 'carpeta importar json m3u csv enlace carpeta audio archivos musica',
      targetSubpage: 'import_menu',
      onSelect: nav('import_menu'),
    },
    {
      id: 'action_import_audio_folder',
      group: 'accounts_library',
      title: es ? 'Importar carpeta de música local' : 'Import local music folder',
      detail: es ? 'Añade todas las canciones de una carpeta' : 'Add all tracks from a local folder',
      breadcrumb: bc.importMenu,
      keywords: 'importar carpeta folder audio musica local archivos',
      onSelect: ctx.onTriggerAudioFolderImport,
    },
    {
      id: 'action_import_audio_files',
      group: 'accounts_library',
      title: es ? 'Importar archivos de audio' : 'Import audio files',
      detail: es ? 'MP3, FLAC, M4A, WAV, OGG' : 'MP3, FLAC, M4A, WAV, OGG',
      breadcrumb: bc.importMenu,
      keywords: 'importar archivos audio mp3 flac wav m4a',
      onSelect: ctx.onTriggerAudioImport,
    },
    {
      id: 'action_import_playlist_link',
      group: 'accounts_library',
      title: es ? 'Importar desde enlace o archivo (JSON / M3U / CSV)' : 'Import from link or file (JSON / M3U / CSV)',
      detail: es ? 'Playlists externas o copias' : 'External playlists or backups',
      breadcrumb: bc.importMenu,
      keywords: 'importar enlace link url json m3u csv playlist lista',
      onSelect: ctx.onOpenLinkImport,
    },
    {
      id: 'acc_profile',
      group: 'accounts_library',
      title: es ? 'Perfil de usuario' : 'User profile',
      detail: [ctx.profileName, ctx.profileHandle].filter(Boolean).join(' · ') || (es ? 'Editar nombre y avatar' : 'Edit name and avatar'),
      breadcrumb: bc.accounts,
      keywords: 'perfil usuario cuenta nombre handle avatar editar',
      targetSubpage: 'edit_profile',
      onSelect: nav('edit_profile'),
    },
    {
      id: 'acc_speed_dial',
      group: 'accounts_library',
      title: es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions',
      detail: `${ctx.subscriptionsCount} ${es ? 'suscripciones' : 'subscriptions'}`,
      breadcrumb: bc.accounts,
      keywords: 'marcador rapido speed dial suscripciones canales artistas favoritos',
      targetSubpage: 'speed_dial',
      onSelect: nav('speed_dial'),
    },
    {
      id: 'acc_ytmusic',
      group: 'accounts_library',
      title: 'YouTube Music',
      detail: ctx.ytmConnected ? (es ? 'Conectado' : 'Connected') : es ? 'Login web, cookie o token InnerTune' : 'Web login, cookie or InnerTune token',
      breadcrumb: bc.accounts,
      keywords: 'youtube music ytm innertune innertube login web enlace cookie cuenta sesion video conectar',
      targetSubpage: 'ytmusic',
      onSelect: nav('ytmusic'),
    },
    {
      id: 'acc_metrolist',
      group: 'accounts_library',
      title: 'Metrolist (Cookies)',
      detail: ctx.metrolistConnected
        ? es
          ? 'Conectado'
          : 'Connected'
        : es
        ? 'Login web, importar cookies.txt, JSON o Cookie SAPISID'
        : 'Web login, import cookies.txt, JSON or SAPISID Cookie',
      breadcrumb: bc.accounts,
      keywords: 'metrolist login web enlace cookies sapisid netscape cookies.txt cookie-editor json youtube music addon',
      targetSubpage: 'metrolist',
      onSelect: nav('metrolist'),
    },
    {
      id: 'acc_soundcloud',
      group: 'accounts_library',
      title: 'SoundCloud',
      detail: ctx.soundcloudLabel || (es ? 'Respaldo con Access Token u OAuth' : 'Backup with Access Token or OAuth'),
      breadcrumb: bc.accounts,
      keywords: 'soundcloud oauth access token respaldo backup conectar audio',
      targetSubpage: 'soundcloud',
      onSelect: nav('soundcloud'),
    },
    {
      id: 'acc_lastfm',
      group: 'accounts_library',
      title: 'Last.fm',
      detail: ctx.lastfmUsername || (es ? 'Scrobbling, token y enlace web' : 'Scrobbling, token & web link'),
      breadcrumb: bc.accounts,
      keywords: 'lastfm last.fm scrobbling api key shared secret codigo secreto token enlace ventana usuario contrasena historial',
      targetSubpage: 'lastfm',
      onSelect: nav('lastfm'),
    },
    {
      id: 'acc_services',
      group: 'accounts_library',
      title: es ? 'Tus servicios conectados' : 'Your connected services',
      detail: es ? 'Gestiona fuentes y plataformas' : 'Manage sources and platforms',
      breadcrumb: bc.accounts,
      keywords: 'servicios plataformas fuentes conectar youtube soundcloud vk yandex',
      onSelect: ctx.onOpenServices,
    },
    {
      id: 'acc_taste',
      group: 'accounts_library',
      title: es ? 'Gustos musicales' : 'Music taste',
      detail: es ? 'Elige tus géneros favoritos para recomendaciones' : 'Choose favorite genres for recommendations',
      breadcrumb: bc.accounts,
      keywords: 'gustos musicales generos favoritos recomendaciones',
      targetSubpage: 'taste',
      onSelect: nav('taste'),
    },
    {
      id: 'acc_statistics',
      group: 'accounts_library',
      title: es ? 'Estadísticas' : 'Statistics',
      detail: es ? 'Favoritas, listas y descargas' : 'Favorites, playlists and downloads',
      breadcrumb: bc.accounts,
      keywords: 'estadisticas stats escuchas favoritas listas descargas',
      targetSubpage: 'statistics',
      onSelect: nav('statistics'),
    },
    {
      id: 'acc_privacy',
      group: 'accounts_library',
      title: es ? 'Privacidad' : 'Privacy',
      detail: es ? 'Modo incógnito, historial, ocultas y cerrar sesiones' : 'Incognito mode, history, hidden tracks and sign out',
      breadcrumb: bc.privacy,
      keywords: 'privacidad incognito historial canciones ocultas cerrar sesion salir',
      targetSubpage: 'privacy',
      onSelect: nav('privacy'),
    },
    {
      id: 'acc_notifications',
      group: 'accounts_library',
      title: es ? 'Notificaciones y controles del sistema' : 'Notifications & system media controls',
      detail: es ? 'Controles en pantalla de bloqueo y notificaciones' : 'Lock screen and notification controls',
      breadcrumb: bc.notifications,
      keywords: 'notificaciones controles reproductor sistema bloqueo segundo plano',
      targetSubpage: 'notifications',
      onSelect: nav('notifications'),
    },
    {
      id: 'acc_subscription',
      group: 'accounts_library',
      title: es ? 'Suscripción (Melodic Open Edition)' : 'Subscription (Melodic Open Edition)',
      detail: es ? 'Estado de plan y acceso a servicios' : 'Plan status and service access',
      breadcrumb: bc.accounts,
      keywords: 'suscripcion plan premium open edition melodic',
      targetSubpage: 'subscription',
      onSelect: nav('subscription'),
    },
    {
      id: 'acc_cache',
      group: 'accounts_library',
      title: es ? 'Caché, permisos y destino de backup' : 'Cache, permissions & backup destination',
      detail: `${ctx.storageKb} KB`,
      breadcrumb: bc.cache,
      keywords: 'cache espacio almacenamiento permisos destino carpeta backup copia seguridad limpiar borrar descargas recientes',
      targetSubpage: 'cache',
      onSelect: nav('cache'),
    },
    {
      id: 'acc_backup_export',
      group: 'accounts_library',
      title: es ? 'Respaldar datos (Elegir destino y exportar)' : 'Back up data (Choose destination & export)',
      detail: es ? 'Guarda una copia de tus ajustes, listas y biblioteca' : 'Save a backup of settings, playlists and library',
      breadcrumb: bc.accounts,
      keywords: 'respaldar respaldo exportar backup copia seguridad guardar destino carpeta',
      onSelect: ctx.onExportData,
    },
    {
      id: 'acc_backup_restore',
      group: 'accounts_library',
      title: es ? 'Restaurar copia de respaldo' : 'Restore backup',
      detail: es ? 'Importa una copia previamente guardada' : 'Import a previously saved backup',
      breadcrumb: bc.accounts,
      keywords: 'restaurar importar respaldo backup copia seguridad',
      onSelect: ctx.onTriggerRestoreBackup,
    },
    {
      id: 'acc_reset_defaults',
      group: 'accounts_library',
      title: es ? 'Restablecer valores predeterminados' : 'Reset to defaults',
      detail: es ? 'Restaura audio, pantalla, reproducción o biblioteca' : 'Reset audio, display, playback or library',
      breadcrumb: bc.accounts,
      keywords: 'restablecer fabrica reset predeterminados valores iniciales borrar',
      onSelect: ctx.onOpenResetDialog,
    },
    {
      id: 'acc_app_info',
      group: 'accounts_library',
      title: es ? 'Android APK y servidor' : 'Android APK & server',
      detail: ctx.apkRuntime ? 'APK Native' : 'Version 2.0.5',
      breadcrumb: bc.appInfo,
      keywords: 'android apk servidor url api version bateria optimizacion informacion app',
      targetSubpage: 'app_info',
      onSelect: nav('app_info'),
    },
  ];

  // Ensure every entry with targetSubpage exists, and append classic 'general'/'view' subpage helpers
  entries.push(
    {
      id: 'legacy_general',
      group: 'style_general',
      title: es ? 'Ajustes generales de plataforma y cola' : 'General platform & queue settings',
      detail: es ? 'Plataforma activa, posición de listas y continuar cola' : 'Active platform, playlist position and queue',
      breadcrumb: es ? 'Ajustes • General' : 'Settings • General',
      keywords: 'general plataforma cola listas',
      targetSubpage: 'general',
      onSelect: nav('general'),
    },
    {
      id: 'legacy_view',
      group: 'style_general',
      title: es ? 'Ajustes de vista' : 'View settings',
      detail: es ? 'Visualizador de fondo y plataforma en búsqueda' : 'Audio visualizer and search platform tag',
      breadcrumb: es ? 'Ajustes • Vista' : 'Settings • View',
      keywords: 'vista view visualizador plataforma busqueda',
      targetSubpage: 'view',
      onSelect: nav('view'),
    },
    {
      id: 'action_import_file_generic',
      group: 'accounts_library',
      title: es ? 'Importar archivo de lista' : 'Import playlist file',
      detail: 'JSON / M3U / CSV',
      breadcrumb: bc.importMenu,
      keywords: 'importar archivo file json m3u csv lista',
      onSelect: ctx.onTriggerFileImport,
    }
  );

  return entries;
}
