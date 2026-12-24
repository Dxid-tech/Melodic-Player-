import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Bell, BellRing, BoxSelect, Check, Disc3, Filter, Heart, MoreVertical, Plus, Radio, Search, SearchX, User, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { PlaylistSongAdderModal } from './PlaylistSongAdderModal';
import { formatTime } from '../lib/importers';
import { createCalmTapHandler } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type { Language, PlatformId, Playlist, RemoteCollection, SearchChip, Track } from '../types';

interface SearchViewProps {
  lang: Language;
  query: string;
  platform: PlatformId;
  activeChip: SearchChip;
  isSearching: boolean;
  tracks: Track[];
  playlists: Playlist[];
  remoteCollections: RemoteCollection[];
  onOpenRemoteCollection: (item: RemoteCollection) => void;
  subscribedIds: Set<string>;
  onToggleSubscribe: (item: RemoteCollection) => void;
  currentTrackId?: string;
  showPlatformTag: boolean;
  accentColor: string;
  onQueryChange: (q: string) => void;
  onChipChange: (chip: SearchChip) => void;
  onOpenPlatformPicker: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onStartRadio: (track: Track) => void;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onOpenContext: (track: Track) => void;
  allTracks?: Track[];
  onAddTrackToPlaylist?: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onCreatePlaylist?: (name: string) => Playlist | void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  lang,
  query,
  platform,
  activeChip,
  isSearching,
  tracks,
  playlists,
  remoteCollections,
  onOpenRemoteCollection,
  subscribedIds,
  onToggleSubscribe,
  currentTrackId,
  showPlatformTag,
  accentColor,
  onQueryChange,
  onChipChange,
  onOpenPlatformPicker,
  onPlayQueue,
  onStartRadio,
  onOpenCollection,
  onOpenContext,
  allTracks,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onCreatePlaylist,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [inputQuery, setInputQuery] = useState(query);
  const [isComposing, setIsComposing] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [adderModalOpen, setAdderModalOpen] = useState(false);
  const [adderPlaylistId, setAdderPlaylistId] = useState<string | null>(null);
  const loadSentinelRef = useRef<HTMLDivElement | null>(null);
  const swipeUpStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useEffect(() => {
    setInputQuery(query);
  }, [query]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [query, activeChip]);

  useEffect(() => {
    if (isComposing || inputQuery === query) return;
    const timer = window.setTimeout(() => onQueryChange(inputQuery), 150);
    return () => window.clearTimeout(timer);
  }, [inputQuery, isComposing, onQueryChange, query]);

  useEffect(() => {
    const el = loadSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((c) => c + 60);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeChip]);


