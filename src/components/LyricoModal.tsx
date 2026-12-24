import React, { useEffect, useState } from 'react';
import {
  Check,
  Disc3,
  Download,
  Folder,
  ImageIcon,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { LyricoIcon } from './LyricoIcon';
import {
  LYRICO_PLUGINS,
  autoMatchBatchWithLyrico,
  autoMatchTrackWithLyrico,
  isLyricoAutoSyncEnabled,
  lyricoSearchCovers,
  lyricoSearchSongs,
  setLyricoAutoSyncEnabled,
  type LyricoCover,
  type LyricoSong,
} from '../lib/lyricoEngine';
import type { Language, Track } from '../types';
import { resolveLanguage } from '../i18n';

interface LyricoModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  accentColor: string;
  targetTrack?: Track | null;
  targetCollection?: {
    kind: 'album' | 'playlist' | 'folder' | 'selection';
    title: string;
    tracks: Track[];
  } | null;
  onTrackUpdated?: (track: Track) => void;
  onToast?: (msg: string) => void;
}

export const LyricoModal: React.FC<LyricoModalProps> = ({
  open,
  onClose,
  lang,
  accentColor,
  targetTrack,
  targetCollection,
  onTrackUpdated,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; title: string } | null>(null);
  const [candidateCovers, setCandidateCovers] = useState<LyricoCover[]>([]);
  const [candidateSongs, setCandidateSongs] = useState<LyricoSong[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [autoSyncOn, setAutoSyncOn] = useState(() => isLyricoAutoSyncEnabled());

  useEffect(() => {
    if (open) {
      setAutoSyncOn(isLyricoAutoSyncEnabled());
      if (targetTrack) {
        setSearchQuery(`${targetTrack.artist} ${targetTrack.title}`.trim());
        void loadCandidatesForTrack(targetTrack);
      }
    } else {
      setCandidateCovers([]);
      setCandidateSongs([]);
      setProgress(null);
      setSyncing(false);
    }
  }, [open, targetTrack]);

  const loadCandidatesForTrack = async (tr: Track) => {
    setIsSearching(true);
    try {
      const [covers, songs] = await Promise.all([
        lyricoSearchCovers({ title: tr.title, artist: tr.artist, album: tr.album }),
        lyricoSearchSongs({ title: tr.title, artist: tr.artist, query: `${tr.artist} ${tr.title}` }),
      ]);
      setCandidateCovers(covers);
      setCandidateSongs(songs);
    } finally {
      setIsSearching(false);
    }
  };

  const handleManualSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const [covers, songs] = await Promise.all([
        lyricoSearchCovers({ query: searchQuery }),
        lyricoSearchSongs({ query: searchQuery }),
      ]);
      setCandidateCovers(covers);
      setCandidateSongs(songs);
    } finally {
      setIsSearching(false);
    }
  };

  const handleApplyCover = async (coverUrl: string) => {
    if (!targetTrack) return;
    targetTrack.cover = coverUrl;
    await autoMatchTrackWithLyrico(targetTrack, { forceCover: true });
    onTrackUpdated?.(targetTrack);
    onToast?.(
      es
        ? `Lyrico: Carátula HD aplicada a "${targetTrack.title}"`
        : `Lyrico: HD cover applied to "${targetTrack.title}"`
    );
  };

  const handleRunTrackAutoMatch = async () => {
    if (!targetTrack) return;
    setSyncing(true);
    try {
      const res = await autoMatchTrackWithLyrico(targetTrack, { forceCover: true, forceLyrics: true });
      onTrackUpdated?.(targetTrack);
      const parts = [];
      if (res.coverUpdated) parts.push(es ? 'carátula HD' : 'HD cover');
      if (res.lyricsUpdated) parts.push(es ? 'letra sincronizada' : 'synced lyrics');
      onToast?.(
        parts.length
          ? es
            ? `Lyrico: ${parts.join(' y ')} actualizadas para "${targetTrack.title}"`
            : `Lyrico: ${parts.join(' and ')} updated for "${targetTrack.title}"`
          : es
          ? `Lyrico: Canción ya optimizada con carátula y letra`
          : `Lyrico: Song already optimized with cover and lyrics`
      );
      await loadCandidatesForTrack(targetTrack);
    } finally {
      setSyncing(false);
    }
  };

  const handleRunBatchSync = async () => {
    if (!targetCollection || !targetCollection.tracks.length) return;
    setSyncing(true);
    setProgress({ done: 0, total: targetCollection.tracks.length, title: '' });
    try {
      const res = await autoMatchBatchWithLyrico(targetCollection.tracks, (done, total, tr) => {
        setProgress({ done, total, title: tr.title });
      });
      onToast?.(
        es
          ? `Lyrico: ${res.total} pistas procesadas (${res.coversUpdated} carátulas, ${res.lyricsUpdated} letras)`
          : `Lyrico: ${res.total} tracks processed (${res.coversUpdated} covers, ${res.lyricsUpdated} lyrics)`
      );
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  const handleToggleAutoSync = () => {
    const next = !autoSyncOn;
    setAutoSyncOn(next);
    setLyricoAutoSyncEnabled(next);
    onToast?.(
      next
        ? es
          ? 'Lyrico: Sincronización automática activada'
          : 'Lyrico: Auto sync enabled'
        : es
        ? 'Lyrico: Sincronización automática pausada'
        : 'Lyrico: Auto sync paused'
    );
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lyrico"
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-6 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl bg-[#0f1015] border border-white/15 p-5 shadow-2xl space-y-4"
      >
        {/* Header with Lyrico Emblem */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center text-cyan-400 bg-cyan-950/60 border border-cyan-500/30 shadow-md shrink-0"
              style={{ ['--accent' as string]: accentColor }}
            >
              <LyricoIcon className="w-5 h-5 text-cyan-400" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <span>Lyrico</span>
                <span className="text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                  v2.0 · Plugins
                </span>
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {es
                  ? 'Motor automático de carátulas HD y letras sincronizadas'
                  : 'Automatic HD cover & synced lyrics matching engine'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-300 shrink-0 transition-colors"
            aria-label={es ? 'Cerrar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Collection Batch Mode Header */}
        {targetCollection && (
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
                {targetCollection.kind === 'album' ? (
                  <Disc3 className="w-5 h-5" />
                ) : targetCollection.kind === 'folder' ? (
                  <Folder className="w-5 h-5" />
                ) : (
                  <ListMusic className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-400">
                  {targetCollection.kind === 'album'
                    ? es ? 'Álbum' : 'Album'
                    : targetCollection.kind === 'folder'
                    ? es ? 'Carpeta' : 'Folder'
                    : 'Playlist'}
                </span>
                <p className="text-sm font-bold text-white truncate">{targetCollection.title}</p>
                <p className="text-xs text-zinc-400 font-mono-tabular">
                  {targetCollection.tracks.length} {es ? 'canciones' : 'tracks'}
                </p>
              </div>
            </div>

            {progress && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                  <span className="truncate flex items-center gap-1.5 text-cyan-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>{progress.title || (es ? 'Sincronizando…' : 'Syncing…')}</span>
                  </span>
                  <span className="font-mono-tabular shrink-0">
                    {progress.done}/{progress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-150"
                    style={{
                      width: `${Math.round((progress.done / progress.total) * 100)}%`,
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={syncing}
              onClick={handleRunBatchSync}
              className="w-full min-h-[44px] px-4 rounded-xl text-xs font-bold text-zinc-950 flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95 disabled:opacity-60"
              style={{ backgroundColor: accentColor }}
            >
              {syncing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{es ? 'Sincronizando con Lyrico…' : 'Syncing with Lyrico…'}</span>
                </>
              ) : (
                <>
                  <LyricoIcon className="w-4 h-4" />
                  <span>
                    {es
                      ? `Sincronizar las ${targetCollection.tracks.length} canciones con Lyrico`
                      : `Sync all ${targetCollection.tracks.length} tracks with Lyrico`}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Single Track Mode Details */}
        {targetTrack && !targetCollection && (
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
            <div className="flex items-center gap-3">
              {targetTrack.cover ? (
                <img
                  src={targetTrack.cover}
                  alt={targetTrack.title}
                  className="w-12 h-12 rounded-xl object-cover border border-white/10 bg-zinc-900 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500 shrink-0">
                  <Music2 className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{targetTrack.title}</p>
                <p className="text-xs text-zinc-300 truncate">{targetTrack.artist}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-medium inline-flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" />
                    <span>{targetTrack.cover ? (es ? 'Carátula OK' : 'Cover OK') : es ? 'Sin carátula' : 'No cover'}</span>
                  </span>
                  <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-medium inline-flex items-center gap-1">
                    <Mic2 className="w-3 h-3" />
                    <span>{targetTrack.lyrics ? (es ? 'Letra guardada' : 'Lyrics saved') : es ? 'Sin letra' : 'No lyrics'}</span>
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={syncing}
              onClick={handleRunTrackAutoMatch}
              className="w-full min-h-[42px] px-4 rounded-xl text-xs font-bold text-zinc-950 flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95 disabled:opacity-60"
              style={{ backgroundColor: accentColor }}
            >
              {syncing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{es ? 'Buscando en Lyrico…' : 'Searching Lyrico…'}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>{es ? 'Buscar y aplicar carátula y letra automática' : 'Auto match cover & lyrics'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Search input for manual refinement */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider px-0.5">
            {es ? 'Búsqueda en plugins de Lyrico' : 'Lyrico plugin search'}
          </label>
          <div className="relative flex items-center rounded-xl bg-white/[0.06] border border-white/10 focus-within:border-white/25">
            <Search className="w-4 h-4 text-zinc-400 ml-3 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleManualSearch()}
              placeholder={es ? 'Artista o canción…' : 'Artist or song title…'}
              className="w-full h-10 px-2.5 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleManualSearch}
              disabled={isSearching}
              className="mr-1.5 px-3 h-7 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              {isSearching ? <Loader2 className="w-3 h-3 animate-spin" /> : es ? 'Buscar' : 'Search'}
            </button>
          </div>
        </div>

        {/* Candidate Covers Carousel */}
        {candidateCovers.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400 px-0.5">
              <span className="font-semibold">{es ? 'Carátulas candidatas HD' : 'Candidate HD covers'}</span>
              <span className="text-[10px] font-mono-tabular">{candidateCovers.length}</span>
            </div>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {candidateCovers.map((c, idx) => (
                <div
                  key={`${c.url}_${idx}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleApplyCover(c.url)}
                  className="group relative w-24 h-24 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 cursor-pointer hover:border-cyan-400 transition-all active:scale-95 shadow-md"
                >
                  <img
                    src={c.url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[8.5px] font-mono-tabular font-bold bg-black/75 text-zinc-200 backdrop-blur-sm">
                    {c.source}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Lyrico Plugins Info */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              {es ? 'Plugins activos de Lyrico' : 'Active Lyrico plugins'}
            </span>
            <button
              type="button"
              onClick={handleToggleAutoSync}
              className={`text-[10.5px] px-2 py-0.5 rounded-full font-semibold border transition-colors ${
                autoSyncOn
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-white/10 text-zinc-400 border-white/10'
              }`}
            >
              {autoSyncOn ? (es ? 'Auto-sync ON' : 'Auto-sync ON') : (es ? 'Manual' : 'Manual')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {LYRICO_PLUGINS.map((p) => (
              <div key={p.id} className="p-2 rounded-xl bg-white/[0.03] border border-white/5 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white truncate">{p.name}</p>
                  <p className="text-[9.5px] text-zinc-400 font-mono-tabular truncate">
                    {p.capabilities.join(' · ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
