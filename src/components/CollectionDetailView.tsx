import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckSquare,
  Copy,
  Disc3,
  Download,
  FileText,
  Folder,
  ImagePlus,
  ListEnd,
  ListPlus,
  MoreVertical,
  Music2,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Share2,
  Shuffle,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import { StationStarsIcon } from './StationStarsIcon';
import { LyricoIcon } from './LyricoIcon';
import { autoMatchTrackWithLyrico, autoMatchBatchWithLyrico } from '../lib/lyricoEngine';
import { formatTime, upgradeCoverUrl } from '../lib/importers';
import { safeApiFetchJson, searchMusicDirectClient } from '../lib/directResolver';
import { isUnavailableTrack } from '../lib/unavailableTracks';
import { RenameItemModal } from './RenameItemModal';
import {
  LIBRARY_LABELS_EVENT,
  readLibraryLabels,
  saveLibraryLabel,
} from '../lib/libraryLabels';
import { createTapAndLongPressHandlers } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type { ImportedArtist, Language, Playlist, RemoteCollection, Track } from '../types';

export type CollectionDetailTarget =
  | {
      kind: 'artist';
      title: string;
      subtitle?: string;
      cover?: string;
      genre?: string;
      tracks: Track[];
    }
  | {
      kind: 'album';
      title: string;
      artist?: string;
      year?: string;
      genre?: string;
      cover?: string;
      tracks: Track[];
    }
  | {
      kind: 'playlist';
      playlistId: string;
    }
  | {
      kind: 'mix';
      title: string;
      subtitle?: string;
      cover?: string;
      tracks: Track[];
    }
  | {
      kind: 'folder';
      title: string;
      subtitle?: string;
      tracks: Track[];
    }
  | {
      kind: 'genre';
      title: string;
      tracks: Track[];
    }
  | {
      kind: 'favorites';
    }
  | {
      kind: 'downloads';
    };

interface CollectionDetailViewProps {
  target: CollectionDetailTarget;
  canGoBack: boolean;
  lang: Language;
  accentColor: string;
  allTracks: Track[];
  playlists: Playlist[];
  unavailableVideoIds: Set<string>;
  likedTrackIds: Set<string>;
  offlineDownloads: Track[];
  importedArtists: ImportedArtist[];
  currentTrackId?: string;
  onBack: () => void;
  onOpenTarget: (next: CollectionDetailTarget) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onShuffleQueue: (tracks: Track[]) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  onPlayTracksNext?: (tracks: Track[]) => void;
  onStartRadio: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onOpenContext: (track: Track) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRenamePlaylist: (playlistId: string, name: string) => void;
  onBulkUpdateCovers?: (trackIds: string[], coverUrl: string, playlistId?: string) => void;
  onCacheArtistTracks: (artistName: string, tracks: Track[]) => void;
  onToast: (msg: string) => void;
  subscribedIds?: Set<string>;
  subscribedTitles?: Set<string>;
  onToggleSubscribe?: (item: RemoteCollection) => void;
  onOpenSubscriptions?: () => void;
  onRemoveLocalTracks?: (tracks: Track[]) => void;
}

function normalizeText(value?: string): string {
  return (value || '').trim().toLowerCase();
}