  const remoteSection = (kind: 'playlist' | 'artist') => {
    const items = (remoteCollections || []).filter((c) => c.kind === kind);
    if (!items.length) return null;
    return (
      <div className="mt-4 divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
        <p className="px-4 py-2 text-[11px] uppercase tracking-wider text-zinc-500">YouTube Music</p>
        {items.map((item) => (
          <div
            key={`${item.kind}_${item.id}`}
            {...createCalmTapHandler(() => onOpenRemoteCollection(item))}
            role="button"
            tabIndex={0}
            className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y"
          >
            <CoverArt
              src={item.cover}
              alt={item.title}
              className="w-12 h-12"
              rounded={kind === 'artist' ? 'rounded-full' : 'rounded-lg'}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">{item.title}</p>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">{item.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleSubscribe(item); }}
              onTouchEnd={(e) => e.stopPropagation()}
              aria-label={subscribedIds.has(item.id) ? 'Unsubscribe' : 'Subscribe'}
              className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 border ${
                subscribedIds.has(item.id)
                  ? 'bg-white/10 border-white/20 text-white'
                  : 'bg-white text-black border-white'
              }`}
            >
              {subscribedIds.has(item.id) ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              {subscribedIds.has(item.id)
                ? (lang === 'es' ? 'Suscrito' : 'Subscribed')
                : (lang === 'es' ? 'Suscribirse' : 'Subscribe')}
            </button>
          </div>
        ))}
      </div>
    );
  };

  const chips: Array<{ id: SearchChip; label: string }> = [
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'tracks', label: translate(lang, 'tracks') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'playlists', label: translate(lang, 'playlists') },
    { id: 'all', label: translate(lang, 'all') },
  ];

  const qLower = String(query || '').trim().toLowerCase();
  const safeTracks = Array.isArray(tracks) ? tracks : [];
  const safePlaylists = Array.isArray(playlists) ? playlists : [];
  const matchedPlaylists = safePlaylists.filter(
    (p) => !qLower || String(p?.name || '').toLowerCase().includes(qLower)
  );

  const groupedArtists = useMemo(() => {
    const map = new Map<string, { name: string; tracks: Track[] }>();
    for (const t of safeTracks) {
      if (!t) continue;
      const name = String(t.artist || 'Unknown').trim() || 'Unknown';
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, tracks: [] });
      map.get(key)!.tracks.push(t);
    }
    return Array.from(map.values());
  }, [safeTracks]);

  const groupedAlbums = useMemo(() => {
    const map = new Map<string, { name: string; artist: string; tracks: Track[] }>();
    for (const t of safeTracks) {
      if (!t) continue;
      const alb = String(t.album || t.platform || 'Singles').trim() || 'Singles';
      const key = alb.toLowerCase();
      if (!map.has(key)) map.set(key, { name: alb, artist: String(t.artist || ''), tracks: [] });
      map.get(key)!.tracks.push(t);
    }
    return Array.from(map.values());
  }, [safeTracks]);

  return (
    <div className="space-y-4 pb-8 min-h-[75vh] flex flex-col">
      {/* Semi-transparent glass Top Search Band matching theme neon aesthetic */}
      <div className="-mx-4 px-4 sm:mx-0 sm:px-0 pt-1 pb-3 bg-[#0c0d0e]/55 backdrop-blur-xl border-b border-white/[0.06] space-y-3 sm:rounded-2xl sm:p-3">
        {/* Search Input Pill + Heart & Filter */}
        <div className="flex items-center gap-2">
          <div
            className="mix-neon-card relative flex-1 min-w-0 flex items-center !rounded-full"
            style={{ ['--mix-delay' as string]: '0s' }}
          >
            <span className="mix-neon-border-layer" aria-hidden="true">
              <span className="mix-neon-ring" />
            </span>
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onQueryChange(e.currentTarget.value);
                }
              }}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setInputQuery(e.currentTarget.value);
                setIsComposing(false);
              }}
              placeholder={es ? 'Buscar algo' : translate(lang, 'searchPlaceholder')}
              className="relative z-[1] w-full h-11 px-5 pr-10 rounded-full bg-transparent border-0 focus:outline-none text-[15px] font-medium text-white placeholder:text-zinc-300/75"
              aria-label={translate(lang, 'search')}
            />
            {inputQuery && (
              <button
                type="button"
                onClick={() => {
                  setInputQuery('');
                  onQueryChange('');
                }}
                className="absolute z-[3] right-2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4 mix-neon-icon" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenCollection({ kind: 'favorites' })}
            className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-all active:scale-95"
            aria-label={translate(lang, 'favorites')}
            title={translate(lang, 'favorites')}
          >
            <Heart className="w-[22px] h-[22px] mix-neon-icon" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={onOpenPlatformPicker}
            className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-all active:scale-95"
            aria-label={translate(lang, 'platform')}
            title={`${translate(lang, 'platform')}: ${String(platform || 'all').toUpperCase()}`}
          >
            <Filter className="w-[22px] h-[22px] mix-neon-icon" strokeWidth={2} />
          </button>
        </div>

        {/* Ninguno + Filter Chips row with semi-transparent neon borders */}
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          <button
            type="button"
            onClick={() => onChipChange('all')}
            className="mix-neon-chip min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <BoxSelect className="w-4 h-4 shrink-0 mix-neon-icon" strokeWidth={2.1} />
            <span>{es ? 'Ninguno' : 'None'}</span>
          </button>

          {[
            { id: 'artists' as SearchChip, label: es ? 'Artistas del álbum' : translate(lang, 'artists') },
            { id: 'albums' as SearchChip, label: translate(lang, 'albums') },
            { id: 'tracks' as SearchChip, label: es ? 'Pistas' : translate(lang, 'tracks') },
            { id: 'playlists' as SearchChip, label: translate(lang, 'playlists') },
          ].map((c) => {
            const active = activeChip === 'all' || activeChip === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onChipChange(activeChip === c.id ? 'all' : c.id)}
                className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active
                    ? 'mix-neon-chip mix-neon-chip-active'
                    : 'mix-neon-chip opacity-75'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0 mix-neon-icon" strokeWidth={2.6} />}
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Area */}
      {isSearching && (
        <div className="py-6 text-center text-sm text-zinc-400">{translate(lang, 'searching')}</div>
      )}

      {activeChip === 'playlists' ? (
        <div className="space-y-3">
          {onAddTrackToPlaylist && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#121215] border border-white/[0.08]">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {es
                    ? 'Buscar playlist y elegir canciones para añadir'
                    : 'Find a playlist & search songs to add'}
                </p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {es
                    ? 'Busca cualquier playlist y añade canciones al instante'
                    : 'Search any playlist and add songs right away'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdderPlaylistId(null);
                  setAdderModalOpen(true);
                }}
                className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold text-black inline-flex items-center gap-1.5 shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{es ? 'Añadir a playlist' : 'Add to playlist'}</span>
              </button>
            </div>
          )}

          {matchedPlaylists.length === 0 ? (
            remoteCollections.some((c) => c.kind === 'playlist') ? (
              remoteSection('playlist')
            ) : (
              <div className="py-12 text-center text-sm text-zinc-500">{translate(lang, 'noResults')}</div>
            )
          ) : (
            <>
              <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
                {matchedPlaylists.map((pl) => (
                  <div
                    key={pl.id}
                    {...createCalmTapHandler(() => onOpenCollection({ kind: 'playlist', playlistId: pl.id }))}
                    role="button"
                    tabIndex={0}
                    className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y"
                  >
                    <CoverArt track={pl.tracks[0]} alt={pl.name} className="w-12 h-12" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {pl.tracks.length} {translate(lang, 'tracks')}
                      </p>
                    </div>
                    {onAddTrackToPlaylist && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAdderPlaylistId(pl.id);
                          setAdderModalOpen(true);
                        }}
                        className="min-h-[34px] px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" style={{ color: accentColor }} />
                        <span>{es ? 'Añadir' : 'Add'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {remoteSection('playlist')}
            </>
          )}
        </div>
      ) : activeChip === 'artists' ? (
        groupedArtists.length === 0 && !isSearching && !remoteCollections.some((c) => c.kind === 'artist') ? (
          <div className="py-16 text-center flex flex-col items-center gap-3 text-zinc-500">
            <User className="w-10 h-10 text-zinc-600" />
            <p className="text-sm">{translate(lang, 'noResults')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {groupedArtists.slice(0, visibleLimit).map((art) => (
                <div
                  key={`sr_art_${art.name}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() =>
                    onOpenCollection({
                      kind: 'artist',
                      title: art.name,
                      cover: art.tracks[0]?.cover,
                      tracks: art.tracks,
                    })
                  )}
                  className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                >
                  <CoverArt track={art.tracks[0]} alt={art.name} className="w-full h-full" rounded="rounded-none" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                  {art.tracks[0] && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenContext(art.tracks[0]);
                      }}
                      className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                      aria-label={`Opciones · ${art.name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                    <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                      {art.name}
                    </p>
                    <p className="text-[11px] text-zinc-300 mt-0.5 font-mono-tabular truncate">
                      {art.tracks.length} {translate(lang, 'tracks')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            {groupedArtists.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((c) => c + 60)}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
              >
                <ArrowUp className="w-3.5 h-3.5" style={{ color: accentColor }} />
                <span>
                  {es
                    ? `Cargar más artistas (${groupedArtists.length - visibleLimit} restantes)`
                    : `Load more artists (${groupedArtists.length - visibleLimit} remaining)`}
                </span>
              </button>
            )}
            {remoteSection('artist')}
          </div>
        )
      ) : activeChip === 'albums' ? (
        groupedAlbums.length === 0 && !isSearching ? (
          <div className="py-16 text-center flex flex-col items-center gap-3 text-zinc-500">
            <Disc3 className="w-10 h-10 text-zinc-600" />
            <p className="text-sm">{translate(lang, 'noResults')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {groupedAlbums.slice(0, visibleLimit).map((alb) => (
                <div
                  key={`sr_alb_${alb.name}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() =>
                    onOpenCollection({
                      kind: 'album',
                      title: alb.name,
                      artist: alb.artist,
                      cover: alb.tracks[0]?.cover,
                      tracks: alb.tracks,
                    })
                  )}
                  className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                >
                  <CoverArt track={alb.tracks[0]} alt={alb.name} className="w-full h-full" rounded="rounded-none" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                  {alb.tracks[0] && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenContext(alb.tracks[0]);
                      }}
                      className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                      aria-label={`Opciones · ${alb.name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                    <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                      {alb.name}
                    </p>
                    <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                      {alb.artist || `${alb.tracks.length} ${translate(lang, 'tracks')}`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            {groupedAlbums.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((c) => c + 60)}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
              >
                <ArrowUp className="w-3.5 h-3.5" style={{ color: accentColor }} />
                <span>
                  {es
                    ? `Cargar más álbumes (${groupedAlbums.length - visibleLimit} restantes)`
                    : `Load more albums (${groupedAlbums.length - visibleLimit} remaining)`}
                </span>
              </button>
            )}
          </div>
        )
      ) : tracks.length === 0 && !isSearching ? (
        <div className="flex-1 min-h-[52vh] flex flex-col items-center justify-center gap-3 text-center">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center shadow-lg"
            style={{ backgroundColor: accentColor }}
          >
            <SearchX className="w-7 h-7 text-[#070708]" strokeWidth={2.2} />
          </div>
          <p className="text-base font-semibold text-white">
            {es ? 'Nada que mostrar' : 'Nothing to show'}
          </p>
          <p className="text-xs text-zinc-400">{es ? 'Sin resultados' : translate(lang, 'noResults')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
            {safeTracks.slice(0, visibleLimit).map((track, idx) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={`${track.id}_${idx}`}
                  {...createCalmTapHandler(() => onPlayQueue(safeTracks, idx))}
                  role="button"
                  tabIndex={0}
                  className={`flex items-center gap-3.5 px-4 py-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y ${
                    active ? 'bg-white/[0.06]' : ''
                  }`}
                >
                  <CoverArt track={track} alt={track.title} className="w-12 h-12" rounded="rounded-lg" zoom />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate" style={active ? { color: accentColor } : undefined}>
                      {track.title}
                    </p>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {track.artist || 'Unknown'}
                      {showPlatformTag ? ` · ${(track.platform === 'youtube' ? 'YT MUSIC' : String(track.platform || 'youtube').toUpperCase())}` : ''}
                      {track.album ? ` · ${track.album}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono-tabular text-zinc-500 hidden sm:inline shrink-0">
                    {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartRadio(track);
                    }}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                    aria-label={`${translate(lang, 'startRadio')} · ${track.title}`}
                    title={translate(lang, 'startRadio')}
                  >
                    <Radio className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContext(track);
                    }}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                    aria-label="Track options"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div
            ref={loadSentinelRef}
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              swipeUpStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
                time: Date.now(),
              };
            }}
            onTouchEnd={(e) => {
              const st = swipeUpStartRef.current;
              swipeUpStartRef.current = null;
              if (!st || e.changedTouches.length !== 1) return;
              const t = e.changedTouches[0];
              const dy = t.clientY - st.y;
              const dx = t.clientX - st.x;
              if (dy < -36 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
                setVisibleLimit((c) => c + 60);
              }
            }}
            className="touch-pan-y"
          >
            {safeTracks.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((c) => c + 60)}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
              >
                <ArrowUp className="w-3.5 h-3.5" style={{ color: accentColor }} />
                <span>
                  {resolveLanguage(lang) === 'es'
                    ? `Desliza arriba o pulsa para cargar más (${safeTracks.length - visibleLimit} restantes)`
                    : `Swipe up or tap to load more (${safeTracks.length - visibleLimit} remaining)`}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
      {onAddTrackToPlaylist && (
        <PlaylistSongAdderModal
          isOpen={adderModalOpen}
          lang={lang}
          accentColor={accentColor}
          playlists={safePlaylists}
          allTracks={allTracks && allTracks.length ? allTracks : safeTracks}
          initialPlaylistId={adderPlaylistId}
          onClose={() => setAdderModalOpen(false)}
          onAddTrackToPlaylist={onAddTrackToPlaylist}
          onRemoveTrackFromPlaylist={onRemoveTrackFromPlaylist}
          onCreatePlaylist={onCreatePlaylist}
        />
      )}
    </div>
  );
};
