import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Info,
  ListMusic,
  Loader2,
  MoreVertical,
  Play,
  Plus,
  Radio,
  Search,
  Share2,
  Shuffle,
  Square,
  Tv,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { formatTime } from '../lib/importers';
import { safeApiFetchJson } from '../lib/directResolver';
import { buildYouTubeChannelUrl } from '../lib/youtubeChannels';
import { createTapAndLongPressHandlers } from '../lib/touchGuard';
import { resolveLanguage } from '../i18n';
import type {
  Language,
  RemoteCollection,
  Track,
  YouTubeChannelContentResponse,
  YouTubeChannelPlaylist,
  YouTubeChannelSummary,
  YouTubeChannelTabId,
} from '../types';

type ChannelTrack = Track & {
  subtitle?: string;
  isShort?: boolean;
  isLive?: boolean;
  publishedText?: string;
  viewsText?: string;
};

type SortOrder = 'default' | 'az' | 'longest' | 'shortest';

interface YouTubeChannelModalProps {
  channel: YouTubeChannelSummary | null;
  lang: Language;
  accentColor: string;
  currentTrackId?: string;
  subscribedIds: Set<string>;
  onToggleSubscribe: (item: RemoteCollection) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onOpenContext: (track: Track) => void;
  onStartRadio: (track: Track) => void;
  onSaveAsPlaylist: (name: string, desc: string, tracks: Track[]) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

const MAX_AUTO_PAGES = 50;

export const YouTubeChannelModal: React.FC<YouTubeChannelModalProps> = ({
  channel: initialChannel,
  lang,
  accentColor,
  currentTrackId,
  subscribedIds,
  onToggleSubscribe,
  onPlayQueue,
  onOpenContext,
  onStartRadio,
  onSaveAsPlaylist,
  onToast,
  onClose,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [channelInfo, setChannelInfo] = useState<YouTubeChannelSummary | null>(initialChannel);
  const [activeTab, setActiveTab] = useState<YouTubeChannelTabId>('videos');
  const [availableTabs, setAvailableTabs] = useState<YouTubeChannelTabId[]>(['videos', 'playlists', 'about']);

  // Per-tab cache so switching tabs keeps already-loaded content
  const [tabItems, setTabItems] = useState<Record<string, ChannelTrack[]>>({});
  const [tabPlaylists, setTabPlaylists] = useState<YouTubeChannelPlaylist[]>([]);
  const [tabCont, setTabCont] = useState<Record<string, string | null>>({});
  const [tabHasMore, setTabHasMore] = useState<Record<string, boolean>>({});
  const [loadingTab, setLoadingTab] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [loadingAll, setLoadingAll] = useState<boolean>(false);
  const [loadedPagesCount, setLoadedPagesCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filter / sort within loaded items
  const [filterText, setFilterText] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('default');
  const [copiedId, setCopiedId] = useState(false);

  // Nested playlist detail when clicking a channel playlist
  const [openPlaylist, setOpenPlaylist] = useState<{
    playlist: YouTubeChannelPlaylist;
    tracks: Track[];
    loading: boolean;
  } | null>(null);

  const stopLoadAllRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Reset when channel changes
  useEffect(() => {
    stopLoadAllRef.current = true;
    setChannelInfo(initialChannel);
    setActiveTab('videos');
    setAvailableTabs(['videos', 'playlists', 'about']);
    setTabItems({});
    setTabPlaylists([]);
    setTabCont({});
    setTabHasMore({});
    setLoadingTab(false);
    setLoadingMore(false);
    setLoadingAll(false);
    setLoadedPagesCount(0);
    setErrorMsg(null);
    setFilterText('');
    setSortOrder('default');
    setOpenPlaylist(null);
  }, [initialChannel?.id]);

  // Cancel auto-loading on unmount
  useEffect(() => {
    return () => {
      stopLoadAllRef.current = true;
    };
  }, []);

  const mergeUniqueTracks = (prev: ChannelTrack[], incoming: ChannelTrack[]): ChannelTrack[] => {
    const seen = new Set(prev.map((t) => t.youtubeId || t.id));
    const next = [...prev];
    for (const item of incoming) {
      const k = item.youtubeId || item.id;
      if (!k || seen.has(k)) continue;
      seen.add(k);
      next.push(item);
    }
    return next;
  };

  const mergeUniquePlaylists = (
    prev: YouTubeChannelPlaylist[],
    incoming: YouTubeChannelPlaylist[]
  ): YouTubeChannelPlaylist[] => {
    const seen = new Set(prev.map((p) => p.id));
    const next = [...prev];
    for (const item of incoming) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      next.push(item);
    }
    return next;
  };

  const fetchTabInitial = useCallback(
    async (chId: string, tab: YouTubeChannelTabId, seedName?: string, seedCover?: string) => {
      setLoadingTab(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({ id: chId, tab });
        if (seedName) params.set('name', seedName);
        if (seedCover) params.set('cover', seedCover);
        const data = await safeApiFetchJson<YouTubeChannelContentResponse>(
          `/api/yt-channel?${params.toString()}`,
          { timeoutMs: 12000 }
        );
        if (!data) {
          setErrorMsg(es ? 'No se pudo conectar con YouTube' : 'Could not reach YouTube');
          return;
        }
        if (data.channel) {
          setChannelInfo((prev) => ({
            ...(prev || data.channel!),
            ...data.channel!,
            cover: data.channel!.cover || prev?.cover || '',
            banner: data.channel!.banner || prev?.banner,
            description: data.channel!.description || prev?.description,
            subscribers: data.channel!.subscribers || prev?.subscribers,
            videoCount: data.channel!.videoCount || prev?.videoCount,
            handle: data.channel!.handle || prev?.handle,
          }));
        }
        if (Array.isArray(data.availableTabs) && data.availableTabs.length > 0) {
          setAvailableTabs(data.availableTabs);
        }
        if (tab === 'playlists') {
          setTabPlaylists(Array.isArray(data.playlists) ? data.playlists : []);
        } else if (tab !== 'about') {
          const items = Array.isArray(data.items) ? (data.items as ChannelTrack[]) : [];
          setTabItems((prev) => ({ ...prev, [tab]: items }));
        }
        setTabCont((prev) => ({ ...prev, [tab]: data.continuation || null }));
        setTabHasMore((prev) => ({ ...prev, [tab]: Boolean(data.hasMore && data.continuation) }));
      } catch {
        setErrorMsg(es ? 'Error cargando contenido del canal' : 'Failed to load channel content');
      } finally {
        setLoadingTab(false);
      }
    },
    [es]
  );

  // Trigger initial load for activeTab if not yet loaded
  useEffect(() => {
    if (!initialChannel?.id) return;
    const alreadyLoaded =
      activeTab === 'playlists'
        ? tabPlaylists.length > 0 || tabCont.playlists !== undefined
        : activeTab === 'about'
        ? Boolean(channelInfo?.description && channelInfo?.joinedText)
        : tabItems[activeTab] !== undefined;
    if (alreadyLoaded) return;
    void fetchTabInitial(initialChannel.id, activeTab, initialChannel.title, initialChannel.cover);
  }, [initialChannel?.id, activeTab]);

  const loadNextPage = useCallback(
    async (tab: YouTubeChannelTabId, overrideToken?: string | null): Promise<{ nextToken: string | null; added: number }> => {
      const ch = channelInfo || initialChannel;
      const token = overrideToken !== undefined ? overrideToken : tabCont[tab];
      if (!ch || !token || tab === 'about') return { nextToken: null, added: 0 };

      setLoadingMore(true);
      try {
        const data = await safeApiFetchJson<YouTubeChannelContentResponse>(
          '/api/yt-channel/page',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: ch.id,
              tab,
              continuation: token,
              name: ch.title,
              cover: ch.cover || '',
            }),
            timeoutMs: 14000,
          }
        );
        if (!data) {
          setTabHasMore((prev) => ({ ...prev, [tab]: false }));
          return { nextToken: null, added: 0 };
        }
        let added = 0;
        if (tab === 'playlists') {
          const incoming = Array.isArray(data.playlists) ? data.playlists : [];
          added = incoming.length;
          setTabPlaylists((prev) => mergeUniquePlaylists(prev, incoming));
        } else {
          const incoming = Array.isArray(data.items) ? (data.items as ChannelTrack[]) : [];
          added = incoming.length;
          setTabItems((prev) => ({
            ...prev,
            [tab]: mergeUniqueTracks(prev[tab] || [], incoming),
          }));
        }
        const nextTok = data.hasMore && data.continuation && added > 0 ? data.continuation : null;
        setTabCont((prev) => ({ ...prev, [tab]: nextTok }));
        setTabHasMore((prev) => ({ ...prev, [tab]: Boolean(nextTok) }));
        return { nextToken: nextTok, added };
      } catch {
        setTabHasMore((prev) => ({ ...prev, [tab]: false }));
        return { nextToken: null, added: 0 };
      } finally {
        setLoadingMore(false);
      }
    },
    [channelInfo, initialChannel, tabCont]
  );

  // Namida-style "Cargar todo": continuously fetches all continuation pages until finished or stopped
  const handleLoadAll = useCallback(async () => {
    if (loadingAll) {
      stopLoadAllRef.current = true;
      setLoadingAll(false);
      return;
    }
    if (activeTab === 'about') return;
    let token = tabCont[activeTab] || null;
    if (!token) {
      onToast(es ? 'Ya está todo el contenido cargado' : 'All content is already loaded');
      return;
    }
    stopLoadAllRef.current = false;
    setLoadingAll(true);
    setLoadedPagesCount(1);
    let pages = 0;
    let totalAdded = 0;
    while (token && !stopLoadAllRef.current && pages < MAX_AUTO_PAGES) {
      pages += 1;
      setLoadedPagesCount(pages + 1);
      const result = await loadNextPage(activeTab, token);
      totalAdded += result.added;
      token = result.nextToken;
      if (result.added === 0) break;
    }
    const stoppedManually = stopLoadAllRef.current;
    stopLoadAllRef.current = false;
    setLoadingAll(false);
    setLoadedPagesCount(0);
    if (!stoppedManually) {
      onToast(
        es
          ? `Carga completada (+${totalAdded} elementos)`
          : `Finished loading (+${totalAdded} items)`
      );
    } else {
      onToast(es ? 'Carga detenida' : 'Loading paused');
    }
  }, [activeTab, es, loadNextPage, loadingAll, onToast, tabCont]);

  // Infinite scroll sentinel
  useEffect(() => {
    const el = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!el || !root || activeTab === 'about' || openPlaylist || typeof IntersectionObserver === 'undefined') return;
    if (!tabHasMore[activeTab] || loadingMore || loadingTab || loadingAll) return;

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void loadNextPage(activeTab);
        }
      },
      { root, rootMargin: '280px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [activeTab, loadNextPage, loadingAll, loadingMore, loadingTab, openPlaylist, tabHasMore]);

  const handleOpenPlaylist = useCallback(
    async (playlist: YouTubeChannelPlaylist) => {
      setOpenPlaylist({ playlist, tracks: [], loading: true });
      try {
        const data = await safeApiFetchJson<{ title?: string; tracks?: Track[] }>(
          `/api/playlist?listId=${encodeURIComponent(playlist.id)}`,
          { timeoutMs: 18000 }
        );
        const tracks = Array.isArray(data?.tracks) ? data!.tracks! : [];
        setOpenPlaylist({
          playlist: { ...playlist, title: data?.title || playlist.title },
          tracks,
          loading: false,
        });
        if (!tracks.length) {
          onToast(es ? 'Esta playlist no devolvió pistas disponibles' : 'This playlist returned no playable tracks');
        }
      } catch {
        setOpenPlaylist({ playlist, tracks: [], loading: false });
        onToast(es ? 'No se pudo cargar la playlist' : 'Could not load playlist');
      }
    },
    [es, onToast]
  );

  const handleShareChannel = useCallback(async () => {
    const ch = channelInfo || initialChannel;
    if (!ch) return;
    const url = buildYouTubeChannelUrl(ch);
    const text = `${ch.title}${ch.handle ? ` (${ch.handle})` : ''} — ${ch.subscribers || 'YouTube'}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: ch.title, text, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard?.writeText(`${text}\n${url}`);
      onToast(es ? 'Enlace del canal copiado' : 'Channel link copied');
    } catch {
      onToast(es ? 'No se pudo copiar el enlace' : 'Could not copy link');
    }
  }, [channelInfo, es, initialChannel, onToast]);

  const currentTracks = useMemo(() => {
    const raw = (tabItems[activeTab] || []) as ChannelTrack[];
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? raw.filter((t) => String(t.title || '').toLowerCase().includes(q))
      : raw;
    if (sortOrder === 'az') {
      return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortOrder === 'longest') {
      return [...filtered].sort((a, b) => (b.duration || 0) - (a.duration || 0));
    }
    if (sortOrder === 'shortest') {
      return [...filtered].sort((a, b) => (a.duration || 0) - (b.duration || 0));
    }
    return filtered;
  }, [activeTab, filterText, sortOrder, tabItems]);

  const filteredPlaylists = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tabPlaylists;
    return tabPlaylists.filter((p) => String(p.title || '').toLowerCase().includes(q));
  }, [filterText, tabPlaylists]);

  if (!initialChannel) return null;
  const ch = channelInfo || initialChannel;
  const isSub = subscribedIds.has(ch.id);
  const channelUrl = buildYouTubeChannelUrl(ch);
  const hasMoreCurrent = Boolean(tabHasMore[activeTab] && tabCont[activeTab]);
  const loadedCountForActive =
    activeTab === 'playlists' ? tabPlaylists.length : (tabItems[activeTab] || []).length;

  const tabMeta: Record<YouTubeChannelTabId, { label: string; icon: React.ReactNode }> = {
    videos: { label: es ? 'Vídeos' : 'Videos', icon: <Tv className="w-3.5 h-3.5" /> },
    shorts: { label: 'Shorts', icon: <Film className="w-3.5 h-3.5" /> },
    streams: { label: es ? 'Directos' : 'Live', icon: <Radio className="w-3.5 h-3.5" /> },
    playlists: { label: 'Playlists', icon: <ListMusic className="w-3.5 h-3.5" /> },
    about: { label: es ? 'Info' : 'About', icon: <Info className="w-3.5 h-3.5" /> },
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#070708] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={ch.title}
    >
      {/* Top sticky navigation bar */}
      <div className="sticky top-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-4 h-14 bg-[#070708]/85 backdrop-blur-xl border-b border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => {
            if (openPlaylist) {
              setOpenPlaylist(null);
            } else {
              stopLoadAllRef.current = true;
              onClose();
            }
          }}
          className="h-9 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] text-white inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{openPlaylist ? (es ? 'Canal' : 'Channel') : (es ? 'Volver' : 'Back')}</span>
        </button>

        <p className="text-sm font-semibold text-white truncate flex-1 text-center px-1">
          {openPlaylist ? openPlaylist.playlist.title : ch.title}
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleShareChannel()}
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] text-zinc-200 flex items-center justify-center transition-colors"
            aria-label={es ? 'Compartir canal' : 'Share channel'}
          >
            <Share2 className="w-4 h-4" />
          </button>
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] text-zinc-200 flex items-center justify-center transition-colors"
            aria-label={es ? 'Abrir en YouTube' : 'Open on YouTube'}
            title="YouTube"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-contain pb-28"
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          swipeStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
            time: Date.now(),
          };
        }}
        onTouchEnd={(e) => {
          const st = swipeStartRef.current;
          swipeStartRef.current = null;
          if (!st || e.changedTouches.length !== 1 || openPlaylist || activeTab === 'about') return;
          const t = e.changedTouches[0];
          const dy = t.clientY - st.y;
          const dx = t.clientX - st.x;
          const el = scrollContainerRef.current;
          const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 360 : false;
          if (
            nearBottom &&
            dy < -48 &&
            Math.abs(dy) > Math.abs(dx) &&
            Date.now() - st.time < 900 &&
            hasMoreCurrent &&
            !loadingMore &&
            !loadingAll
          ) {
            void loadNextPage(activeTab);
          }
        }}
      >
        {/* Nested Playlist View */}
        {openPlaylist ? (
          <div className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
            <div className="flex items-start gap-3.5">
              <CoverArt
                src={openPlaylist.playlist.cover}
                alt={openPlaylist.playlist.title}
                className="w-24 h-24 shrink-0"
                rounded="rounded-2xl"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <h2 className="text-lg font-bold text-white leading-tight line-clamp-2">
                  {openPlaylist.playlist.title}
                </h2>
                <p className="text-xs text-zinc-400">
                  {ch.title} · {openPlaylist.tracks.length} {es ? 'pistas' : 'tracks'}
                </p>
                {openPlaylist.tracks.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => onPlayQueue(openPlaylist.tracks, 0)}
                      className="h-9 px-4 rounded-full bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{es ? 'Reproducir' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const sh = [...openPlaylist.tracks].sort(() => Math.random() - 0.5);
                        onPlayQueue(sh, 0);
                      }}
                      className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>{es ? 'Aleatorio' : 'Shuffle'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveAsPlaylist(
                          openPlaylist.playlist.title,
                          `${ch.title} · YouTube`,
                          openPlaylist.tracks
                        )
                      }
                      className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" style={{ color: accentColor }} />
                      <span>{es ? 'Guardar' : 'Save'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {openPlaylist.loading ? (
              <div className="py-16 flex flex-col items-center gap-3 text-zinc-400">
                <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
                <p className="text-xs">{es ? 'Cargando toda la playlist…' : 'Loading full playlist…'}</p>
              </div>
            ) : openPlaylist.tracks.length === 0 ? (
              <div className="py-14 text-center text-sm text-zinc-500">
                {es ? 'No se encontraron pistas en esta playlist' : 'No tracks found in this playlist'}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
                {openPlaylist.tracks.map((track, idx) => {
                  const active = track.id === currentTrackId;
                  return (
                    <div
                      key={`${track.id}_${idx}`}
                      {...createTapAndLongPressHandlers(
                        () => onPlayQueue(openPlaylist.tracks, idx),
                        () => onOpenContext(track)
                      )}
                      role="button"
                      tabIndex={0}
                      className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y ${
                        active ? 'bg-white/[0.06]' : ''
                      }`}
                    >
                      <CoverArt track={track} alt={track.title} className="w-12 h-12 shrink-0" rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold truncate"
                          style={active ? { color: accentColor } : undefined}
                        >
                          {track.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">{track.artist}</p>
                      </div>
                      <span className="text-xs font-mono-tabular text-zinc-500 shrink-0 hidden sm:inline">
                        {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenContext(track);
                        }}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                        aria-label={es ? 'Opciones' : 'Options'}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto pb-8">
            {/* Banner + Avatar Channel Header */}
            <div className="relative">
              {ch.banner ? (
                <div className="h-32 sm:h-44 w-full overflow-hidden relative bg-zinc-900">
                  <img
                    src={ch.banner}
                    alt=""
                    className="w-full h-full object-cover opacity-80"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070708] via-[#070708]/35 to-transparent" />
                </div>
              ) : (
                <div className="h-10 sm:h-12 w-full bg-gradient-to-b from-white/[0.04] to-transparent" />
              )}

              <div className={`px-4 flex items-end gap-3.5 ${ch.banner ? '-mt-10 relative z-10' : 'pt-1'}`}>
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-[#070708] bg-zinc-900 shadow-2xl shrink-0">
                  <CoverArt src={ch.cover} alt={ch.title} className="w-full h-full" rounded="rounded-full" />
                </div>
                <div className="min-w-0 flex-1 pb-1">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-lg sm:text-xl font-bold text-white truncate">{ch.title}</h1>
                    {ch.verified && <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />}
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {[ch.handle, ch.subscribers, ch.videoCount].filter(Boolean).join(' · ') || 'Canal de YouTube'}
                  </p>
                </div>
              </div>
            </div>

            {/* Action Capsules */}
            <div
              className="px-4 pt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar"
              style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
            >
              <button
                type="button"
                onClick={() => {
                  onToggleSubscribe({
                    kind: 'channel',
                    id: ch.id,
                    title: ch.title,
                    subtitle: [ch.handle, ch.subscribers].filter(Boolean).join(' · ') || 'Canal de YouTube',
                    cover: ch.cover,
                  });
                  onToast(
                    isSub
                      ? es
                        ? 'Suscripción eliminada'
                        : 'Unsubscribed'
                      : es
                      ? `Suscrito a ${ch.title}`
                      : `Subscribed to ${ch.title}`
                  );
                }}
                className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 border transition-colors ${
                  isSub
                    ? 'bg-white/[0.10] border-white/[0.18] text-white'
                    : 'bg-white text-black border-white hover:bg-zinc-100'
                }`}
              >
                {isSub ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                <span>{isSub ? (es ? 'Suscrito' : 'Subscribed') : (es ? 'Suscribirse' : 'Subscribe')}</span>
              </button>

              {activeTab !== 'playlists' && activeTab !== 'about' && currentTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlayQueue(currentTracks, 0)}
                    className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" style={{ color: accentColor }} />
                    <span>{es ? 'Reproducir' : 'Play all'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sh = [...currentTracks].sort(() => Math.random() - 0.5);
                      onPlayQueue(sh, 0);
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>{es ? 'Aleatorio' : 'Shuffle'}</span>
                  </button>
                </>
              )}

              {activeTab !== 'about' && (hasMoreCurrent || loadingAll) && (
                <button
                  type="button"
                  onClick={() => void handleLoadAll()}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 border transition-colors ${
                    loadingAll
                      ? 'bg-white text-black border-white'
                      : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.10] text-white'
                  }`}
                >
                  {loadingAll ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>
                        {es
                          ? `Detener (${loadedCountForActive} · pág. ${loadedPagesCount})`
                          : `Stop (${loadedCountForActive} · p.${loadedPagesCount})`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" style={{ color: accentColor }} />
                      <span>{es ? 'Cargar todo' : 'Load all'}</span>
                    </>
                  )}
                </button>
              )}

              {activeTab !== 'playlists' && activeTab !== 'about' && currentTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveAsPlaylist(
                      `${ch.title}${activeTab !== 'videos' ? ` (${tabMeta[activeTab].label})` : ''}`,
                      `${currentTracks.length} ${es ? 'elementos de YouTube' : 'YouTube items'}`,
                      currentTracks
                    )
                  }
                  className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{es ? 'Guardar playlist' : 'Save playlist'}</span>
                </button>
              )}
            </div>

            {/* Channel Tab Capsules */}
            <div
              className="px-4 pt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar"
              style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
            >
              {availableTabs.map((tabId) => {
                const active = activeTab === tabId;
                const count =
                  tabId === 'playlists'
                    ? tabPlaylists.length
                    : tabId === 'about'
                    ? 0
                    : (tabItems[tabId] || []).length;
                return (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => {
                      if (loadingAll) {
                        stopLoadAllRef.current = true;
                        setLoadingAll(false);
                      }
                      setActiveTab(tabId);
                      setFilterText('');
                    }}
                    className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors ${
                      active
                        ? 'bg-white text-black border-white'
                        : 'bg-white/[0.07] text-zinc-200 border-white/[0.10] hover:bg-white/[0.13]'
                    }`}
                  >
                    {tabMeta[tabId].icon}
                    <span>{tabMeta[tabId].label}</span>
                    {count > 0 && (
                      <span
                        className={`ml-0.5 text-[10px] font-mono-tabular ${
                          active ? 'text-black/60' : 'text-zinc-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Filter & Sort Capsule Bar (for videos/shorts/streams/playlists) */}
            {activeTab !== 'about' && loadedCountForActive > 0 && (
              <div className="px-4 pt-3 flex items-center gap-2">
                <div className="relative flex-1 min-w-0 flex items-center rounded-full bg-white/[0.06] border border-white/[0.09]">
                  <Search className="w-3.5 h-3.5 text-zinc-400 ml-3 shrink-0 pointer-events-none" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder={
                      es
                        ? `Filtrar en ${loadedCountForActive} cargados…`
                        : `Filter ${loadedCountForActive} loaded…`
                    }
                    className="w-full h-9 pl-2 pr-8 rounded-full bg-transparent border-0 focus:outline-none text-xs text-white placeholder:text-zinc-500"
                  />
                  {filterText && (
                    <button
                      type="button"
                      onClick={() => setFilterText('')}
                      className="absolute right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white"
                      aria-label={es ? 'Limpiar' : 'Clear'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeTab !== 'playlists' && (
                  <button
                    type="button"
                    onClick={() => {
                      const order: SortOrder[] = ['default', 'az', 'longest', 'shortest'];
                      setSortOrder(order[(order.indexOf(sortOrder) + 1) % order.length]);
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs font-semibold text-zinc-200 whitespace-nowrap shrink-0"
                  >
                    {sortOrder === 'default'
                      ? es
                        ? 'Recientes'
                        : 'Recent'
                      : sortOrder === 'az'
                      ? 'A–Z'
                      : sortOrder === 'longest'
                      ? es
                        ? 'Más largos'
                        : 'Longest'
                      : es
                      ? 'Más cortos'
                      : 'Shortest'}
                  </button>
                )}
              </div>
            )}

            {/* Tab Content */}
            <div className="px-4 pt-3.5 space-y-3">
              {loadingTab && loadedCountForActive === 0 ? (
                <div className="py-16 flex flex-col items-center gap-3 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
                  <p className="text-xs">{es ? 'Cargando contenido del canal…' : 'Loading channel content…'}</p>
                </div>
              ) : errorMsg && loadedCountForActive === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <p className="text-sm text-zinc-400">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => void fetchTabInitial(ch.id, activeTab, ch.title, ch.cover)}
                    className="h-9 px-4 rounded-full bg-white text-black text-xs font-semibold"
                  >
                    {es ? 'Reintentar' : 'Retry'}
                  </button>
                </div>
              ) : activeTab === 'about' ? (
                <div className="rounded-2xl bg-[#0e0e10] border border-white/[0.06] p-4 space-y-4">
                  {ch.description ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                        {es ? 'Descripción' : 'Description'}
                      </p>
                      <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
                        {ch.description}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-zinc-500">
                      {es ? 'Este canal no tiene descripción pública.' : 'No public description available.'}
                    </p>
                  )}

                  <div className="pt-2 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {ch.handle && (
                      <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <span className="text-zinc-500 block">Handle</span>
                        <span className="text-white font-medium">{ch.handle}</span>
                      </div>
                    )}
                    {ch.subscribers && (
                      <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <span className="text-zinc-500 block">{es ? 'Suscriptores' : 'Subscribers'}</span>
                        <span className="text-white font-medium">{ch.subscribers}</span>
                      </div>
                    )}
                    {ch.videoCount && (
                      <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <span className="text-zinc-500 block">{es ? 'Vídeos' : 'Videos'}</span>
                        <span className="text-white font-medium">{ch.videoCount}</span>
                      </div>
                    )}
                    {ch.joinedText && (
                      <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <span className="text-zinc-500 block">{es ? 'Se unió' : 'Joined'}</span>
                        <span className="text-white font-medium">{ch.joinedText}</span>
                      </div>
                    )}
                    {ch.country && (
                      <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <span className="text-zinc-500 block">{es ? 'País' : 'Country'}</span>
                        <span className="text-white font-medium">{ch.country}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(ch.id);
                        setCopiedId(true);
                        onToast(es ? 'ID del canal copiado' : 'Channel ID copied');
                        window.setTimeout(() => setCopiedId(false), 1800);
                      }}
                      className="rounded-xl bg-white/[0.04] hover:bg-white/[0.08] px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <span className="text-zinc-500 block">ID</span>
                        <span className="text-white font-mono text-[11px] truncate block">{ch.id}</span>
                      </div>
                      {copiedId ? (
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              ) : activeTab === 'playlists' ? (
                filteredPlaylists.length === 0 ? (
                  <div className="py-14 text-center text-sm text-zinc-500">
                    {es ? 'No se encontraron playlists en este canal' : 'No playlists found on this channel'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {filteredPlaylists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => void handleOpenPlaylist(pl)}
                          className="group text-left rounded-2xl overflow-hidden bg-[#0e0e10] border border-white/[0.07] hover:border-white/[0.18] transition-colors flex flex-col"
                        >
                          <div className="relative aspect-video w-full bg-zinc-900 overflow-hidden">
                            <CoverArt src={pl.cover} alt={pl.title} className="w-full h-full" rounded="rounded-none" />
                            {pl.videoCount && (
                              <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full bg-black/80 text-[10px] font-semibold text-white">
                                {pl.videoCount}
                              </span>
                            )}
                          </div>
                          <div className="p-2.5 space-y-0.5">
                            <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">{pl.title}</p>
                            {pl.subtitle && (
                              <p className="text-[11px] text-zinc-400 truncate">{pl.subtitle}</p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )
              ) : currentTracks.length === 0 ? (
                <div className="py-14 text-center text-sm text-zinc-500">
                  {filterText
                    ? es
                      ? 'Sin coincidencias en lo cargado'
                      : 'No matches in loaded items'
                    : es
                    ? 'No hay contenido en esta pestaña'
                    : 'No content in this tab'}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
                  {currentTracks.map((track, idx) => {
                    const active = track.id === currentTrackId;
                    return (
                      <div
                        key={`${track.id}_${idx}`}
                        {...createTapAndLongPressHandlers(
                          () => onPlayQueue(currentTracks, idx),
                          () => onOpenContext(track)
                        )}
                        role="button"
                        tabIndex={0}
                        className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y ${
                          active ? 'bg-white/[0.06]' : ''
                        }`}
                      >
                        <div className="relative w-16 h-11 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                          <CoverArt track={track} alt={track.title} className="w-full h-full" rounded="rounded-none" />
                          <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-[9px] font-mono-tabular font-semibold text-white">
                            {track.isLive
                              ? 'LIVE'
                              : track.duration > 0
                              ? formatTime(track.duration)
                              : track.isShort
                              ? 'SHORT'
                              : ''}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-[13px] font-semibold leading-snug line-clamp-2"
                            style={active ? { color: accentColor } : undefined}
                          >
                            {track.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {track.subtitle || [track.viewsText, track.publishedText].filter(Boolean).join(' · ') || ch.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartRadio(track);
                          }}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 shrink-0 hidden sm:flex"
                          aria-label={es ? 'Iniciar radio' : 'Start radio'}
                        >
                          <Radio className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenContext(track);
                          }}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                          aria-label={es ? 'Opciones' : 'Options'}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom pagination / infinite sentinel */}
              {activeTab !== 'about' && (hasMoreCurrent || loadingMore) && (
                <div ref={sentinelRef} className="pt-2 pb-4 flex flex-col items-center gap-2">
                  {loadingMore || loadingAll ? (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] text-xs text-zinc-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: accentColor }} />
                      <span>
                        {loadingAll
                          ? es
                            ? `Cargando todo… ${loadedCountForActive} (pág. ${loadedPagesCount})`
                            : `Loading all… ${loadedCountForActive} (p.${loadedPagesCount})`
                          : es
                          ? 'Cargando más…'
                          : 'Loading more…'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadNextPage(activeTab)}
                        className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-xs font-semibold text-white transition-colors"
                      >
                        {es ? 'Cargar más' : 'Load more'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLoadAll()}
                        className="h-9 px-4 rounded-full bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{es ? 'Cargar todo' : 'Load all'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab !== 'about' && !hasMoreCurrent && !loadingTab && loadedCountForActive > 0 && (
                <p className="text-center text-[11px] text-zinc-500 pt-1 pb-2">
                  {es
                    ? `Todo cargado · ${loadedCountForActive} elementos`
                    : `All loaded · ${loadedCountForActive} items`}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
