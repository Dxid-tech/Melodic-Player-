import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Bell, BellRing, BoxSelect, Check, Disc3, ExternalLink, Filter, Loader2, MoreVertical, Play, Plus, Radio, Search, SearchX, Shuffle, Tv, User, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { PlaylistSongAdderModal } from './PlaylistSongAdderModal';
import { formatTime } from '../lib/importers';
import { summarizeCollectionCharacteristics } from '../lib/libraryLabels';
import { parseYouTubeChannelQuery } from '../lib/youtubeChannels';
import { createCalmTapHandler, createTapAndLongPressHandlers } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type { Language, PlatformId, Playlist, RemoteCollection, SearchChip, Track, YouTubeChannelSummary } from '../types';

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
  youtubeChannels?: YouTubeChannelSummary[];
  youtubeChannelsLoading?: boolean;
  youtubeChannelsHasMore?: boolean;
  onLoadMoreYouTubeChannels?: () => void;
  onOpenYouTubeChannel?: (channel: YouTubeChannelSummary | string) => void;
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
  youtubeChannels = [],
  youtubeChannelsLoading = false,
  youtubeChannelsHasMore = false,
  onLoadMoreYouTubeChannels,
  onOpenYouTubeChannel,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [inputQuery, setInputQuery] = useState(query);
  const [isComposing, setIsComposing] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [adderModalOpen, setAdderModalOpen] = useState(false);
  const [adderPlaylistId, setAdderPlaylistId] = useState<string | null>(null);
  const [itemMenu, setItemMenu] = useState<{
    title: string;
    subtitle?: string;
    cover?: string;
    tracks: Track[];
    target: CollectionDetailTarget;
  } | null>(null);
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
      { rootMargin: '320px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeChip, tracks.length]);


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

  const directChannelRef = useMemo(() => parseYouTubeChannelQuery(inputQuery), [inputQuery]);

  const renderChannelList = (items: YouTubeChannelSummary[], compact = false) => {
    if (!items.length) return null;
    const shown = compact ? items.slice(0, 3) : items;
    return (
      <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 inline-flex items-center gap-1.5">
            <Tv className="w-3.5 h-3.5" />
            <span>{es ? 'Canales de YouTube Music' : 'YouTube Music Channels'}</span>
          </p>
          {compact && items.length > 3 && (
            <button
              type="button"
              onClick={() => onChipChange('channels')}
              className="text-[11px] font-semibold text-zinc-200 hover:text-white px-2.5 py-0.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] transition-colors"
            >
              {es ? `Ver todos (${items.length})` : `See all (${items.length})`}
            </button>
          )}
        </div>
        {shown.map((ch) => {
          const isSub = subscribedIds.has(ch.id);
          return (
            <div
              key={`ytch_${ch.id}`}
              {...createCalmTapHandler(() => onOpenYouTubeChannel?.(ch))}
              role="button"
              tabIndex={0}
              className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y"
            >
              <CoverArt
                src={ch.cover}
                alt={ch.title}
                className="w-12 h-12 shrink-0"
                rounded="rounded-full"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <p className="text-sm font-semibold text-white truncate">{ch.title}</p>
                  {ch.verified && <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5 truncate">
                  {ch.subtitle || [ch.handle, ch.subscribers, ch.videoCount].filter(Boolean).join(' · ') || 'Canal de YouTube'}
                </p>
                {ch.description && !compact && (
                  <p className="text-[11px] text-zinc-500 mt-0.5 truncate">{ch.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSubscribe({
                    kind: 'channel',
                    id: ch.id,
                    title: ch.title,
                    subtitle: [ch.handle, ch.subscribers].filter(Boolean).join(' · ') || 'Canal de YouTube',
                    cover: ch.cover,
                  });
                }}
                onTouchEnd={(e) => e.stopPropagation()}
                aria-label={isSub ? 'Unsubscribe' : 'Subscribe'}
                className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 border ${
                  isSub
                    ? 'bg-white/10 border-white/20 text-white'
                    : 'bg-white text-black border-white'
                }`}
              >
                {isSub ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">
                  {isSub
                    ? (es ? 'Suscrito' : 'Subscribed')
                    : (es ? 'Suscribirse' : 'Subscribe')}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  const chips: Array<{ id: SearchChip; label: string }> = [
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'tracks', label: translate(lang, 'tracks') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'playlists', label: translate(lang, 'playlists') },
    { id: 'channels', label: 'YouTube Music' },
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
    <div
      className="space-y-4 pb-8 min-h-[75vh] flex flex-col"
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
        if (dy < -48 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
          setVisibleLimit((c) => c + 60);
        }
      }}
    >
      {/* Clean capsule-only Search Header without frame */}
      <div className="pt-1 pb-1 space-y-2.5">
        {/* Search Input Capsule + Heart & Filter Capsules */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0 flex items-center rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/[0.10] focus-within:bg-white/[0.11] focus-within:border-white/[0.22] transition-colors">
            <Search className="w-4 h-4 text-zinc-400 ml-4 shrink-0 pointer-events-none" />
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
              className="relative z-[1] w-full h-11 pl-2.5 pr-10 rounded-full bg-transparent border-0 focus:outline-none text-[15px] font-medium text-white placeholder:text-zinc-400"
              aria-label={translate(lang, 'search')}
            />
            {inputQuery && (
              <button
                type="button"
                onClick={() => {
                  setInputQuery('');
                  onQueryChange('');
                }}
                className="absolute z-[3] right-1.5 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4 text-zinc-300" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenCollection({ kind: 'favorites' })}
            className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] flex items-center justify-center shrink-0 transition-all active:scale-95"
            aria-label={translate(lang, 'favorites')}
            title={translate(lang, 'favorites')}
          >
            <LikeStarsIcon className="w-[21px] h-[21px] text-zinc-200" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={onOpenPlatformPicker}
            className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] flex items-center justify-center shrink-0 transition-all active:scale-95"
            aria-label={translate(lang, 'platform')}
            title={`${translate(lang, 'platform')}: ${String(platform || 'all').toUpperCase()}`}
          >
            <Filter className="w-[20px] h-[20px] text-zinc-200" strokeWidth={2} />
          </button>
        </div>

        {/* All section headers in clean capsule form */}
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          <button
            type="button"
            onClick={() => onChipChange('all')}
            className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors ${
              activeChip === 'all'
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.07] text-zinc-200 border-white/[0.10] hover:bg-white/[0.13]'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
            <span>{es ? 'Todo' : 'All'}</span>
          </button>

          {[
            { id: 'channels' as SearchChip, label: 'YouTube Music' },
            { id: 'artists' as SearchChip, label: es ? 'Artistas' : translate(lang, 'artists') },
            { id: 'albums' as SearchChip, label: translate(lang, 'albums') },
            { id: 'tracks' as SearchChip, label: es ? 'Pistas' : translate(lang, 'tracks') },
            { id: 'playlists' as SearchChip, label: translate(lang, 'playlists') },
          ].map((c) => {
            const active = activeChip === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onChipChange(activeChip === c.id ? 'all' : c.id)}
                className={`min-h-[34px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors ${
                  active
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.07] text-zinc-200 border-white/[0.10] hover:bg-white/[0.13]'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />}
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Direct YouTube channel URL / @handle / UC... quick open capsule */}
      {directChannelRef && onOpenYouTubeChannel && (
        <button
          type="button"
          onClick={() => onOpenYouTubeChannel(directChannelRef)}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-white/[0.10] flex items-center justify-center shrink-0">
              <Tv className="w-5 h-5" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Abrir canal de YouTube' : 'Open YouTube channel'}
              </p>
              <p className="text-xs text-zinc-400 truncate">{directChannelRef}</p>
            </div>
          </div>
          <span className="h-8 px-3 rounded-full bg-white text-black text-xs font-semibold inline-flex items-center shrink-0">
            {es ? 'Abrir' : 'Open'}
          </span>
        </button>
      )}

      {/* Results Area */}
      {(isSearching || (activeChip === 'channels' && youtubeChannelsLoading && youtubeChannels.length === 0)) && (
        <div className="py-6 text-center text-sm text-zinc-400 inline-flex items-center justify-center gap-2 w-full">
          <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentColor }} />
          <span>{translate(lang, 'searching')}</span>
        </div>
      )}

      {activeChip === 'channels' ? (() => {
        const ytTracks = safeTracks.filter((t) => t.platform === 'youtube');
        const hasAnyYtContent =
          youtubeChannels.length > 0 ||
          ytTracks.length > 0 ||
          remoteCollections.length > 0;
        return (
          <div className="space-y-3">
            {!hasAnyYtContent && !youtubeChannelsLoading && !isSearching ? (
              <div className="flex-1 min-h-[45vh] flex flex-col items-center justify-center gap-3 text-center px-4">
                <div className="w-14 h-14 rounded-full flex items-center justify-center bg-white/[0.08] border border-white/[0.10]">
                  <Tv className="w-6 h-6 text-zinc-300" />
                </div>
                <p className="text-sm font-semibold text-white">
                  {query.trim()
                    ? (es ? 'Sin resultados en YouTube Music' : 'No YouTube Music results')
                    : (es ? 'Explora YouTube Music' : 'Explore YouTube Music')}
                </p>
                <p className="text-xs text-zinc-400 max-w-xs">
                  {es
                    ? 'Busca canciones, artistas, @handles o pega un enlace de canal o playlist para cargarlo dentro de Melodic.'
                    : 'Search songs, artists, @handles, or paste a channel or playlist link to load it inside Melodic.'}
                </p>
              </div>
            ) : (
              <>
                {youtubeChannels.length > 0 && renderChannelList(youtubeChannels, false)}
                {youtubeChannelsHasMore && onLoadMoreYouTubeChannels && (
                  <div className="flex justify-center pt-1 pb-1">
                    <button
                      type="button"
                      disabled={youtubeChannelsLoading}
                      onClick={onLoadMoreYouTubeChannels}
                      className="h-9 px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
                    >
                      {youtubeChannelsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{es ? 'Cargar más canales' : 'Load more channels'}</span>
                    </button>
                  </div>
                )}
                {ytTracks.length > 0 && (
                  <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
                    <p className="px-4 py-2 text-[11px] uppercase tracking-wider text-zinc-500">
                      {es ? 'Canciones en YouTube Music' : 'YouTube Music Songs'}
                    </p>
                    {ytTracks.slice(0, visibleLimit).map((track, idx) => {
                      const active = track.id === currentTrackId;
                      return (
                        <div
                          key={`ytm_ch_${track.id}_${idx}`}
                          {...createTapAndLongPressHandlers(
                            () => onPlayQueue(ytTracks, idx),
                            () => onOpenContext(track)
                          )}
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
                              {track.artist || 'YouTube Music'}
                              {track.album ? ` · ${track.album}` : ''}
                            </p>
                          </div>
                          <span className="text-xs font-mono-tabular text-zinc-500 hidden sm:inline shrink-0">
                            {track.duration > 0 ? formatTime(track.duration) : 'YT MUSIC'}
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
                )}
                {remoteSection('playlist')}
                {remoteSection('artist')}
              </>
            )}
          </div>
        );
      })() : activeChip === 'playlists' ? (
        <div className="space-y-3">
          {onAddTrackToPlaylist && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setAdderPlaylistId(null);
                  setAdderModalOpen(true);
                }}
                className="min-h-[36px] px-4 rounded-full text-xs font-semibold text-black inline-flex items-center gap-1.5 shrink-0 bg-white hover:bg-zinc-100 transition-colors"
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
                    {...createTapAndLongPressHandlers(
                      () => onOpenCollection({ kind: 'playlist', playlistId: pl.id }),
                      () =>
                        setItemMenu({
                          title: pl.name,
                          subtitle: `${pl.tracks.length} ${translate(lang, 'tracks')}`,
                          cover: pl.tracks[0]?.cover,
                          tracks: pl.tracks,
                          target: { kind: 'playlist', playlistId: pl.id },
                        })
                    )}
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
                  {...createTapAndLongPressHandlers(
                    () =>
                      onOpenCollection({
                        kind: 'artist',
                        title: art.name,
                        cover: art.tracks[0]?.cover,
                        tracks: art.tracks,
                      }),
                    () =>
                      setItemMenu({
                        title: art.name,
                        subtitle: `${art.tracks.length} ${translate(lang, 'tracks')}`,
                        cover: art.tracks[0]?.cover,
                        tracks: art.tracks,
                        target: {
                          kind: 'artist',
                          title: art.name,
                          cover: art.tracks[0]?.cover,
                          tracks: art.tracks,
                        },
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
              <div ref={loadSentinelRef} className="h-8 flex items-center justify-center touch-pan-y" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
              </div>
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
                  {...createTapAndLongPressHandlers(
                    () =>
                      onOpenCollection({
                        kind: 'album',
                        title: alb.name,
                        artist: alb.artist,
                        cover: alb.tracks[0]?.cover,
                        tracks: alb.tracks,
                      }),
                    () =>
                      setItemMenu({
                        title: alb.name,
                        subtitle: `${alb.artist || ''} · ${alb.tracks.length} ${translate(lang, 'tracks')}`,
                        cover: alb.tracks[0]?.cover,
                        tracks: alb.tracks,
                        target: {
                          kind: 'album',
                          title: alb.name,
                          artist: alb.artist,
                          cover: alb.tracks[0]?.cover,
                          tracks: alb.tracks,
                        },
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
              <div ref={loadSentinelRef} className="h-8 flex items-center justify-center touch-pan-y" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
              </div>
            )}
          </div>
        )
      ) : tracks.length === 0 && youtubeChannels.length === 0 && !isSearching ? (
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
        <div className="space-y-3">
          {activeChip === 'all' && youtubeChannels.length > 0 && renderChannelList(youtubeChannels, true)}
          {tracks.length > 0 && (
          <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
            {safeTracks.slice(0, visibleLimit).map((track, idx) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={`${track.id}_${idx}`}
                  {...createTapAndLongPressHandlers(
                    () => onPlayQueue(safeTracks, idx),
                    () => onOpenContext(track)
                  )}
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
          )}

          {safeTracks.length > visibleLimit && (
            <div ref={loadSentinelRef} className="h-8 flex items-center justify-center touch-pan-y" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
            </div>
          )}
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

      {itemMenu && (() => {
        const chars = summarizeCollectionCharacteristics(itemMenu.tracks, es);
        return (
          <div
            className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
            onClick={() => setItemMenu(null)}
          >
            <div
              className="w-full max-w-md rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3 pb-2.5 border-b border-white/10">
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                  <CoverArt
                    track={itemMenu.tracks[0]}
                    src={itemMenu.cover}
                    alt={itemMenu.title}
                    className="w-full h-full"
                    rounded="rounded-2xl"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white truncate">{itemMenu.title}</p>
                  {itemMenu.subtitle && (
                    <p className="text-xs text-zinc-400 truncate mt-0.5">{itemMenu.subtitle}</p>
                  )}
                  {chars.trackCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1 mt-2">
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                        {chars.trackCount} {es ? 'pistas' : 'tracks'}
                      </span>
                      {chars.totalDurationLabel && (
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                          {chars.totalDurationLabel}
                        </span>
                      )}
                      {chars.codecSummary.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-0.5 rounded-md bg-sky-500/15 text-[10px] font-bold text-sky-300 font-mono-tabular"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setItemMenu(null)}
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                  aria-label={es ? 'Cerrar' : 'Close'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const t = itemMenu.target;
                  setItemMenu(null);
                  onOpenCollection(t);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
              >
                <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
              </button>
              {itemMenu.tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const list = itemMenu.tracks;
                      setItemMenu(null);
                      onPlayQueue(list, 0);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <Play className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'playAll')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const list = [...itemMenu.tracks].sort(() => Math.random() - 0.5);
                      setItemMenu(null);
                      onPlayQueue(list, 0);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{es ? 'Reproducir en aleatorio' : 'Shuffle play'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
