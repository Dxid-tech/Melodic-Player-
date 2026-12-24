import React from 'react';
import {
  AlignLeft,
  ArrowDownUp,
  AudioLines,
  BatteryCharging,
  Cast,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  Disc,
  Equal,
  Eye,
  FileText,
  Filter,
  Folder,
  Globe,
  Hand,
  HandHeart,
  HardDrive,
  Heart,
  Home,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Languages,
  Layers,
  LayoutPanelTop,
  List,
  ListEnd,
  ListMusic,
  ListOrdered,
  ListPlus,
  MinusCircle,
  Moon,
  Music2,
  PaintBucket,
  Palette,
  PanelLeft,
  PanelTop,
  PlusCircle,
  Radio,
  RefreshCw,
  RotateCcw,
  ScreenShare,
  Search,
  Settings,
  Shapes,
  Shuffle,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Smile,
  Sparkles,
  Square,
  SquareDashedBottomCode,
  SunMedium,
  Tag,
  Trash2,
  UnfoldVertical,
  User,
  Wand2,
  Eraser,
} from 'lucide-react';
import {
  DEFAULT_HOME_SECTIONS,
  DEFAULT_INTERFACE_PREFS,
  M3BigTitle,
  M3DisplayScaleCard,
  M3ResetButton,
  M3Row,
  M3Section,
  M3SliderRow,
  M3StyleGrid,
  M3SwatchRow,
  M3ToggleRow,
  M3TopBar,
  type HomeSectionItem,
  type InterfacePrefs,
} from './SettingsExpressiveUI';
import { getPlayerSliderStyleLabel } from '../PlayerSliderStyleModal';
import { getMiniPlayerBgLabel } from './LyricsAndDownloadsSubpages';
import type {
  DisplaySettings,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RestoreMode,
  SettingsSubpageKey,
  StreamingSettings,
} from '../../types';

export interface SubpagePickerOption {
  value: string;
  label: string;
  desc?: string;
}

export interface InterfaceSubpagesProps {
  subpage: SettingsSubpageKey;
  es: boolean;
  accentColor: string;
  uiPrefs: InterfacePrefs;
  onUpdateUiPrefs: (patch: Partial<InterfacePrefs>) => void;
  onResetUiPrefsKeys: (keys: Array<keyof InterfacePrefs>) => void;
  displaySettings: DisplaySettings;
  onUpdateDisplaySettings: (patch: Partial<DisplaySettings>) => void;
  streamingSettings: StreamingSettings;
  platform: PlatformId;
  playerLayout: PlayerLayout;
  playerBg: PlayerBackground;
  visualizerEnabled: boolean;
  showPlatformTag: boolean;
  continueQueue: boolean;
  infinityQueue: boolean;
  restoreMode: RestoreMode;
  insertPos: 'start' | 'end';
  customBg: string;
  homeHeroImage: string;
  homeHeaderImage: string;
  draftBg: string;
  draftHero: string;
  draftHeader: string;
  onSetDraftBg: (v: string) => void;
  onSetDraftHero: (v: string) => void;
  onSetDraftHeader: (v: string) => void;
  onSetAccentColor: (c: string) => void;
  onSetCustomBg: (url: string) => void;
  onUploadCustomBg: (file: File) => void;
  onSetHomeHeroUrl: (url: string) => void;
  onUploadHomeHero: (file: File) => void;
  onResetHomeHero: () => void;
  onSetHomeHeaderUrl?: (url: string) => void;
  onUploadHomeHeader?: (file: File) => void;
  onClearHomeHeader?: () => void;
  onSetPlayerLayout: (l: PlayerLayout) => void;
  onSetPlayerBg: (b: PlayerBackground) => void;
  onSetVisualizer: (v: boolean) => void;
  onSetShowPlatformTag: (v: boolean) => void;
  onSetContinueQueue: (v: boolean) => void;
  onToggleInfinityQueue?: () => void;
  onSetRestoreMode: (m: RestoreMode) => void;
  onToggleInsertPos: () => void;
  onOpenLanguage: () => void;
  onOpenPlatformPicker: () => void;
  onOpenEq: () => void;
  onOpenSliderStyle: () => void;
  onOpenMiniPlayerBg: () => void;
  onOpenSub: (key: SettingsSubpageKey) => void;
  onBack: () => void;
  onCycleAccent: () => void;
  onExportData: () => void;
  onTriggerRestoreBackup: () => void;
  onTriggerAudioFolderImport: () => void;
  onRescanLibrary: () => void;
  onCleanupLibrary: () => void;
  openPicker: (
    title: string,
    value: string,
    options: SubpagePickerOption[],
    onSelect: (val: string) => void
  ) => void;
  onToast: (msg: string) => void;
  langLabel: string;
  subscriptionsCount: number;
  playlists?: Playlist[];
  onDeletePlaylist?: (playlistId: string) => void;
  duplicateCount?: number;
  onCleanDuplicates?: () => void;
}

const IMAGE_UPLOAD_BTN_CLS =
  'w-full h-11 rounded-full font-semibold text-sm text-[#07151a] inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90';

export const INTERFACE_SUBPAGE_KEYS = new Set<SettingsSubpageKey>([
  'themes',
  'navigation',
  'media_lists',
  'now_playing',
  'page_home',
  'home_icon',
  'page_library',
  'page_album',
  'page_artist',
  'page_genre',
  'page_playlists',
  'page_search',
  'advanced',
]);