function formatTotalDuration(tracks: Track[], es: boolean): string {
  const totalSec = tracks.reduce((acc, t) => acc + (t.duration > 0 ? t.duration : 0), 0);
  if (!totalSec) return '';
  const mins = Math.round(totalSec / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return es ? `${hours} h ${rem} min` : `${hours} hr ${rem} min`;
}

export const CollectionDetailView: React.FC<CollectionDetailViewProps> = ({
  target,
  canGoBack,
  lang,
  accentColor,
  allTracks,
  playlists,
  unavailableVideoIds,
  likedTrackIds,
  offlineDownloads,
  importedArtists,
  currentTrackId,
  onBack,
  onOpenTarget,
  onPlayQueue,
  onShuffleQueue,
  onAddTracksToQueue,
  onPlayTracksNext,
  onStartRadio,
  onToggleLike,
  onOpenContext,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onBulkUpdateCovers,
  onCacheArtistTracks,
  onToast,
  subscribedIds,
  subscribedTitles,
  onToggleSubscribe,
  onOpenSubscriptions,
  onRemoveLocalTracks,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [filterText, setFilterText] = useState('');
  const [visibleCount, setVisibleCount] = useState(80);
  const [fetchingArtist, setFetchingArtist] = useState(false);
  const [fetchedArtistTracks, setFetchedArtistTracks] = useState<Track[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [coverDetailsOpen, setCoverDetailsOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [customLabels, setCustomLabels] = useState<Record<string, string>>(() => readLibraryLabels());
  const [bulkCoverOpen, setBulkCoverOpen] = useState(false);

  useEffect(() => {
    const sync = () => setCustomLabels(readLibraryLabels());
    window.addEventListener(LIBRARY_LABELS_EVENT, sync);
    return () => window.removeEventListener(LIBRARY_LABELS_EVENT, sync);
  }, []);
  const [bulkCoverUrl, setBulkCoverUrl] = useState('');
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkCoverBusy, setBulkCoverBusy] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const swipeUpStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const targetIdentity = useMemo(() => {
    if (target.kind === 'playlist') return `playlist:${target.playlistId}`;
    if (target.kind === 'favorites' || target.kind === 'downloads') return target.kind;
    return `${target.kind}:${target.title}`;
  }, [target]);

  useEffect(() => {
    setFilterText('');
    setVisibleCount(120);
    setFetchedArtistTracks([]);
    setConfirmDelete(false);
    setMenuOpen(false);
    setCoverDetailsOpen(false);
  }, [targetIdentity]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const node = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(node)) {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [menuOpen]);

  const activePlaylist = useMemo(() => {
    if (target.kind !== 'playlist') return null;
    return playlists.find((p) => p.id === target.playlistId) || null;
  }, [playlists, target]);

  // If user deleted the playlist while inside it, go back gracefully
  useEffect(() => {
    if (target.kind === 'playlist' && !activePlaylist) {
      onBack();
    }
  }, [activePlaylist, onBack, target.kind]);

  const rawResolved = useMemo(() => {
    const mergeUnique = (...lists: Track[][]): Track[] => {
      const map = new Map<string, Track>();
      for (const list of lists) {
        for (const t of list) {
          if (!map.has(t.id)) map.set(t.id, t);
        }
      }
      return Array.from(map.values());
    };

    if (target.kind === 'playlist') {
      const list = activePlaylist?.tracks || [];
      return {
        badge: 'Playlist',
        title: activePlaylist?.name || 'Playlist',
        subtitle: activePlaylist?.desc || '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'favorites') {
      const list = allTracks.filter((t) => likedTrackIds.has(t.id));
      return {
        badge: translate(lang, 'favorites'),
        title: translate(lang, 'favorites'),
        subtitle: es ? 'Tu colección personal de canciones guardadas' : 'Your saved favorite songs',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'downloads') {
      return {
        badge: translate(lang, 'downloads'),
        title: translate(lang, 'downloads'),
        subtitle: es ? 'Canciones disponibles sin conexión' : 'Songs saved for offline playback',
        coverTrack: offlineDownloads[0],
        coverUrl: offlineDownloads[0]?.cover,
        tracks: offlineDownloads,
        isRound: false,
      };
    }

    if (target.kind === 'artist') {
      const key = normalizeText(target.title);
      const fromCatalog = allTracks.filter((t) => {
        const artistNorm = normalizeText(t.artist);
        return artistNorm === key || artistNorm.split(/[,&/]/).some((part) => part.trim() === key);
      });
      const imp = importedArtists.find((a) => normalizeText(a.name) === key);
      const list = mergeUnique(target.tracks, fromCatalog, fetchedArtistTracks);
      return {
        badge: translate(lang, 'artist'),
        title: target.title,
        subtitle: target.genre || imp?.genre || target.subtitle || '',
        coverTrack: list[0],
        coverUrl: target.cover || imp?.cover || list[0]?.cover,
        tracks: list,
        isRound: true,
      };
    }

    if (target.kind === 'album') {
      const albKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter((t) => normalizeText(t.album || t.platform) === albKey);
      const list = mergeUnique(fromCatalog, target.tracks);
      const primaryArtist =
        target.artist || list.find((t) => t.artist)?.artist || (es ? 'Varios artistas' : 'Various artists');
      const year = target.year || list.find((t) => t.year)?.year;
      const genre = target.genre || list.find((t) => t.genre)?.genre;
      return {
        badge: translate(lang, 'album'),
        title: target.title,
        subtitle: [primaryArtist, year, genre].filter(Boolean).join(' · '),
        artistName: primaryArtist,
        coverTrack: list[0],
        coverUrl: list[0]?.cover || target.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'folder') {
      const fldKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter(
        (t) =>
          normalizeText(t.folder || (t.platform === 'local' ? t.album || 'Local' : t.platform)) === fldKey ||
          normalizeText(t.relativePath).startsWith(`${fldKey}/`)
      );
      const list = mergeUnique(target.tracks, fromCatalog);
      return {
        badge: es ? 'Carpeta' : 'Folder',
        title: target.title,
        subtitle: target.subtitle || '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'genre') {
      const genKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter(
        (t) => normalizeText(t.genre || (t.platform === 'radio' ? 'Radio' : 'Electronic')) === genKey
      );
      const list = mergeUnique(target.tracks, fromCatalog);
      return {
        badge: translate(lang, 'genre'),
        title: target.title,
        subtitle: '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    // Mix
    return {
      badge: 'Mix',
      title: target.title,
      subtitle: target.subtitle || '',
      coverTrack: target.tracks[0],
      coverUrl: target.cover || target.tracks[0]?.cover,
      tracks: target.tracks,
      isRound: false,
    };
  }, [activePlaylist, allTracks, es, fetchedArtistTracks, importedArtists, lang, likedTrackIds, offlineDownloads, target]);

  const resolved = useMemo(
    () => ({ ...rawResolved, tracks: rawResolved.tracks.filter((track) => !isUnavailableTrack(track, unavailableVideoIds)) }),
    [rawResolved, unavailableVideoIds]
  );

  const fetchMoreArtistTracks = async (silentIfEmpty = false) => {
    if (target.kind !== 'artist' || fetchingArtist) return;
    setFetchingArtist(true);
    try {
      const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
        `/api/search?q=${encodeURIComponent(target.title)}`,
        { timeoutMs: 2800 }
      );
      let rawList = apiData?.tracks || [];
      if (!rawList.length) {
        rawList = await searchMusicDirectClient(target.title, 24);
      }
      const found = rawList.slice(0, 24).map((t) => ({
        ...t,
        artist: t.artist && !/^YouTube( Music)?$/.test(t.artist) ? t.artist : target.title,
      }));
      if (found.length > 0) {
        setFetchedArtistTracks((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...found.filter((x) => !seen.has(x.id))];
        });
        onCacheArtistTracks(target.title, found);
      } else if (!silentIfEmpty) {
        onToast(es ? `No se encontraron más canciones de ${target.title}` : `No more songs found for ${target.title}`);
      }
    } catch {
      if (!silentIfEmpty) {
        onToast(es ? 'No se pudo cargar el catálogo del artista' : 'Could not load artist catalog');
      }
    } finally {
      setFetchingArtist(false);
    }
  };

  const [activeLyricoTrackId, setActiveLyricoTrackId] = useState<string | null>(null);
  const [isLyricoCollectionSyncing, setIsLyricoCollectionSyncing] = useState(false);
  const [lyricoProgress, setLyricoProgress] = useState<{ done: number; total: number } | null>(null);

  const handleLyricoTrackSync = async (e: React.MouseEvent, track: Track) => {
    e.stopPropagation();
    if (activeLyricoTrackId === track.id) return;
    setActiveLyricoTrackId(track.id);
    try {
      const res = await autoMatchTrackWithLyrico(track, { forceCover: true, forceLyrics: true });
      if (res.coverUpdated || res.lyricsUpdated) {
        onToast?.(
          es
            ? `Lyrico: Actualizado «${track.title}» (${res.coverUpdated ? 'Carátula' : ''}${res.coverUpdated && res.lyricsUpdated ? ' + ' : ''}${res.lyricsUpdated ? (res.hasSyncedLyrics ? 'Letra sincronizada' : 'Letra') : ''})`
            : `Lyrico: Updated "${track.title}"`
        );
      } else {
        onToast?.(es ? `Lyrico: Sin cambios para «${track.title}»` : `Lyrico: No updates found for "${track.title}"`);
      }
    } catch {
      onToast?.(es ? 'Lyrico: Error al buscar carátula/letra' : 'Lyrico: Search error');
    } finally {
      setActiveLyricoTrackId(null);
    }
  };

  const handleLyricoCollectionSync = async () => {
    if (isLyricoCollectionSyncing || !resolved.tracks.length) return;
    setIsLyricoCollectionSyncing(true);
    setLyricoProgress({ done: 0, total: resolved.tracks.length });
    onToast?.(
      es
        ? `Lyrico: Sincronizando ${resolved.tracks.length} canciones...`
        : `Lyrico: Syncing ${resolved.tracks.length} tracks...`
    );
    try {
      const res = await autoMatchBatchWithLyrico(resolved.tracks, (done, total) => {
        setLyricoProgress({ done, total });
      });
      onToast?.(
        es
          ? `Lyrico completado: ${res.coversUpdated} carátulas y ${res.lyricsUpdated} letras actualizadas.`
          : `Lyrico finished: ${res.coversUpdated} covers and ${res.lyricsUpdated} lyrics updated.`
      );
    } catch {
      onToast?.(es ? 'Lyrico: Error durante la sincronización' : 'Lyrico: Sync error');
    } finally {
      setIsLyricoCollectionSyncing(false);
      setLyricoProgress(null);
    }
  };

  // Automatically load catalog when opening an artist with 0 cached songs
  useEffect(() => {
    if (target.kind === 'artist' && resolved.tracks.length === 0 && !fetchingArtist && fetchedArtistTracks.length === 0) {
      void fetchMoreArtistTracks(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIdentity]);

  // Albums grouped inside an Artist profile
  const artistAlbums = useMemo(() => {
    if (target.kind !== 'artist') return [];
    const map = new Map<string, Track[]>();
    for (const t of resolved.tracks) {
      const alb = (t.album || '').trim();
      if (!alb || alb.toLowerCase() === 'singles' || /^youtube( music)?$/.test(alb.toLowerCase())) continue;
      if (!map.has(alb)) map.set(alb, []);
      map.get(alb)!.push(t);
    }
    return Array.from(map.entries()).map(([name, list]) => ({ name, tracks: list }));
  }, [resolved.tracks, target.kind]);

  const filteredTracks = useMemo(() => {
    const q = String(filterText || '').trim().toLowerCase();
    if (!q) return resolved.tracks;
    return resolved.tracks.filter(
      (t) =>
        String(t?.title || '').toLowerCase().includes(q) ||
        String(t?.artist || '').toLowerCase().includes(q) ||
        String(t?.album || '').toLowerCase().includes(q)
    );
  }, [filterText, resolved.tracks]);

  const totalDurationLabel = formatTotalDuration(resolved.tracks, es);
  const heroCover = upgradeCoverUrl(resolved.coverUrl || '');
  const actionTracks = filteredTracks.length > 0 ? filteredTracks : resolved.tracks;
  const canBulkEditCovers = Boolean(
    onBulkUpdateCovers &&
      (target.kind === 'album' || target.kind === 'playlist') &&
      resolved.tracks.length > 0
  );

  const openBulkCoverModal = () => {
    setBulkSelectedIds(new Set(resolved.tracks.map((t) => t.id)));
    setBulkCoverUrl(heroCover || '');
    setBulkCoverOpen(true);
  };

  const handleBulkCoverFile = async (file: File) => {
    setBulkCoverBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = typeof reader.result === 'string' ? reader.result : '';
          if (!raw) {
            reject(new Error('Empty file'));
            return;
          }
          if (file.type === 'image/gif' && file.size <= 350_000) {
            resolve(raw);
            return;
          }
          const img = new Image();
          img.onload = () => {
            const maxDim = 512;
            const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(raw);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.onerror = () => resolve(raw);
          img.src = raw;
        };
        reader.onerror = () => reject(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      setBulkCoverUrl(dataUrl);
    } catch {
      onToast(es ? 'No se pudo cargar la imagen' : 'Could not load image');
    } finally {
      setBulkCoverBusy(false);
    }
  };

  const existingCoverChoices = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (u?: string) => {
      const clean = (u || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    };
    add(heroCover);
    for (const tr of resolved.tracks) {
      add(tr.cover);
      if (out.length >= 10) break;
    }
    return out;
  }, [heroCover, resolved.tracks]);

  const handleLoadMoreBatch = () => {
    if (filteredTracks.length > visibleCount) {
      setVisibleCount((c) => Math.min(filteredTracks.length, c + 80));
      return;
    }
    if (target.kind === 'artist' && !fetchingArtist) {
      void fetchMoreArtistTracks(false);
    }
  };

  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((c) => (c < filteredTracks.length ? Math.min(filteredTracks.length, c + 80) : c));
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [filteredTracks.length]);

  const collectionStats = useMemo(() => {
    const sources = new Set<string>();
    const codecs = new Set<string>();
    const genres = new Set<string>();
    for (const tr of resolved.tracks) {
      if (tr.platform) sources.add(tr.platform === 'youtube' ? 'MELODIC' : tr.platform.toUpperCase());
      if (tr.codec) codecs.add(tr.codec);
      else if (tr.mime) codecs.add(tr.mime.replace('audio/', '').toUpperCase());
      if (tr.genre) genres.add(tr.genre);
    }
    return {
      sources: Array.from(sources).slice(0, 4).join(', ') || 'MELODIC',
      codecs: Array.from(codecs).slice(0, 3).join(' · ') || 'Stream',
      genres: Array.from(genres).slice(0, 4).join(', '),
    };
  }, [resolved.tracks]);

  const buildSongTextContent = (tracks: Track[]): string => {
    const header = [
      `Melodic · ${resolved.title} (${resolved.badge})`,
      resolved.subtitle ? resolved.subtitle : '',
      `${tracks.length} ${es ? 'canciones' : 'songs'}${totalDurationLabel ? ` · ${totalDurationLabel}` : ''}`,
      '─'.repeat(36),
    ]
      .filter(Boolean)
      .join('\n');

    const lines = tracks.map((t, idx) => {
      const dur = t.duration > 0 ? formatTime(t.duration) : 'LIVE';
      const albumPart = t.album ? ` · ${t.album}` : '';
      const ytLink = t.youtubeId ? ` | https://youtu.be/${t.youtubeId}` : /^https?:\/\//i.test(t.src || '') ? ` | ${t.src}` : '';
      return `${String(idx + 1).padStart(2, '0')}. ${t.artist || (es ? 'Artista' : 'Artist')} - ${t.title}${albumPart} (${dur})${ytLink}`;
    });

    return `${header}\n\n${lines.join('\n')}\n`;
  };

  const triggerTextFileDownload = (filename: string, content: string, mimeType = 'text/plain;charset=utf-8') => {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch {
      return false;
    }
  };

  const handleExportTxt = async () => {
    if (!actionTracks.length) {
      onToast(es ? 'No hay canciones para exportar' : 'No songs to export');
      return;
    }
    const text = buildSongTextContent(actionTracks);
    const safeName = (resolved.title || 'melodic').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'melodic';
    const ok = triggerTextFileDownload(`${safeName}_canciones.txt`, text);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Ignore clipboard fallback
    }
    onToast(
      ok
        ? es
          ? `Exportadas ${actionTracks.length} canciones (.txt)`
          : `Exported ${actionTracks.length} songs (.txt)`
        : es
        ? 'Lista copiada al portapapeles'
        : 'Song list copied to clipboard'
    );
  };

  const handleExportM3u = () => {
    if (!actionTracks.length) {
      onToast(es ? 'No hay canciones para exportar' : 'No songs to export');
      return;
    }
    const lines = ['#EXTM3U'];
    for (const t of actionTracks) {
      const dur = t.duration > 0 ? Math.round(t.duration) : -1;
      lines.push(`#EXTINF:${dur},${t.artist || 'Artist'} - ${t.title}`);
      lines.push(t.youtubeId ? `https://www.youtube.com/watch?v=${t.youtubeId}` : t.src || t.title);
    }
    const safeName = (resolved.title || 'melodic').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'melodic';
    triggerTextFileDownload(`${safeName}.m3u`, `${lines.join('\n')}\n`, 'audio/x-mpegurl;charset=utf-8');
    onToast(es ? 'Lista M3U exportada' : 'M3U playlist exported');
  };

  const handleCopySongList = async () => {
    if (!actionTracks.length) return;
    const text = buildSongTextContent(actionTracks);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        onToast(es ? 'Lista de canciones copiada' : 'Song list copied');
        return;
      }
    } catch {
      // Fall through to share/download
    }
    const ok = triggerTextFileDownload('melodic_canciones.txt', text);
    if (ok) onToast(es ? 'Archivo de texto guardado' : 'Text file saved');
  };

  const handleShareCollection = async () => {
    const summary = `${resolved.title} (${resolved.tracks.length} ${translate(lang, 'tracks').toLowerCase()})`;
    const fullText = actionTracks.length ? buildSongTextContent(actionTracks.slice(0, 30)) : summary;
    try {
      if (navigator.share) {
        await navigator.share({ title: resolved.title, text: fullText });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullText);
        onToast(es ? 'Lista copiada para compartir' : 'List copied to share');
      }
    } catch {
      // Ignore user share cancellation
    }
  };

  return (
    <div className="space-y-5 pb-8 min-w-0 max-w-full overflow-x-clip animate-[fadeIn_0.18s_ease-out]">
      {/* Sticky Top Bar: Back + Inline Song Search + Three-Dots Options */}
      <div className="sticky top-0 z-20 -mx-4 px-3 sm:-mx-8 sm:px-8 py-2 bg-[#09090d]/90 backdrop-blur-xl border-b border-white/[0.06] flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-2.5 -ml-1 rounded-full hover:bg-white/10 text-zinc-100 inline-flex items-center gap-1.5 text-sm font-semibold transition-colors shrink-0"
          aria-label={canGoBack ? (es ? 'Atrás' : 'Back') : es ? 'Volver' : 'Back'}
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="hidden xs:inline sm:inline">{canGoBack ? (es ? 'Atrás' : 'Back') : es ? 'Volver' : 'Back'}</span>
        </button>

        <div className="relative flex-1 min-w-0 flex items-center">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={
              es
                ? `Buscar en ${resolved.title}...`
                : `Search in ${resolved.title}...`
            }
            aria-label={es ? 'Buscar canciones' : 'Search songs'}
            className="w-full h-10 pl-9 pr-9 rounded-full bg-zinc-900/90 border border-white/10 focus:border-white/25 focus:outline-none text-sm text-white placeholder:text-zinc-500"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="absolute right-1 w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label={es ? 'Limpiar búsqueda' : 'Clear search'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-zinc-100 flex items-center justify-center transition-colors"
            aria-label={es ? 'Más opciones' : 'More options'}
            aria-expanded={menuOpen}
          >
            <MoreVertical className="w-4.5 h-4.5" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-40">
              {actionTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPlayQueue(actionTracks, 0);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Play className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span className="truncate">{translate(lang, 'playAll')}</span>
                  </button>

                  {onPlayTracksNext && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPlayTracksNext(actionTracks);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                    >
                      <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span className="truncate">{translate(lang, 'playNext')}</span>
                    </button>
                  )}

                  {onAddTracksToQueue && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onAddTracksToQueue(actionTracks);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                    >
                      <ListEnd className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span className="truncate">
                        {es ? `Añadir a la cola (${actionTracks.length})` : `Add to queue (${actionTracks.length})`}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onShuffleQueue(actionTracks);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{translate(lang, 'shuffle')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onStartRadio(actionTracks[0]);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Radio className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{translate(lang, 'startRadio')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void handleLyricoCollectionSync();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-emerald-500/10 text-xs font-medium text-emerald-300 flex items-center gap-2.5 text-left transition-colors"
                  >
                    <LyricoIcon className="w-4 h-4 shrink-0 text-emerald-300" />
                    <span className="truncate">
                      {es ? 'Lyrico · Sincronizar carátulas y letras' : 'Lyrico · Sync covers & lyrics'}
                    </span>
                  </button>

                  <div className="my-1 border-t border-white/10" />
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleExportTxt();
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
              >
                <FileText className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span className="truncate">
                  {es ? 'Exportar canciones (.txt)' : 'Export songs (.txt)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleExportM3u();
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
              >
                <Download className="w-4 h-4 shrink-0 text-zinc-300" />
                <span className="truncate">
                  {es ? 'Exportar playlist (.m3u)' : 'Export playlist (.m3u)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleCopySongList();
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
              >
                <Copy className="w-4 h-4 shrink-0 text-zinc-300" />
                <span className="truncate">
                  {es ? 'Copiar lista en texto' : 'Copy text list'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleShareCollection();
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0 text-zinc-300" />
                <span className="truncate">{translate(lang, 'share')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setCoverDetailsOpen(true);
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
              >
                <Disc3 className="w-4 h-4 shrink-0 text-zinc-300" />
                <span className="truncate">
                  {es ? 'Ver carátula y detalles' : 'View cover & details'}
                </span>
              </button>

              {canBulkEditCovers && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    openBulkCoverModal();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span className="truncate">
                    {es ? 'Cambiar carátulas en masivo' : 'Bulk change covers'}
                  </span>
                </button>
              )}

              {target.kind === 'artist' && (
                <>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    disabled={fetchingArtist}
                    onClick={() => {
                      setMenuOpen(false);
                      void fetchMoreArtistTracks(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 shrink-0 text-zinc-300 ${fetchingArtist ? 'animate-spin' : ''}`} />
                    <span className="truncate">{es ? 'Cargar más canciones' : 'Load more songs'}</span>
                  </button>
                </>
              )}

              {(target.kind === 'album' || target.kind === 'folder') && (
                <>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setRenameOpen(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Pencil className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">
                      {target.kind === 'album'
                        ? es
                          ? 'Cambiar nombre de álbum'
                          : 'Rename album'
                        : es
                        ? 'Cambiar nombre de carpeta'
                        : 'Rename folder'}
                    </span>
                  </button>
                </>
              )}

              {target.kind === 'playlist' && activePlaylist && (
                <>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setRenameOpen(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Pencil className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{es ? 'Cambiar nombre de playlist' : 'Rename playlist'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDelete(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-rose-300 text-xs font-semibold flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {es ? 'Eliminar playlist' : 'Delete playlist'}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hero Header */}
      <section className="rounded-3xl bg-gradient-to-b from-white/[0.06] to-zinc-900/50 border border-white/[0.08] p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
          <button
            type="button"
            {...createTapAndLongPressHandlers(
              () => setCoverDetailsOpen(true),
              () => setCoverDetailsOpen(true)
            )}
            className={`group relative w-36 h-36 sm:w-44 sm:h-44 mx-auto sm:mx-0 shrink-0 overflow-hidden bg-zinc-950 border border-white/15 shadow-2xl flex items-center justify-center transition-transform active:scale-[0.98] select-none ${
              resolved.isRound ? 'rounded-full' : 'rounded-2xl'
            }`}
            aria-label={es ? 'Ver características y opciones de la carátula' : 'View cover details and options'}
          >
            {resolved.coverTrack ? (
              <CoverArt
                track={resolved.coverTrack}
                alt={resolved.title}
                className="w-full h-full pointer-events-none"
                rounded={resolved.isRound ? 'rounded-full' : 'rounded-2xl'}
              />
            ) : heroCover ? (
              <img
                src={heroCover}
                alt={resolved.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : target.kind === 'favorites' ? (
              <LikeStarsIcon className="w-14 h-14 text-amber-300" filled />
            ) : target.kind === 'downloads' ? (
              <Download className="w-14 h-14 text-amber-400" />
            ) : target.kind === 'folder' ? (
              <Folder className="w-14 h-14 text-zinc-300" />
            ) : target.kind === 'artist' ? (
              <User className="w-14 h-14 text-zinc-400" />
            ) : (
              <Music2 className="w-14 h-14 text-zinc-500" />
            )}
            <span className="sr-only">{es ? 'Ver características' : 'View details'}</span>
          </button>

          <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              {resolved.badge}
            </span>

            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight break-words">
              {resolved.title}
            </h1>

            {target.kind === 'album' && 'artistName' in resolved && resolved.artistName ? (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-sm text-zinc-300">
                <button
                  type="button"
                  onClick={() =>
                    onOpenTarget({
                      kind: 'artist',
                      title: resolved.artistName!,
                      tracks: allTracks.filter(
                        (t) => normalizeText(t.artist) === normalizeText(resolved.artistName)
                      ),
                    })
                  }
                  className="font-semibold text-white hover:underline inline-flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{resolved.artistName}</span>
                </button>
              </div>
            ) : resolved.subtitle ? (
              <p className="text-sm text-zinc-400 line-clamp-2">{resolved.subtitle}</p>
            ) : null}

            <p className="text-xs font-mono-tabular text-zinc-400">
              {resolved.tracks.length} {translate(lang, 'tracks').toLowerCase()}
              {artistAlbums.length > 0 ? ` · ${artistAlbums.length} ${translate(lang, 'albums').toLowerCase()}` : ''}
              {totalDurationLabel ? ` · ${totalDurationLabel}` : ''}
            </p>

            {/* Sleek Reference Action Row: Play, Shuffle, Repeat, Play Next, Mix | Heart, More */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
              {resolved.tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlayQueue(resolved.tracks, 0)}
                    className="min-w-[44px] min-h-[44px] px-4 rounded-full font-semibold text-sm text-zinc-950 inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95"
                    style={{ backgroundColor: accentColor }}
                    aria-label={translate(lang, 'playAll')}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{translate(lang, 'playAll')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onShuffleQueue(resolved.tracks)}
                    className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white inline-flex items-center justify-center transition-transform active:scale-95"
                    aria-label={translate(lang, 'shuffle')}
                    title={translate(lang, 'shuffle')}
                  >
                    <Shuffle className="w-4.5 h-4.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onPlayQueue(resolved.tracks, 0)}
                    className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white inline-flex items-center justify-center transition-transform active:scale-95"
                    aria-label={es ? 'Repetir todo' : 'Replay all'}
                    title={es ? 'Repetir todo' : 'Replay all'}
                  >
                    <Repeat className="w-4.5 h-4.5" />
                  </button>

                  {onPlayTracksNext && (
                    <button
                      type="button"
                      onClick={() => onPlayTracksNext(resolved.tracks)}
                      className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white inline-flex items-center justify-center transition-transform active:scale-95"
                      aria-label={translate(lang, 'playNext')}
                      title={translate(lang, 'playNext')}
                    >
                      <ListEnd className="w-4.5 h-4.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onStartRadio(resolved.tracks[0])}
                    className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white inline-flex items-center justify-center transition-transform active:scale-95"
                    aria-label={translate(lang, 'startRadio')}
                    title={translate(lang, 'startRadio')}
                  >
                    <StationStarsIcon className="w-4.5 h-4.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const first = resolved.tracks[0];
                      if (first) onToggleLike(first);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white inline-flex items-center justify-center transition-transform active:scale-95"
                    aria-label={translate(lang, 'favorites')}
                    title={translate(lang, 'favorites')}
                  >
                    <LikeStarsIcon
                      className="w-4.5 h-4.5"
                      filled={Boolean(resolved.tracks[0] && likedTrackIds.has(resolved.tracks[0].id))}
                      style={
                        resolved.tracks[0] && likedTrackIds.has(resolved.tracks[0].id)
                          ? { color: accentColor }
                          : undefined
                      }
                    />
                  </button>

                  <button
                    type="button"
                    onClick={handleLyricoCollectionSync}
                    disabled={isLyricoCollectionSyncing}
                    className="min-w-[44px] min-h-[44px] px-3.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 inline-flex items-center justify-center gap-1.5 transition-transform active:scale-95 text-xs font-semibold"
                    aria-label="Lyrico · Sincronizar carátulas y letras"
                    title={
                      lyricoProgress
                        ? `Lyrico: ${lyricoProgress.done}/${lyricoProgress.total}`
                        : 'Lyrico · Sincronizar carátulas y letras en lote'
                    }
                  >
                    <LyricoIcon className={`w-4.5 h-4.5 ${isLyricoCollectionSyncing ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">
                      {isLyricoCollectionSyncing && lyricoProgress
                        ? `${lyricoProgress.done}/${lyricoProgress.total}`
                        : 'Lyrico'}
                    </span>
                  </button>
                </>
              )}

              {onToggleSubscribe && (target.kind === 'artist' || target.kind === 'playlist') && (() => {
                const subId =
                  target.kind === 'playlist'
                    ? `local_playlist:${target.playlistId}`
                    : `local_artist:${normalizeText(resolved.title)}`;
                const isSub =
                  Boolean(subscribedIds?.has(subId)) ||
                  (target.kind === 'playlist' && Boolean(subscribedIds?.has(target.playlistId))) ||
                  Boolean(subscribedTitles?.has(normalizeText(resolved.title)));
                const item: RemoteCollection = {
                  kind: target.kind === 'playlist' ? 'playlist' : 'artist',
                  id: subId,
                  title: resolved.title,
                  subtitle:
                    resolved.subtitle ||
                    `${resolved.tracks.length} ${translate(lang, 'tracks')}`,
                  cover: resolved.coverUrl || resolved.tracks[0]?.cover || '',
                };
                return (
                  <button
                    type="button"
                    onClick={() => onToggleSubscribe(item)}
                    className={`min-h-[42px] px-4 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-95 ${
                      isSub
                        ? 'bg-white text-black border-white'
                        : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/15 text-zinc-100'
                    }`}
                  >
                    {isSub ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                    <span>
                      {isSub
                        ? es
                          ? 'Suscrito'
                          : 'Subscribed'
                        : es
                        ? 'Suscribirse'
                        : 'Subscribe'}
                    </span>
                  </button>
                );
              })()}

              {onOpenSubscriptions && (target.kind === 'artist' || target.kind === 'playlist') && (
                <button
                  type="button"
                  onClick={onOpenSubscriptions}
                  className="min-h-[42px] px-3.5 rounded-full bg-zinc-900/75 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                  title={es ? 'Ver suscripciones' : 'View subscriptions'}
                >
                  <Bell className="w-3.5 h-3.5" style={{ color: accentColor }} />
                  <span>{es ? 'Suscripciones' : 'Subscriptions'}</span>
                </button>
              )}

              {resolved.tracks.length > 0 && canBulkEditCovers && (
                <button
                  type="button"
                  onClick={openBulkCoverModal}
                  className="min-h-[42px] px-4 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-zinc-200 inline-flex items-center gap-2 transition-transform active:scale-95"
                >
                  <ImagePlus className="w-4 h-4" style={{ color: accentColor }} />
                  <span>{es ? 'Carátulas' : 'Covers'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Artist's Albums Section */}
      {target.kind === 'artist' && artistAlbums.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-zinc-400" />
            <span>{es ? 'Álbumes en este perfil' : 'Albums on this profile'}</span>
          </h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
            {artistAlbums.map((alb) => (
              <div
                key={alb.name}
                role="button"
                tabIndex={0}
                onClick={() =>
                  onOpenTarget({
                    kind: 'album',
                    title: alb.name,
                    artist: resolved.title,
                    cover: alb.tracks[0]?.cover,
                    tracks: alb.tracks,
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTarget({
                      kind: 'album',
                      title: alb.name,
                      artist: resolved.title,
                      cover: alb.tracks[0]?.cover,
                      tracks: alb.tracks,
                    });
                  }
                }}
                className="w-36 shrink-0 text-left rounded-2xl bg-zinc-900/65 hover:bg-zinc-900 border border-white/[0.07] p-2.5 transition-colors cursor-pointer"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-2 border border-white/10">
                  <CoverArt track={alb.tracks[0]} alt={alb.name} className="w-full h-full" rounded="rounded-xl" zoom />
                </div>
                <p className="text-xs font-semibold text-white truncate">{alb.name}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-mono-tabular">
                  {alb.tracks.length} {translate(lang, 'tracks').toLowerCase()}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tracklist */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-lg font-bold text-white">
              {translate(lang, 'tracks')}
            </h2>
            <span className="text-xs font-mono-tabular text-zinc-400">
              {filteredTracks.length} {translate(lang, 'tracks').toLowerCase()}
            </span>
          </div>
          {onRemoveLocalTracks && filteredTracks.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {selectMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmBulkDelete(false);
                      const allMarked =
                        filteredTracks.length > 0 &&
                        filteredTracks.every((t) => selectedIds.has(t.id));
                      if (allMarked) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectedIds(new Set(filteredTracks.map((t) => t.id)));
                      }
                    }}
                    className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    {filteredTracks.length > 0 && filteredTracks.every((t) => selectedIds.has(t.id)) ? (
                      <>
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>{es ? 'Desmarcar todas' : 'Clear all'}</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>
                          {es ? `Marcar todas (${filteredTracks.length})` : `Select all (${filteredTracks.length})`}
                        </span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedIds(new Set());
                      setConfirmBulkDelete(false);
                    }}
                    className="min-w-[32px] min-h-[32px] rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
                    aria-label={es ? 'Cancelar selección' : 'Cancel selection'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(true);
                    setSelectedIds(new Set());
                    setConfirmBulkDelete(false);
                  }}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{es ? 'Seleccionar' : 'Select'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {selectMode && onRemoveLocalTracks && selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-rose-200">
              {es
                ? `${selectedIds.size} de ${filteredTracks.length} seleccionadas`
                : `${selectedIds.size} of ${filteredTracks.length} selected`}
            </span>
            {confirmBulkDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const toRemove = filteredTracks.filter((t) => selectedIds.has(t.id));
                    const removingAll = toRemove.length === resolved.tracks.length;
                    onRemoveLocalTracks(toRemove);
                    setSelectMode(false);
                    setSelectedIds(new Set());
                    setConfirmBulkDelete(false);
                    if (removingAll && target.kind === 'folder') {
                      onBack();
                    }
                  }}
                  className="min-h-[32px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
                >
                  {es ? 'Sí, eliminar' : 'Yes, delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(false)}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(true)}
                className="min-h-[32px] px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{es ? `Eliminar (${selectedIds.size})` : `Delete (${selectedIds.size})`}</span>
              </button>
            )}
          </div>
        )}

        {fetchingArtist && resolved.tracks.length === 0 ? (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/[0.06] py-12 text-center space-y-2">
            <RefreshCw className="w-7 h-7 text-zinc-400 animate-spin mx-auto" />
            <p className="text-sm text-zinc-300">
              {es ? `Cargando canciones de ${resolved.title}...` : `Loading songs for ${resolved.title}...`}
            </p>
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/[0.06] py-12 text-center space-y-3 px-4">
            <Music2 className="w-9 h-9 text-zinc-600 mx-auto" />
            <p className="text-sm text-zinc-400">
              {filterText
                ? translate(lang, 'noResults')
                : target.kind === 'playlist'
                ? translate(lang, 'emptyPlaylist')
                : target.kind === 'favorites'
                ? translate(lang, 'noFavorites')
                : target.kind === 'downloads'
                ? translate(lang, 'noDownloads')
                : es
                ? 'Aún no hay canciones disponibles aquí'
                : 'No songs available here yet'}
            </p>
            {target.kind === 'artist' && (
              <button
                type="button"
                onClick={() => void fetchMoreArtistTracks(false)}
                className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{es ? 'Buscar canciones del artista' : 'Find artist songs'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e12]/90 border border-white/[0.06] overflow-hidden">
              {filteredTracks.slice(0, visibleCount).map((track, idx) => {
                const active = track.id === currentTrackId;
                const liked = likedTrackIds.has(track.id);
                const checked = selectedIds.has(track.id);
                const handleRowClick = () => {
                  if (selectMode) {
                    setConfirmBulkDelete(false);
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(track.id)) next.delete(track.id);
                      else next.add(track.id);
                      return next;
                    });
                  } else {
                    onPlayQueue(filteredTracks, idx);
                  }
                };
                return (
                  <div
                    key={`${track.id}_${idx}`}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(handleRowClick, () => {
                      if (!selectMode) onOpenContext(track);
                    })}
                    className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors hover:bg-white/[0.04] select-none touch-pan-y ${
                      selectMode && checked ? 'bg-rose-500/10' : active ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    {selectMode ? (
                      <span className="w-5 flex items-center justify-center shrink-0 text-rose-400">
                        {checked ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-500" />
                        )}
                      </span>
                    ) : (
                      <span className="w-5 text-center text-[11px] font-mono-tabular text-zinc-500 shrink-0">
                        {idx + 1}
                      </span>
                    )}

                    <CoverArt track={track} alt={track.title} className="w-11 h-11 shrink-0" rounded="rounded-lg" zoom />

                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold text-white truncate"
                        style={active ? { color: accentColor } : undefined}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {track.artist}
                        {track.album && target.kind !== 'album' ? ` · ${track.album}` : ''}
                      </p>
                    </div>

                    <span className="text-xs font-mono-tabular text-zinc-400 hidden sm:inline shrink-0">
                      {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => handleLyricoTrackSync(e, track)}
                      className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
                        activeLyricoTrackId === track.id ? 'text-emerald-300 animate-pulse' : 'text-zinc-500 hover:text-emerald-300 hover:bg-emerald-500/10'
                      }`}
                      aria-label="Lyrico · Sincronizar carátula y letra"
                      title="Lyrico · Sincronizar carátula y letra"
                    >
                      <LyricoIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLike(track);
                      }}
                      className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
                        liked ? '' : 'text-zinc-500 hover:text-white'
                      }`}
                      style={liked ? { color: accentColor } : undefined}
                      aria-label={translate(lang, 'favorites')}
                    >
                      <LikeStarsIcon className="w-4 h-4" filled={liked} />
                    </button>

                    {target.kind === 'playlist' && activePlaylist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveTrackFromPlaylist(activePlaylist.id, track.id);
                        }}
                        className="min-w-[36px] min-h-[36px] rounded-full text-zinc-500 hover:text-rose-400 flex items-center justify-center shrink-0"
                        aria-label={translate(lang, 'remove')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenContext(track);
                        }}
                        className="min-w-[36px] min-h-[36px] rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
                        aria-label="Track options"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              ref={loadMoreSentinelRef}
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
                  handleLoadMoreBatch();
                }
              }}
              className="touch-pan-y"
            >
              {(filteredTracks.length > visibleCount || target.kind === 'artist') && (
                <div className="h-8 flex items-center justify-center" aria-hidden="true">
                  {fetchingArtist ? (
                    <RefreshCw className="w-4 h-4 text-zinc-400 animate-spin" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Acerca de section matching reference */}
      {resolved.tracks.length > 0 && (() => {
        const genres = Array.from(
          new Set(resolved.tracks.map((t) => (t.genre || '').trim()).filter(Boolean))
        ).slice(0, 6);
        const year = resolved.tracks.find((t) => t.year)?.year;
        const sampleYt = resolved.tracks.find((t) => t.youtubeId)?.youtubeId;
        const firstAdded = resolved.tracks.find((t) => t.addedAt)?.addedAt;
        const addedLabel = firstAdded
          ? new Date(firstAdded).toLocaleDateString(es ? 'es-ES' : 'en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : '';
        if (!genres.length && !year && !sampleYt && !addedLabel) return null;
        return (
          <section className="space-y-4 pt-3 pb-2 px-1">
            <h2 className="font-display text-xl font-semibold text-white">
              {es ? 'Acerca de' : 'About'}
            </h2>
            {genres.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">{es ? 'Géneros' : 'Genres'}</p>
                <div className="flex flex-wrap gap-2">
                  {genres.map((g) => (
                    <span
                      key={g}
                      className="px-3 py-1 rounded-lg bg-[#0d0e11] border border-white/15 text-xs font-medium text-zinc-200"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {sampleYt && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">{es ? 'Descripción' : 'Description'}</p>
                <p className="px-3 py-2 rounded-lg bg-[#0d0e11] border border-white/15 text-xs text-zinc-300 truncate font-mono-tabular">
                  {`https://www.youtube.com/watch?v=${sampleYt}`}
                </p>
              </div>
            )}
            {year && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">{es ? 'Año' : 'Year'}</p>
                <span className="inline-block px-3 py-1 rounded-lg bg-[#0d0e11] border border-white/15 text-xs font-medium text-zinc-200 font-mono-tabular">
                  {year}
                </span>
              </div>
            )}
            {addedLabel && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">
                  {es ? 'Fecha de adición' : 'Date added'}
                </p>
                <span className="inline-block px-3 py-1 rounded-lg bg-[#0d0e11] border border-white/15 text-xs font-medium text-zinc-200 font-mono-tabular">
                  {addedLabel}
                </span>
              </div>
            )}
          </section>
        );
      })()}

      {coverDetailsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-label={resolved.title}
            className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-6"
            onClick={() => setCoverDetailsOpen(false)}
          >
            <div
              className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-[#111114] border border-white/15 p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                    {resolved.badge}
                  </span>
                  <h3 className="font-display text-lg font-bold text-white mt-1 break-words">
                    {resolved.title}
                  </h3>
                  {resolved.subtitle && (
                    <p className="text-xs text-zinc-400 mt-0.5 line-clamp-2">{resolved.subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCoverDetailsOpen(false)}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 shrink-0"
                  aria-label={translate(lang, 'close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className={`w-48 h-48 sm:w-56 sm:h-56 mx-auto overflow-hidden bg-zinc-950 border border-white/15 shadow-2xl flex items-center justify-center ${
                  resolved.isRound ? 'rounded-full' : 'rounded-2xl'
                }`}
              >
                {resolved.coverTrack ? (
                  <CoverArt
                    track={resolved.coverTrack}
                    alt={resolved.title}
                    className="w-full h-full pointer-events-none"
                    rounded={resolved.isRound ? 'rounded-full' : 'rounded-2xl'}
                  />
                ) : heroCover ? (
                  <img
                    src={heroCover}
                    alt={resolved.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-16 h-16 text-zinc-500" />
                )}
              </div>

              {/* Characteristics */}
              <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-white/[0.04] border border-white/10 p-3 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {translate(lang, 'tracks')}
                  </p>
                  <p className="font-mono-tabular font-semibold text-white mt-0.5">
                    {resolved.tracks.length}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {es ? 'Duración total' : 'Total duration'}
                  </p>
                  <p className="font-mono-tabular font-semibold text-white mt-0.5">
                    {totalDurationLabel || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {es ? 'Fuente' : 'Source'}
                  </p>
                  <p className="font-semibold text-white mt-0.5 truncate">{collectionStats.sources}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {es ? 'Calidad / Formato' : 'Quality / Format'}
                  </p>
                  <p className="font-mono-tabular font-semibold text-white mt-0.5 truncate">
                    {collectionStats.codecs}
                  </p>
                </div>
                {(artistAlbums.length > 0 || collectionStats.genres) && (
                  <div className="col-span-2 pt-1 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1">
                    {artistAlbums.length > 0 && (
                      <span className="text-zinc-300">
                        <strong className="text-zinc-500 font-normal">
                          {translate(lang, 'albums')}:{' '}
                        </strong>
                        {artistAlbums.length}
                      </span>
                    )}
                    {collectionStats.genres && (
                      <span className="text-zinc-300 truncate">
                        <strong className="text-zinc-500 font-normal">
                          {translate(lang, 'genre')}:{' '}
                        </strong>
                        {collectionStats.genres}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              {actionTracks.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCoverDetailsOpen(false);
                      onPlayQueue(actionTracks, 0);
                    }}
                    className="h-11 px-3 rounded-2xl text-xs font-semibold text-zinc-950 flex items-center justify-center gap-2"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{translate(lang, 'playAll')}</span>
                  </button>

                  {onAddTracksToQueue ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverDetailsOpen(false);
                        onAddTracksToQueue(actionTracks);
                      }}
                      className="h-11 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2"
                    >
                      <ListEnd className="w-4 h-4" />
                      <span>{es ? 'Añadir a la cola' : 'Add to queue'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverDetailsOpen(false);
                        onShuffleQueue(actionTracks);
                      }}
                      className="h-11 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2"
                    >
                      <Shuffle className="w-4 h-4" />
                      <span>{translate(lang, 'shuffle')}</span>
                    </button>
                  )}

                  {onPlayTracksNext && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverDetailsOpen(false);
                        onPlayTracksNext(actionTracks);
                      }}
                      className="h-10 px-3 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                    >
                      <ListPlus className="w-4 h-4" />
                      <span>{translate(lang, 'playNext')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setCoverDetailsOpen(false);
                      void handleExportTxt();
                    }}
                    className="h-10 px-3 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{es ? 'Exportar .txt' : 'Export .txt'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCoverDetailsOpen(false);
                      onStartRadio(actionTracks[0]);
                    }}
                    className="h-10 px-3 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Radio className="w-4 h-4" />
                    <span>{translate(lang, 'startRadio')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCoverDetailsOpen(false);
                      void handleShareCollection();
                    }}
                    className="h-10 px-3 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{translate(lang, 'share')}</span>
                  </button>

                  {canBulkEditCovers && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverDetailsOpen(false);
                        openBulkCoverModal();
                      }}
                      className="col-span-2 h-10 px-3 rounded-2xl bg-white/[0.08] hover:bg-white/14 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2"
                    >
                      <ImagePlus className="w-4 h-4" style={{ color: accentColor }} />
                      <span>{es ? 'Cambiar carátulas en masivo' : 'Bulk change covers'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {bulkCoverOpen &&
        canBulkEditCovers &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-label={es ? 'Cambiar carátulas en masivo' : 'Bulk change covers'}
            className="fixed inset-0 z-[96] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-6"
            onClick={() => setBulkCoverOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-[#111114] border border-white/15 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                    {resolved.badge}
                  </p>
                  <h3 className="font-display text-lg font-bold text-white truncate">
                    {es ? 'Cambiar carátulas en masivo' : 'Bulk change covers'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkCoverOpen(false)}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 shrink-0"
                  aria-label={translate(lang, 'close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-24 h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 flex items-center justify-center shrink-0">
                  {bulkCoverUrl ? (
                    <img
                      src={bulkCoverUrl}
                      alt={resolved.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-10 h-10 text-zinc-500" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <label className="w-full min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors">
                    <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span>
                      {bulkCoverBusy
                        ? es
                          ? 'Procesando imagen…'
                          : 'Processing image…'
                        : es
                        ? 'Elegir imagen del dispositivo'
                        : 'Choose image from device'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.jpg,.jpeg,.png,.webp,.gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleBulkCoverFile(file);
                      }}
                    />
                  </label>

                  <input
                    type="url"
                    value={bulkCoverUrl}
                    onChange={(e) => setBulkCoverUrl(e.target.value)}
                    placeholder={es ? 'O pega una URL de imagen (https://...)' : 'Or paste an image URL (https://...)'}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 focus:border-white/25 focus:outline-none text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {existingCoverChoices.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                    {es ? 'Carátulas existentes' : 'Existing covers'}
                  </p>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 touch-pan-x">
                    {existingCoverChoices.map((url) => {
                      const picked = bulkCoverUrl === url;
                      return (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setBulkCoverUrl(url)}
                          className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                            picked ? 'scale-105' : 'border-white/10 opacity-75 hover:opacity-100'
                          }`}
                          style={picked ? { borderColor: accentColor } : undefined}
                        >
                          <img src={url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-zinc-300">
                    {es
                      ? `Canciones a actualizar (${bulkSelectedIds.size}/${resolved.tracks.length})`
                      : `Songs to update (${bulkSelectedIds.size}/${resolved.tracks.length})`}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBulkSelectedIds(new Set(resolved.tracks.map((t) => t.id)))}
                      className="text-[11px] font-semibold text-zinc-300 hover:text-white"
                    >
                      {es ? 'Todas' : 'All'}
                    </button>
                    <span className="text-zinc-600">·</span>
                    <button
                      type="button"
                      onClick={() => setBulkSelectedIds(new Set())}
                      className="text-[11px] font-semibold text-zinc-400 hover:text-white"
                    >
                      {es ? 'Ninguna' : 'None'}
                    </button>
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.05] rounded-2xl bg-zinc-900/70 border border-white/[0.07]">
                  {resolved.tracks.map((tr) => {
                    const checked = bulkSelectedIds.has(tr.id);
                    return (
                      <button
                        key={`bulk_${tr.id}`}
                        type="button"
                        onClick={() =>
                          setBulkSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(tr.id)) next.delete(tr.id);
                            else next.add(tr.id);
                            return next;
                          })
                        }
                        className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-white/[0.04]"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        ) : (
                          <Square className="w-4 h-4 shrink-0 text-zinc-500" />
                        )}
                        <CoverArt track={tr} alt={tr.title} className="w-8 h-8 shrink-0" rounded="rounded-md" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">{tr.title}</p>
                          <p className="text-[11px] text-zinc-400 truncate">{tr.artist}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBulkCoverOpen(false)}
                  className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-zinc-200"
                >
                  {translate(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={!bulkCoverUrl.trim() || bulkSelectedIds.size === 0 || bulkCoverBusy}
                  onClick={() => {
                    const ids = Array.from(bulkSelectedIds);
                    onBulkUpdateCovers?.(
                      ids,
                      bulkCoverUrl.trim(),
                      target.kind === 'playlist' ? target.playlistId : undefined
                    );
                    setBulkCoverOpen(false);
                  }}
                  className="h-10 px-5 rounded-xl text-xs font-bold text-black disabled:opacity-40"
                  style={{ backgroundColor: accentColor }}
                >
                  {es
                    ? `Aplicar a ${bulkSelectedIds.size} canciones`
                    : `Apply to ${bulkSelectedIds.size} songs`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirm Delete Playlist Modal */}
      {confirmDelete && target.kind === 'playlist' && activePlaylist &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setConfirmDelete(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">
                  {es ? `¿Eliminar "${activePlaylist.name}"?` : `Delete "${activePlaylist.name}"?`}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {es
                    ? `Se eliminará esta playlist (${activePlaylist.tracks.length} pistas). Las canciones seguirán en tu biblioteca.`
                    : `This playlist (${activePlaylist.tracks.length} tracks) will be removed. Your songs stay in the library.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  {translate(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDeletePlaylist(activePlaylist.id);
                    onBack();
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
                >
                  {es ? 'Eliminar' : 'Delete'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {renameOpen && (target.kind === 'playlist' || target.kind === 'album' || target.kind === 'folder') &&
        createPortal(
          <RenameItemModal
            isOpen={renameOpen}
            es={es}
            title={
              target.kind === 'playlist'
                ? es
                  ? 'Cambiar nombre de playlist'
                  : 'Rename playlist'
                : target.kind === 'album'
                ? es
                  ? 'Cambiar nombre de álbum'
                  : 'Rename album'
                : es
                ? 'Cambiar nombre de carpeta'
                : 'Rename folder'
            }
            description={
              target.kind === 'playlist'
                ? es
                  ? 'Actualiza el nombre de tu playlist conservando todas sus canciones.'
                  : 'Updates your playlist name while keeping all its songs.'
                : es
                ? 'Conserva todas sus pistas, carátulas y ubicación original.'
                : 'Keeps all tracks, covers, and original location.'
            }
            initialValue={
              target.kind === 'playlist'
                ? activePlaylist?.name || ''
                : target.kind === 'album'
                ? customLabels[`alb_${target.title}`] || target.title
                : customLabels[`fld_${target.title}`] || target.title
            }
            placeholder={
              target.kind === 'playlist' ? activePlaylist?.name || '' : target.title
            }
            accentColor={accentColor}
            canRestore={
              target.kind === 'album'
                ? Boolean(customLabels[`alb_${target.title}`])
                : target.kind === 'folder'
                ? Boolean(customLabels[`fld_${target.title}`])
                : false
            }
            onRestore={() => {
              if (target.kind === 'album' || target.kind === 'folder') {
                const key = target.kind === 'album' ? `alb_${target.title}` : `fld_${target.title}`;
                setCustomLabels(saveLibraryLabel(key, ''));
                onToast(es ? 'Nombre original restaurado' : 'Original name restored');
              }
              setRenameOpen(false);
            }}
            onSave={(next) => {
              const trimmed = next.trim();
              if (target.kind === 'playlist' && activePlaylist) {
                if (trimmed && trimmed !== activePlaylist.name) {
                  onRenamePlaylist(activePlaylist.id, trimmed);
                  saveLibraryLabel(`pl_${activePlaylist.id}`, '');
                  onToast(es ? 'Playlist renombrada' : 'Playlist renamed');
                }
              } else if (target.kind === 'album' || target.kind === 'folder') {
                const key = target.kind === 'album' ? `alb_${target.title}` : `fld_${target.title}`;
                setCustomLabels(saveLibraryLabel(key, trimmed));
                onToast(
                  trimmed
                    ? es
                      ? `Nombre actualizado a "${trimmed}"`
                      : `Renamed to "${trimmed}"`
                    : es
                    ? 'Nombre original restaurado'
                    : 'Original name restored'
                );
              }
              setRenameOpen(false);
            }}
            onClose={() => setRenameOpen(false)}
          />,
          document.body
        )}
    </div>
  );
};
