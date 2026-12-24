import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  ChevronRight,
  Download,
  Equal,
  Headphones,
  ListEnd,
  Maximize2,
  Puzzle,
  Repeat,
  Signal,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Usb,
  Volume2,
  Waves,
  Wifi,
  X,
} from 'lucide-react';
import type { InterfacePrefs } from './SettingsExpressiveUI';

interface AudioSourceItem {
  id: 'monochrome' | 'kuwo' | 'netease';
  name: string;
  badge: 'BUILT-IN' | 'ADDON';
  iconBg: string;
  iconColor: string;
  iconKind: 'wave' | 'bars';
  summary: string;
}

const AUDIO_SOURCE_META: Record<AudioSourceItem['id'], AudioSourceItem> = {
  monochrome: {
    id: 'monochrome',
    name: 'Monochrome Hi-Res',
    badge: 'BUILT-IN',
    iconBg: 'rgba(16, 185, 129, 0.18)',
    iconColor: '#34d399',
    iconKind: 'wave',
    summary: '24-bit / 96kHz FLAC · Studio Master · FLAC · 24-bit · 96kHz · Lossless',
  },
  kuwo: {
    id: 'kuwo',
    name: 'Kuwo FLAC Master',
    badge: 'ADDON',
    iconBg: 'rgba(244, 63, 94, 0.18)',
    iconColor: '#fb7185',
    iconKind: 'wave',
    summary: 'Ready · 2000kbps FLAC · FLAC · Lossless · 2000kbps',
  },
  netease: {
    id: 'netease',
    name: 'NetEase Cloud Music',
    badge: 'ADDON',
    iconBg: 'rgba(239, 68, 68, 0.18)',
    iconColor: '#f87171',
    iconKind: 'bars',
    summary: 'Ready · 320kbps MP3 · High Quality · 320kbps · NetEase',
  },
};

const DolbyMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <path d="M2 6h3.4c3.4 0 5.6 2.5 5.6 6s-2.2 6-5.6 6H2V6zm20 12h-3.4c-3.4 0-5.6-2.5-5.6-6s2.2-6 5.6-6H22v12z" />
  </svg>
);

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

export interface PlaybackAudioPanelProps {
  es: boolean;
  accentColor: string;
  uiPrefs: InterfacePrefs;
  infinityQueue: boolean;
  onToggleInfinityQueue?: () => void;
  onUpdateUiPrefs: (patch: Partial<InterfacePrefs>) => void;
  onOpenEq: () => void;
  openPicker: (
    title: string,
    value: string,
    options: Array<{ value: string; label: string; desc?: string }>,
    onSelect: (v: string) => void
  ) => void;
  onToast: (msg: string) => void;
}

