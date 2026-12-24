import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Heart,
  Infinity as InfinityIcon,
  Loader2,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { safeApiFetchJson, searchMusicDirectClient } from '../lib/directResolver';
import { YouTubeMusicIcon } from './YouTubeMusicIcon';
import type { RemoteCollection, Track } from '../types';

export interface SmartMixModalProps {
  open: boolean;
  es: boolean;
  allTracks: Track[];
  subscriptions?: RemoteCollection[];
  likedTrackIds: Set<string>;
  playCounts: Record<string, number>;
  recentHistory: Track[];
  tasteGenres: string[];
  onClose: () => void;
  onPlayMix: (tracks: Track[], title: string) => void;
  onSavePlaylist?: (name: string, desc: string, tracks: Track[]) => void;
  onToast?: (msg: string) => void;
}

type SourceMode = 'all' | 'favorites' | 'subscriptions' | 'local' | 'network' | 'picked_only';
type SortMode = 'smart' | 'known' | 'unheard' | 'most_played';
type TrackLimit = number | 'unlimited';

const TRACK_LIMITS: TrackLimit[] = [25, 50, 100, 200, 'unlimited'];

function shuffleTracks(arr: Track[]): Track[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function dedupeTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = t.youtubeId
      ? `yt:${t.youtubeId}`
      : `${String(t.id || '').toLowerCase()}::${String(t.title || '').trim().toLowerCase()}::${String(t.artist || '').trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

export const SmartMixModal: React.FC<SmartMixModalProps> = ({
  open,
  es,
  allTracks,
  subscriptions = [],
  likedTrackIds,
  playCounts,
  recentHistory,
  tasteGenres,
  onClose,
  onPlayMix,
  onSavePlaylist,
  onToast,
}) => {
  const [mixName, setMixName] = useState('');
  const [source, setSource] = useState<SourceMode>('all');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedArtists, setSelectedArtists] = useState<string[]>([]);
  const [selectedSubs, setSelectedSubs] = useState<string[]>([]);
  const [artistQuery, setArtistQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('smart');
  const [limit, setLimit] = useState<TrackLimit>('unlimited');

  // YouTube Music online search state
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState<Track[]>([]);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [pickedTracks, setPickedTracks] = useState<Track[]>([]);
  const [fetchingSubs, setFetchingSubs] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const [ytArtistResults, setYtArtistResults] = useState<RemoteCollection[]>([]);
  const [ytArtistLoading, setYtArtistLoading] = useState(false);
  const [ytArtistError, setYtArtistError] = useState<string | null>(null);
  const artistSearchAbortRef = useRef<AbortController | null>(null);

  const recentIds = useMemo(() => new Set(recentHistory.slice(0, 30).map((t) => t.id)), [recentHistory]);

  const subscriptionNames = useMemo(
    () =>
      subscriptions
        .map((s) => String(s.title || '').trim())
        .filter((name, idx, arr) => name && arr.findIndex((x) => x.toLowerCase() === name.toLowerCase()) === idx),
    [subscriptions]
  );

  const subNameSet = useMemo(
    () => new Set(subscriptionNames.map((n) => n.toLowerCase())),
    [subscriptionNames]
  );

  const pickedIdSet = useMemo(() => new Set(pickedTracks.map((t) => t.id)), [pickedTracks]);

  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of tasteGenres) {
      const clean = String(g || '').trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    for (const t of allTracks) {
      const g = String(t.genre || '').trim();
      if (g) counts.set(g, (counts.get(g) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16)
      .map(([name]) => name);
  }, [allTracks, tasteGenres]);

  // Leave artist suggestions EMPTY until the user actually types a search query
  const artistSuggestions = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const counts = new Map<string, number>();
    for (const t of allTracks) {
      const artist = String(t.artist || '').trim();
      if (!artist || artist.toLowerCase() === 'unknown artist') continue;
      if (!artist.toLowerCase().includes(q)) continue;
      counts.set(artist, (counts.get(artist) || 0) + 1);
    }
    for (const name of subscriptionNames) {
      if (name.toLowerCase().includes(q) && !counts.has(name)) counts.set(name, 0);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16)
      .map(([name, count]) => ({ name, count }));
  }, [allTracks, subscriptionNames, artistQuery]);

  const matchingTracks = useMemo(() => {
    if (source === 'picked_only') {
      const picked = dedupeTracks(pickedTracks);
      if (sortMode === 'most_played') {
        return picked.slice().sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0));
      }
      if (sortMode === 'unheard') {
        return picked.slice().sort((a, b) => (playCounts[a.id] || 0) - (playCounts[b.id] || 0));
      }
      return picked;
    }

    const genreSet = new Set(selectedGenres.map((g) => g.toLowerCase()));
    const artistSet = new Set([...selectedArtists, ...selectedSubs].map((a) => a.toLowerCase()));

    let pool = allTracks.filter((t) => {
      const artistLower = String(t.artist || '').trim().toLowerCase();
      if (source === 'favorites' && !likedTrackIds.has(t.id)) return false;
      if (source === 'subscriptions') {
        const subFilter = selectedSubs.length > 0 ? new Set(selectedSubs.map((s) => s.toLowerCase())) : subNameSet;
        if (subFilter.size > 0 && !Array.from(subFilter).some((s) => artistLower.includes(s) || s.includes(artistLower))) {
          return false;
        }
      }
      if (source === 'local' && t.platform !== 'local') return false;
      if (source === 'network' && t.platform === 'local') return false;
      if (genreSet.size > 0) {
        const g = String(t.genre || '').trim().toLowerCase();
        if (!genreSet.has(g)) return false;
      }
      if (artistSet.size > 0) {
        const matchesArtist = Array.from(artistSet).some(
          (a) => artistLower === a || artistLower.includes(a) || a.includes(artistLower)
        );
        if (!matchesArtist) return false;
      }
      if (sortMode === 'known' && !likedTrackIds.has(t.id) && (playCounts[t.id] || 0) === 0 && !recentIds.has(t.id)) {
        return false;
      }
      return true;
    });

    if (pickedTracks.length > 0) {
      pool = dedupeTracks([...pickedTracks, ...pool]);
    } else {
      pool = dedupeTracks(pool);
    }

    if (sortMode === 'most_played') {
      pool = pool.slice().sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0));
    } else if (sortMode === 'unheard') {
      pool = pool.slice().sort((a, b) => (playCounts[a.id] || 0) - (playCounts[b.id] || 0));
    } else if (sortMode === 'known') {
      pool = pool.slice().sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0));
    } else {
      pool = shuffleTracks(pool);
    }
    return pool;
  }, [
    allTracks,
    likedTrackIds,
    playCounts,
    recentIds,
    source,
    selectedGenres,
    selectedArtists,
    selectedSubs,
    subNameSet,
    pickedTracks,
    sortMode,
  ]);

  const runOnlineArtistSearch = async (rawQuery?: string) => {
    const q = (rawQuery ?? artistQuery).trim();
    if (q.length < 2) {
      setYtArtistResults([]);
      setYtArtistError(null);
      return;
    }
    if (artistSearchAbortRef.current) artistSearchAbortRef.current.abort();
    const ac = new AbortController();
    artistSearchAbortRef.current = ac;
    setYtArtistLoading(true);
    setYtArtistError(null);
    try {
      const data = await safeApiFetchJson<{ items?: RemoteCollection[] }>(
        `/api/search-collections?q=${encodeURIComponent(q)}&type=artists`,
        { signal: ac.signal, timeoutMs: 4500 }
      );
      if (ac.signal.aborted) return;
      let items = Array.isArray(data?.items) ? data.items.filter((x) => x && x.title) : [];
      if (!items.length) {
        const trackRes = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/search?q=${encodeURIComponent(q)}&platform=youtube`,
          { signal: ac.signal, timeoutMs: 4000 }
        );
        let tracks = trackRes?.tracks || [];
        if (!tracks.length) {
          tracks = await searchMusicDirectClient(q, 20, ac.signal);
        }
        if (ac.signal.aborted) return;
        const seen = new Set<string>();
        items = [];
        for (const tr of tracks) {
          const name = String(tr.artist || '').trim();
          if (!name || seen.has(name.toLowerCase())) continue;
          seen.add(name.toLowerCase());
          items.push({
            kind: 'artist',
            id: `yt-artist-${name.toLowerCase()}`,
            title: name,
            subtitle: 'YouTube Music',
            cover: tr.cover || '',
          });
          if (items.length >= 12) break;
        }
      }
      setYtArtistResults(items);
      if (!items.length) {
        setYtArtistError(es ? 'No se encontraron artistas en YouTube Music' : 'No artists found on YouTube Music');
      }
    } catch {
      if (!ac.signal.aborted) {
        setYtArtistError(es ? 'Error al buscar artistas online' : 'Online artist search failed');
      }
    } finally {
      if (!ac.signal.aborted) setYtArtistLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const q = artistQuery.trim();
    if (q.length < 2) {
      setYtArtistResults([]);
      setYtArtistError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runOnlineArtistSearch(q);
    }, 450);
    return () => {
      window.clearTimeout(timer);
      artistSearchAbortRef.current?.abort();
    };
  }, [artistQuery, open]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      artistSearchAbortRef.current?.abort();
    };
  }, []);

  if (!open || typeof document === 'undefined') return null;

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleAddManualArtist = () => {
    const clean = artistQuery.trim();
    if (!clean) return;
    setSelectedArtists((prev) =>
      prev.some((a) => a.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setArtistQuery('');
    setYtArtistResults([]);
    setYtArtistError(null);
  };

  const runOnlineSearch = async (rawQuery?: string) => {
    const q = (rawQuery ?? onlineQuery).trim();
    if (q.length < 2) {
      setOnlineResults([]);
      setOnlineError(null);
      return;
    }
    if (searchAbortRef.current) searchAbortRef.current.abort();
    const ac = new AbortController();
    searchAbortRef.current = ac;
    setOnlineLoading(true);
    setOnlineError(null);
    try {
      const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
        `/api/search?q=${encodeURIComponent(q)}&platform=youtube`,
        { timeoutMs: 4200, signal: ac.signal }
      );
      let list = apiData?.tracks || [];
      if (!list.length) {
        list = await searchMusicDirectClient(q, 30, ac.signal);
      }
      if (ac.signal.aborted) return;
      setOnlineResults(dedupeTracks(list));
      if (!list.length) {
        setOnlineError(es ? 'Sin resultados en YouTube Music' : 'No YouTube Music results');
      }
    } catch {
      if (!ac.signal.aborted) {
        setOnlineError(es ? 'No se pudo buscar online' : 'Online search failed');
      }
    } finally {
      if (!ac.signal.aborted) setOnlineLoading(false);
    }
  };

  const handleTogglePickedTrack = (track: Track) => {
    setPickedTracks((prev) => {
      if (prev.some((t) => t.id === track.id)) {
        return prev.filter((t) => t.id !== track.id);
      }
      return dedupeTracks([...prev, track]);
    });
  };

  const handleAddAllResults = () => {
    if (!onlineResults.length) return;
    setPickedTracks((prev) => dedupeTracks([...prev, ...onlineResults]));
    onToast?.(
      es
        ? `${onlineResults.length} canciones añadidas al mix`
        : `${onlineResults.length} songs added to mix`
    );
  };

  const handleFetchSelectedOnline = async (targets: string[]) => {
    const cleanTargets = targets.map((t) => t.trim()).filter(Boolean);
    if (!cleanTargets.length || fetchingSubs) return;
    setFetchingSubs(true);
    try {
      const batches = await Promise.all(
        cleanTargets.map(async (name) => {
          const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
            `/api/search?q=${encodeURIComponent(name)}&platform=youtube`,
            { timeoutMs: 3800 }
          );
          let list = apiData?.tracks || [];
          if (!list.length) {
            list = await searchMusicDirectClient(name, 20);
          }
          return list;
        })
      );
      const merged = dedupeTracks(batches.flat());
      if (merged.length > 0) {
        setPickedTracks((prev) => dedupeTracks([...prev, ...merged]));
        onToast?.(
          es
            ? `${merged.length} canciones añadidas de YouTube Music`
            : `${merged.length} songs added from YouTube Music`
        );
      } else {
        onToast?.(es ? 'No se encontraron canciones online' : 'No online songs found');
      }
    } finally {
      setFetchingSubs(false);
    }
  };

  const suggestedName = () => {
    if (mixName.trim()) return mixName.trim();
    const parts: string[] = [];
    if (source === 'picked_only') {
      return es
        ? `Mix YouTube Music (${pickedTracks.length})`
        : `YouTube Music Mix (${pickedTracks.length})`;
    }
    if (source === 'favorites') parts.push(es ? 'Favoritas' : 'Favorites');
    else if (source === 'subscriptions') parts.push(es ? 'Suscripciones' : 'Subscriptions');
    else if (source === 'local') parts.push('Local');
    if (selectedGenres.length) parts.push(selectedGenres[0]);
    if (selectedSubs.length) parts.push(selectedSubs[0]);
    else if (selectedArtists.length) parts.push(selectedArtists[0]);
    if (!parts.length) return es ? 'Mix ilimitado' : 'Unlimited mix';
    return `Mix · ${parts.slice(0, 2).join(' · ')}`;
  };

  const buildQueue = () => {
    const base = sortMode === 'smart' ? shuffleTracks(matchingTracks) : matchingTracks;
    return limit === 'unlimited' ? base : base.slice(0, limit);
  };

  const handlePlay = () => {
    const queue = buildQueue();
    if (!queue.length) {
      onToast?.(es ? 'Ninguna canción coincide con esos filtros' : 'No songs match these filters');
      return;
    }
    const title = suggestedName();
    onPlayMix(queue, title);
    onClose();
  };

  const handleSave = () => {
    if (!onSavePlaylist) return;
    const queue = buildQueue();
    if (!queue.length) {
      onToast?.(es ? 'Ninguna canción coincide con esos filtros' : 'No songs match these filters');
      return;
    }
    const title = suggestedName();
    const desc = es
      ? `Mix · ${queue.length} canciones`
      : `Mix · ${queue.length} tracks`;
    onSavePlaylist(title, desc, queue);
    onToast?.(es ? `Playlist creada: ${title}` : `Playlist created: ${title}`);
    onClose();
  };

  const handleReset = () => {
    setMixName('');
    setSource('all');
    setSelectedGenres([]);
    setSelectedArtists([]);
    setSelectedSubs([]);
    setArtistQuery('');
    setYtArtistResults([]);
    setYtArtistError(null);
    setSortMode('smart');
    setLimit('unlimited');
    setOnlineQuery('');
    setOnlineResults([]);
    setOnlineError(null);
    setPickedTracks([]);
  };

  const sourceOptions: Array<{ id: SourceMode; label: string }> = [
    { id: 'all', label: es ? 'Todo' : 'All' },
    { id: 'favorites', label: es ? 'Favoritas' : 'Favorites' },
    { id: 'subscriptions', label: es ? 'Suscripciones' : 'Subs' },
    { id: 'local', label: 'Local' },
    { id: 'network', label: es ? 'Red' : 'Network' },
    { id: 'picked_only', label: es ? 'Solo elegidas' : 'Picked only' },
  ];

  const sortOptions: Array<{ id: SortMode; label: string }> = [
    { id: 'known', label: es ? 'Música conocida' : 'Familiar' },
    { id: 'unheard', label: es ? 'Descubrir música' : 'Discover' },
    { id: 'most_played', label: es ? 'Más escuchada' : 'Most played' },
    { id: 'smart', label: es ? 'Aleatorio' : 'Shuffle' },
  ];

  const chipClass = (active: boolean) =>
    active
      ? 'mix-neon-chip mix-neon-chip-active'
      : 'bg-white/[0.03] border border-white/[0.08] text-zinc-300 hover:bg-white/[0.06]';

  const onlineTargets = Array.from(new Set([...selectedSubs, ...selectedArtists]));

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={es ? 'Crear mix ilimitado' : 'Create unlimited mix'}
    >
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-md"
        onClick={onClose}
      />

      <div
        className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-[26px] sm:rounded-[26px] bg-[#0c0c0f]/86 backdrop-blur-xl border overflow-hidden"
        style={{
          borderColor: 'color-mix(in srgb, var(--accent) 55%, transparent)',
          boxShadow: '0 0 24px color-mix(in srgb, var(--accent) 22%, transparent)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent) 15%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent) 50%, transparent)',
                boxShadow: '0 0 14px color-mix(in srgb, var(--accent) 32%, transparent)',
              }}
            >
              <Sparkles className="w-5 h-5 mix-neon-icon" strokeWidth={2.1} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {es ? 'Crear mix ilimitado' : 'Create unlimited mix'}
              </h3>
              <p className="text-[12px] truncate" style={{ color: 'var(--accent)' }}>
                {matchingTracks.length}{' '}
                {es
                  ? matchingTracks.length === 1
                    ? 'canción lista'
                    : 'canciones listas'
                  : matchingTracks.length === 1
                  ? 'song ready'
                  : 'songs ready'}
                {pickedTracks.length > 0 && (
                  <span className="text-zinc-400">
                    {' '}
                    · {pickedTracks.length} YT
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 h-8 rounded-full text-[11.5px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              {es ? 'Limpiar' : 'Reset'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
              aria-label={es ? 'Cerrar' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Builder Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Mix Name */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
              {es ? 'Nombre del mix (opcional)' : 'Mix name (optional)'}
            </label>
            <input
              type="text"
              value={mixName}
              onChange={(e) => setMixName(e.target.value)}
              placeholder={suggestedName()}
              className="w-full h-11 px-4 rounded-xl bg-white/[0.05] border border-white/10 focus:outline-none text-sm text-white placeholder:text-zinc-500"
            />
          </div>

          {/* YouTube Music Online Search to Add Songs / Artists */}
          <div className="space-y-2 rounded-2xl p-3 bg-white/[0.03] border border-white/[0.09]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-200">
                <YouTubeMusicIcon className="w-4 h-4 shrink-0" />
                <span>{es ? 'Buscador online YouTube Music' : 'YouTube Music online search'}</span>
              </div>
              {onlineResults.length > 0 && (
                <button
                  type="button"
                  onClick={handleAddAllResults}
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/12 hover:bg-white/20 text-white transition-colors"
                >
                  {es ? `Añadir todas (${onlineResults.length})` : `Add all (${onlineResults.length})`}
                </button>
              )}
            </div>

            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void runOnlineSearch();
              }}
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  placeholder={es ? 'Buscar canción, artista o estilo...' : 'Search song, artist or style...'}
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-black/40 border border-white/10 focus:outline-none text-xs text-white placeholder:text-zinc-500"
                />
              </div>
              <button
                type="submit"
                disabled={onlineLoading || onlineQuery.trim().length < 2}
                className="h-9 px-3 rounded-xl text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/15 disabled:opacity-45 shrink-0 flex items-center gap-1.5 transition-colors"
              >
                {onlineLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{es ? 'Buscar' : 'Search'}</span>
              </button>
            </form>

            {onlineError && (
              <p className="text-[11px] text-zinc-400 px-1">{onlineError}</p>
            )}

            {onlineResults.length > 0 && (
              <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                {onlineResults.map((track) => {
                  const added = pickedIdSet.has(track.id);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => handleTogglePickedTrack(track)}
                      className={`w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                        added
                          ? 'bg-white/12 border border-white/20'
                          : 'bg-black/25 hover:bg-white/[0.08] border border-transparent'
                      }`}
                    >
                      {track.cover ? (
                        <img
                          src={track.cover}
                          alt=""
                          className="w-8 h-8 rounded-md object-cover shrink-0 bg-zinc-900"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-md bg-zinc-800 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">{track.title}</p>
                        <p className="text-[10.5px] text-zinc-400 truncate">{track.artist}</p>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          added ? 'text-black' : 'bg-white/10 text-zinc-200'
                        }`}
                        style={added ? { backgroundColor: 'var(--accent)' } : undefined}
                      >
                        {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Selected online / picked tracks summary */}
            {pickedTracks.length > 0 && (
              <div className="pt-1 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    {es
                      ? `${pickedTracks.length} elegidas para este mix`
                      : `${pickedTracks.length} selected for this mix`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSource(source === 'picked_only' ? 'all' : 'picked_only')}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                        source === 'picked_only'
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.06] text-zinc-300 border-white/15'
                      }`}
                    >
                      {es ? 'Solo estas' : 'Only these'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickedTracks([])}
                      className="text-zinc-400 hover:text-rose-400 transition-colors"
                      aria-label={es ? 'Vaciar selección' : 'Clear selection'}
                      title={es ? 'Vaciar selección' : 'Clear selection'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Source */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
              <Heart className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>{es ? 'Origen de canciones' : 'Song source'}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {sourceOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSource(opt.id)}
                  className={`h-9 px-2 rounded-xl text-[11.5px] font-semibold transition-all truncate ${chipClass(source === opt.id)}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subscriptions */}
          {subscriptionNames.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>
                    {es ? 'Suscripciones' : 'Subscriptions'}
                    {selectedSubs.length > 0 && (
                      <span className="ml-1.5" style={{ color: 'var(--accent)' }}>
                        ({selectedSubs.length})
                      </span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={fetchingSubs}
                  onClick={() =>
                    void handleFetchSelectedOnline(
                      selectedSubs.length > 0 ? selectedSubs : subscriptionNames.slice(0, 6)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/[0.08] hover:bg-white/15 text-zinc-200 border border-white/10 disabled:opacity-45 transition-colors"
                >
                  {fetchingSubs ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <YouTubeMusicIcon className="w-3 h-3" />
                  )}
                  <span>{es ? 'Traer canciones YT' : 'Load YT tracks'}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                {subscriptionNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleItem(selectedSubs, name, setSelectedSubs)}
                    className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium transition-all ${chipClass(selectedSubs.includes(name))}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Artists */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
                {es ? 'Por artista' : 'By artist'}
                {selectedArtists.length > 0 && (
                  <span className="ml-1.5" style={{ color: 'var(--accent)' }}>
                    ({selectedArtists.length})
                  </span>
                )}
              </p>
              {onlineTargets.length > 0 && (
                <button
                  type="button"
                  disabled={fetchingSubs}
                  onClick={() => void handleFetchSelectedOnline(onlineTargets)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/[0.08] hover:bg-white/15 text-zinc-200 border border-white/10 disabled:opacity-45 transition-colors"
                >
                  {fetchingSubs ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <YouTubeMusicIcon className="w-3 h-3" />
                  )}
                  <span>{es ? 'Buscar más online' : 'Find more online'}</span>
                </button>
              )}
            </div>
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void runOnlineArtistSearch();
              }}
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={artistQuery}
                  onChange={(e) => setArtistQuery(e.target.value)}
                  placeholder={es ? 'Buscar artista en YouTube Music...' : 'Search artist on YouTube Music...'}
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:outline-none text-xs text-white placeholder:text-zinc-500"
                />
              </div>
              <button
                type="submit"
                disabled={ytArtistLoading || artistQuery.trim().length < 2}
                className="h-9 px-2.5 rounded-xl text-xs font-semibold bg-white/12 hover:bg-white/20 text-white border border-white/15 disabled:opacity-35 shrink-0 flex items-center gap-1 transition-colors"
                title={es ? 'Buscar artista en YouTube Music' : 'Search artist on YouTube Music'}
              >
                {ytArtistLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <YouTubeMusicIcon className="w-3.5 h-3.5" />
                )}
                <span>{es ? 'Buscar' : 'Search'}</span>
              </button>
              <button
                type="button"
                onClick={handleAddManualArtist}
                disabled={!artistQuery.trim()}
                className="h-9 px-2.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/18 text-white border border-white/12 disabled:opacity-35 shrink-0 flex items-center gap-1 transition-colors"
                title={es ? 'Añadir artista' : 'Add artist'}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{es ? 'Añadir' : 'Add'}</span>
              </button>
            </form>
            {ytArtistError && (
              <p className="text-[11px] text-zinc-400 px-1">{ytArtistError}</p>
            )}
            {ytArtistResults.length > 0 && (
              <div className="max-h-44 overflow-y-auto space-y-1 pr-1 rounded-xl bg-black/25 p-1.5 border border-white/[0.07]">
                {ytArtistResults.map((artist) => {
                  const added = selectedArtists.some(
                    (a) => a.toLowerCase() === artist.title.toLowerCase()
                  );
                  return (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() => {
                        setSelectedArtists((prev) =>
                          prev.some((a) => a.toLowerCase() === artist.title.toLowerCase())
                            ? prev.filter((a) => a.toLowerCase() !== artist.title.toLowerCase())
                            : [...prev, artist.title]
                        );
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                        added
                          ? 'bg-white/12 border border-white/20'
                          : 'bg-white/[0.02] hover:bg-white/[0.08] border border-transparent'
                      }`}
                    >
                      {artist.cover ? (
                        <img
                          src={artist.cover}
                          alt=""
                          className="w-8 h-8 rounded-full object-cover shrink-0 bg-zinc-900"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-zinc-800 shrink-0 flex items-center justify-center">
                          <Users className="w-4 h-4 text-zinc-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">{artist.title}</p>
                        <p className="text-[10.5px] text-zinc-400 truncate">
                          {artist.subtitle || 'YouTube Music'}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 shrink-0 ${
                          added ? 'text-black' : 'bg-white/10 text-zinc-100'
                        }`}
                        style={added ? { backgroundColor: 'var(--accent)' } : undefined}
                      >
                        {added ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        <span>{added ? (es ? 'Añadido' : 'Added') : (es ? 'Añadir' : 'Add')}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {selectedArtists.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedArtists.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleItem(selectedArtists, name, setSelectedArtists)}
                    className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 transition-all ${chipClass(true)}`}
                  >
                    <span>{name}</span>
                    <X className="w-3 h-3 opacity-80" />
                  </button>
                ))}
              </div>
            )}
            {artistSuggestions.length > 0 && ytArtistResults.length === 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {artistSuggestions
                  .filter(({ name }) => !selectedArtists.includes(name))
                  .map(({ name }) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        toggleItem(selectedArtists, name, setSelectedArtists);
                        setArtistQuery('');
                      }}
                      className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium transition-all ${chipClass(false)}`}
                    >
                      + {name}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Sort / Smart Mode */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
              <Shuffle className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>{es ? 'Criterio inteligente' : 'Smart criteria'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {sortOptions.map((opt) => {
                const active = sortMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortMode(opt.id)}
                    className={`h-9 px-3 rounded-xl text-[12px] font-medium transition-all flex items-center justify-center gap-1.5 ${chipClass(active)}`}
                  >
                    {active && <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />}
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Genres */}
          {availableGenres.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
                {es ? 'Géneros y estilos' : 'Genres & styles'}
                {selectedGenres.length > 0 && (
                  <span className="ml-1.5" style={{ color: 'var(--accent)' }}>
                    ({selectedGenres.length})
                  </span>
                )}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableGenres.map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleItem(selectedGenres, genre, setSelectedGenres)}
                    className={`h-8 px-3 rounded-xl text-[12px] font-medium transition-all ${chipClass(selectedGenres.includes(genre))}`}
                  >
                    {genre}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Track Count Limit (with Unlimited ∞) */}
          <div className="space-y-2">
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
              {es ? 'Cantidad de canciones' : 'Track count'}
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {TRACK_LIMITS.map((n) => (
                <button
                  key={String(n)}
                  type="button"
                  onClick={() => setLimit(n)}
                  className={`h-9 rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1 transition-all ${chipClass(limit === n)}`}
                >
                  {n === 'unlimited' ? (
                    <>
                      <InfinityIcon className="w-4 h-4" />
                      <span className="sr-only">{es ? 'Ilimitado' : 'Unlimited'}</span>
                    </>
                  ) : (
                    n
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 pt-3 pb-[max(0.875rem,var(--safe-bottom))] border-t border-white/[0.08] bg-black/45 flex items-center gap-2.5 shrink-0">
          {onSavePlaylist && (
            <button
              type="button"
              onClick={handleSave}
              disabled={matchingTracks.length === 0}
              className="flex-1 h-11 rounded-xl mix-neon-chip text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{es ? 'Guardar' : 'Save'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePlay}
            disabled={matchingTracks.length === 0}
            className="flex-[1.6] h-11 rounded-xl text-xs sm:text-sm font-bold text-zinc-950 flex items-center justify-center gap-1.5 disabled:opacity-40 active:scale-[0.98] transition-transform"
            style={{
              background:
                'linear-gradient(135deg, color-mix(in srgb, var(--accent) 55%, #ffffff) 0%, var(--accent) 58%, color-mix(in srgb, var(--accent) 82%, #000000) 100%)',
              boxShadow: '0 0 18px color-mix(in srgb, var(--accent) 42%, transparent)',
            }}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{es ? 'Reproducir mix' : 'Play mix'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
