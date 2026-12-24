import React, { useEffect } from 'react';
import {
  AlignLeft,
  Check,
  ChevronRight,
  Cloud,
  Download,
  Gauge,
  HelpCircle,
  Languages,
  Layers,
  List,
  Music,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { M3TopBar, type InterfacePrefs } from './SettingsExpressiveUI';
import type { MiniPlayerBgStyle } from '../../types';

const M3Switch: React.FC<{
  active: boolean;
  accentColor: string;
  label: string;
  onToggle: () => void;
}> = ({ active, accentColor, label, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={active}
    aria-label={label}
    onClick={onToggle}
    className="relative w-[52px] h-[30px] rounded-full transition-colors shrink-0 border-2 flex items-center"
    style={
      active
        ? { backgroundColor: accentColor, borderColor: accentColor }
        : { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.34)' }
    }
  >
    <span
      className="w-[22px] h-[22px] rounded-full transition-transform shadow-sm"
      style={{
        transform: active ? 'translateX(24px)' : 'translateX(2px)',
        backgroundColor: active ? '#062834' : 'rgba(255,255,255,0.58)',
      }}
    />
  </button>
);

export const MINI_PLAYER_BG_OPTIONS: Array<{ value: MiniPlayerBgStyle; label: string }> = [
  { value: 'follow_theme', label: 'Follow Theme' },
  { value: 'transparent', label: 'Transparent' },
  { value: 'blur', label: 'Blur' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'pure_black', label: 'Pure Black' },
];

export function getMiniPlayerBgLabel(style?: MiniPlayerBgStyle): string {
  return (
    MINI_PLAYER_BG_OPTIONS.find((o) => o.value === (style || 'follow_theme'))?.label ||
    'Follow Theme'
  );
}

export const MiniPlayerBgModal: React.FC<{
  open: boolean;
  value: MiniPlayerBgStyle;
  accentColor: string;
  es: boolean;
  onSelect: (style: MiniPlayerBgStyle) => void;
  onClose: () => void;
}> = ({ open, value, accentColor, es, onSelect, onClose }) => {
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
      className="fixed inset-0 z-[85] flex items-center justify-center p-5"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-black/72 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-[340px] rounded-[28px] bg-[#212529] border border-white/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
        <div className="px-6 pt-6 pb-3">
          <h3 className="font-display text-[19px] font-semibold text-white">
            Mini player background style
          </h3>
        </div>
        <div className="px-3 pb-2">
          {MINI_PLAYER_BG_OPTIONS.map((opt) => {
            const selected = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onSelect(opt.value);
                  onClose();
                }}
                className="w-full h-12 px-3 rounded-2xl flex items-center justify-between text-left hover:bg-white/[0.05] transition-colors"
              >
                <span
                  className="text-[15px] font-medium"
                  style={{ color: selected ? safeAccent : '#f4f4f5' }}
                >
                  {opt.label}
                </span>
                {selected && <Check className="w-5 h-5" style={{ color: safeAccent }} />}
              </button>
            );
          })}
        </div>
        <div className="px-6 py-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-full text-[14px] font-semibold hover:bg-white/[0.06]"
            style={{ color: safeAccent }}
          >
            {es ? 'Cancelar' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};

export interface LyricsSubpageProps {
  es: boolean;
  accentColor: string;
  uiPrefs: InterfacePrefs;
  onUpdateUiPrefs: (patch: Partial<InterfacePrefs>) => void;
  onBack: () => void;
  openPicker: (
    title: string,
    value: string,
    options: Array<{ value: string; label: string; desc?: string }>,
    onSelect: (v: string) => void
  ) => void;
  onToast: (msg: string) => void;
}

export const LyricsSubpage: React.FC<LyricsSubpageProps> = ({
  es,
  accentColor,
  uiPrefs,
  onUpdateUiPrefs,
  onBack,
  openPicker,
  onToast,
}) => {
  const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : '#7ccbf0';

  return (
    <div className="space-y-6 pb-12">
      <M3TopBar
        title="Lyrics and subtitles"
        compactTitle
        onBack={onBack}
      />

      {/* FUENTES DE LETRAS */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          FUENTES DE LETRAS
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 flex items-center gap-3.5">
            <AlignLeft className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Letras sincronizadas
            </span>
            <M3Switch
              active={uiPrefs.syncedLyrics ?? true}
              accentColor={safeAccent}
              label="Letras sincronizadas"
              onToggle={() => onUpdateUiPrefs({ syncedLyrics: !(uiPrefs.syncedLyrics ?? true) })}
            />
          </div>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Fuentes de letras',
                uiPrefs.lyricsSourcesLabel,
                [
                  {
                    value:
                      'am-lyrics, lrc.red, LyricsPlus, BetterLyrics, QQ Music, Megalobiz, LRCLIB, YouTube captions, YouTube Music, KuGou, Unison, Genius',
                    label: 'Todas las fuentes (12)',
                  },
                  {
                    value: 'LRCLIB, BetterLyrics, YouTube Music, Genius',
                    label: 'Rápidas (LRCLIB + Genius)',
                  },
                  {
                    value: 'LRCLIB, KuGou, QQ Music',
                    label: 'Prioridad sincronizada (LRC)',
                  },
                ],
                (v) => onUpdateUiPrefs({ lyricsSourcesLabel: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Tag className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Fuentes de letras</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5 leading-snug">
                {uiPrefs.lyricsSourcesLabel}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Translation language',
                uiPrefs.lyricsTranslationLang,
                [
                  { value: 'Follows the app language', label: 'Follows the app language' },
                  { value: 'Español', label: 'Español' },
                  { value: 'English', label: 'English' },
                  { value: 'Desactivado', label: es ? 'Desactivado' : 'Off' },
                ],
                (v) => onUpdateUiPrefs({ lyricsTranslationLang: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Languages className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Translation language</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">{uiPrefs.lyricsTranslationLang}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      </div>

      {/* TYPOGRAPHY & KINETIC ANIMATION */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          TYPOGRAPHY & KINETIC ANIMATION
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <button
            type="button"
            onClick={() =>
              openPicker(
                'Lyrics text position',
                uiPrefs.lyricsTextPosition,
                [
                  { value: 'Left', label: 'Left' },
                  { value: 'Center', label: 'Center' },
                  { value: 'Right', label: 'Right' },
                ],
                (v) =>
                  onUpdateUiPrefs({
                    lyricsTextPosition: v as InterfacePrefs['lyricsTextPosition'],
                  })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <SlidersHorizontal className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Lyrics text position
            </span>
            <span className="text-[14px] text-zinc-400">{uiPrefs.lyricsTextPosition}</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Lyrics animation style',
                uiPrefs.lyricsAnimationStyle,
                [
                  { value: 'Classic Fade', label: 'Classic Fade' },
                  { value: 'Kinetic Slide', label: 'Kinetic Slide' },
                  { value: 'Bounce Glow', label: 'Bounce Glow' },
                  { value: 'Karaoke Wipe', label: 'Karaoke Wipe' },
                ],
                (v) =>
                  onUpdateUiPrefs({
                    lyricsAnimationStyle: v as InterfacePrefs['lyricsAnimationStyle'],
                  })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Sparkles className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Lyrics animation style
            </span>
            <span className="text-[14px] text-zinc-400">{uiPrefs.lyricsAnimationStyle}</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Sparkles className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">
                Enable glowing lyrics effect
              </p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Adds an expressive glowing bloom on the active line
              </p>
            </div>
            <M3Switch
              active={uiPrefs.lyricsGlowingEffect ?? false}
              accentColor={safeAccent}
              label="Enable glowing lyrics effect"
              onToggle={() =>
                onUpdateUiPrefs({ lyricsGlowingEffect: !(uiPrefs.lyricsGlowingEffect ?? false) })
              }
            />
          </div>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Lyrics text size',
                String(uiPrefs.lyricsTextSize || 12),
                [9, 10, 11, 12, 14, 16, 18, 20, 22].map((s) => ({
                  value: String(s),
                  label: `${s} sp`,
                })),
                (v) => onUpdateUiPrefs({ lyricsTextSize: Number(v) })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <SlidersHorizontal className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">Lyrics text size</span>
            <span className="text-[14px] text-zinc-400">{uiPrefs.lyricsTextSize || 12} sp</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Lyrics line spacing',
                String(uiPrefs.lyricsLineSpacing || 1.2),
                [1.0, 1.1, 1.2, 1.35, 1.5, 1.6].map((s) => ({
                  value: String(s),
                  label: `${s}x`,
                })),
                (v) => onUpdateUiPrefs({ lyricsLineSpacing: Number(v) })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <SlidersHorizontal className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Lyrics line spacing
            </span>
            <span className="text-[14px] text-zinc-400">{uiPrefs.lyricsLineSpacing || 1.2}x</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      </div>

      {/* LYRICS PLAYBACK BEHAVIOR */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          LYRICS PLAYBACK BEHAVIOR
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 flex items-center gap-3.5">
            <Music className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Tap lyric line to seek</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Jump playback timestamp immediately upon tapping a line
              </p>
            </div>
            <M3Switch
              active={uiPrefs.lyricsTapToSeek ?? true}
              accentColor={safeAccent}
              label="Tap lyric line to seek"
              onToggle={() =>
                onUpdateUiPrefs({ lyricsTapToSeek: !(uiPrefs.lyricsTapToSeek ?? true) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Gauge className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Auto-scroll lyrics</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Keep playing lines centered in view automatically
              </p>
            </div>
            <M3Switch
              active={uiPrefs.lyricsAutoScroll ?? true}
              accentColor={safeAccent}
              label="Auto-scroll lyrics"
              onToggle={() =>
                onUpdateUiPrefs({ lyricsAutoScroll: !(uiPrefs.lyricsAutoScroll ?? true) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Layers className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Respect agent positioning</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Align background vocals according to singer role
              </p>
            </div>
            <M3Switch
              active={uiPrefs.lyricsRespectAgentPos ?? true}
              accentColor={safeAccent}
              label="Respect agent positioning"
              onToggle={() =>
                onUpdateUiPrefs({ lyricsRespectAgentPos: !(uiPrefs.lyricsRespectAgentPos ?? true) })
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export interface DownloadsStorageSubpageProps {
  es: boolean;
  accentColor: string;
  uiPrefs: InterfacePrefs;
  offlineCount: number;
  storageKb: string;
  onUpdateUiPrefs: (patch: Partial<InterfacePrefs>) => void;
  onBack: () => void;
  onClearSongCache: () => void;
  openPicker: (
    title: string,
    value: string,
    options: Array<{ value: string; label: string; desc?: string }>,
    onSelect: (v: string) => void
  ) => void;
  onToast: (msg: string) => void;
}

export const DownloadsStorageSubpage: React.FC<DownloadsStorageSubpageProps> = ({
  es,
  accentColor,
  uiPrefs,
  offlineCount,
  storageKb,
  onUpdateUiPrefs,
  onBack,
  onClearSongCache,
  openPicker,
  onToast,
}) => {
  const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : '#7ccbf0';
  const dbMb = (Number(storageKb) / 1024).toFixed(1);
  const imgMb = uiPrefs.imageCacheMb ?? 18;
  const cacheLimit = uiPrefs.songCacheLimitMb ?? 512;
  const songCacheMb = offlineCount > 0 ? Math.max(12, offlineCount * 8) : 0;

  return (
    <div className="space-y-6 pb-12">
      <M3TopBar
        title="Downloads and storage"
        compactTitle
        onBack={onBack}
      />

      {/* AUTOMATIC DOWNLOADS */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          AUTOMATIC DOWNLOADS
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 flex items-center gap-3.5">
            <Sparkles className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Auto-download liked songs
            </span>
            <M3Switch
              active={uiPrefs.autoDownloadLiked ?? false}
              accentColor={safeAccent}
              label="Auto-download liked songs"
              onToggle={() =>
                onUpdateUiPrefs({ autoDownloadLiked: !(uiPrefs.autoDownloadLiked ?? false) })
              }
            />
          </div>
          <div className="px-4 py-4 flex items-center gap-3.5">
            <Cloud className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Auto-download played songs
            </span>
            <M3Switch
              active={uiPrefs.autoDownloadPlayed ?? false}
              accentColor={safeAccent}
              label="Auto-download played songs"
              onToggle={() =>
                onUpdateUiPrefs({ autoDownloadPlayed: !(uiPrefs.autoDownloadPlayed ?? false) })
              }
            />
          </div>
        </div>
        <p className="px-3 text-[12px] text-zinc-400">
          Automatically download songs for offline listening without manual intervention
        </p>
      </div>

      {/* DOWNLOAD PREFERENCES */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          DOWNLOAD PREFERENCES
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <button
            type="button"
            onClick={() =>
              openPicker(
                'Calidad de descarga',
                uiPrefs.downloadQuality || 'Sin pérdida',
                [
                  { value: 'Sin pérdida', label: 'Sin pérdida (FLAC)' },
                  { value: 'Alta', label: 'Alta (320 kbps)' },
                  { value: 'Normal', label: 'Normal (160 kbps)' },
                  { value: 'Baja', label: 'Baja (96 kbps)' },
                ],
                (v) => onUpdateUiPrefs({ downloadQuality: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Download className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Calidad de descarga
            </span>
            <span className="text-[14px] text-zinc-400">
              {uiPrefs.downloadQuality || 'Sin pérdida'}
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                'Download network',
                uiPrefs.downloadNetwork || 'Wi-Fi & Mobile',
                [
                  { value: 'Wi-Fi & Mobile', label: 'Wi-Fi & Mobile' },
                  { value: 'Wi-Fi only', label: 'Wi-Fi only' },
                ],
                (v) => onUpdateUiPrefs({ downloadNetwork: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Cloud className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">Download network</span>
            <span className="text-[14px] text-zinc-400">
              {uiPrefs.downloadNetwork || 'Wi-Fi & Mobile'}
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <HelpCircle className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">
              Ask quality before download
            </span>
            <M3Switch
              active={uiPrefs.askQualityBeforeDownload ?? false}
              accentColor={safeAccent}
              label="Ask quality before download"
              onToggle={() =>
                onUpdateUiPrefs({
                  askQualityBeforeDownload: !(uiPrefs.askQualityBeforeDownload ?? false),
                })
              }
            />
          </div>
        </div>
      </div>

      {/* ALMACENAMIENTO */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          ALMACENAMIENTO
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 flex items-center gap-3.5">
            <Download className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Downloads</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                {songCacheMb} MB · {offlineCount} songs · Music/Melodic
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <RefreshCw className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Show cached songs folder</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Adds a Cached songs folder to Library with cached songs kept offline
              </p>
            </div>
            <M3Switch
              active={uiPrefs.showCachedSongsFolder ?? true}
              accentColor={safeAccent}
              label="Show cached songs folder"
              onToggle={() =>
                onUpdateUiPrefs({
                  showCachedSongsFolder: !(uiPrefs.showCachedSongsFolder ?? true),
                })
              }
            />
          </div>

          <div className="px-4 py-4 space-y-3">
            <div className="flex items-center gap-3.5">
              <List className="w-5 h-5 text-zinc-300 shrink-0" />
              <span className="text-[15.5px] font-semibold text-white flex-1">
                Límite de caché de canciones
              </span>
              <span className="text-[13.5px] font-mono-tabular text-zinc-300">
                {cacheLimit} MB
              </span>
            </div>
            <div className="pl-8 pr-1">
              <input
                type="range"
                min={128}
                max={4096}
                step={128}
                value={cacheLimit}
                onChange={(e) => onUpdateUiPrefs({ songCacheLimitMb: Number(e.target.value) })}
                className="w-full h-2.5 rounded-lg appearance-none bg-white/20 cursor-pointer"
                style={{ accentColor: safeAccent }}
                aria-label="Límite de caché de canciones"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClearSongCache();
              onToast(es ? 'Caché de canciones borrada' : 'Song cache cleared');
            }}
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Trash2 className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Borrar caché de canciones</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Libera espacio usado por el audio descargado
              </p>
            </div>
            <span className="text-[14px] text-zinc-400 font-mono-tabular">{songCacheMb} MB</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              onUpdateUiPrefs({ imageCacheMb: 0 });
              onToast(es ? 'Caché de imágenes borrada' : 'Image cache cleared');
            }}
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03]"
          >
            <Trash2 className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Clear image cache</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Frees space used by album artwork
              </p>
            </div>
            <span className="text-[14px] text-zinc-400 font-mono-tabular">{imgMb} MB</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          {/* Storage Breakdown Bar + Legend */}
          <div className="p-4 space-y-3">
            <div className="h-2.5 w-full rounded-full bg-white/[0.08] overflow-hidden flex">
              <div className="h-full bg-indigo-300/80" style={{ width: '36%' }} />
              {songCacheMb > 0 && (
                <div className="h-full bg-emerald-400" style={{ width: '4%' }} />
              )}
              {imgMb > 0 && (
                <div className="h-full bg-purple-400" style={{ width: '2%' }} />
              )}
            </div>
            <div className="space-y-2 text-[12.5px]">
              {[
                { dot: 'bg-indigo-300', label: 'Other app', val: '—' },
                { dot: 'bg-emerald-400', label: 'Downloads', val: `${songCacheMb} MB` },
                { dot: 'bg-amber-400', label: 'Song cache', val: `${songCacheMb} MB` },
                { dot: 'bg-purple-400', label: 'Image cache', val: `${imgMb} MB` },
                { dot: 'bg-white', label: 'App database', val: `${dbMb} MB` },
                { dot: 'bg-zinc-600', label: 'Free space', val: 'Browser / Local' },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between text-zinc-300">
                  <span className="flex items-center gap-2.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${row.dot}`} />
                    <span className="text-zinc-400">{row.label}</span>
                  </span>
                  <span className="font-mono-tabular text-zinc-300">{row.val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <p className="px-3 text-[12px] text-zinc-400">
          Downloaded audio kept on disk for instant seeking, offline playback and replays
        </p>
      </div>
    </div>
  );
};