export const PlaybackAudioPanel: React.FC<PlaybackAudioPanelProps> = ({
  es,
  accentColor,
  uiPrefs,
  infinityQueue,
  onToggleInfinityQueue,
  onUpdateUiPrefs,
  onOpenEq,
  openPicker,
  onToast,
}) => {
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const safeAccent = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : '#7ccbf0';
  const order = (
    uiPrefs.audioSourceOrder?.length ? uiPrefs.audioSourceOrder : ['monochrome', 'kuwo', 'netease']
  ).filter((id): id is AudioSourceItem['id'] => id in AUDIO_SOURCE_META);

  const moveSource = (idx: number, dir: -1 | 1) => {
    const next = [...order];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onUpdateUiPrefs({ audioSourceOrder: next });
  };

  const toggleSource = (id: string) => {
    onUpdateUiPrefs({
      audioSourceEnabled: {
        ...uiPrefs.audioSourceEnabled,
        [id]: !(uiPrefs.audioSourceEnabled?.[id] ?? true),
      },
    });
  };

  const qualityOptions = [
    { value: 'Baja', label: es ? 'Baja (96 kbps)' : 'Low (96 kbps)' },
    { value: 'Normal', label: es ? 'Normal (160 kbps)' : 'Normal (160 kbps)' },
    { value: 'Alta', label: es ? 'Alta (320 kbps)' : 'High (320 kbps)' },
    { value: 'Sin pérdida', label: es ? 'Sin pérdida (FLAC)' : 'Lossless (FLAC)' },
  ];

  const renderSourceRow = (id: AudioSourceItem['id'], idx: number, compact = false) => {
    const meta = AUDIO_SOURCE_META[id];
    const enabled = uiPrefs.audioSourceEnabled?.[id] ?? true;
    return (
      <div
        key={id}
        className={`flex items-center gap-3 ${compact ? 'px-3.5 py-3.5' : 'px-4 py-3.5'} border-b border-white/[0.06] last:border-b-0`}
      >
        {compact && (
          <div className="flex flex-col items-center shrink-0">
            <button
              type="button"
              onClick={() => moveSource(idx, -1)}
              disabled={idx === 0}
              className="text-zinc-400 hover:text-white disabled:opacity-20"
              aria-label="Move up"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <Equal className="w-3.5 h-3.5 text-zinc-400 my-0.5" />
            <button
              type="button"
              onClick={() => moveSource(idx, 1)}
              disabled={idx === order.length - 1}
              className="text-zinc-400 hover:text-white disabled:opacity-20"
              aria-label="Move down"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
        )}
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: meta.iconBg, color: meta.iconColor }}
        >
          {meta.iconKind === 'bars' ? (
            <AudioLines className="w-5 h-5" />
          ) : (
            <Waves className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[14.5px] font-semibold text-white leading-tight">{meta.name}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-wide ${
                meta.badge === 'BUILT-IN'
                  ? 'bg-white/[0.1] text-zinc-200'
                  : 'bg-indigo-500/20 text-indigo-300'
              }`}
            >
              {meta.badge}
            </span>
          </div>
          <p className="text-[11.5px] text-zinc-400 leading-snug mt-0.5 flex items-start gap-1.5">
            <span
              className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
              style={{ backgroundColor: enabled ? '#34d399' : '#71717a' }}
            />
            <span>{meta.summary}</span>
          </p>
        </div>
        <M3Switch
          active={enabled}
          accentColor={safeAccent}
          label={meta.name}
          onToggle={() => toggleSource(id)}
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* AUDIO SOURCES & QUALITY */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          {es ? 'AUDIO SOURCES & QUALITY' : 'AUDIO SOURCES & QUALITY'}
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <button
            type="button"
            onClick={() => setSourcesOpen(true)}
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors"
          >
            <Puzzle className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Sources</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                {es
                  ? 'Where audio comes from and the order used'
                  : 'Where audio comes from and the order used'}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                es ? 'Calidad con Wi-Fi' : 'Wi-Fi quality',
                uiPrefs.wifiQuality || 'Alta',
                qualityOptions,
                (v) => onUpdateUiPrefs({ wifiQuality: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors"
          >
            <Wifi className="w-5 h-5 text-zinc-300 shrink-0" />
            <span className="text-[15.5px] font-semibold text-white flex-1">Con Wi-Fi</span>
            <span className="text-[14px] text-zinc-400">{uiPrefs.wifiQuality || 'Alta'}</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              openPicker(
                es ? 'Calidad con datos móviles' : 'Mobile data quality',
                uiPrefs.mobileQuality || 'Alta',
                qualityOptions,
                (v) => onUpdateUiPrefs({ mobileQuality: v })
              )
            }
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors"
          >
            <Signal className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="text-[15.5px] font-semibold text-white truncate">
                Con datos móviles
              </span>
              <span
                className="px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-wide shrink-0"
                style={{ backgroundColor: `${safeAccent}26`, color: safeAccent }}
              >
                EN USO
              </span>
            </div>
            <span className="text-[14px] text-zinc-400">{uiPrefs.mobileQuality || 'Alta'}</span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Headphones className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Auto Lossless by Output</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Only use Lossless / Hi-Res on Dolby, Wired, or Bluetooth devices
              </p>
            </div>
            <M3Switch
              active={uiPrefs.autoLosslessByOutput ?? true}
              accentColor={safeAccent}
              label="Auto Lossless by Output"
              onToggle={() =>
                onUpdateUiPrefs({ autoLosslessByOutput: !(uiPrefs.autoLosslessByOutput ?? true) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <DolbyMark className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Dolby Atmos</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Surround and 3D spatial acoustic soundstage
              </p>
            </div>
            <M3Switch
              active={uiPrefs.dolbyAtmos ?? true}
              accentColor={safeAccent}
              label="Dolby Atmos"
              onToggle={() => {
                const next = !(uiPrefs.dolbyAtmos ?? true);
                onUpdateUiPrefs({ dolbyAtmos: next });
                onToast(next ? 'Dolby Atmos activado' : 'Dolby Atmos desactivado');
              }}
            />
          </div>
        </div>
      </div>

      {/* Inline Sources preview card matching screenshot */}
      <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden">
        {order.map((id, idx) => renderSourceRow(id, idx, true))}
      </div>

      {/* PLAYBACK & OUTPUT */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          PLAYBACK & OUTPUT
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 space-y-3">
            <div className="flex items-start gap-3.5">
              <AudioLines className="w-5 h-5 text-zinc-300 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold text-white">Output precision</p>
                <p className="text-[12.5px] text-zinc-400 mt-0.5">
                  AudioTrack · Bluetooth Audio · 48.0 kHz ·{' '}
                  {(uiPrefs.outputPrecision || '16bit') === '32bit' ? '32-bit float' : '16-bit PCM'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white/[0.05]">
              {(
                [
                  ['16bit', '16-bit PCM'],
                  ['32bit', '32-bit float'],
                ] as const
              ).map(([val, label]) => {
                const active = (uiPrefs.outputPrecision || '16bit') === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdateUiPrefs({ outputPrecision: val })}
                    className="h-9 rounded-full text-[13.5px] font-semibold transition-colors"
                    style={
                      active
                        ? { backgroundColor: '#e4e4e7', color: '#111827' }
                        : { color: '#d4d4d8' }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Usb className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Prefer USB DAC</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Direct bit-perfect streaming to connected external USB DAC
              </p>
            </div>
            <M3Switch
              active={uiPrefs.preferUsbDac ?? false}
              accentColor={safeAccent}
              label="Prefer USB DAC"
              onToggle={() => onUpdateUiPrefs({ preferUsbDac: !(uiPrefs.preferUsbDac ?? false) })}
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Volume2 className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Loudness normalization</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Levels every track to the same loudness
              </p>
            </div>
            <M3Switch
              active={uiPrefs.loudnessNormalization ?? false}
              accentColor={safeAccent}
              label="Loudness normalization"
              onToggle={() =>
                onUpdateUiPrefs({ loudnessNormalization: !(uiPrefs.loudnessNormalization ?? false) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Sparkles className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">3D Spatial Audio</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                {(uiPrefs.spatialAudio3d ?? true)
                  ? 'Active: 3D surround soundstage enabled'
                  : 'Disabled'}
              </p>
            </div>
            <M3Switch
              active={uiPrefs.spatialAudio3d ?? true}
              accentColor={safeAccent}
              label="3D Spatial Audio"
              onToggle={() =>
                onUpdateUiPrefs({ spatialAudio3d: !(uiPrefs.spatialAudio3d ?? true) })
              }
            />
          </div>

          <button
            type="button"
            onClick={onOpenEq}
            className="w-full px-4 py-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors"
          >
            <SlidersHorizontal className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Equalizer</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Tone, seven bands and balance
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      </div>

      {/* PLAYBACK BEHAVIOR */}
      <div className="space-y-2.5">
        <p className="px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          PLAYBACK BEHAVIOR
        </p>
        <div className="rounded-[24px] bg-[#1e2226] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
          <div className="px-4 py-4 flex items-center gap-3.5">
            <Repeat className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Autoplay next tracks</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Keep playing similar recommended songs once your queue finishes
              </p>
            </div>
            <M3Switch
              active={infinityQueue}
              accentColor={safeAccent}
              label="Autoplay next tracks"
              onToggle={() => onToggleInfinityQueue?.()}
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <ListEnd className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">
                Reproducir siguiente al deslizar
              </p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Swiping a song adds it to the end of the queue when disabled
              </p>
            </div>
            <M3Switch
              active={uiPrefs.swipePlayNext ?? false}
              accentColor={safeAccent}
              label="Reproducir siguiente al deslizar"
              onToggle={() => onUpdateUiPrefs({ swipePlayNext: !(uiPrefs.swipePlayNext ?? false) })}
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Download className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Convert video to audio</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Extract and prioritize audio-only streams when playing YouTube music videos
              </p>
            </div>
            <M3Switch
              active={uiPrefs.convertVideoToAudio ?? true}
              accentColor={safeAccent}
              label="Convert video to audio"
              onToggle={() =>
                onUpdateUiPrefs({ convertVideoToAudio: !(uiPrefs.convertVideoToAudio ?? true) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Maximize2 className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Open full player on song tap</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Expand player immediately when tapping a song (off = play in Mini Player)
              </p>
            </div>
            <M3Switch
              active={uiPrefs.autoExpandPlayer}
              accentColor={safeAccent}
              label="Open full player on song tap"
              onToggle={() => onUpdateUiPrefs({ autoExpandPlayer: !uiPrefs.autoExpandPlayer })}
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Repeat className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white truncate">
                No repetir canciones en esta sesión
              </p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                La reproducción automática no sugerirá una canción ya reproducida o sugerida en esta
                sesión
              </p>
            </div>
            <M3Switch
              active={uiPrefs.noRepeatInSession ?? false}
              accentColor={safeAccent}
              label="No repetir canciones en esta sesión"
              onToggle={() =>
                onUpdateUiPrefs({ noRepeatInSession: !(uiPrefs.noRepeatInSession ?? false) })
              }
            />
          </div>

          <div className="px-4 py-4 flex items-center gap-3.5">
            <Trash2 className="w-5 h-5 text-zinc-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold text-white">Stop playback on task remove</p>
              <p className="text-[12.5px] text-zinc-400 mt-0.5">
                Kill background playback service when app is swiped away from recents
              </p>
            </div>
            <M3Switch
              active={uiPrefs.stopOnTaskRemove ?? false}
              accentColor={safeAccent}
              label="Stop playback on task remove"
              onToggle={() =>
                onUpdateUiPrefs({ stopOnTaskRemove: !(uiPrefs.stopOnTaskRemove ?? false) })
              }
            />
          </div>
        </div>
      </div>

      {/* Sources Reorder & Toggle Modal */}
      {sourcesOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="absolute inset-0 bg-black/72 backdrop-blur-[2px]"
            onClick={() => setSourcesOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[380px] rounded-[28px] bg-[#212529] border border-white/[0.08] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-white/[0.06]">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-white">Sources</h3>
                <p className="text-[12px] text-zinc-400">
                  Where audio comes from and the order used
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSourcesOpen(false)}
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>{order.map((id, idx) => renderSourceRow(id, idx, true))}</div>
            <div className="px-6 py-3.5 flex justify-end border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => setSourcesOpen(false)}
                className="h-9 px-4 rounded-full text-sm font-semibold hover:bg-white/[0.06]"
                style={{ color: safeAccent }}
              >
                {es ? 'Listo' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