export const InterfaceSubpages: React.FC<InterfaceSubpagesProps> = ({
  subpage,
  es,
  accentColor,
  uiPrefs,
  onUpdateUiPrefs,
  onResetUiPrefsKeys,
  displaySettings,
  onUpdateDisplaySettings,
  streamingSettings,
  platform,
  playerLayout,
  playerBg,
  visualizerEnabled,
  showPlatformTag,
  continueQueue,
  infinityQueue,
  restoreMode,
  insertPos,
  customBg,
  homeHeroImage,
  homeHeaderImage,
  draftBg,
  draftHero,
  draftHeader,
  onSetDraftBg,
  onSetDraftHero,
  onSetDraftHeader,
  onSetAccentColor,
  onSetCustomBg,
  onUploadCustomBg,
  onSetHomeHeroUrl,
  onUploadHomeHero,
  onResetHomeHero,
  onSetHomeHeaderUrl,
  onUploadHomeHeader,
  onClearHomeHeader,
  onSetPlayerLayout,
  onSetPlayerBg,
  onSetVisualizer,
  onSetShowPlatformTag,
  onSetContinueQueue,
  onToggleInfinityQueue,
  onSetRestoreMode,
  onToggleInsertPos,
  onOpenLanguage,
  onOpenPlatformPicker,
  onOpenEq,
  onOpenSliderStyle,
  onOpenMiniPlayerBg,
  onOpenSub,
  onBack,
  onCycleAccent,
  onExportData,
  onTriggerRestoreBackup,
  onTriggerAudioFolderImport,
  onRescanLibrary,
  onCleanupLibrary,
  openPicker,
  onToast,
  langLabel,
  subscriptionsCount,
  playlists = [],
  onDeletePlaylist,
  duplicateCount = 0,
  onCleanDuplicates,
}) => {
  const [confirmDeletePl, setConfirmDeletePl] = React.useState<Playlist | null>(null);
  const [confirmCleanDup, setConfirmCleanDup] = React.useState(false);
  const showHelp = () =>
    onToast(
      es
        ? 'Pulsa cualquier ajuste para personalizar tu experiencia.'
        : 'Tap any setting to customize your experience.'
    );
  const showPreview = () =>
    onToast(es ? 'Cambios aplicados en tiempo real' : 'Changes applied in real time');

  const moveHomeSection = (idx: number, dir: -1 | 1) => {
    const next = [...uiPrefs.homeSections];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onUpdateUiPrefs({ homeSections: next });
  };

  const toggleHomeSection = (id: string) => {
    const next: HomeSectionItem[] = uiPrefs.homeSections.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    onUpdateUiPrefs({ homeSections: next });
  };

  if (subpage === 'themes') {
    const themeLabel =
      uiPrefs.themeMode === 'amoled'
        ? es ? 'Negro puro (AMOLED)' : 'Pure Black (AMOLED)'
        : uiPrefs.themeMode === 'dark'
        ? es ? 'Oscuro' : 'Dark'
        : uiPrefs.themeMode === 'light'
        ? es ? 'Claro' : 'Light'
        : es ? 'Luz/Negro del sistema' : 'System Light/Black';

    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onHelp={showHelp} />
        <M3BigTitle title={es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors'} />

        <M3DisplayScaleCard
          es={es}
          value={displaySettings.uiScale}
          onChange={(v) => onUpdateDisplaySettings({ uiScale: v })}
        />

        <M3Section
          title={es ? 'Modo y paleta del tema' : 'Theme mode & palette'}
          accentColor={accentColor}
          onReset={() => {
            onResetUiPrefsKeys(['themeMode', 'iconPack', 'colorSource']);
            onSetAccentColor('#7ccbf0');
            onToast(es ? 'Paleta restablecida' : 'Palette reset');
          }}
        >
          <M3Row
            icon={Moon}
            label={es ? 'Modo de tema' : 'Theme mode'}
            value={themeLabel}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Modo de tema' : 'Theme mode',
                uiPrefs.themeMode,
                [
                  { value: 'system_dark', label: es ? 'Luz/Negro del sistema' : 'System Light/Black' },
                  { value: 'amoled', label: es ? 'Negro puro (AMOLED)' : 'Pure Black (AMOLED)' },
                  { value: 'dark', label: es ? 'Oscuro' : 'Dark' },
                ],
                (v) => onUpdateUiPrefs({ themeMode: v as InterfacePrefs['themeMode'] })
              )
            }
          />
          <M3Row
            icon={Shapes}
            label={es ? 'Pack de iconos' : 'Icon pack'}
            value={uiPrefs.iconPack}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Pack de iconos' : 'Icon pack',
                uiPrefs.iconPack,
                ['Predeterminado', 'Minimalista', 'Contorno fino', 'Material'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ iconPack: v })
              )
            }
          />
          <M3Row
            icon={Globe}
            label={es ? 'Explorar catálogo' : 'Browse catalog'}
            accentColor={accentColor}
            onClick={() => onCycleAccent()}
          />
          <M3Row
            icon={PaintBucket}
            label={es ? 'Fuente de color predeterminada' : 'Default color source'}
            value={uiPrefs.colorSource}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Fuente de color' : 'Color source',
                uiPrefs.colorSource,
                ['Predeterminado', 'Dinámico (Portada)', 'Sistema', 'Personalizado'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ colorSource: v })
              )
            }
          />
          <M3SwatchRow
            label={es ? 'Colores de tema seleccionados' : 'Selected theme colors'}
            selectedColor={accentColor}
            onSelect={(hex) => onSetAccentColor(hex)}
          />
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-medium text-zinc-100">
                {es ? 'Color personalizado' : 'Custom color'}
              </p>
              <p className="text-[12.5px] font-mono-tabular uppercase" style={{ color: accentColor }}>
                {accentColor}
              </p>
            </div>
            <label className="relative w-11 h-11 rounded-full bg-white/[0.06] border border-dashed border-white/30 flex items-center justify-center cursor-pointer overflow-hidden">
              <Palette className="w-5 h-5 text-white pointer-events-none" />
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : '#7ccbf0'}
                onChange={(e) => onSetAccentColor(e.target.value)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                aria-label={es ? 'Elegir color personalizado' : 'Pick custom color'}
              />
            </label>
          </div>
        </M3Section>

        <M3Section
          title={es ? 'Colores derivados del reproductor' : 'Player derived colors'}
          accentColor={accentColor}
          onReset={() => onResetUiPrefsKeys(['playerColorSource', 'ignoreBgSurfaces'])}
        >
          <M3Row
            icon={ImageIcon}
            label={es ? 'Fuente de color de la reproducción actual' : 'Now playing color source'}
            value={uiPrefs.playerColorSource}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Fuente de color del reproductor' : 'Now playing color source',
                uiPrefs.playerColorSource,
                ['Vibrante', 'Suave', 'Dominante', 'Desactivado'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ playerColorSource: v })
              )
            }
          />
          <M3ToggleRow
            label={es ? 'Ignorar fondo y superficies' : 'Ignore background & surfaces'}
            sub={
              es
                ? 'No actualiza los colores del fondo y de la superficie cuando se aplican colores dinámicos.'
                : 'Keep base background and surfaces unchanged when dynamic colors apply.'
            }
            active={uiPrefs.ignoreBgSurfaces}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ ignoreBgSurfaces: !uiPrefs.ignoreBgSurfaces })}
          />
        </M3Section>

        <M3Section
          title={es ? 'Imágenes y efectos' : 'Backgrounds & effects'}
          accentColor={accentColor}
          onReset={() => onUpdateDisplaySettings({ reduceEffects: false })}
        >
          <M3ToggleRow
            icon={BatteryCharging}
            label={es ? 'Reducir efectos visuales' : 'Reduce visual effects'}
            sub={
              es
                ? 'Reemplaza desenfoques por superficies planas para mejorar el rendimiento.'
                : 'Replace blurs with flat translucent surfaces for low-end devices.'
            }
            active={displaySettings.reduceEffects}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ reduceEffects: !displaySettings.reduceEffects })
            }
          />
          {(onUploadHomeHeader || onSetHomeHeaderUrl) && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[15.5px] font-medium text-zinc-100">
                    {es ? 'Cabecera superior de Inicio' : 'Home top header'}
                  </p>
                  <p className="text-[12.5px] text-zinc-400">
                    {es ? 'Imagen o GIF animado' : 'Image or animated GIF'}
                  </p>
                </div>
                {homeHeaderImage && onClearHomeHeader && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearHomeHeader();
                      onSetDraftHeader('');
                    }}
                    className="h-8 px-3 rounded-full bg-rose-500/15 text-xs font-semibold text-rose-300 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{es ? 'Quitar' : 'Remove'}</span>
                  </button>
                )}
              </div>
              {homeHeaderImage && (
                <div className="h-24 rounded-2xl overflow-hidden bg-black">
                  <img src={homeHeaderImage} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
              )}
              {onUploadHomeHeader && (
                <label className={IMAGE_UPLOAD_BTN_CLS} style={{ backgroundColor: accentColor }}>
                  <ImagePlus className="w-4 h-4" />
                  <span>{es ? 'Subir imagen o GIF' : 'Upload image or GIF'}</span>
                  <input
                    type="file"
                    accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) onUploadHomeHeader(f);
                    }}
                  />
                </label>
              )}
              {onSetHomeHeaderUrl && (
                <div className="flex gap-2">
                  <input
                    value={draftHeader}
                    onChange={(e) => onSetDraftHeader(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 h-10 px-3.5 rounded-full bg-white/[0.06] text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSetHomeHeaderUrl(draftHeader.trim());
                      onToast(es ? 'Guardado' : 'Saved');
                    }}
                    className="h-10 px-4 rounded-full bg-white/[0.1] text-xs font-semibold text-white"
                  >
                    {es ? 'Guardar' : 'Save'}
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[15.5px] font-medium text-zinc-100">
                  {es ? 'Imagen de pantalla principal' : 'Home hero image'}
                </p>
                <p className="text-[12.5px] text-zinc-400">
                  {es ? 'Portada personalizada o GIF' : 'Custom hero cover or GIF'}
                </p>
              </div>
              {homeHeroImage && (
                <button
                  type="button"
                  onClick={() => {
                    onResetHomeHero();
                    onSetDraftHero('');
                  }}
                  className="h-8 px-3 rounded-full bg-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{es ? 'Restaurar' : 'Reset'}</span>
                </button>
              )}
            </div>
            {homeHeroImage && (
              <div className="h-28 rounded-2xl overflow-hidden bg-black">
                <img src={homeHeroImage} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              </div>
            )}
            <label className={IMAGE_UPLOAD_BTN_CLS} style={{ backgroundColor: accentColor }}>
              <ImagePlus className="w-4 h-4" />
              <span>{es ? 'Subir imagen o GIF (Inicio)' : 'Upload image or GIF (Home)'}</span>
              <input
                type="file"
                accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onUploadHomeHero(f);
                }}
              />
            </label>
            <div className="flex gap-2">
              <input
                value={draftHero}
                onChange={(e) => onSetDraftHero(e.target.value)}
                placeholder="https://..."
                className="flex-1 h-10 px-3.5 rounded-full bg-white/[0.06] text-xs text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onSetHomeHeroUrl(draftHero.trim());
                  onToast(es ? 'Guardado' : 'Saved');
                }}
                className="h-10 px-4 rounded-full bg-white/[0.1] text-xs font-semibold text-white"
              >
                {es ? 'Guardar' : 'Save'}
              </button>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[15.5px] font-medium text-zinc-100">
                  {es ? 'Fondo personalizado (toda la app)' : 'Custom background (full app)'}
                </p>
              </div>
              {customBg && (
                <button
                  type="button"
                  onClick={() => {
                    onSetCustomBg('');
                    onSetDraftBg('');
                    onToast(es ? 'Fondo quitado' : 'Background removed');
                  }}
                  className="h-8 px-3 rounded-full bg-rose-500/15 text-xs font-semibold text-rose-300 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{es ? 'Quitar' : 'Remove'}</span>
                </button>
              )}
            </div>
            {customBg && (
              <div className="h-24 rounded-2xl overflow-hidden bg-black">
                <img src={customBg} alt="" className="w-full h-full object-cover opacity-80" referrerPolicy="no-referrer" />
              </div>
            )}
            <label className="w-full h-11 rounded-full bg-white/[0.08] font-semibold text-sm text-white inline-flex items-center justify-center gap-2 cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              <span>{es ? 'Subir fondo desde galería' : 'Upload background'}</span>
              <input
                type="file"
                accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onUploadCustomBg(f);
                }}
              />
            </label>
            <div className="flex gap-2">
              <input
                value={draftBg}
                onChange={(e) => onSetDraftBg(e.target.value)}
                placeholder="https://..."
                className="flex-1 h-10 px-3.5 rounded-full bg-white/[0.06] text-xs text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onSetCustomBg(draftBg.trim());
                  onToast(es ? 'Guardado' : 'Saved');
                }}
                className="h-10 px-4 rounded-full bg-white/[0.1] text-xs font-semibold text-white"
              >
                {es ? 'Guardar' : 'Save'}
              </button>
            </div>
          </div>
        </M3Section>
      </div>
    );
  }

  if (subpage === 'navigation') {
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar
          title={es ? 'Navegación e inicio ...' : 'Navigation & media start'}
          compactTitle
          onBack={onBack}
          onPreview={showPreview}
          onHelp={showHelp}
        />
        <M3BigTitle title={es ? 'Navegación e inicio de medios' : 'Navigation & media start'} />

        <M3DisplayScaleCard
          es={es}
          value={displaySettings.uiScale}
          onChange={(v) => onUpdateDisplaySettings({ uiScale: v })}
        />

        <M3Section
          title={es ? 'Pestañas y barra de navegación' : 'Tabs & navigation bar'}
          accentColor={accentColor}
          onReset={() =>
            onResetUiPrefsKeys([
              'mainTabsLabel',
              'sameTabsLandscape',
              'portraitNavStyle',
              'landscapeNavStyle',
              'navLeftOnRight',
              'navButtonBg',
            ])
          }
        >
          <M3Row
            icon={PanelTop}
            label={es ? 'Entradas de navegación principal' : 'Main navigation entries'}
            value={uiPrefs.mainTabsLabel}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Entradas principales' : 'Main entries',
                uiPrefs.mainTabsLabel,
                [
                  { value: 'Inicio, Biblioteca, Buscar, Ajustes', label: 'Inicio, Biblioteca, Buscar, Ajustes' },
                  { value: 'Inicio, Buscar, Biblioteca, Ajustes', label: 'Inicio, Buscar, Biblioteca, Ajustes' },
                  { value: 'Inicio, Biblioteca, Emisoras, Buscar', label: 'Inicio, Biblioteca, Emisoras, Buscar' },
                ],
                (v) => onUpdateUiPrefs({ mainTabsLabel: v })
              )
            }
          />
          <M3ToggleRow
            label={es ? 'Mismas entradas en modo apaisado' : 'Same entries in landscape'}
            sub={
              es
                ? 'En modo apaisado se muestran las entradas de navegación principal'
                : 'Landscape mode reuses the main navigation tabs'
            }
            active={uiPrefs.sameTabsLandscape}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ sameTabsLandscape: !uiPrefs.sameTabsLandscape })}
          />
          <M3Row
            label={es ? 'Estilo de navegación retrato' : 'Portrait navigation style'}
            value={uiPrefs.portraitNavStyle}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Estilo de navegación retrato' : 'Portrait navigation style',
                uiPrefs.portraitNavStyle,
                [
                  { value: 'Barra de navegación inferior (Sin etiquetas)', label: 'Barra inferior (Sin etiquetas)' },
                  { value: 'Barra de navegación inferior (Con etiquetas)', label: 'Barra inferior (Con etiquetas)' },
                ],
                (v) => onUpdateUiPrefs({ portraitNavStyle: v })
              )
            }
          />
          <M3Row
            label={es ? 'Estilo de navegación apaisado' : 'Landscape navigation style'}
            value={uiPrefs.landscapeNavStyle}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Estilo de navegación apaisado' : 'Landscape navigation style',
                uiPrefs.landscapeNavStyle,
                [
                  { value: 'Carril de navegación izquierdo (Sin etiquetas)', label: 'Carril izquierdo (Sin etiquetas)' },
                  { value: 'Carril de navegación izquierdo (Con etiquetas)', label: 'Carril izquierdo (Con etiquetas)' },
                ],
                (v) => onUpdateUiPrefs({ landscapeNavStyle: v })
              )
            }
          />
          <M3Row
            label={es ? 'Apariencia de la navegación inferior' : 'Bottom navigation appearance'}
            accentColor={accentColor}
            onClick={() => onOpenSub('themes')}
          />
          <M3ToggleRow
            label={es ? 'Mostrar menú de navegación izquierdo a la derecha' : 'Show left navigation on the right'}
            active={uiPrefs.navLeftOnRight}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ navLeftOnRight: !uiPrefs.navLeftOnRight })}
          />
          <M3ToggleRow
            label={es ? 'Fondo de los botones de navegación' : 'Navigation button background'}
            sub={
              es
                ? 'Rellena la zona detrás de los botones de navegación de Android con el color del tema cuando se oculta la barra inferior'
                : 'Fill behind system navigation buttons with the theme color when bottom bar is hidden'
            }
            active={uiPrefs.navButtonBg}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ navButtonBg: !uiPrefs.navButtonBg })}
          />
          <M3ToggleRow
            icon={Sliders}
            label={es ? 'Barra de navegación compacta' : 'Slim navigation bar'}
            active={displaySettings.slimNavBar ?? false}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ slimNavBar: !(displaySettings.slimNavBar ?? false) })
            }
          />
          <M3ToggleRow
            icon={Sparkles}
            label={es ? 'Cápsula de barra inferior (Cristal)' : 'Bottom bar capsule (Liquid Glass)'}
            sub={
              es
                ? 'Activado: efecto cristal translúcido. Desactivado: barra inferior transparente'
                : 'On: frosted glass capsule. Off: fully transparent bottom bar'
            }
            active={displaySettings.liquidGlass ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ liquidGlass: !(displaySettings.liquidGlass ?? true) })
            }
          />
        </M3Section>

        <M3Section
          title={es ? 'Exploración y gestos' : 'Browsing & gestures'}
          accentColor={accentColor}
          onReset={() =>
            onResetUiPrefsKeys([
              'skipGenreDetails',
              'skipArtistDetails',
              'dragPlayNext',
              'dragAddPlaylist',
              'showPlaybackToasts',
              'showSlowPrepToasts',
            ])
          }
        >
          <M3Row
            icon={Tag}
            label={es ? 'Saltar página de detalles de género' : 'Skip genre details page'}
            value={uiPrefs.skipGenreDetails}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Saltar detalles de género' : 'Skip genre details',
                uiPrefs.skipGenreDetails,
                ['Deshabilitado', 'Abrir álbumes', 'Reproducir todo'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ skipGenreDetails: v })
              )
            }
          />
          <M3Row
            icon={User}
            label={es ? 'Saltar página de detalles de artista' : 'Skip artist details page'}
            value={uiPrefs.skipArtistDetails}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Saltar detalles de artista' : 'Skip artist details',
                uiPrefs.skipArtistDetails,
                ['Deshabilitado', 'Abrir álbumes', 'Reproducir todo'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ skipArtistDetails: v })
              )
            }
          />
          <M3ToggleRow
            icon={ListEnd}
            label={es ? 'Mostrar "Reproducir siguiente" como objetivo' : 'Show "Play next" drag target'}
            sub={
              es
                ? 'Añade "Reproducir siguiente" como posible objetivo al arrastrar la mayoría de los elementos multimedia para las acciones de reproducción rápida.'
                : 'Adds "Play next" as a drag target for quick playback actions.'
            }
            active={uiPrefs.dragPlayNext}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ dragPlayNext: !uiPrefs.dragPlayNext })}
          />
          <M3ToggleRow
            icon={ListPlus}
            label={es ? 'Mostrar "Añadir a la lista de reproducción" como destino de arrastre' : 'Show "Add to playlist" drag target'}
            sub={
              es
                ? 'Añade "Añadir a la lista de reproducción" como posible objetivo cuando se arrastran la mayoría de elementos de medios.'
                : 'Adds "Add to playlist" as a drag destination for media items.'
            }
            active={uiPrefs.dragAddPlaylist}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ dragAddPlaylist: !uiPrefs.dragAddPlaylist })}
          />
          <M3ToggleRow
            icon={Square}
            label={es ? 'Mostrar mensajes de reproducción' : 'Show playback messages'}
            sub={
              es
                ? 'Muestra mensajes cortos en las acciones de reproducción multimedia o de cola.'
                : 'Show short messages on playback and queue actions.'
            }
            active={uiPrefs.showPlaybackToasts}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ showPlaybackToasts: !uiPrefs.showPlaybackToasts })}
          />
          <M3ToggleRow
            icon={Square}
            label={es ? 'Mostrar mensajes de preparación lenta de medios' : 'Show slow media preparation messages'}
            sub={
              es
                ? 'Muestra mensajes cortos cuando la preparación de los medios lleva tiempo.'
                : 'Show short messages while buffering slow streams.'
            }
            active={uiPrefs.showSlowPrepToasts}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ showSlowPrepToasts: !uiPrefs.showSlowPrepToasts })}
          />
        </M3Section>

        <M3Section
          title={es ? 'Acciones predeterminadas y comportamiento del reproductor' : 'Default actions & player behavior'}
          accentColor={accentColor}
          onReset={() =>
            onResetUiPrefsKeys([
              'defaultTrackAction',
              'defaultAudiobookAction',
              'defaultPlaylistAlbumAction',
              'disableWeightedShuffle',
              'autoExpandPlayer',
            ])
          }
        >
          {onToggleInfinityQueue && (
            <M3ToggleRow
              icon={Radio}
              label={es ? 'Reproducción automática al tocar canción' : 'Autoplay when tapping a song'}
              sub={
                es
                  ? 'Encadena canciones similares automáticamente sin detenerse'
                  : 'Automatically queues similar songs without stopping'
              }
              active={infinityQueue}
              accentColor={accentColor}
              onToggle={onToggleInfinityQueue}
            />
          )}
          <M3ToggleRow
            icon={Shuffle}
            label={es ? 'Continuar cola automáticamente' : 'Continue queue automatically'}
            active={continueQueue}
            accentColor={accentColor}
            onToggle={() => onSetContinueQueue(!continueQueue)}
          />
          <M3Row
            icon={Hand}
            label={es ? 'Acción por defecto de la pista' : 'Default track action'}
            value={uiPrefs.defaultTrackAction}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Acción por defecto de la pista' : 'Default track action',
                uiPrefs.defaultTrackAction,
                ['Reproducir', 'Reproducir siguiente', 'Añadir a la cola'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ defaultTrackAction: v })
              )
            }
          />
          <M3Row
            icon={Hand}
            label={es ? 'Acción predeterminada de la pista de audiolibro' : 'Default audiobook track action'}
            value={uiPrefs.defaultAudiobookAction}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Acción para audiolibros' : 'Audiobook action',
                uiPrefs.defaultAudiobookAction,
                ['Reanudar', 'Reproducir desde inicio', 'Añadir a la cola'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ defaultAudiobookAction: v })
              )
            }
          />
          <M3Row
            icon={Hand}
            label={es ? 'Acción predeterminada al pulsar un álbum en la lista de reproducción' : 'Default action on playlist album tap'}
            value={uiPrefs.defaultPlaylistAlbumAction}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Acción de álbum en lista' : 'Playlist album action',
                uiPrefs.defaultPlaylistAlbumAction,
                ['Reproducir', 'Abrir detalles', 'Aleatorio'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ defaultPlaylistAlbumAction: v })
              )
            }
          />
          <M3ToggleRow
            icon={Shuffle}
            label={es ? 'Desactivar mezcla ponderada' : 'Disable weighted shuffle'}
            sub={
              es
                ? 'Emplea una mezcla aleatoria estándar en lugar de repeticiones reducidas.'
                : 'Uses standard random shuffle instead of reduced repeats.'
            }
            active={uiPrefs.disableWeightedShuffle}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ disableWeightedShuffle: !uiPrefs.disableWeightedShuffle })
            }
          />
          <M3ToggleRow
            icon={UnfoldVertical}
            label={es ? 'Expandir el reproductor automáticamente' : 'Auto-expand player'}
            active={uiPrefs.autoExpandPlayer}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ autoExpandPlayer: !uiPrefs.autoExpandPlayer })}
          />
          <M3Row
            icon={Globe}
            label={es ? 'Plataforma de búsqueda por defecto' : 'Default search platform'}
            value={platform.toUpperCase()}
            accentColor={accentColor}
            onClick={onOpenPlatformPicker}
          />
          <M3Row
            icon={ListOrdered}
            label={es ? 'Posición de nuevas listas' : 'New playlist position'}
            value={insertPos === 'start' ? (es ? 'Inicio' : 'Start') : es ? 'Final' : 'End'}
            accentColor={accentColor}
            onClick={onToggleInsertPos}
          />
          <M3Row
            icon={RefreshCw}
            label={es ? 'Al iniciar, mostrar' : 'On startup, show'}
            value={restoreMode === 'nothing' ? (es ? 'Nada' : 'Nothing') : es ? 'Última pista' : 'Last track'}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Al iniciar, mostrar' : 'On startup, show',
                restoreMode,
                [
                  { value: 'track', label: es ? 'Última pista' : 'Last track' },
                  { value: 'nothing', label: es ? 'Nada' : 'Nothing' },
                ],
                (v) => onSetRestoreMode(v as RestoreMode)
              )
            }
          />
        </M3Section>

        <M3ResetButton
          label={es ? 'Restaurar los valores predeterminados' : 'Restore default values'}
          onClick={() => {
            onResetUiPrefsKeys([
              'mainTabsLabel',
              'sameTabsLandscape',
              'portraitNavStyle',
              'landscapeNavStyle',
              'navLeftOnRight',
              'navButtonBg',
              'skipGenreDetails',
              'skipArtistDetails',
              'dragPlayNext',
              'dragAddPlaylist',
              'showPlaybackToasts',
              'showSlowPrepToasts',
              'defaultTrackAction',
              'defaultAudiobookAction',
              'defaultPlaylistAlbumAction',
              'disableWeightedShuffle',
              'autoExpandPlayer',
            ]);
            onToast(es ? 'Valores restaurados' : 'Defaults restored');
          }}
        />
      </div>
    );
  }

  if (subpage === 'now_playing') {
    const miniShapeLabel =
      (displaySettings.miniPlayerShape || 'capsule') === 'capsule'
        ? es ? 'Cápsula (semitransparente)' : 'Capsule (translucent)'
        : es ? 'Rectangular (semitransparente)' : 'Rectangular (translucent)';
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onHelp={showHelp} />
        <M3BigTitle title={es ? 'Pantallas de reproducción actual' : 'Now playing screens'} />

        <M3Section title={es ? 'Estilo de reproducción actual' : 'Now playing style'} accentColor={accentColor}>
          <div className="bg-black">
            <M3StyleGrid
              es={es}
              onChange={() => {
                const layouts: PlayerLayout[] = ['standard', 'vinyl', 'big'];
                const next = layouts[(layouts.indexOf(playerLayout) + 1) % layouts.length];
                onSetPlayerLayout(next);
                onToast(`${es ? 'Estilo:' : 'Layout:'} ${next}`);
              }}
              onCatalog={() => onOpenSub('player')}
              onImport={onTriggerRestoreBackup}
              onSave={onExportData}
            />
          </div>
        </M3Section>

        <M3Section
          title={es ? 'Ajustes' : 'Settings'}
          accentColor={accentColor}
          onReset={() => onResetUiPrefsKeys(['coverAccentExtraction', 'showChapterProgress'])}
        >
          <M3Row
            icon={SlidersHorizontal}
            label={es ? 'Player slider style' : 'Player slider style'}
            value={getPlayerSliderStyleLabel(displaySettings.playerSliderStyle)}
            accentColor={accentColor}
            onClick={onOpenSliderStyle}
          />
          <M3Row
            label={es ? 'Extracción del color de acento de la portada' : 'Cover accent extraction'}
            value={uiPrefs.coverAccentExtraction}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Extracción de color' : 'Accent extraction',
                uiPrefs.coverAccentExtraction,
                ['Automático', 'Vibrante', 'Suave', 'Desactivado'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ coverAccentExtraction: v })
              )
            }
          />
          <M3Row
            label={es ? 'Reproductor compacto' : 'Compact player'}
            value={miniShapeLabel}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Forma del minirreproductor' : 'Mini-player shape',
                displaySettings.miniPlayerShape || 'capsule',
                [
                  { value: 'capsule', label: es ? 'Cápsula (semitransparente)' : 'Capsule (translucent)' },
                  { value: 'rectangular', label: es ? 'Rectangular (semitransparente)' : 'Rectangular (translucent)' },
                ],
                (v) => onUpdateDisplaySettings({ miniPlayerShape: v as 'capsule' | 'rectangular' })
              )
            }
          />
          <M3Row
            label={es ? 'Reproductor ampliado (Retrato)' : 'Expanded player (Portrait)'}
            value={playerLayout}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Diseño del reproductor' : 'Player layout',
                playerLayout,
                [
                  { value: 'standard', label: 'Standard' },
                  { value: 'vinyl', label: 'Vinyl' },
                  { value: 'big', label: 'Big' },
                ],
                (v) => onSetPlayerLayout(v as PlayerLayout)
              )
            }
          />
          <M3Row
            label={es ? 'Reproductor ampliado (Apaisado)' : 'Expanded player (Landscape)'}
            value={playerBg}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Fondo del reproductor' : 'Player background',
                playerBg,
                (['none', 'tint', 'unified', 'cover', 'color'] as const).map((b) => ({
                  value: b,
                  label: b,
                })),
                (v) => onSetPlayerBg(v as PlayerBackground)
              )
            }
          />
          <M3Row
            label={es ? 'Cola actual' : 'Current queue'}
            accentColor={accentColor}
            onClick={() => onOpenSub('navigation')}
          />
          <M3Row
            icon={FileText}
            label={es ? 'Letras y subtítulos' : 'Lyrics and subtitles'}
            accentColor={accentColor}
            onClick={() => onOpenSub('lyrics_settings')}
          />
          <M3ToggleRow
            label={es ? 'Mostrar el progreso del capítulo' : 'Show chapter progress'}
            sub={
              es
                ? 'Usa el capítulo actual para las barras de progreso y las etiquetas de tiempo cuando hay capítulos disponibles.'
                : 'Use current chapter for progress bars and time labels when available.'
            }
            active={uiPrefs.showChapterProgress}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ showChapterProgress: !uiPrefs.showChapterProgress })}
          />
          <M3ToggleRow
            label={es ? 'Visualizador de fondo' : 'Background visualizer'}
            active={visualizerEnabled}
            accentColor={accentColor}
            onToggle={() => onSetVisualizer(!visualizerEnabled)}
          />
          <M3ToggleRow
            label="Animated video canvas"
            sub="Disable to prevent background video decoding lag on budget chipsets"
            active={uiPrefs.animatedVideoCanvas ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ animatedVideoCanvas: !(uiPrefs.animatedVideoCanvas ?? true) })
            }
          />
        </M3Section>

        <M3Section title="MINI PLAYER" accentColor={accentColor}>
          <M3Row
            icon={SlidersHorizontal}
            label="Mini player background style"
            value={getMiniPlayerBgLabel(displaySettings.miniPlayerBgStyle)}
            accentColor={accentColor}
            onClick={onOpenMiniPlayerBg}
          />
        </M3Section>

        <M3Section title="DYNAMIC ISLAND" accentColor={accentColor}>
          <M3ToggleRow
            icon={Layers}
            label="System-Wide Dynamic Island"
            sub="Float Dynamic Island over other apps with swipe-up to hide"
            active={uiPrefs.systemDynamicIsland ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ systemDynamicIsland: !(uiPrefs.systemDynamicIsland ?? true) })
            }
          />
        </M3Section>

        <M3Section title="VARIOS" accentColor={accentColor}>
          <M3Row
            icon={LayoutPanelTop}
            label="Default open tab"
            value={
              (uiPrefs.defaultOpenTab || 'home') === 'home'
                ? 'Home'
                : uiPrefs.defaultOpenTab === 'library'
                ? 'Library'
                : uiPrefs.defaultOpenTab === 'search'
                ? 'Search'
                : 'Settings'
            }
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                'Default open tab',
                uiPrefs.defaultOpenTab || 'home',
                [
                  { value: 'home', label: 'Home' },
                  { value: 'library', label: 'Library' },
                  { value: 'search', label: 'Search' },
                  { value: 'settings', label: 'Settings' },
                ],
                (v) =>
                  onUpdateUiPrefs({
                    defaultOpenTab: v as InterfacePrefs['defaultOpenTab'],
                  })
              )
            }
          />
          <M3ToggleRow
            icon={Sliders}
            label="Slim navigation bar"
            active={displaySettings.slimNavBar ?? false}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ slimNavBar: !(displaySettings.slimNavBar ?? false) })
            }
          />
          <M3ToggleRow
            icon={Sparkles}
            label={es ? 'Cápsula de barra inferior (Cristal)' : 'Bottom bar capsule (Liquid Glass)'}
            sub={
              es
                ? 'Activado: efecto cristal translúcido. Desactivado: barra inferior transparente'
                : 'On: frosted glass capsule. Off: fully transparent bottom bar'
            }
            active={displaySettings.liquidGlass ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ liquidGlass: !(displaySettings.liquidGlass ?? true) })
            }
          />
          <M3ToggleRow
            icon={Shuffle}
            label="Show play random button"
            active={displaySettings.showPlayRandomButton ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({
                showPlayRandomButton: !(displaySettings.showPlayRandomButton ?? true),
              })
            }
          />
        </M3Section>

        <M3Section title="AUTO PLAYLISTS" accentColor={accentColor}>
          <M3ToggleRow
            icon={Heart}
            label="Show Liked playlist"
            active={displaySettings.showLikedPlaylist ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({
                showLikedPlaylist: !(displaySettings.showLikedPlaylist ?? true),
              })
            }
          />
          <M3ToggleRow
            icon={Layers}
            label="Show Downloaded playlist"
            active={displaySettings.showDownloadedPlaylist ?? true}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({
                showDownloadedPlaylist: !(displaySettings.showDownloadedPlaylist ?? true),
              })
            }
          />
        </M3Section>

        <M3ResetButton
          label={es ? 'Restaurar los valores predeterminados' : 'Restore default values'}
          onClick={() => {
            onResetUiPrefsKeys([
              'coverAccentExtraction',
              'showChapterProgress',
              'animatedVideoCanvas',
              'systemDynamicIsland',
              'defaultOpenTab',
            ]);
            onSetPlayerLayout('standard');
            onSetPlayerBg('tint');
            onUpdateDisplaySettings({
              miniPlayerShape: 'capsule',
              playerSliderStyle: 'neon_glow',
              miniPlayerBgStyle: 'follow_theme',
              slimNavBar: false,
              liquidGlass: true,
              showPlayRandomButton: true,
              showLikedPlaylist: true,
              showDownloadedPlaylist: true,
            });
            onToast(es ? 'Valores restaurados' : 'Defaults restored');
          }}
        />
      </div>
    );
  }

  if (subpage === 'page_home') {
    const enabledSections = uiPrefs.homeSections.filter((s) => s.enabled);
    const hiddenSections = uiPrefs.homeSections.filter((s) => !s.enabled);
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onPreview={showPreview} onHelp={showHelp} />
        <M3BigTitle title={es ? 'Página de inicio' : 'Home page'} />

        <M3Section
          title={es ? 'Seleccionado' : 'Selected'}
          accentColor={accentColor}
          onReset={() => {
            onUpdateUiPrefs({ homeSections: DEFAULT_HOME_SECTIONS });
            onToast(es ? 'Orden restablecido' : 'Order reset');
          }}
        >
          {enabledSections.map((section, idx) => (
            <div
              key={section.id}
              className="min-h-[68px] px-4 py-3 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {section.id !== 'home_icon' ? (
                  <div className="flex flex-col items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => moveHomeSection(idx, -1)}
                      disabled={idx <= 1}
                      className="text-zinc-400 hover:text-white disabled:opacity-20"
                      aria-label={es ? 'Subir' : 'Move up'}
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <Equal className="w-4 h-4 text-zinc-300" />
                    <button
                      type="button"
                      onClick={() => moveHomeSection(idx, 1)}
                      disabled={idx >= enabledSections.length - 1}
                      className="text-zinc-400 hover:text-white disabled:opacity-20"
                      aria-label={es ? 'Bajar' : 'Move down'}
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="w-4 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium text-zinc-100 truncate">
                    {es ? section.labelEs : section.labelEn}
                  </p>
                  <p className="text-[13px] text-zinc-400">
                    {es ? section.kindEs : section.kindEn}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (section.id === 'home_icon') onOpenSub('home_icon');
                    else if (section.id === 'quick_access' || section.id === 'shortcuts') onOpenSub('speed_dial');
                    else if (section.id === 'fav_playlists') onOpenSub('page_playlists');
                    else if (section.id === 'fav_albums' || section.id === 'recent_albums' || section.id === 'rediscover' || section.id === 'last_played') onOpenSub('page_album');
                    else if (section.id === 'fav_artists') onOpenSub('page_artist');
                    else if (section.id === 'fav_tracks' || section.id === 'continue') onOpenSub('now_playing');
                    else if (section.id === 'fav_radios') onOpenSub('media_lists');
                    else {
                      openPicker(
                        es ? section.labelEs : section.labelEn,
                        section.enabled ? 'visible' : 'hidden',
                        [
                          { value: 'visible', label: es ? 'Visible en Inicio' : 'Visible on Home' },
                          { value: 'hidden', label: es ? 'Oculta en Inicio' : 'Hidden on Home' },
                        ],
                        (v) => {
                          if ((v === 'visible') !== section.enabled) {
                            toggleHomeSection(section.id);
                          }
                        }
                      );
                    }
                  }}
                  className="w-9 h-9 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-200"
                  aria-label={es ? 'Configurar' : 'Configure'}
                >
                  <Settings className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleHomeSection(section.id)}
                  className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200"
                  aria-label={es ? 'Ocultar' : 'Hide'}
                >
                  <MinusCircle className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>
          ))}
        </M3Section>

        {hiddenSections.length > 0 && (
          <M3Section title={es ? 'Disponible' : 'Available'} accentColor={accentColor}>
            {hiddenSections.map((section) => (
              <div
                key={section.id}
                className="min-h-[60px] px-4 py-3 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-zinc-200 truncate">
                    {es ? section.labelEs : section.labelEn}
                  </p>
                  <p className="text-[12.5px] text-zinc-400">
                    {es ? section.kindEs : section.kindEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleHomeSection(section.id)}
                  className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center"
                  style={{ color: accentColor }}
                  aria-label={es ? 'Mostrar' : 'Show'}
                >
                  <PlusCircle className="w-[18px] h-[18px]" />
                </button>
              </div>
            ))}
          </M3Section>
        )}

        <M3Section title={es ? 'Accesos rápidos y suscripciones' : 'Speed dial & subscriptions'} accentColor={accentColor}>
          <M3Row
            icon={LayoutPanelTop}
            label={es ? 'Icono de página de inicio' : 'Home page icon'}
            value={uiPrefs.homeIconMode}
            accentColor={accentColor}
            onClick={() => onOpenSub('home_icon')}
          />
          <M3Row
            icon={Wand2}
            label={es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions'}
            value={`${displaySettings.speedDialLimit || 9} ${es ? 'cuadros' : 'tiles'} · ${subscriptionsCount} ${es ? 'suscripciones' : 'subs'}`}
            accentColor={accentColor}
            onClick={() => onOpenSub('speed_dial')}
          />
        </M3Section>
      </div>
    );
  }

  if (subpage === 'home_icon') {
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar
          title={es ? 'Icono de página de i...' : 'Home page icon'}
          compactTitle
          onBack={onBack}
          onPreview={showPreview}
          onHelp={showHelp}
        />

        <M3Section title={es ? 'Presentación' : 'Presentation'} accentColor={accentColor}>
          <M3Row
            icon={Smile}
            label={es ? 'Icono de página de inicio' : 'Home page icon'}
            value={uiPrefs.homeIconMode}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Icono de inicio' : 'Home icon',
                uiPrefs.homeIconMode,
                ['Personalizado', 'Logo Melodic', 'Oculto'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ homeIconMode: v })
              )
            }
          />
          <M3Row
            icon={ImageIcon}
            label={es ? 'Icono de inicio personalizado' : 'Custom home icon'}
            accentColor={accentColor}
            onClick={() => onOpenSub('themes')}
          />
          <M3ToggleRow
            icon={SquareDashedBottomCode}
            label={es ? 'Icono personalizado en banner' : 'Custom icon as banner'}
            sub={
              es
                ? 'Rellena el ancho del inicio para mostrar el icono personalizado como un banner.'
                : 'Fill home width to display the custom icon as a banner.'
            }
            active={uiPrefs.homeIconBanner}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ homeIconBanner: !uiPrefs.homeIconBanner })}
          />
          <M3Row
            label={es ? 'Contenedor' : 'Container'}
            value={uiPrefs.homeIconContainer}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Contenedor' : 'Container',
                uiPrefs.homeIconContainer,
                ['Ninguno', 'Círculo', 'Tarjeta suave'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateUiPrefs({ homeIconContainer: v })
              )
            }
          />
        </M3Section>

        <M3Section title={es ? 'Tamaño y espaciado' : 'Size & spacing'} accentColor={accentColor}>
          <M3SliderRow
            label={es ? 'Tamaño del icono' : 'Icon size'}
            value={uiPrefs.homeIconSize}
            min={64}
            max={220}
            accentColor={accentColor}
            onChange={(v) => onUpdateUiPrefs({ homeIconSize: v })}
          />
          <M3ToggleRow
            icon={AlignLeft}
            label={es ? 'Alinear icono a la izquierda' : 'Align icon left'}
            active={uiPrefs.homeIconAlignLeft}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ homeIconAlignLeft: !uiPrefs.homeIconAlignLeft })}
          />
        </M3Section>

        <M3ResetButton
          label={es ? 'Restaurar los valores predeterminados' : 'Restore default values'}
          onClick={() => {
            onResetUiPrefsKeys([
              'homeIconMode',
              'homeIconBanner',
              'homeIconContainer',
              'homeIconSize',
              'homeIconAlignLeft',
            ]);
            onToast(es ? 'Valores restaurados' : 'Defaults restored');
          }}
        />
      </div>
    );
  }

  if (subpage === 'page_artist') {
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onPreview={showPreview} onHelp={showHelp} />
        <M3BigTitle title={es ? 'Página Artista' : 'Artist page'} />

        <M3Section
          title={es ? 'Apariencia de la página' : 'Page appearance'}
          accentColor={accentColor}
          onReset={() =>
            onResetUiPrefsKeys([
              'artistPagePalette',
              'artistPageBg',
              'artistPageOverlay',
              'artistHighlightShortcuts',
              'artistTwoPaneLandscape',
            ])
          }
        >
          <M3Row
            label={es ? 'Paleta de colores de la página' : 'Page color palette'}
            value={uiPrefs.artistPagePalette}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Paleta de página' : 'Page palette',
                uiPrefs.artistPagePalette,
                ['Tema de la aplicación', 'Dinámica (Artista)', 'Monocromo'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ artistPagePalette: v })
              )
            }
          />
          <M3Row
            icon={Moon}
            label={es ? 'Fondo de la página' : 'Page background'}
            value={uiPrefs.artistPageBg}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Fondo de página' : 'Page background',
                uiPrefs.artistPageBg,
                ['De la paleta', 'Negro puro', 'Imagen difuminada'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateUiPrefs({ artistPageBg: v })
              )
            }
          />
          <M3ToggleRow
            label={es ? 'Superposición del fondo de la página' : 'Page background overlay'}
            active={uiPrefs.artistPageOverlay}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ artistPageOverlay: !uiPrefs.artistPageOverlay })}
          />
          <M3Row
            label={es ? 'Colores del contenido' : 'Content colors'}
            accentColor={accentColor}
            onClick={() => onOpenSub('themes')}
          />
          <M3ToggleRow
            label={es ? 'Destacar los botones de acceso directo' : 'Highlight shortcut buttons'}
            active={uiPrefs.artistHighlightShortcuts}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ artistHighlightShortcuts: !uiPrefs.artistHighlightShortcuts })
            }
          />
          <M3ToggleRow
            label={es ? 'Dos paneles en modo apaisado' : 'Two panes in landscape'}
            active={uiPrefs.artistTwoPaneLandscape}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ artistTwoPaneLandscape: !uiPrefs.artistTwoPaneLandscape })
            }
          />
        </M3Section>

        <M3Section
          title={es ? 'Encabezado' : 'Header'}
          accentColor={accentColor}
          onReset={() => onResetUiPrefsKeys(['artistPortraitHeader', 'artistLandscapeHeader'])}
        >
          <M3Row
            label={es ? 'Encabezado en modo retrato' : 'Header in portrait'}
            value={uiPrefs.artistPortraitHeader}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Encabezado en modo retrato' : 'Header in portrait',
                uiPrefs.artistPortraitHeader,
                (['Panorámico', 'Compacto', 'Solo texto'] as const).map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) =>
                  onUpdateUiPrefs({
                    artistPortraitHeader: v as 'Panorámico' | 'Compacto' | 'Solo texto',
                  })
              )
            }
          />
          <M3Row
            label={es ? 'Encabezado en modo apaisado' : 'Header in landscape'}
            value={uiPrefs.artistLandscapeHeader}
            accentColor={accentColor}
            trailing="dropdown"
            onClick={() =>
              openPicker(
                es ? 'Encabezado en modo apaisado' : 'Header in landscape',
                uiPrefs.artistLandscapeHeader,
                (['Lateral', 'Panorámico', 'Compacto'] as const).map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) =>
                  onUpdateUiPrefs({
                    artistLandscapeHeader: v as 'Lateral' | 'Panorámico' | 'Compacto',
                  })
              )
            }
          />
        </M3Section>

        <M3Section
          title={es ? 'Contenido de página' : 'Page content'}
          accentColor={accentColor}
          onReset={() =>
            onResetUiPrefsKeys([
              'artistComposerFilter',
              'artistContentOrder',
              'artistShowTopTracks',
              'artistShowAbout',
              'artistShowContentHeaders',
            ])
          }
        >
          <M3Row label={es ? 'Álbumes' : 'Albums'} accentColor={accentColor} onClick={() => onOpenSub('page_album')} />
          <M3Row label={es ? 'Listas de reproducción' : 'Playlists'} accentColor={accentColor} onClick={() => onOpenSub('page_playlists')} />
          <M3ToggleRow
            label={es ? 'Mejores pistas' : 'Top tracks'}
            active={uiPrefs.artistShowTopTracks}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ artistShowTopTracks: !uiPrefs.artistShowTopTracks })}
          />
          <M3ToggleRow
            label={es ? 'Acerca de' : 'About'}
            active={uiPrefs.artistShowAbout}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ artistShowAbout: !uiPrefs.artistShowAbout })}
          />
          <M3ToggleRow
            label={es ? 'Cabeceras de contenido' : 'Content headers'}
            active={uiPrefs.artistShowContentHeaders}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateUiPrefs({ artistShowContentHeaders: !uiPrefs.artistShowContentHeaders })
            }
          />
          <M3ToggleRow
            label={es ? 'Activar automáticamente el filtro de compositor' : 'Auto-enable composer filter'}
            sub={
              es
                ? 'Al abrir un artista desde un crédito de compositor, o si no tiene otros lanzamientos, solo se muestran sus composiciones.'
                : 'When opening from a composer credit, show only compositions.'
            }
            active={uiPrefs.artistComposerFilter}
            accentColor={accentColor}
            onToggle={() => onUpdateUiPrefs({ artistComposerFilter: !uiPrefs.artistComposerFilter })}
          />
          <M3Row
            label={es ? 'Orden del contenido de la página' : 'Page content order'}
            value={uiPrefs.artistContentOrder}
            accentColor={accentColor}
            onClick={() =>
              openPicker(
                es ? 'Orden del contenido' : 'Content order',
                uiPrefs.artistContentOrder,
                [
                  { value: 'Álbumes, Mejores pistas, Listas de reproducción, Acerca de', label: 'Álbumes primero' },
                  { value: 'Mejores pistas, Álbumes, Listas de reproducción, Acerca de', label: 'Mejores pistas primero' },
                ],
                (v) => onUpdateUiPrefs({ artistContentOrder: v })
              )
            }
          />
        </M3Section>
      </div>
    );
  }

  if (subpage === 'media_lists') {
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onHelp={showHelp} />
        <M3BigTitle title={es ? 'Listas de medios' : 'Media lists'} />

        <M3Section title={es ? 'Biblioteca e indexado' : 'Library & indexing'} accentColor={accentColor}>
          <M3Row
            icon={Cloud}
            label={es ? 'Carpetas indexadas de red' : 'Network indexing folders'}
            value={
              streamingSettings.networkIndexingFolders.length
                ? `${streamingSettings.networkIndexingFolders.length} ${es ? 'carpetas' : 'folders'}`
                : es ? 'Sin carpetas configuradas' : 'No folders configured'
            }
            accentColor={accentColor}
            onClick={() => onOpenSub('network_folders')}
          />
          <M3Row
            icon={Search}
            label={es ? 'Buscar nuevas canciones' : 'Find new songs'}
            accentColor={accentColor}
            onClick={onTriggerAudioFolderImport}
          />
          <M3Row
            icon={RefreshCw}
            label={es ? 'Reescanear biblioteca' : 'Rescan library'}
            accentColor={accentColor}
            onClick={onRescanLibrary}
          />
          <M3Row
            icon={Eraser}
            label={es ? 'Limpieza de biblioteca' : 'Library cleanup'}
            accentColor={accentColor}
            onClick={onCleanupLibrary}
          />
          {onCleanDuplicates && (
            <M3Row
              icon={Sparkles}
              label={es ? 'Limpiar música duplicada' : 'Clean duplicate music'}
              value={
                duplicateCount > 0
                  ? es
                    ? `${duplicateCount} ${duplicateCount === 1 ? 'duplicado detectado' : 'duplicados detectados'}`
                    : `${duplicateCount} ${duplicateCount === 1 ? 'duplicate found' : 'duplicates found'}`
                  : es
                  ? 'Sin duplicados'
                  : 'No duplicates'
              }
              accentColor={accentColor}
              onClick={() => {
                if (duplicateCount > 0) {
                  setConfirmCleanDup(true);
                } else {
                  onCleanDuplicates();
                }
              }}
            />
          )}
          <M3Row
            icon={SlidersHorizontal}
            label={es ? 'Otros ajustes de biblioteca' : 'Other library settings'}
            accentColor={accentColor}
            onClick={() => onOpenSub('other_library')}
          />
          <M3ToggleRow
            icon={ImageIcon}
            label={es ? 'Mostrar carátulas en red' : 'Show network album art'}
            active={displaySettings.showNetworkAlbumArt}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ showNetworkAlbumArt: !displaySettings.showNetworkAlbumArt })
            }
          />
        </M3Section>
        {confirmCleanDup && onCleanDuplicates && (
          <div
            className="fixed inset-0 z-[99] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setConfirmCleanDup(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>{es ? 'Limpiar música duplicada' : 'Clean duplicate music'}</span>
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {es
                    ? `Se eliminarán ${duplicateCount} copias duplicadas en biblioteca, playlists, descargas e historial. Se conservará la mejor versión sin borrar archivos de tu dispositivo.`
                    : `${duplicateCount} duplicate copies will be removed across library, playlists, downloads, and history. The best version is kept without deleting device files.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCleanDup(false)}
                  className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmCleanDup(false);
                    onCleanDuplicates();
                  }}
                  className="flex-1 py-2.5 rounded-2xl text-xs font-bold text-black hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: accentColor }}
                >
                  {es ? `Limpiar (${duplicateCount})` : `Clean (${duplicateCount})`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (
    subpage === 'page_library' ||
    subpage === 'page_album' ||
    subpage === 'page_genre' ||
    subpage === 'page_playlists' ||
    subpage === 'page_search'
  ) {
    const titleMap: Record<string, string> = {
      page_library: es ? 'Página Biblioteca' : 'Library page',
      page_album: es ? 'Página Álbum' : 'Album page',
      page_genre: es ? 'Página Género' : 'Genre page',
      page_playlists: es ? 'Página Listas de reproducción' : 'Playlists page',
      page_search: es ? 'Buscar página' : 'Search page',
    };
    return (
      <div className="space-y-6 pb-10">
        <M3TopBar onBack={onBack} onPreview={showPreview} onHelp={showHelp} />
        <M3BigTitle title={titleMap[subpage]} />
        <M3Section title={es ? 'Apariencia y diseño' : 'Appearance & layout'} accentColor={accentColor}>
          <M3Row
            icon={Palette}
            label={es ? 'Colores y tema de la página' : 'Page colors & theme'}
            accentColor={accentColor}
            onClick={() => onOpenSub('themes')}
          />
          <M3ToggleRow
            icon={Smartphone}
            label={es ? 'Usar diseño compacto de teléfono' : 'Use compact phone layout'}
            active={displaySettings.disableTabletLayout}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ disableTabletLayout: !displaySettings.disableTabletLayout })
            }
          />
          {subpage === 'page_search' && (
            <M3ToggleRow
              icon={Globe}
              label={es ? 'Mostrar plataforma en búsqueda' : 'Show platform in search'}
              active={showPlatformTag}
              accentColor={accentColor}
              onToggle={() => onSetShowPlatformTag(!showPlatformTag)}
            />
          )}
          <M3ToggleRow
            icon={ImageIcon}
            label={es ? 'Mostrar carátulas en listas de red' : 'Show album art on network lists'}
            active={displaySettings.showNetworkAlbumArt}
            accentColor={accentColor}
            onToggle={() =>
              onUpdateDisplaySettings({ showNetworkAlbumArt: !displaySettings.showNetworkAlbumArt })
            }
          />
          {subpage === 'page_library' && (
            <M3Row
              icon={Folder}
              label={es ? 'Gestionar carpetas y escaneo' : 'Manage folders & scanning'}
              accentColor={accentColor}
              onClick={() => onOpenSub('media_lists')}
            />
          )}
          {subpage === 'page_playlists' && (
            <M3Row
              icon={ListMusic}
              label={es ? 'Posición de nuevas listas' : 'New playlist position'}
              value={insertPos === 'start' ? (es ? 'Inicio' : 'Start') : es ? 'Final' : 'End'}
              accentColor={accentColor}
              onClick={onToggleInsertPos}
            />
          )}
        </M3Section>

        {subpage === 'page_playlists' && onDeletePlaylist && (
          <M3Section
            title={es ? 'Gestionar playlists' : 'Manage playlists'}
            accentColor={accentColor}
          >
            {playlists.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-zinc-400">
                {es ? 'No tienes playlists creadas todavía.' : 'No playlists created yet.'}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{pl.name}</p>
                      <p className="text-xs text-zinc-400 font-mono-tabular">
                        {pl.tracks.length} {es ? 'pistas' : 'tracks'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePl(pl)}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0 transition-colors"
                      aria-label={es ? `Eliminar ${pl.name}` : `Delete ${pl.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </M3Section>
        )}

        {confirmDeletePl && onDeletePlaylist && (
          <div
            className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setConfirmDeletePl(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">
                  {es ? `¿Eliminar "${confirmDeletePl.name}"?` : `Delete "${confirmDeletePl.name}"?`}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {es
                    ? `Se eliminará esta playlist (${confirmDeletePl.tracks.length} pistas). Las canciones seguirán en tu biblioteca.`
                    : `This playlist (${confirmDeletePl.tracks.length} tracks) will be removed. Your songs stay in the library.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeletePl(null)}
                  className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmDeletePl.id;
                    setConfirmDeletePl(null);
                    onDeletePlaylist(id);
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
                >
                  {es ? 'Eliminar' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Advanced subpage ('advanced')
  return (
    <div className="space-y-6 pb-10">
      <M3TopBar onBack={onBack} onHelp={showHelp} />
      <M3BigTitle title={es ? 'Avanzado' : 'Advanced'} />

      <M3Section
        title={es ? 'Apariencia de la aplicación y el dispositivo' : 'App & device appearance'}
        accentColor={accentColor}
        onReset={() =>
          onResetUiPrefsKeys([
            'appLogo',
            'keepScreenOn',
            'screenOrientation',
            'forceInternalDisplay',
            'forceExternalDisplay',
            'cornerRadiusSize',
            'showPreviewExitPrompt',
            'showTrackNumbers',
            'explicitSymbols',
            'nowPlayingImageSource',
            'fadeScrollingText',
          ])
        }
      >
        <M3Row
          icon={Languages}
          label={es ? 'Cambiar idioma' : 'Change language'}
          value={langLabel}
          accentColor={accentColor}
          onClick={onOpenLanguage}
        />
        <M3Row
          icon={Smile}
          label={es ? 'Logotipo de la aplicación' : 'App logo'}
          value={uiPrefs.appLogo}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Logotipo' : 'App logo',
              uiPrefs.appLogo,
              ['Predeterminado', 'Monocromo', 'Clásico'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ appLogo: v })
            )
          }
        />
        <M3Row
          icon={SunMedium}
          label={es ? 'Mantener la pantalla encendida' : 'Keep screen on'}
          value={uiPrefs.keepScreenOn}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Mantener pantalla encendida' : 'Keep screen on',
              uiPrefs.keepScreenOn,
              ['Apagado', 'Durante reproducción', 'Siempre'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ keepScreenOn: v })
            )
          }
        />
        <M3Row
          icon={ScreenShare}
          label={es ? 'Orientación de la pantalla' : 'Screen orientation'}
          value={uiPrefs.screenOrientation}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Orientación' : 'Orientation',
              uiPrefs.screenOrientation,
              ['Retrato (Vertical)', 'Apaisado (Horizontal)', 'Automático'].map((v) => ({
                value: v,
                label: v,
              })),
              (v) => onUpdateUiPrefs({ screenOrientation: v })
            )
          }
        />
        <M3Row
          icon={PanelLeft}
          label={es ? 'Forzar modo de visualización interno' : 'Force internal display mode'}
          value={uiPrefs.forceInternalDisplay}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Visualización interna' : 'Internal display',
              uiPrefs.forceInternalDisplay,
              ['Predeterminado', 'Teléfono', 'Tableta'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ forceInternalDisplay: v })
            )
          }
        />
        <M3Row
          icon={PanelLeft}
          label={es ? 'Forzar modo de visualización externo' : 'Force external display mode'}
          value={uiPrefs.forceExternalDisplay}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Visualización externa' : 'External display',
              uiPrefs.forceExternalDisplay,
              ['Predeterminado', 'Teléfono', 'Tableta'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ forceExternalDisplay: v })
            )
          }
        />
        <M3Row
          icon={Square}
          label={es ? 'Tamaño de esquina redondeada' : 'Rounded corner size'}
          value={String(uiPrefs.cornerRadiusSize)}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Esquina redondeada' : 'Rounded corner',
              String(uiPrefs.cornerRadiusSize),
              ['0', '4', '8', '12', '16', '24'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ cornerRadiusSize: Number(v) })
            )
          }
        />
        <M3ToggleRow
          label={es ? 'Mostrar el aviso para salir de la vista previa' : 'Show preview exit prompt'}
          active={uiPrefs.showPreviewExitPrompt}
          accentColor={accentColor}
          onToggle={() =>
            onUpdateUiPrefs({ showPreviewExitPrompt: !uiPrefs.showPreviewExitPrompt })
          }
        />
        <M3ToggleRow
          icon={ListOrdered}
          label={es ? 'Mostrar el número de pista' : 'Show track number'}
          sub={
            es
              ? 'Mostrar números de pistas en las pantallas de reproducción actual'
              : 'Show track numbers on now playing screens'
          }
          active={uiPrefs.showTrackNumbers}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ showTrackNumbers: !uiPrefs.showTrackNumbers })}
        />
        <M3Row
          label={es ? 'Mostrar símbolos explícitos' : 'Show explicit symbols'}
          value={uiPrefs.explicitSymbols}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Símbolos explícitos' : 'Explicit symbols',
              uiPrefs.explicitSymbols,
              ['Antes del título', 'Después del título', 'Oculto'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ explicitSymbols: v })
            )
          }
        />
        <M3Row
          icon={ImageIcon}
          label={es ? 'Fuente de la imagen de reproducción actual' : 'Now playing image source'}
          value={uiPrefs.nowPlayingImageSource}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Fuente de imagen' : 'Image source',
              uiPrefs.nowPlayingImageSource,
              ['Pista', 'Álbum', 'Artista'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ nowPlayingImageSource: v })
            )
          }
        />
        <M3ToggleRow
          icon={ArrowDownUp}
          label={es ? 'Fade edges of scrolling text' : 'Fade edges of scrolling text'}
          active={uiPrefs.fadeScrollingText}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ fadeScrollingText: !uiPrefs.fadeScrollingText })}
        />
      </M3Section>

      <M3Section
        title={es ? 'Interfaz del sistema' : 'System interface'}
        accentColor={accentColor}
        onReset={() => onResetUiPrefsKeys(['hideStatusBar'])}
      >
        <M3ToggleRow
          icon={Square}
          label={es ? 'Ocultar la barra de estado' : 'Hide status bar'}
          active={uiPrefs.hideStatusBar}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ hideStatusBar: !uiPrefs.hideStatusBar })}
        />
      </M3Section>

      <M3Section
        title={es ? 'Miscelánea' : 'Miscellaneous'}
        accentColor={accentColor}
        onReset={() =>
          onResetUiPrefsKeys([
            'topBarBgMode',
            'topBarColor',
            'topBarTransparency',
            'hideTopFilter',
            'hideTopCast',
            'showTopSearch',
            'showChangelog',
            'hideTipBadges',
          ])
        }
      >
        <M3Row
          label={es ? 'Fondo de la barra superior' : 'Top bar background'}
          value={uiPrefs.topBarBgMode}
          accentColor={accentColor}
          trailing="dropdown"
          onClick={() =>
            openPicker(
              es ? 'Fondo barra superior' : 'Top bar background',
              uiPrefs.topBarBgMode,
              ['Sólido', 'Translúcido', 'Transparente'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ topBarBgMode: v })
            )
          }
        />
        <M3Row
          icon={Disc}
          label={es ? 'Color de fondo' : 'Background color'}
          value={uiPrefs.topBarColor}
          accentColor={accentColor}
          onClick={() =>
            openPicker(
              es ? 'Color de fondo' : 'Background color',
              uiPrefs.topBarColor,
              ['Automático', 'Negro puro', 'Color de acento'].map((v) => ({ value: v, label: v })),
              (v) => onUpdateUiPrefs({ topBarColor: v })
            )
          }
        />
        <M3SliderRow
          label={es ? 'Transparencia de la barra superior' : 'Top bar transparency'}
          value={uiPrefs.topBarTransparency}
          min={0}
          max={100}
          unit="%"
          accentColor={accentColor}
          onChange={(v) => onUpdateUiPrefs({ topBarTransparency: v })}
        />
        <M3ToggleRow
          icon={Filter}
          label={es ? 'Ocultar el botón de filtro superior' : 'Hide top filter button'}
          active={uiPrefs.hideTopFilter}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ hideTopFilter: !uiPrefs.hideTopFilter })}
        />
        <M3ToggleRow
          icon={Cast}
          label={es ? 'Ocultar el botón de emisión' : 'Hide cast button'}
          active={uiPrefs.hideTopCast}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ hideTopCast: !uiPrefs.hideTopCast })}
        />
        <M3ToggleRow
          icon={Search}
          label={es ? 'Botón de búsqueda en la barra superior' : 'Search button in top bar'}
          active={uiPrefs.showTopSearch}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ showTopSearch: !uiPrefs.showTopSearch })}
        />
        <M3ToggleRow
          icon={FileText}
          label={es ? 'Mostrar registro de cambios en las actualizaciones (en inglés)' : 'Show changelog on updates'}
          active={uiPrefs.showChangelog}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ showChangelog: !uiPrefs.showChangelog })}
        />
        <M3ToggleRow
          icon={HandHeart}
          label={es ? 'Ocultar las insignias de propina en los ajustes' : 'Hide tip badges in settings'}
          sub={
            es
              ? 'Aún estarán disponibles en la página Acerca de.'
              : 'Still available in the About page.'
          }
          active={uiPrefs.hideTipBadges}
          accentColor={accentColor}
          onToggle={() => onUpdateUiPrefs({ hideTipBadges: !uiPrefs.hideTipBadges })}
        />
      </M3Section>

      <M3Section title={es ? 'Motor de audio y sistema' : 'Audio engine & system'} accentColor={accentColor}>
        <M3Row icon={AudioLines} label={es ? 'Ecualizador 32 bandas' : '32-band Equalizer'} accentColor={accentColor} onClick={onOpenEq} />
        <M3Row icon={Radio} label={es ? 'Audio, DAC, Bluetooth y SoX' : 'Audio, DAC, Bluetooth & SoX'} accentColor={accentColor} onClick={() => onOpenSub('audio')} />
        <M3Row icon={HardDrive} label={es ? 'Caché y almacenamiento' : 'Cache & storage'} accentColor={accentColor} onClick={() => onOpenSub('cache')} />
        <M3Row icon={Database} label={es ? 'Importar y respaldar datos' : 'Import & backup data'} accentColor={accentColor} onClick={() => onOpenSub('import_menu')} />
        <M3Row icon={Info} label={es ? 'Android APK y servidor' : 'Android APK & server'} accentColor={accentColor} onClick={() => onOpenSub('app_info')} />
      </M3Section>
    </div>
  );
};
