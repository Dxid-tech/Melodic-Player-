import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BellRing,
  Cast,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileAudio,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  FolderSync,
  HardDrive,
  LayoutGrid,
  Library,
  ListEnd,
  ListMusic,
  ListPlus,
  Martini,
  MoreVertical,
  Music2,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Tag,
  Trash2,
  User,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import { LyricoIcon } from './LyricoIcon';
import { FolderTree } from './FolderTree';
import { autoMatchBatchWithLyrico, autoMatchTrackWithLyrico } from '../lib/lyricoEngine';
import type { DuplicateScanResult } from '../lib/dedupeTracks';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { PlaylistSongAdderModal } from './PlaylistSongAdderModal';
import { formatTime, isGenericFallbackCover } from '../lib/importers';
import { triggerBrowserDownload } from '../lib/folderStorage';
import { isAndroidApkRuntime } from '../lib/androidBridge';
import { createTapAndLongPressHandlers } from '../lib/touchGuard';
import { RenameItemModal } from './RenameItemModal';
import {
  LIBRARY_LABELS_EVENT,
  readLibraryLabels,
  saveLibraryLabel,
  summarizeCollectionCharacteristics,
} from '../lib/libraryLabels';
import { resolveLanguage, translate } from '../i18n';
import type {
  ImportedArtist,
  Language,
  LibrarySubtab,
  Playlist,
  RegisteredFolder,
  RemoteCollection,
  SortMode,
  Track,
} from '../types';

interface LibraryViewProps {
  lang: Language;
  subtab: LibrarySubtab;
  sortMode: SortMode;
  sortAsc: boolean;
  allTracks: Track[];
  likedTrackIds: Set<string>;
  offlineDownloads: Track[];
  playlists: Playlist[];
  importedArtists: ImportedArtist[];
  registeredFolders: RegisteredFolder[];
  brokenLocalCount?: number;
  localTracksCount?: number;
  currentTrackId?: string;
  accentColor: string;
  onSubtabChange: (subtab: LibrarySubtab) => void;
  onCycleSort: () => void;
  onToggleAsc: () => void;
  onGoSearch: () => void;
  onCreatePlaylist: () => void;
  onOpenPlusSheet: () => void;
  onTriggerArtistsImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onTriggerAudioFilesImport?: () => void;
  onRescanLocalFolders?: () => void;
  onRecoverLocalTracks?: () => void;
  onReauthorizeFolder?: (folderId: string) => void;
  onRemoveRegisteredFolder: (folderId: string) => void;
  onRemoveLocalTracks: (tracks: Track[]) => void;
  onShuffleAllArtists: () => void;
  onOpenServices: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onRemoveImportedArtist: (artistId: string) => void;
  onOpenContext: (track: Track) => void;
  onToast: (msg: string) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  onAddTrackToPlaylist?: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onCreatePlaylistWithReturn?: (name: string) => Playlist | void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  onToggleSubscribe?: (item: RemoteCollection) => void;
  onClearSubscriptions?: () => void;
  onOpenStreaming?: () => void;
  onPlayNextTracks?: (tracks: Track[]) => void;
  onToggleLike?: (track: Track) => void;
  hiddenAlbumKeys?: Set<string>;
  onHideAlbums?: (albumNames: string[]) => void;
  onUnhideAlbum?: (albumKey: string) => void;
  onRestoreAllHiddenAlbums?: () => void;
  onDeleteAlbums?: (albumNames: string[], tracks: Track[]) => void;
  onDeletePlaylists?: (playlistIds: string[]) => void;
  onRenamePlaylist?: (playlistId: string, name: string) => void;
  duplicateSummary?: DuplicateScanResult;
  onCleanDuplicates?: () => void;
  ytmConnected?: boolean;
  ytmAccountLabel?: string | null;
}

interface ArtistEntry {
  name: string;
  tracks: Track[];
  imported?: ImportedArtist;
}

function getTrackCodecBadge(track: Track): string {
  if (track.codec) {
    const first = track.codec.split('·')[0].trim().toUpperCase();
    if (first) return first.slice(0, 6);
  }
  const m = String(track.mime || '').toLowerCase();
  const s = String(track.src || '').toLowerCase();
  if (m.includes('flac') || /\.flac(\?|$)/i.test(s)) return 'FLAC';
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(s)) return 'MP3';
  if (m.includes('opus') || /\.opus(\?|$)/i.test(s)) return 'OPUS';
  if (m.includes('aac') || m.includes('mp4') || /\.(m4a|aac)(\?|$)/i.test(s)) return 'AAC';
  if (m.includes('ogg') || /\.ogg(\?|$)/i.test(s)) return 'OGG';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(s)) return 'WAV';
  if (track.youtubeId || track.platform === 'youtube') return 'YT';
  if (track.platform === 'radio') return 'LIVE';
  return String(track.platform || 'LOCAL').toUpperCase().slice(0, 6);
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  lang,
  subtab,
  sortMode,
  sortAsc,
  allTracks,
  likedTrackIds,
  offlineDownloads,
  playlists,
  importedArtists,
  registeredFolders,
  brokenLocalCount = 0,
  localTracksCount = 0,
  currentTrackId,
  accentColor,
  onSubtabChange,
  onCycleSort,
  onToggleAsc,
  onGoSearch,
  onCreatePlaylist,
  onOpenPlusSheet,
  onTriggerArtistsImport,
  onTriggerAudioFolderImport,
  onTriggerAudioFilesImport,
  onRescanLocalFolders,
  onRecoverLocalTracks,
  onReauthorizeFolder,
  onRemoveRegisteredFolder,
  onRemoveLocalTracks,
  onShuffleAllArtists,
  onOpenServices,
  onPlayQueue,
  onOpenCollection,
  onRemoveImportedArtist,
  onOpenContext,
  onToast,
  onAddTracksToQueue,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onCreatePlaylistWithReturn,
  subscriptions = [],
  onOpenSubscription,
  onToggleSubscribe,
  onClearSubscriptions,
  onOpenStreaming,
  onPlayNextTracks,
  onToggleLike,
  hiddenAlbumKeys,
  onHideAlbums,
  onUnhideAlbum,
  onRestoreAllHiddenAlbums,
  onDeleteAlbums,
  onDeletePlaylists,
  onRenamePlaylist,
  duplicateSummary,
  onCleanDuplicates,
  ytmConnected = false,
  ytmAccountLabel = null,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [visibleSongsCount, setVisibleSongsCount] = useState(80);
  const [cardFlowMode, setCardFlowMode] = useState<'horizontal' | 'grid'>('grid');
  const [playlistQuery, setPlaylistQuery] = useState('');
  const [adderModalOpen, setAdderModalOpen] = useState(false);
  const [adderPlaylistId, setAdderPlaylistId] = useState<string | null>(null);
  const [songSelectMode, setSongSelectMode] = useState(false);
  const [selectedSongIds, setSelectedSongIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteSongs, setConfirmDeleteSongs] = useState(false);
  const [confirmCleanDuplicates, setConfirmCleanDuplicates] = useState(false);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [confirmDeleteAlbums, setConfirmDeleteAlbums] = useState<{
    names: string[];
    tracks: Track[];
  } | null>(null);
  const [confirmDeletePlaylists, setConfirmDeletePlaylists] = useState<Array<{
    id: string;
    name: string;
    count: number;
  }> | null>(null);
  const [hiddenAlbumsModalOpen, setHiddenAlbumsModalOpen] = useState(false);
  const [collectionSelectMode, setCollectionSelectMode] = useState(false);
  const [selectedCollectionKeys, setSelectedCollectionKeys] = useState<Set<string>>(() => new Set());
  const [subsHeaderMenuOpen, setSubsHeaderMenuOpen] = useState(false);
  const [subMenu, setSubMenu] = useState<RemoteCollection | null>(null);
  const [collectionMenu, setCollectionMenu] = useState<{
    title: string;
    originalTitle?: string;
    cardKey?: string;
    subtitle?: string;
    tracks: Track[];
    cover?: string;
    target: CollectionDetailTarget;
    importedArtistId?: string;
    registeredFolder?: RegisteredFolder;
    removeTracksOnConfirm?: boolean;
  } | null>(null);
  const [confirmMenuDeleteFolder, setConfirmMenuDeleteFolder] = useState(false);
  const [hubCardMenu, setHubCardMenu] = useState<{
    id: string;
    cardKey: string;
    originalLabel: string;
    displayLabel: string;
    onClick: () => void;
  } | null>(null);
  const [videosOnly, setVideosOnly] = useState(false);
  const [cardLabels, setCardLabels] = useState<Record<string, string>>(() => readLibraryLabels());
  const [lyricoActiveId, setLyricoActiveId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<{
    key: string;
    originalLabel: string;
    kind: 'playlist' | 'album' | 'folder' | 'card';
    playlistId?: string;
  } | null>(null);

  useEffect(() => {
    const syncLabels = () => setCardLabels(readLibraryLabels());
    window.addEventListener(LIBRARY_LABELS_EVENT, syncLabels);
    return () => window.removeEventListener(LIBRARY_LABELS_EVENT, syncLabels);
  }, []);

  const isVideoTrack = (t: Track): boolean =>
    Boolean(
      t.youtubeId ||
        t.platform === 'youtube' ||
        /\.(mp4|webm|mkv|mov)(\?|$)/i.test(String(t.src || ''))
    );

  const getCardLabel = (key: string, fallback: string): string => {
    const custom = cardLabels[key];
    return custom && custom.trim() ? custom.trim() : fallback;
  };

  const openRenameDialog = (
    key: string,
    originalLabel: string,
    kind: 'playlist' | 'album' | 'folder' | 'card' = 'card',
    playlistId?: string
  ) => {
    setRenameTarget({ key, originalLabel, kind, playlistId });
  };

  const saveCardLabel = (
    key: string,
    nextValue: string,
    kind: 'playlist' | 'album' | 'folder' | 'card' = 'card',
    playlistId?: string
  ) => {
    const trimmed = nextValue.trim();
    if (kind === 'playlist' && playlistId && onRenamePlaylist && trimmed) {
      onRenamePlaylist(playlistId, trimmed);
      setCardLabels(saveLibraryLabel(key, ''));
      setRenameTarget(null);
      onToast(es ? `Playlist renombrada a "${trimmed}"` : `Playlist renamed to "${trimmed}"`);
      return;
    }
    setCardLabels(saveLibraryLabel(key, trimmed));
    setRenameTarget(null);
    const kindWord =
      kind === 'folder'
        ? es
          ? 'Carpeta'
          : 'Folder'
        : kind === 'album'
        ? es
          ? 'Álbum'
          : 'Album'
        : kind === 'playlist'
        ? 'Playlist'
        : es
        ? 'Acceso'
        : 'Shortcut';
    onToast(
      trimmed
        ? es
          ? `${kindWord} renombrado a "${trimmed}"`
          : `${kindWord} renamed to "${trimmed}"`
        : es
        ? 'Nombre original restaurado'
        : 'Original name restored'
    );
  };

  const handleLyricoTrackSync = async (e: React.MouseEvent, track: Track) => {
    e.stopPropagation();
    if (lyricoActiveId) return;
    setLyricoActiveId(track.id);
    try {
      const res = await autoMatchTrackWithLyrico(track, { forceCover: true, forceLyrics: true });
      const parts = [];
      if (res.coverUpdated) parts.push(es ? 'carátula HD' : 'HD cover');
      if (res.lyricsUpdated) parts.push(es ? 'letra sincronizada' : 'synced lyrics');
      onToast(
        parts.length
          ? es
            ? `Lyrico: ${parts.join(' y ')} aplicadas a "${track.title}"`
            : `Lyrico: ${parts.join(' and ')} applied to "${track.title}"`
          : es
          ? `Lyrico: "${track.title}" ya optimizada con carátula y letra`
          : `Lyrico: "${track.title}" already optimized`
      );
    } catch {
      onToast(es ? 'Lyrico: Error en la búsqueda de metadatos' : 'Lyrico: Metadata search error');
    } finally {
      setLyricoActiveId(null);
    }
  };

  const handleLyricoCollectionSync = async (e: React.MouseEvent, title: string, tracks: Track[]) => {
    e.stopPropagation();
    if (!tracks.length || lyricoActiveId) return;
    setLyricoActiveId(title);
    onToast(
      es
        ? `Lyrico: Sincronizando ${tracks.length} canciones de "${title}"…`
        : `Lyrico: Syncing ${tracks.length} tracks of "${title}"…`
    );
    try {
      const res = await autoMatchBatchWithLyrico(tracks);
      onToast(
        es
          ? `Lyrico: Sincronizadas ${res.total} canciones de "${title}" (${res.coversUpdated} carátulas, ${res.lyricsUpdated} letras)`
          : `Lyrico: Synced ${res.total} tracks of "${title}" (${res.coversUpdated} covers, ${res.lyricsUpdated} lyrics)`
      );
    } catch {
      onToast(es ? 'Lyrico: Error en la sincronización por lotes' : 'Lyrico: Batch sync error');
    } finally {
      setLyricoActiveId(null);
    }
  };

  const handleCreatePlaylistFromTracks = (name: string, tracks: Track[]) => {
    if (!tracks.length) {
      onToast(es ? 'Esta carpeta no tiene pistas para añadir' : 'No tracks in this folder to add');
      return;
    }
    const cleanName = name.trim() || (es ? 'Playlist de carpeta' : 'Folder playlist');
    if (onCreatePlaylistWithReturn && onAddTrackToPlaylist) {
      const created = onCreatePlaylistWithReturn(cleanName);
      if (created && created.id) {
        tracks.forEach((tr) => onAddTrackToPlaylist(created.id, tr));
        onToast(
          es
            ? `Playlist "${cleanName}" creada (${tracks.length} pistas)`
            : `Playlist "${cleanName}" created (${tracks.length} tracks)`
        );
        return;
      }
    }
    onCreatePlaylist();
    onToast(
      es
        ? `Crea la playlist "${cleanName}" para guardar estas ${tracks.length} pistas`
        : `Create playlist "${cleanName}" to save these ${tracks.length} tracks`
    );
  };
  const songsLoadSentinelRef = useRef<HTMLDivElement | null>(null);
  const songsSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleExportLibraryCollectionTxt = async (title: string, tracks: Track[]) => {
    if (!tracks.length) {
      onToast(es ? 'No hay canciones para exportar' : 'No songs to export');
      return;
    }
    const header = `${title}\n${'='.repeat(Math.min(48, title.length || 12))}`;
    const lines = tracks.map((t, idx) => {
      const dur = t.duration > 0 ? formatTime(t.duration) : 'LIVE';
      const albumPart = t.album ? ` · ${t.album}` : '';
      const link = t.youtubeId
        ? ` | https://youtu.be/${t.youtubeId}`
        : /^https?:\/\//i.test(t.src || '')
        ? ` | ${t.src}`
        : '';
      return `${String(idx + 1).padStart(2, '0')}. ${t.artist || (es ? 'Artista' : 'Artist')} - ${t.title}${albumPart} (${dur})${link}`;
    });
    const text = `${header}\n\n${lines.join('\n')}\n`;
    const safeName =
      (title || 'melodic').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'melodic';
    let downloaded = false;
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      triggerBrowserDownload(blob, `${safeName}_canciones.txt`);
      downloaded = true;
    } catch {
      downloaded = false;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Ignore clipboard fallback
    }
    onToast(
      downloaded
        ? es
          ? `Exportadas ${tracks.length} canciones (.txt)`
          : `Exported ${tracks.length} songs (.txt)`
        : es
        ? 'Lista copiada al portapapeles'
        : 'Song list copied to clipboard'
    );
  };
  const subtabs: Array<{ id: LibrarySubtab; label: string }> = [
    { id: 'songs', label: es ? 'Tracks' : 'Tracks' },
    { id: 'artists', label: es ? 'Artistas' : 'Artists' },
    { id: 'subscriptions', label: es ? 'Suscripciones' : 'Subscriptions' },
    { id: 'favorites', label: translate(lang, 'favorites') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'playlists', label: es ? 'Playlists' : 'Playlists' },
    { id: 'folders', label: translate(lang, 'folders') },
    { id: 'genres', label: translate(lang, 'genres') },
    { id: 'explorer', label: translate(lang, 'explorer') },
    { id: 'all', label: translate(lang, 'all') },
  ];

  const sortItems = <T,>(arr: T[], getName: (x: T) => string, getCount: (x: T) => number): T[] => {
    const copy = arr.slice();
    if (sortMode === 'alpha') {
      copy.sort((a, b) => String(getName(a) || '').localeCompare(String(getName(b) || '')));
    } else if (sortMode === 'count') {
      copy.sort((a, b) => getCount(b) - getCount(a));
    }
    if (!sortAsc) copy.reverse();
    return copy;
  };

  const albumsMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const alb = String(t.album || t.platform || 'Singles').trim() || 'Singles';
    if (!albumsMap.has(alb)) albumsMap.set(alb, []);
    albumsMap.get(alb)!.push(t);
  });
  const allAlbumEntries = sortItems([...albumsMap.entries()], (x) => x[0], (x) => x[1].length);
  const hiddenAlbumsSet = hiddenAlbumKeys ?? new Set<string>();
  const sortedAlbums = allAlbumEntries.filter(([name]) => !hiddenAlbumsSet.has(name.trim().toLowerCase()));
  const hiddenAlbumEntries = allAlbumEntries.filter(([name]) => hiddenAlbumsSet.has(name.trim().toLowerCase()));

  const foldersMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const fld = String(t.folder || (t.platform === 'local' ? t.album || 'Local' : String(t.platform || 'LOCAL').toUpperCase())).trim() || 'Music';
    if (!foldersMap.has(fld)) foldersMap.set(fld, []);
    foldersMap.get(fld)!.push(t);
  });
  const sortedFolders = sortItems([...foldersMap.entries()], (x) => x[0], (x) => x[1].length);

  const genresMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const g = String(t.genre || (t.platform === 'radio' ? 'Radio' : 'Electronic')).trim() || 'Electronic';
    if (!genresMap.has(g)) genresMap.set(g, []);
    genresMap.get(g)!.push(t);
  });
  const sortedGenres = sortItems([...genresMap.entries()], (x) => x[0], (x) => x[1].length);

  const artistsMap = new Map<string, ArtistEntry>();
  importedArtists.forEach((imp) => {
    const key = String(imp.name || '').trim().toLowerCase();
    if (!key) return;
    if (!artistsMap.has(key)) {
      artistsMap.set(key, { name: String(imp.name || '').trim(), tracks: [], imported: imp });
    }
  });
  allTracks.forEach((t) => {
    const rawName = String(t.artist || 'Unknown').trim() || 'Unknown';
    const key = rawName.toLowerCase();
    if (!artistsMap.has(key)) {
      artistsMap.set(key, { name: rawName, tracks: [] });
    }
    artistsMap.get(key)!.tracks.push(t);
  });
  const sortedArtists = sortItems(
    [...artistsMap.values()],
    (x) => x.name,
    (x) => x.tracks.length
  );

  const sortedPlaylists = sortItems(playlists, (p) => String(p.name || ''), (p) => (p.tracks || []).length);
  const visibleLibraryPlaylists = playlistQuery.trim()
    ? sortedPlaylists.filter((p) => {
        const q = playlistQuery.trim().toLowerCase();
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.desc || '').toLowerCase().includes(q)
        );
      })
    : sortedPlaylists;

  const sortedSongs = sortItems(allTracks, (t) => String(t.title || ''), (t) => t.duration || 0);
  const videoSongsCount = sortedSongs.filter(isVideoTrack).length;
  const visibleSongs = videosOnly ? sortedSongs.filter(isVideoTrack) : sortedSongs;
  const favoriteTracks = sortedSongs.filter((t) => likedTrackIds.has(t.id));
  const visibleFavoriteTracks = videosOnly ? favoriteTracks.filter(isVideoTrack) : favoriteTracks;

  const sortLabel =
    sortMode === 'recent'
      ? es
        ? 'Añadido recientemente'
        : 'Recently added'
      : sortMode === 'alpha'
      ? 'A-Z'
      : es
      ? 'Cantidad'
      : 'Count';

  useEffect(() => {
    setVisibleSongsCount(80);
    setSongSelectMode(false);
    setSelectedSongIds(new Set());
    setConfirmDeleteSongs(false);
    setConfirmMenuDeleteFolder(false);
    setConfirmClearSubs(false);
    setCollectionSelectMode(false);
    setSelectedCollectionKeys(new Set());
  }, [subtab, sortMode, sortAsc]);

  useEffect(() => {
    const el = songsLoadSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleSongsCount((c) => c + 80);
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [subtab]);

  const TrackListRows = ({ tracks }: { tracks: Track[] }) => {
    const visibleTracks = tracks.slice(0, visibleSongsCount);
    const remaining = Math.max(0, tracks.length - visibleSongsCount);
    const localInList = tracks.filter((t) => t.platform === 'local');
    const allMarked = tracks.length > 0 && tracks.every((t) => selectedSongIds.has(t.id));

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 text-xs text-zinc-400">
          <span className="font-mono-tabular">
            {tracks.length} {translate(lang, 'tracks').toLowerCase()}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {songSelectMode ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteSongs(false);
                    if (allMarked) {
                      setSelectedSongIds(new Set());
                    } else {
                      setSelectedSongIds(new Set(tracks.map((t) => t.id)));
                    }
                  }}
                  className="min-h-[30px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                >
                  {allMarked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  <span>
                    {allMarked
                      ? es
                        ? 'Desmarcar todas'
                        : 'Clear all'
                      : es
                      ? `Marcar todas (${tracks.length})`
                      : `Select all (${tracks.length})`}
                  </span>
                </button>
                {localInList.length > 0 && localInList.length < tracks.length && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteSongs(false);
                      setSelectedSongIds(new Set(localInList.map((t) => t.id)));
                    }}
                    className="min-h-[30px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200"
                  >
                    {es ? `Locales (${localInList.length})` : `Local (${localInList.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSongSelectMode(false);
                    setSelectedSongIds(new Set());
                    setConfirmDeleteSongs(false);
                  }}
                  className="min-w-[30px] min-h-[30px] rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
                  aria-label={es ? 'Cancelar selección' : 'Cancel selection'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSongSelectMode(true);
                      setSelectedSongIds(new Set());
                      setConfirmDeleteSongs(false);
                    }}
                    className="min-h-[30px] px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{es ? 'Seleccionar' : 'Select'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCycleSort}
                  className="inline-flex items-center gap-1.5 text-zinc-200 font-medium hover:text-white pl-1"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{sortLabel}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {songSelectMode && selectedSongIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-rose-200">
              {es
                ? `${selectedSongIds.size} de ${tracks.length} marcadas`
                : `${selectedSongIds.size} of ${tracks.length} selected`}
            </span>
            {confirmDeleteSongs ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const toRemove = tracks.filter((t) => selectedSongIds.has(t.id));
                    onRemoveLocalTracks(toRemove);
                    setSongSelectMode(false);
                    setSelectedSongIds(new Set());
                    setConfirmDeleteSongs(false);
                  }}
                  className="min-h-[32px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
                >
                  {es ? 'Sí, eliminar' : 'Yes, delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSongs(false)}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSongs(true)}
                className="min-h-[32px] px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{es ? `Eliminar (${selectedSongIds.size})` : `Delete (${selectedSongIds.size})`}</span>
              </button>
            )}
          </div>
        )}

        <div className="divide-y divide-white/[0.04]">
          {visibleTracks.map((track, idx) => {
            const active = track.id === currentTrackId;
            const checked = selectedSongIds.has(track.id);
            const badge = getTrackCodecBadge(track);
            const onRowTap = () => {
              if (songSelectMode) {
                setConfirmDeleteSongs(false);
                setSelectedSongIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(track.id)) next.delete(track.id);
                  else next.add(track.id);
                  return next;
                });
              } else {
                onPlayQueue(tracks, idx);
              }
            };
            return (
              <div
                key={`${track.id}_${idx}`}
                role="button"
                tabIndex={0}
                {...createTapAndLongPressHandlers(onRowTap, () => {
                  if (!songSelectMode) onOpenContext(track);
                })}
                className={`flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.04] select-none touch-pan-y ${
                  songSelectMode && checked ? 'bg-rose-500/10' : active ? 'bg-white/[0.06]' : ''
                }`}
              >
                {songSelectMode && (
                  <span className="shrink-0 text-rose-400">
                    {checked ? (
                      <CheckSquare className="w-5 h-5" />
                    ) : (
                      <Square className="w-5 h-5 text-zinc-500" />
                    )}
                  </span>
                )}

                <CoverArt track={track} alt={track.title} className="w-12 h-12 shrink-0" rounded="rounded-xl" zoom />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p
                      className="text-sm font-semibold text-white truncate"
                      style={active && !songSelectMode ? { color: accentColor } : undefined}
                    >
                      {track.title}
                    </p>
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[10px] font-mono-tabular font-bold tracking-wide shrink-0">
                      {badge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ''}
                  </p>
                </div>

                <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">
                  {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                </span>

                {!songSelectMode && (
                  <button
                    type="button"
                    onClick={(e) => void handleLyricoTrackSync(e, track)}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/15 transition-transform active:scale-90 shrink-0"
                    title={es ? 'Lyrico · Sincronizar carátula y letra automática' : 'Lyrico · Auto sync cover & lyrics'}
                    aria-label={es ? `Lyrico: sincronizar ${track.title}` : `Lyrico: sync ${track.title}`}
                  >
                    <LyricoIcon className="w-4 h-4" animating={lyricoActiveId === track.id} />
                  </button>
                )}

                {!songSelectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContext(track);
                    }}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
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
          ref={songsLoadSentinelRef}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            songsSwipeStartRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const st = songsSwipeStartRef.current;
            songsSwipeStartRef.current = null;
            if (!st || e.changedTouches.length !== 1) return;
            const t = e.changedTouches[0];
            const dy = t.clientY - st.y;
            const dx = t.clientX - st.x;
            if (dy < -36 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
              setVisibleSongsCount((c) => c + 80);
            }
          }}
          className="touch-pan-y"
        >
          {remaining > 0 && (
            <div className="h-7 flex items-center justify-center" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
            </div>
          )}
        </div>
      </div>
    );
  };

  if (subtab === 'all') {
    const hubItems: Array<{
      id: string;
      label: string;
      icon: React.ReactNode;
      onClick: () => void;
    }> = [
      {
        id: 'songs',
        label: es ? 'Tracks' : 'Tracks',
        icon: <Music2 className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('songs'),
      },
      {
        id: 'all_artists',
        label: es ? 'Artistas' : 'Artists',
        icon: <Users className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('artists'),
      },
      {
        id: 'subscriptions',
        label: es ? 'Suscripciones' : 'Subscriptions',
        icon: <Bell className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('subscriptions'),
      },
      {
        id: 'favorites',
        label: es ? 'Favoritos' : 'Favorites',
        icon: <LikeStarsIcon className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('favorites'),
      },
      {
        id: 'albums',
        label: es ? 'Álbumes' : 'Albums',
        icon: <Disc3 className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('albums'),
      },
      {
        id: 'playlists',
        label: es ? 'Playlists' : 'Playlists',
        icon: <ListMusic className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('playlists'),
      },
      {
        id: 'folders',
        label: es ? 'Carpetas' : 'Folders',
        icon: <FolderOpen className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('folders'),
      },
      {
        id: 'genres',
        label: es ? 'Géneros' : 'Genres',
        icon: <Tag className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('genres'),
      },
      {
        id: 'album_artists',
        label: es ? 'Artistas del álbum' : 'Album artists',
        icon: <Users className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('artists'),
      },
      {
        id: 'explorer',
        label: es ? 'Archivos' : 'Files',
        icon: <Folder className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => onSubtabChange('explorer'),
      },
      {
        id: 'radios',
        label: es ? 'Radios de internet' : 'Internet radio',
        icon: <Radio className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: () => {
          if (onOpenStreaming) {
            onOpenStreaming();
          } else {
            onSubtabChange('genres');
          }
        },
      },
      {
        id: 'import',
        label: es ? 'Importar' : 'Import',
        icon: <Plus className="w-[26px] h-[26px] shrink-0 mix-neon-icon" strokeWidth={2} />,
        onClick: onOpenPlusSheet,
      },
    ];

    return (
      <div className="space-y-4 sm:space-y-5 pb-6 min-w-0 max-w-full overflow-x-clip">
        {/* Hub Header matching reference */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <Library className="w-6 h-6 shrink-0 mix-neon-icon" strokeWidth={2} />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
              {translate(lang, 'library')}
            </h1>
          </div>

          <div className="mix-neon-chip inline-flex items-center rounded-full p-0.5 shrink-0">
            <button
              type="button"
              onClick={onCycleSort}
              className="min-w-[44px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 transition-all active:scale-95"
              aria-label={sortLabel}
              title={sortLabel}
            >
              <Filter className="w-[21px] h-[21px] mix-neon-icon" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => {
                if (onOpenStreaming) {
                  onOpenStreaming();
                } else {
                  onGoSearch();
                }
              }}
              className="min-w-[44px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 transition-all active:scale-95"
              aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
              title={es ? 'Radios y streaming' : 'Radio & streaming'}
            >
              <Cast className="w-[21px] h-[21px] mix-neon-icon" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Semi-transparent neon border-only category grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {hubItems.map((item, idx) => {
            const cardKey = `hub_${item.id}`;
            const displayLabel = getCardLabel(cardKey, item.label);
            return (
              <div
                key={item.id}
                className="mix-neon-card group relative min-h-[68px] text-left"
                style={{ ['--mix-delay' as string]: `${-(idx * 0.45)}s` }}
              >
                <span className="mix-neon-border-layer" aria-hidden="true">
                  <span className="mix-neon-ring" />
                </span>
                <button
                  type="button"
                  {...createTapAndLongPressHandlers(item.onClick, () =>
                    setHubCardMenu({
                      id: item.id,
                      cardKey,
                      originalLabel: item.label,
                      displayLabel,
                      onClick: item.onClick,
                    })
                  )}
                  className="mix-neon-inner flex items-center gap-3.5 px-4 py-3.5 pr-9 text-left w-full h-full select-none"
                >
                  {item.icon}
                  <span className="text-[14px] font-medium text-white leading-snug line-clamp-2 min-w-0">
                    {displayLabel}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHubCardMenu({
                      id: item.id,
                      cardKey,
                      originalLabel: item.label,
                      displayLabel,
                      onClick: item.onClick,
                    });
                  }}
                  className="absolute top-1.5 right-1.5 z-[4] w-7 h-7 rounded-full bg-black/35 hover:bg-black/65 flex items-center justify-center opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  aria-label={es ? `Más opciones de ${displayLabel}` : `More options for ${displayLabel}`}
                  title={es ? 'Más opciones' : 'More options'}
                >
                  <MoreVertical className="w-3.5 h-3.5 mix-neon-icon" strokeWidth={2} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Local Audio Recovery Alert Banner */}
        {brokenLocalCount > 0 && onRecoverLocalTracks && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {es
                    ? `${brokenLocalCount} audios locales desconectados`
                    : `${brokenLocalCount} disconnected local tracks`}
                </p>
                <p className="text-xs text-zinc-300 truncate">
                  {es
                    ? 'Re-vincula tus MP3 o carpeta para recuperar la reproducción'
                    : 'Re-link your MP3s or folder to restore playback'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRecoverLocalTracks}
              className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{es ? 'Recuperar' : 'Recover'}</span>
            </button>
          </div>
        )}

        {/* Android APK Device Music Scan Banner */}
        {isAndroidApkRuntime() && localTracksCount === 0 && (
          <div className="rounded-2xl bg-zinc-900/90 border border-white/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" style={{ color: accentColor }} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {es ? 'Cargar canciones del dispositivo' : 'Load songs from device'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {es
                    ? 'Escanea tu música local (MP3, FLAC, M4A, OGG)'
                    : 'Scan local music (MP3, FLAC, M4A, OGG)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <FolderSync className="w-3.5 h-3.5" />
              <span>{es ? 'Cargar música' : 'Scan audio'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-6 min-w-0 max-w-full overflow-x-clip">
      {/* Compact Adaptive Header & Controls */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => onSubtabChange('all')}
              className="min-w-[38px] min-h-[38px] -ml-1.5 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-200 hover:text-white shrink-0 transition-colors"
              aria-label={es ? 'Volver a Biblioteca' : 'Back to Library'}
              title={es ? 'Biblioteca' : 'Library'}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate min-w-0">
              {translate(lang, 'library')}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSubtabChange('subscriptions')}
              className={`relative min-w-[36px] min-h-[36px] px-2.5 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                subtab === 'subscriptions'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/10 border-white/10 text-white hover:bg-white/15'
              }`}
              aria-label={es ? 'Suscripciones' : 'Subscriptions'}
              title={es ? 'Suscripciones' : 'Subscriptions'}
            >
              {subscriptions.length > 0 ? (
                <BellRing
                  className="w-3.5 h-3.5 shrink-0"
                  style={subtab === 'subscriptions' ? undefined : { color: accentColor }}
                />
              ) : (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              )}
              {subscriptions.length > 0 && (
                <span className="text-[10px] font-mono-tabular">{subscriptions.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onCreatePlaylist}
              className="min-h-[36px] px-3 rounded-full bg-white/10 border border-white/10 text-white font-semibold text-xs inline-flex items-center gap-1 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{es ? 'Nueva' : 'New'}</span>
              <span className="hidden sm:inline">{translate(lang, 'newPlaylist')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPlusSheet}
              className="min-h-[36px] px-3 rounded-full bg-white text-black font-semibold text-xs inline-flex items-center gap-1 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{translate(lang, 'import')}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onCycleSort}
              className="min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 truncate max-w-[200px]"
            >
              <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{sortLabel}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAsc}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200 shrink-0"
              aria-label="Toggle sort direction"
            >
              {sortAsc ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setCardFlowMode((m) => (m === 'horizontal' ? 'grid' : 'horizontal'))
              }
              className="min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap"
              aria-label={es ? 'Cambiar vista de tarjetas' : 'Toggle card layout'}
              title={es ? 'Desplazamiento lateral / Cuadrícula' : 'Horizontal swipe / Grid'}
            >
              {cardFlowMode === 'horizontal' ? (
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {cardFlowMode === 'horizontal'
                  ? es
                    ? 'Lateral'
                    : 'Swipe'
                  : es
                  ? 'Cuadrícula'
                  : 'Grid'}
              </span>
            </button>

            <button
              type="button"
              onClick={onGoSearch}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200"
              aria-label={translate(lang, 'search')}
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            {sortedArtists.length > 0 && (
              <button
                type="button"
                onClick={onShuffleAllArtists}
                className="min-w-[34px] min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform active:scale-95"
                aria-label={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
                title={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                <span className="hidden sm:inline">{es ? 'Aleatorio' : 'Shuffle'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unified action bar for Albums, Artists & Playlists matching reference */}
      {(subtab === 'albums' || subtab === 'artists' || subtab === 'playlists') && (() => {
        const currentCollections: Array<{ key: string; label: string; tracks: Track[] }> =
          subtab === 'albums'
            ? sortedAlbums.map(([name, list]) => ({ key: `alb_${name}`, label: name, tracks: list }))
            : subtab === 'artists'
            ? sortedArtists.map((e) => ({ key: `art_${e.name.toLowerCase()}`, label: e.name, tracks: e.tracks }))
            : [
                {
                  key: 'pl_favorites',
                  label: translate(lang, 'favorites'),
                  tracks: allTracks.filter((t) => likedTrackIds.has(t.id)),
                },
                {
                  key: 'pl_downloads',
                  label: translate(lang, 'downloads'),
                  tracks: offlineDownloads,
                },
                ...visibleLibraryPlaylists.map((pl) => ({
                  key: `pl_${pl.id}`,
                  label: pl.name,
                  tracks: pl.tracks,
                })),
              ];
        const allFlatTracks = currentCollections.flatMap((c) => c.tracks);
        const headerTitle =
          subtab === 'albums'
            ? sortMode === 'recent'
              ? es
                ? 'Álbumes añadidos recientemente'
                : 'Recently added albums'
              : translate(lang, 'albums')
            : subtab === 'artists'
            ? es
              ? 'Artistas aleatorios'
              : 'Random artists'
            : translate(lang, 'playlists');
        const HeaderIcon = subtab === 'albums' ? Disc3 : subtab === 'artists' ? User : ListMusic;

        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <HeaderIcon className="w-6 h-6 shrink-0 mix-neon-icon" strokeWidth={2} />
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-white truncate">
                  {headerTitle}
                </h2>
              </div>
              <div className="mix-neon-chip inline-flex items-center rounded-full p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={onCycleSort}
                  className="min-w-[40px] min-h-[36px] rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label={sortLabel}
                >
                  <Filter className="w-[18px] h-[18px] mix-neon-icon" />
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenStreaming ? onOpenStreaming() : onGoSearch())}
                  className="min-w-[40px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
                  aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
                >
                  <Cast className="w-[18px] h-[18px] mix-neon-icon" />
                </button>
              </div>
            </div>

            {/* 5-icon evenly spaced toolbar with glowing theme-dynamic intensity */}
            <div className="grid grid-cols-5 items-center justify-items-center py-1">
              <button
                type="button"
                onClick={() => {
                  if (allFlatTracks.length) onPlayQueue(allFlatTracks, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={translate(lang, 'playAll')}
                title={translate(lang, 'playAll')}
              >
                <PlayCircle className="w-[23px] h-[23px] mix-neon-icon" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const flat = allFlatTracks.slice();
                  for (let i = flat.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [flat[i], flat[j]] = [flat[j], flat[i]];
                  }
                  if (flat.length) onPlayQueue(flat, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Aleatorio' : 'Shuffle'}
                title={es ? 'Aleatorio' : 'Shuffle'}
              >
                <Shuffle className="w-[23px] h-[23px] mix-neon-icon" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (allFlatTracks.length) onPlayQueue(allFlatTracks, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Reproducir todo' : 'Replay all'}
                title={es ? 'Reproducir todo' : 'Replay all'}
              >
                <Repeat className="w-[23px] h-[23px] mix-neon-icon" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!allFlatTracks.length) return;
                  if (onPlayNextTracks) {
                    onPlayNextTracks(allFlatTracks);
                  } else {
                    onAddTracksToQueue?.(allFlatTracks);
                  }
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Reproducir siguiente' : 'Play next'}
                title={es ? 'Reproducir siguiente' : 'Play next'}
              >
                <ListEnd className="w-[23px] h-[23px] mix-neon-icon" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nonEmpty = currentCollections.filter((c) => c.tracks.length > 0);
                  if (!nonEmpty.length) return;
                  const picked = nonEmpty[Math.floor(Math.random() * nonEmpty.length)];
                  onPlayQueue(picked.tracks, 0);
                  onToast(es ? `Mix: ${picked.label}` : `Mix: ${picked.label}`);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Mix aleatorio' : 'Random mix'}
                title={es ? 'Mix aleatorio' : 'Random mix'}
              >
                <Martini className="w-[23px] h-[23px] mix-neon-icon" strokeWidth={2} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                {subtab === 'albums' && hiddenAlbumEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHiddenAlbumsModalOpen(true)}
                    className="min-h-[34px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                    <span>
                      {es
                        ? `${hiddenAlbumEntries.length} ${hiddenAlbumEntries.length === 1 ? 'oculto' : 'ocultos'}`
                        : `${hiddenAlbumEntries.length} hidden`}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex items-center justify-end gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setCollectionSelectMode((prev) => {
                      if (prev) setSelectedCollectionKeys(new Set());
                      return !prev;
                    });
                  }}
                  className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                    collectionSelectMode
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                  aria-label={es ? 'Selección múltiple' : 'Multi-select'}
                  title={es ? 'Seleccionar varios' : 'Select multiple'}
                >
                  <CheckSquare className="w-4.5 h-4.5" style={collectionSelectMode ? { color: accentColor } : undefined} />
                </button>
                <button
                  type="button"
                  onClick={() => setCardFlowMode((m) => (m === 'grid' ? 'horizontal' : 'grid'))}
                  className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                  aria-label={es ? 'Cambiar vista' : 'Toggle layout'}
                >
                  <LayoutGrid className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  onClick={onCycleSort}
                  className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                  aria-label={sortLabel}
                >
                  <SlidersHorizontal className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  onClick={onGoSearch}
                  className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                  aria-label={translate(lang, 'search')}
                >
                  <Search className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Segmented Subtabs (edge-to-edge swipeable without scrollbar) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0"
        style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
      >
        {subtabs.map((st) => {
          const active = subtab === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSubtabChange(st.id)}
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-black' : 'bg-[#121215] text-zinc-300 hover:text-white border border-white/[0.06]'
              }`}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {/* Local Audio Recovery Alert Banner */}
      {brokenLocalCount > 0 && onRecoverLocalTracks && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es
                  ? `${brokenLocalCount} audios locales desconectados`
                  : `${brokenLocalCount} disconnected local tracks`}
              </p>
              <p className="text-xs text-zinc-300 truncate">
                {es
                  ? 'Re-vincula tus MP3 o carpeta para recuperar la reproducción sin perder playlists'
                  : 'Re-link your MP3s or folder to restore playback without losing playlists'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRecoverLocalTracks}
            className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
            style={{ backgroundColor: accentColor }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{es ? 'Recuperar reproducción' : 'Recover playback'}</span>
          </button>
        </div>
      )}

      {/* Android APK Device Music Scan Banner */}
      {isAndroidApkRuntime() && localTracksCount === 0 && (
        <div className="rounded-2xl bg-zinc-900/90 border border-white/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Cargar canciones del dispositivo' : 'Load songs from device'}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? 'Escanea tu música local (MP3, FLAC, M4A, OGG) con permiso de audio'
                  : 'Scan local music (MP3, FLAC, M4A, OGG) with audio permission'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onTriggerAudioFolderImport}
            className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
            style={{ backgroundColor: accentColor }}
          >
            <FolderSync className="w-3.5 h-3.5" />
            <span>{es ? 'Cargar música' : 'Scan audio'}</span>
          </button>
        </div>
      )}

      {/* Connect Services Banner */}
      {subtab !== 'explorer' && subtab !== 'folders' && (
        <button
          type="button"
          onClick={onOpenServices}
          className="w-full text-left px-3.5 py-3 rounded-2xl bg-[#121215] hover:bg-[#18181c] border border-white/[0.08] flex items-center justify-between gap-3 transition-colors min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              {ytmConnected ? (
                <Check className="w-4 h-4" style={{ color: accentColor }} />
              ) : (
                <Plus className="w-4 h-4 text-white" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">
                {ytmConnected
                  ? es
                    ? 'YouTube Music conectado'
                    : 'YouTube Music connected'
                  : translate(lang, 'signInHint')}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {ytmConnected
                  ? ytmAccountLabel ||
                    (es ? 'Toca para sincronizar o gestionar servicios' : 'Tap to sync or manage services')
                  : translate(lang, 'signInServices')}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
        </button>
      )}

      {/* Poweramp-style Local Storage Bar on Folders Tab */}
      {subtab === 'folders' && (
        <div className="rounded-2xl bg-[#121215] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Almacenamiento interno y carpetas' : 'Internal storage & folders'}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? `${localTracksCount} pistas locales · MP3, FLAC, M4A, AAC, OGG, WAV, ZIP`
                  : `${localTracksCount} local tracks · MP3, FLAC, M4A, AAC, OGG, WAV, ZIP`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>{es ? 'Añadir carpeta' : 'Add folder'}</span>
            </button>
            {onTriggerAudioFilesImport && (
              <button
                type="button"
                onClick={onTriggerAudioFilesImport}
                className="min-h-[38px] px-3.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <FileAudio className="w-3.5 h-3.5" />
                <span>{es ? 'Elegir MP3s' : 'Pick MP3s'}</span>
              </button>
            )}
            {onRescanLocalFolders && (
              <button
                type="button"
                onClick={onRescanLocalFolders}
                className="min-h-[38px] px-3.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span>{es ? 'Re-escanear' : 'Rescan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setVideosOnly((v) => !v)}
              className={`${videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5`}
            >
              <Video className="w-3.5 h-3.5 mix-neon-icon" />
              <span>{es ? `Vídeos (${videoSongsCount})` : `Videos (${videoSongsCount})`}</span>
            </button>
            {sortedFolders.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const [firstName, firstTracks] = sortedFolders[0];
                  handleCreatePlaylistFromTracks(
                    getCardLabel(`fld_${firstName}`, firstName),
                    firstTracks
                  );
                }}
                className="mix-neon-chip min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ListPlus className="w-3.5 h-3.5 mix-neon-icon" />
                <span>{es ? 'Crear playlist de carpeta' : 'Folder to playlist'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Albums quick actions — clean capsules only */}
      {subtab === 'albums' && (
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          <button
            type="button"
            onClick={onTriggerAudioFolderImport}
            className="mix-neon-chip min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Folder className="w-3.5 h-3.5" />
            <span>{es ? 'Carpeta ordenador' : 'PC folder'}</span>
          </button>
          {onTriggerAudioFilesImport && (
            <button
              type="button"
              onClick={onTriggerAudioFilesImport}
              className="mix-neon-chip min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <FileAudio className="w-3.5 h-3.5" />
              <span>{es ? 'Elegir archivos' : 'Pick files'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (onAddTrackToPlaylist) {
                setAdderPlaylistId(playlists[0]?.id || null);
                setAdderModalOpen(true);
              } else {
                onGoSearch();
              }
            }}
            className="mix-neon-chip min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>{es ? 'Elegir música' : 'Pick music'}</span>
          </button>
          <button
            type="button"
            onClick={() => setVideosOnly((v) => !v)}
            className={`${videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>{es ? `Vídeos (${videoSongsCount})` : `Videos (${videoSongsCount})`}</span>
          </button>
        </div>
      )}

      {/* All Songs List View */}
      {subtab === 'songs' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setVideosOnly(false)}
              className={`${!videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[34px] px-3.5 rounded-full text-xs font-semibold`}
            >
              {es ? `Todo (${sortedSongs.length})` : `All (${sortedSongs.length})`}
            </button>
            <button
              type="button"
              onClick={() => setVideosOnly(true)}
              className={`${videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5`}
            >
              <Video className="w-3.5 h-3.5 mix-neon-icon" />
              <span>{es ? `Vídeos (${videoSongsCount})` : `Videos (${videoSongsCount})`}</span>
            </button>
            {onCleanDuplicates && (
              <button
                type="button"
                onClick={() => {
                  if ((duplicateSummary?.totalRemovable || 0) > 0) {
                    setConfirmCleanDuplicates(true);
                  } else {
                    onCleanDuplicates();
                  }
                }}
                className="min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors ml-auto"
                title={es ? 'Buscar y limpiar canciones duplicadas' : 'Find and clean duplicate tracks'}
              >
                <Sparkles
                  className="w-3.5 h-3.5 shrink-0"
                  style={(duplicateSummary?.totalRemovable || 0) > 0 ? { color: accentColor } : undefined}
                />
                <span>
                  {es
                    ? (duplicateSummary?.totalRemovable || 0) > 0
                      ? `Limpiar duplicados (${duplicateSummary!.totalRemovable})`
                      : 'Limpiar duplicados'
                    : (duplicateSummary?.totalRemovable || 0) > 0
                    ? `Clean duplicates (${duplicateSummary!.totalRemovable})`
                    : 'Clean duplicates'}
                </span>
              </button>
            )}
          </div>
          <TrackListRows tracks={visibleSongs} />
        </div>
      )}

      {/* Favorites List View */}
      {subtab === 'favorites' &&
        (favoriteTracks.length ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVideosOnly(false)}
                className={`${!videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[34px] px-3.5 rounded-full text-xs font-semibold`}
              >
                {es ? `Todo (${favoriteTracks.length})` : `All (${favoriteTracks.length})`}
              </button>
              <button
                type="button"
                onClick={() => setVideosOnly(true)}
                className={`${videosOnly ? 'mix-neon-chip-active' : 'mix-neon-chip'} min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5`}
              >
                <Video className="w-3.5 h-3.5 mix-neon-icon" />
                <span>{es ? `Vídeos (${favoriteTracks.filter(isVideoTrack).length})` : `Videos (${favoriteTracks.filter(isVideoTrack).length})`}</span>
              </button>
            </div>
            <TrackListRows tracks={visibleFavoriteTracks} />
          </div>
        ) : (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/5 py-12 text-center">
            <LikeStarsIcon className="w-9 h-9 text-zinc-600 mx-auto mb-2" />
            <p className="text-sm text-zinc-400">{translate(lang, 'noFavorites')}</p>
          </div>
        ))}

      {/* Explorer View: Poweramp-style Registered Folders (Screenshot 10) */}
      {subtab === 'explorer' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-white">
              {es ? 'Carpetas de música' : 'Music Folders'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {onRescanLocalFolders && (
                <button
                  type="button"
                  onClick={onRescanLocalFolders}
                  className="min-h-[38px] px-3.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  <span>{es ? 'Re-escanear' : 'Rescan'}</span>
                </button>
              )}
              {onTriggerAudioFilesImport && (
                <button
                  type="button"
                  onClick={onTriggerAudioFilesImport}
                  className="min-h-[38px] px-3.5 rounded-full bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <FileAudio className="w-3.5 h-3.5" />
                  <span>{es ? 'Elegir MP3s' : 'Pick Audio'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTriggerAudioFolderImport}
                className="min-h-[38px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                style={{ backgroundColor: accentColor }}
              >
                <Plus className="w-4 h-4" />
                <span>{es ? 'Añadir carpeta' : 'Add Folder'}</span>
              </button>
            </div>
          </div>

          {registeredFolders.length === 0 && sortedFolders.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-white/10 py-10 px-4 flex flex-col items-center justify-center gap-3 text-center">
              <Folder className="w-9 h-9 text-zinc-500" />
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Sin carpetas registradas' : 'No folders registered'}
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  {es
                    ? 'Selecciona una carpeta de tu dispositivo o elige tus archivos MP3 directamente'
                    : 'Select a music folder or pick your local MP3 files directly'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onTriggerAudioFolderImport}
                  className="min-h-[40px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accentColor }}
                >
                  <Folder className="w-4 h-4" />
                  <span>{es ? 'Escanear carpeta' : 'Scan Folder'}</span>
                </button>
                {onTriggerAudioFilesImport && (
                  <button
                    type="button"
                    onClick={onTriggerAudioFilesImport}
                    className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <FileAudio className="w-4 h-4" />
                    <span>{es ? 'Seleccionar MP3s' : 'Pick MP3 Files'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {registeredFolders.map((rf) => {
                const matchedTracks = allTracks.filter((t) =>
                  rf.id === 'msfld_all'
                    ? String(t.storageUri || '').startsWith('mediastore://')
                    :
                    (t.folder || t.album || '').toLowerCase() === rf.name.toLowerCase() ||
                    (t.relativePath || '').toLowerCase().startsWith(`${rf.name.toLowerCase()}/`)
                );
                const countDisplay = matchedTracks.length || rf.trackCount || 0;
                const rfDisplayName = getCardLabel(`rf_${rf.id}`, rf.name);
                const openRfMenu = () => {
                  setConfirmMenuDeleteFolder(false);
                  setCollectionMenu({
                    title: rfDisplayName,
                    originalTitle: rf.name,
                    cardKey: `rf_${rf.id}`,
                    subtitle: `${rf.source} · ${countDisplay} ${translate(lang, 'tracks')}`,
                    tracks: matchedTracks,
                    cover: matchedTracks[0]?.cover,
                    target: {
                      kind: 'folder',
                      title: rfDisplayName,
                      subtitle: rf.source,
                      tracks: matchedTracks,
                    },
                    registeredFolder: rf,
                  });
                };
                return (
                  <div
                    key={rf.id}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(() => {
                      if (rf.needsPermission && onReauthorizeFolder) {
                        onReauthorizeFolder(rf.id);
                      } else if (matchedTracks.length) {
                        onOpenCollection({
                          kind: 'folder',
                          title: rfDisplayName,
                          subtitle: rf.source,
                          tracks: matchedTracks,
                        });
                      } else if (onRecoverLocalTracks) {
                        onRecoverLocalTracks();
                      } else {
                        onToast(es ? 'Carpeta sin pistas cargadas en esta sesión' : 'No loaded tracks in this folder');
                      }
                    }, openRfMenu)}
                    className="rounded-2xl bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors select-none touch-pan-y"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <Folder className="w-5 h-5 text-white fill-white/80" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {rfDisplayName}
                          </p>
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-medium text-zinc-300 shrink-0">
                            {rf.mode === 'handle'
                              ? es
                                ? 'Carpeta'
                                : 'Folder'
                              : 'Local'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 truncate">
                          {rf.source} · {countDisplay} {translate(lang, 'tracks')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rf.needsPermission && onReauthorizeFolder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReauthorizeFolder(rf.id);
                          }}
                          className="min-h-[32px] px-3 rounded-full bg-amber-500/20 border border-amber-400/30 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                        >
                          {es ? 'Re-autorizar' : 'Re-grant'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRfMenu();
                        }}
                        className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center"
                        aria-label={es ? `Más opciones de ${rfDisplayName}` : `More options for ${rfDisplayName}`}
                        title={es ? 'Más opciones' : 'More options'}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </div>
                );
              })}

              {registeredFolders.length === 0 &&
                sortedFolders.map(([folderName, list]) => {
                  const key = `exp_${folderName}`;
                  const displayName = getCardLabel(`fld_${folderName}`, folderName);
                  const openExpMenu = () => {
                    setConfirmMenuDeleteFolder(false);
                    setCollectionMenu({
                      title: displayName,
                      originalTitle: folderName,
                      cardKey: `fld_${folderName}`,
                      subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                      tracks: list,
                      cover: list[0]?.cover,
                      target: { kind: 'folder', title: displayName, tracks: list },
                      removeTracksOnConfirm: true,
                    });
                  };
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      {...createTapAndLongPressHandlers(
                        () => onOpenCollection({ kind: 'folder', title: displayName, tracks: list }),
                        openExpMenu
                      )}
                      className="rounded-2xl bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors select-none touch-pan-y"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                          <Folder className="w-5 h-5 text-white fill-white/80" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                          <p className="text-xs text-zinc-400 truncate">
                            {list.length} {translate(lang, 'tracks')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openExpMenu();
                          }}
                          className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center"
                          aria-label={es ? `Más opciones de ${displayName}` : `More options for ${displayName}`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
          <FolderTree tracks={allTracks} es={es} accentColor={accentColor} onOpenCollection={onOpenCollection} onRemoveTracks={onRemoveLocalTracks} />
        </div>
      )}

      {/* Artist import & shuffle actions (visible in Artists tab) */}
      {subtab === 'artists' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#121215] border border-white/[0.08]">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Todos mis artistas' : 'All my artists'}{' '}
                <span className="text-zinc-400 font-normal font-mono-tabular">· {sortedArtists.length}</span>
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? 'Importa artistas desde CSV, JSON o M3U/M3U8'
                  : 'Import artists from CSV, JSON, or M3U/M3U8'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {sortedArtists.length > 0 && (
              <button
                type="button"
                onClick={onShuffleAllArtists}
                className="min-h-[40px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{es ? 'Aleatorio todos' : 'Shuffle all'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onTriggerArtistsImport}
              className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{es ? 'Importar artistas' : 'Import artists'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Playlist Search & Quick Song Adder (visible in Playlists tab) */}
      {subtab === 'playlists' && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#121215] border border-white/[0.08]">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={playlistQuery}
              onChange={(e) => setPlaylistQuery(e.target.value)}
              placeholder={es ? 'Buscar playlist…' : 'Search playlist…'}
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-zinc-900 border border-white/10 focus:border-white/30 focus:outline-none text-xs sm:text-sm text-white placeholder:text-zinc-500"
            />
            {playlistQuery && (
              <button
                type="button"
                onClick={() => setPlaylistQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                aria-label="Clear playlist search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {onAddTrackToPlaylist && (
            <button
              type="button"
              onClick={() => {
                setAdderPlaylistId(null);
                setAdderModalOpen(true);
              }}
              className="min-h-[40px] px-3.5 rounded-full text-xs font-semibold text-black inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{es ? 'Añadir a playlist' : 'Add to playlist'}</span>
            </button>
          )}
        </div>
      )}

      {/* Subscriptions View */}
      {subtab === 'subscriptions' && (
        <div className="space-y-3">
          {subscriptions.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-white/10 py-14 px-4 flex flex-col items-center justify-center gap-2.5 text-center">
              <Bell className="w-9 h-9 text-zinc-500" />
              <p className="text-sm font-semibold text-white">
                {es ? 'Sin suscripciones todavía' : 'No subscriptions yet'}
              </p>
              <p className="text-xs text-zinc-400 max-w-xs">
                {es
                  ? 'Entra en cualquier artista o cuenta y pulsa Suscribirse para tener acceso rápido aquí y en Inicio.'
                  : 'Open any artist or account and tap Subscribe for quick access here and on Home.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-xs font-mono-tabular text-zinc-400">
                  {subscriptions.length} {es ? 'suscripciones' : 'subscriptions'}
                </span>
                {(onClearSubscriptions || onToggleSubscribe) && (
                  confirmClearSubs ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (onClearSubscriptions) {
                            onClearSubscriptions();
                          } else if (onToggleSubscribe) {
                            subscriptions.forEach((s) => onToggleSubscribe(s));
                          }
                          setConfirmClearSubs(false);
                          setSubsHeaderMenuOpen(false);
                        }}
                        className="min-h-[30px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-[11px] font-bold text-white"
                      >
                        {es ? 'Sí, eliminar todas' : 'Yes, delete all'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearSubs(false);
                          setSubsHeaderMenuOpen(false);
                        }}
                        className="min-h-[30px] px-3 rounded-full bg-white/10 text-[11px] font-semibold text-zinc-200"
                      >
                        {es ? 'Cancelar' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSubsHeaderMenuOpen((v) => !v)}
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
                        aria-label={es ? 'Opciones de suscripciones' : 'Subscription options'}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {subsHeaderMenuOpen && (
                        <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-[#141715]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30">
                          <button
                            type="button"
                            onClick={() => {
                              setSubsHeaderMenuOpen(false);
                              setConfirmClearSubs(true);
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                          >
                            <Bell className="w-4 h-4 shrink-0" />
                            <span>{es ? 'Eliminar todas' : 'Delete all'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0">
                {subscriptions.map((sub) => (
                  <div
                    key={`${sub.kind}_${sub.id}`}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () => onOpenSubscription?.(sub),
                      () => setSubMenu(sub)
                    )}
                    className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                  >
                    <CoverArt
                      src={sub.cover}
                      alt={sub.title}
                      className="w-full h-full"
                      rounded="rounded-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSubMenu(sub);
                      }}
                      className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-white hover:bg-black/90 flex items-center justify-center z-10 transition-colors"
                      aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                      title={es ? 'Opciones' : 'Options'}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                      <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                        {sub.title}
                      </p>
                      <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                        {sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Acceso rápido Cards for Playlists / Folders / Albums / Genres / Artists / All */}
      {subtab !== 'songs' && subtab !== 'favorites' && subtab !== 'explorer' && subtab !== 'subscriptions' && (
        <div
          className={
            cardFlowMode === 'horizontal'
              ? 'grid grid-flow-col grid-rows-2 auto-cols-[9.5rem] sm:auto-cols-[11rem] gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0'
              : subtab === 'albums' || subtab === 'artists' || subtab === 'playlists'
              ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3 min-w-0'
              : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0'
          }
          style={
            cardFlowMode === 'horizontal'
              ? { touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }
              : undefined
          }
        >
          {subtab === 'playlists' && (
            <>
              {/* Favorites Card */}
              {(() => {
                const key = 'pl_favorites';
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () =>
                        collectionSelectMode ? toggleSelect() : onOpenCollection({ kind: 'favorites' }),
                      () => {
                        setConfirmMenuDeleteFolder(false);
                        setCollectionMenu({
                          title: translate(lang, 'favorites'),
                          subtitle: `${likedTrackIds.size} ${translate(lang, 'tracks')}`,
                          tracks: allTracks.filter((t) => likedTrackIds.has(t.id)),
                          target: { kind: 'favorites' },
                        });
                      }
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br from-rose-950/85 via-zinc-900 to-zinc-950 flex items-center justify-center shadow-md ring-1 ring-white/[0.06]">
                      <LikeStarsIcon className="w-10 h-10 text-amber-300" filled />
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollectionMenu({
                            title: translate(lang, 'favorites'),
                            subtitle: `${likedTrackIds.size} ${translate(lang, 'tracks')}`,
                            tracks: allTracks.filter((t) => likedTrackIds.has(t.id)),
                            target: { kind: 'favorites' },
                          });
                        }}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                        aria-label={es ? 'Opciones de favoritos' : 'Favorites options'}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {translate(lang, 'favorites')}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {likedTrackIds.size} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })()}

              {/* Downloads Card */}
              {(() => {
                const key = 'pl_downloads';
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () =>
                        collectionSelectMode ? toggleSelect() : onOpenCollection({ kind: 'downloads' }),
                      () => {
                        setConfirmMenuDeleteFolder(false);
                        setCollectionMenu({
                          title: translate(lang, 'downloads'),
                          subtitle: `${offlineDownloads.length} ${translate(lang, 'tracks')}`,
                          tracks: offlineDownloads,
                          target: { kind: 'downloads' },
                        });
                      }
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br from-amber-950/70 via-zinc-900 to-zinc-950 flex items-center justify-center shadow-md ring-1 ring-white/[0.06]">
                      <Download className="w-10 h-10 text-amber-400" />
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollectionMenu({
                            title: translate(lang, 'downloads'),
                            subtitle: `${offlineDownloads.length} ${translate(lang, 'tracks')}`,
                            tracks: offlineDownloads,
                            target: { kind: 'downloads' },
                          });
                        }}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                        aria-label={es ? 'Opciones de descargas' : 'Downloads options'}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {translate(lang, 'downloads')}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {offlineDownloads.length} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })()}

              {/* User Playlists */}
              {visibleLibraryPlaylists.map((pl) => {
                const key = `pl_${pl.id}`;
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    key={pl.id}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () =>
                        collectionSelectMode
                          ? toggleSelect()
                          : onOpenCollection({ kind: 'playlist', playlistId: pl.id }),
                      () => {
                        setConfirmMenuDeleteFolder(false);
                        const bestCoverTrack = pl.tracks.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || pl.tracks[0];
                        setCollectionMenu({
                          title: getCardLabel(`pl_${pl.id}`, pl.name),
                          originalTitle: pl.name,
                          cardKey: `pl_${pl.id}`,
                          subtitle: `${pl.tracks.length} ${translate(lang, 'tracks')}`,
                          tracks: pl.tracks,
                          cover: bestCoverTrack?.cover,
                          target: { kind: 'playlist', playlistId: pl.id },
                        });
                      }
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06] flex items-center justify-center">
                      {pl.tracks[0] ? (
                        <CoverArt
                          track={pl.tracks.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || pl.tracks[0]}
                          alt={pl.name}
                          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                          rounded="rounded-full"
                        />
                      ) : (
                        <Music2 className="w-10 h-10 text-zinc-500" />
                      )}
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => void handleLyricoCollectionSync(e, pl.name, pl.tracks)}
                          className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-black/60 backdrop-blur-sm text-cyan-400 hover:text-cyan-300 hover:bg-black/85 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all active:scale-90 z-10"
                          title={es ? `Lyrico · Sincronizar playlist ${pl.name}` : `Lyrico · Sync playlist ${pl.name}`}
                          aria-label="Lyrico"
                        >
                          <LyricoIcon className="w-3.5 h-3.5" animating={lyricoActiveId === pl.name} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const bestCoverTrack = pl.tracks.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || pl.tracks[0];
                            setCollectionMenu({
                              title: getCardLabel(`pl_${pl.id}`, pl.name),
                              originalTitle: pl.name,
                              cardKey: `pl_${pl.id}`,
                              subtitle: `${pl.tracks.length} ${translate(lang, 'tracks')}`,
                              tracks: pl.tracks,
                              cover: bestCoverTrack?.cover,
                              target: { kind: 'playlist', playlistId: pl.id },
                            });
                          }}
                          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/60 backdrop-blur-sm text-zinc-100 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                          aria-label={es ? `Opciones de ${pl.name}` : `Options for ${pl.name}`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {getCardLabel(`pl_${pl.id}`, pl.name)}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {pl.tracks.length} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })}
            </>
          )}

          {subtab === 'folders' &&
            sortedFolders
              .filter(([, list]) => !videosOnly || list.some(isVideoTrack))
              .map(([name, list]) => {
                const displayName = getCardLabel(`fld_${name}`, name);
                const videoCount = list.filter(isVideoTrack).length;
                const coverTrack = list.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || list[0];
                return (
                  <div
                    key={`fld_${name}`}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () => onOpenCollection({ kind: 'folder', title: displayName, tracks: list }),
                      () => {
                        setConfirmMenuDeleteFolder(false);
                        setCollectionMenu({
                          title: displayName,
                          originalTitle: name,
                          cardKey: `fld_${name}`,
                          subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                          tracks: list,
                          cover: coverTrack?.cover,
                          target: { kind: 'folder', title: displayName, tracks: list },
                          removeTracksOnConfirm: true,
                        });
                      }
                    )}
                    className="group relative aspect-square snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                    style={cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined}
                  >
                    <CoverArt track={coverTrack} alt={displayName} className="w-full h-full" rounded="rounded-none" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold text-zinc-200 pointer-events-none inline-flex items-center gap-1">
                      <Folder className="w-3 h-3" />
                      {list.length}
                      {videoCount > 0 && (
                        <>
                          <span>·</span>
                          <Video className="w-3 h-3 mix-neon-icon" />
                          <span>{videoCount}</span>
                        </>
                      )}
                    </span>
                    {collectionSelectMode ? null : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => void handleLyricoCollectionSync(e, displayName, list)}
                          className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-black/65 backdrop-blur-sm text-cyan-400 hover:text-cyan-300 hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all active:scale-90 z-10"
                          title={es ? `Lyrico · Sincronizar carpeta ${displayName}` : `Lyrico · Sync folder ${displayName}`}
                          aria-label="Lyrico"
                        >
                          <LyricoIcon className="w-3.5 h-3.5" animating={lyricoActiveId === displayName} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCollectionMenu({
                              title: displayName,
                              originalTitle: name,
                              cardKey: `fld_${name}`,
                              subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                              tracks: list,
                              cover: coverTrack?.cover,
                              target: { kind: 'folder', title: displayName, tracks: list },
                            });
                          }}
                          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                          aria-label={es ? `Opciones de ${displayName}` : `Options for ${displayName}`}
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                      <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                        {displayName}
                      </p>
                      <p className="text-[11px] text-zinc-300 mt-0.5 font-mono-tabular truncate">
                        {list.length} {translate(lang, 'tracks')}
                      </p>
                    </div>
                  </div>
                );
              })}

          {subtab === 'genres' &&
            sortedGenres.map(([name, list]) => {
              const coverTrack = list.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || list[0];
              return (
              <div
                key={`gen_${name}`}
                role="button"
                tabIndex={0}
                {...createTapAndLongPressHandlers(
                  () => onOpenCollection({ kind: 'genre', title: name, tracks: list }),
                  () => {
                    setConfirmMenuDeleteFolder(false);
                    setCollectionMenu({
                      title: name,
                      subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                      tracks: list,
                      cover: coverTrack?.cover,
                      target: { kind: 'genre', title: name, tracks: list },
                    });
                  }
                )}
                className="group relative aspect-square snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                style={cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined}
              >
                <CoverArt track={coverTrack} alt={name} className="w-full h-full" rounded="rounded-none" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollectionMenu({
                      title: name,
                      subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                      tracks: list,
                      cover: coverTrack?.cover,
                      target: { kind: 'genre', title: name, tracks: list },
                    });
                  }}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                  aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
                <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                  <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                    {name}
                  </p>
                  <p className="text-[11px] text-zinc-300 mt-0.5 font-mono-tabular truncate">
                    {list.length} {translate(lang, 'tracks')}
                  </p>
                </div>
              </div>
              );
            })}

          {subtab === 'albums' &&
            sortedAlbums
              .filter(([, list]) => !videosOnly || list.some(isVideoTrack))
              .map(([name, list]) => {
                const displayName = getCardLabel(`alb_${name}`, name);
                const videoCount = list.filter(isVideoTrack).length;
                const coverTrack = list.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || list[0];
                const target: CollectionDetailTarget = {
                  kind: 'album',
                  title: name,
                  artist: list[0]?.artist,
                  cover: coverTrack?.cover,
                  year: list[0]?.year,
                  genre: list[0]?.genre,
                  tracks: list,
                };
                return (
                  <div
                    key={`alb_${name}`}
                    role="button"
                    tabIndex={0}
                    {...createTapAndLongPressHandlers(
                      () => {
                        if (collectionSelectMode) {
                          setSelectedCollectionKeys((prev) => {
                            const next = new Set(prev);
                            const k = `alb_${name}`;
                            if (next.has(k)) next.delete(k);
                            else next.add(k);
                            return next;
                          });
                        } else {
                          onOpenCollection(target);
                        }
                      },
                      () => {
                        setConfirmMenuDeleteFolder(false);
                        setCollectionMenu({
                          title: displayName,
                          originalTitle: name,
                          cardKey: `alb_${name}`,
                          subtitle: `${list[0]?.artist || ''} · ${list.length} ${translate(lang, 'tracks')}`,
                          tracks: list,
                          cover: coverTrack?.cover,
                          target,
                        });
                      }
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selectedCollectionKeys.has(`alb_${name}`)
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selectedCollectionKeys.has(`alb_${name}`)
                        ? { backgroundColor: `${accentColor}30` }
                        : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06] relative">
                      <CoverArt track={coverTrack} alt={displayName} className="w-full h-full group-hover:scale-105 transition-transform duration-300" rounded="rounded-full" />
                      {videoCount > 0 && (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-black/75 border border-white/15 inline-flex items-center gap-0.5 text-[9px] font-bold text-white">
                          <Video className="w-2.5 h-2.5 mix-neon-icon" />
                          {videoCount}
                        </span>
                      )}
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selectedCollectionKeys.has(`alb_${name}`)
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selectedCollectionKeys.has(`alb_${name}`) && (
                          <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />
                        )}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => void handleLyricoCollectionSync(e, name, list)}
                          className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-cyan-400 hover:text-cyan-300 hover:bg-black/85 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all active:scale-90 z-10"
                          title={es ? `Lyrico · Sincronizar álbum ${displayName}` : `Lyrico · Sync album ${displayName}`}
                          aria-label="Lyrico"
                        >
                          <LyricoIcon className="w-3.5 h-3.5" animating={lyricoActiveId === name} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCollectionMenu({
                              title: displayName,
                              originalTitle: name,
                              cardKey: `alb_${name}`,
                              subtitle: `${list[0]?.artist || ''} · ${list.length} ${translate(lang, 'tracks')}`,
                              tracks: list,
                              cover: coverTrack?.cover,
                              target,
                            });
                          }}
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                          aria-label={es ? `Opciones de ${displayName}` : `Options for ${displayName}`}
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight">
                      {list[0]?.artist || `${list.length} ${translate(lang, 'tracks')}`}
                    </p>
                  </div>
                );
              })}

          {subtab === 'artists' &&
            sortedArtists.map((entry) => {
              const { name, tracks: list, imported } = entry;
              const coverTrack = list.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || list[0];
              const previewCover =
                imported?.cover && !isGenericFallbackCover(imported.cover)
                  ? imported.cover
                  : coverTrack?.cover || imported?.cover;
              const artKey = `art_${name.toLowerCase()}`;
              const selected = selectedCollectionKeys.has(artKey);
              const target: CollectionDetailTarget = {
                kind: 'artist',
                title: name,
                cover: previewCover,
                genre: imported?.genre,
                tracks: list,
              };
              return (
                <div
                  key={artKey}
                  role="button"
                  tabIndex={0}
                  {...createTapAndLongPressHandlers(
                    () => {
                      if (collectionSelectMode) {
                        setSelectedCollectionKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(artKey)) next.delete(artKey);
                          else next.add(artKey);
                          return next;
                        });
                      } else {
                        onOpenCollection(target);
                      }
                    },
                    () => {
                      setConfirmMenuDeleteFolder(false);
                      setCollectionMenu({
                        title: name,
                        subtitle:
                          list.length > 0
                            ? `${list.length} ${translate(lang, 'tracks')}`
                            : imported?.genre || (es ? 'Ver perfil' : 'View profile'),
                        tracks: list,
                        cover: previewCover,
                        target,
                        importedArtistId: imported?.id,
                      });
                    }
                  )}
                  className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                    selected
                      ? 'border-white/20'
                      : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                  }`}
                  style={{
                    ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                    ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                  }}
                >
                  <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06] flex items-center justify-center">
                    {coverTrack ? (
                      <CoverArt track={coverTrack} alt={name} className="w-full h-full group-hover:scale-105 transition-transform duration-300" rounded="rounded-full" />
                    ) : previewCover ? (
                      <img
                        src={previewCover}
                        alt={name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <User className="w-10 h-10 text-zinc-400" strokeWidth={1.6} />
                    )}
                  </div>

                  {collectionSelectMode ? (
                    <span
                      className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                      style={
                        selected
                          ? { backgroundColor: accentColor, borderColor: accentColor }
                          : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                      }
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollectionMenu({
                          title: name,
                          subtitle:
                            list.length > 0
                              ? `${list.length} ${translate(lang, 'tracks')}`
                              : imported?.genre || (es ? 'Ver perfil' : 'View profile'),
                          tracks: list,
                          cover: previewCover,
                          target,
                          importedArtistId: imported?.id,
                        });
                      }}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                      aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                    {name}
                  </p>
                </div>
              );
            })}
        </div>
      )}

      {/* Three-dots / Long-press Characteristics & Options Sheet for Library Collection Cards */}
      {collectionMenu && (() => {
        const menuChars = summarizeCollectionCharacteristics(collectionMenu.tracks, es);
        const menuKindLabel =
          collectionMenu.target.kind === 'folder'
            ? es
              ? 'Carpeta'
              : 'Folder'
            : collectionMenu.target.kind === 'album'
            ? es
              ? 'Álbum'
              : 'Album'
            : collectionMenu.target.kind === 'playlist'
            ? 'Playlist'
            : collectionMenu.target.kind === 'artist'
            ? es
              ? 'Artista'
              : 'Artist'
            : collectionMenu.target.kind === 'genre'
            ? es
              ? 'Género'
              : 'Genre'
            : collectionMenu.target.kind === 'favorites'
            ? translate(lang, 'favorites')
            : translate(lang, 'downloads');
        return (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => {
            setCollectionMenu(null);
            setConfirmMenuDeleteFolder(false);
          }}
        >
          <div
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 pb-2.5 border-b border-white/10">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10 flex items-center justify-center">
                {collectionMenu.tracks[0] || collectionMenu.cover ? (
                  <CoverArt
                    track={collectionMenu.tracks[0]}
                    src={collectionMenu.cover}
                    alt={collectionMenu.title}
                    className="w-full h-full"
                    rounded="rounded-2xl"
                  />
                ) : collectionMenu.target.kind === 'folder' ? (
                  <Folder className="w-7 h-7" style={{ color: accentColor }} />
                ) : (
                  <Music2 className="w-7 h-7 text-zinc-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {menuKindLabel}
                </p>
                <p className="text-sm font-bold text-white truncate">{collectionMenu.title}</p>
                {collectionMenu.subtitle && (
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{collectionMenu.subtitle}</p>
                )}
                {menuChars.trackCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1 mt-2">
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                      {menuChars.trackCount} {es ? 'pistas' : 'tracks'}
                    </span>
                    {menuChars.totalDurationLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                        {menuChars.totalDurationLabel}
                      </span>
                    )}
                    {menuChars.totalSizeLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                        {menuChars.totalSizeLabel}
                      </span>
                    )}
                    {menuChars.yearLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                        {menuChars.yearLabel}
                      </span>
                    )}
                    {menuChars.genreLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200">
                        {menuChars.genreLabel}
                      </span>
                    )}
                    {menuChars.codecSummary.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 rounded-md bg-sky-500/15 text-[10px] font-bold text-sky-300 font-mono-tabular"
                      >
                        {c}
                      </span>
                    ))}
                    {menuChars.videoCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200">
                        {menuChars.videoCount} {es ? 'vídeos' : 'videos'}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCollectionMenu(null);
                  setConfirmMenuDeleteFolder(false);
                }}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const target = collectionMenu.target;
                setCollectionMenu(null);
                onOpenCollection(target);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
            </button>

            {collectionMenu.tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const list = collectionMenu.tracks;
                    setCollectionMenu(null);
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
                    const list = [...collectionMenu.tracks].sort(() => Math.random() - 0.5);
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Reproducir en aleatorio' : 'Shuffle play'}</span>
                </button>

                {onAddTracksToQueue && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = collectionMenu.tracks;
                      setCollectionMenu(null);
                      onAddTracksToQueue(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'toQueue')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const item = collectionMenu;
                    setCollectionMenu(null);
                    void handleExportLibraryCollectionTxt(item.title, item.tracks);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Exportar canciones (.txt)' : 'Export songs (.txt)'}</span>
                </button>

                {collectionMenu.tracks.some(isVideoTrack) && (
                  <button
                    type="button"
                    onClick={() => {
                      const videos = collectionMenu.tracks.filter(isVideoTrack);
                      const title = collectionMenu.title;
                      setCollectionMenu(null);
                      onOpenCollection({
                        kind: 'folder',
                        title: `${title} · ${es ? 'Vídeos' : 'Videos'}`,
                        tracks: videos,
                      });
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <Video className="w-4 h-4 shrink-0 mix-neon-icon" />
                    <span>
                      {es
                        ? `Ver vídeos (${collectionMenu.tracks.filter(isVideoTrack).length})`
                        : `View videos (${collectionMenu.tracks.filter(isVideoTrack).length})`}
                    </span>
                  </button>
                )}

                {collectionMenu.target.kind !== 'playlist' && (
                  <button
                    type="button"
                    onClick={() => {
                      const title = collectionMenu.title;
                      const list = collectionMenu.tracks;
                      setCollectionMenu(null);
                      handleCreatePlaylistFromTracks(title, list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListMusic className="w-4 h-4 shrink-0 mix-neon-icon" />
                    <span>{es ? 'Crear playlist con estas pistas' : 'Create playlist from tracks'}</span>
                  </button>
                )}
              </>
            )}

            {collectionMenu.cardKey && (
              <button
                type="button"
                onClick={() => {
                  const key = collectionMenu.cardKey!;
                  const original = collectionMenu.originalTitle || collectionMenu.title;
                  const target = collectionMenu.target;
                  const renameKind =
                    target.kind === 'playlist'
                      ? 'playlist'
                      : target.kind === 'album'
                      ? 'album'
                      : target.kind === 'folder'
                      ? 'folder'
                      : 'card';
                  const plId = target.kind === 'playlist' ? target.playlistId : undefined;
                  setCollectionMenu(null);
                  setConfirmMenuDeleteFolder(false);
                  openRenameDialog(key, original, renameKind, plId);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
              >
                <Pencil className="w-4 h-4 shrink-0 mix-neon-icon" />
                <span>
                  {collectionMenu.target.kind === 'folder'
                    ? es
                      ? 'Cambiar nombre de carpeta'
                      : 'Rename folder'
                    : collectionMenu.target.kind === 'album'
                    ? es
                      ? 'Cambiar nombre de álbum'
                      : 'Rename album'
                    : collectionMenu.target.kind === 'playlist'
                    ? es
                      ? 'Cambiar nombre de playlist'
                      : 'Rename playlist'
                    : es
                    ? 'Cambiar nombre'
                    : 'Rename'}
                </span>
              </button>
            )}

            {collectionMenu.registeredFolder?.needsPermission && onReauthorizeFolder && (
              <button
                type="button"
                onClick={() => {
                  const rfId = collectionMenu.registeredFolder!.id;
                  setCollectionMenu(null);
                  setConfirmMenuDeleteFolder(false);
                  onReauthorizeFolder(rfId);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-amber-500/15 text-sm font-medium text-amber-300 flex items-center gap-3 text-left transition-colors"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>{es ? 'Re-autorizar carpeta' : 'Re-grant folder access'}</span>
              </button>
            )}

            {(collectionMenu.registeredFolder || collectionMenu.removeTracksOnConfirm) && (
              confirmMenuDeleteFolder ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30">
                  <span className="text-xs font-semibold text-rose-200">
                    {es
                      ? `¿Eliminar (${collectionMenu.tracks.length} pistas)?`
                      : `Delete (${collectionMenu.tracks.length} tracks)?`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (collectionMenu.tracks.length) {
                          onRemoveLocalTracks(collectionMenu.tracks);
                        }
                        if (collectionMenu.registeredFolder) {
                          onRemoveRegisteredFolder(collectionMenu.registeredFolder.id);
                        }
                        setConfirmMenuDeleteFolder(false);
                        setCollectionMenu(null);
                      }}
                      className="min-h-[32px] px-3 rounded-full bg-rose-500 text-xs font-bold text-white"
                    >
                      {es ? 'Sí' : 'Yes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMenuDeleteFolder(false)}
                      className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
                    >
                      {es ? 'No' : 'No'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmMenuDeleteFolder(true)}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>{es ? 'Eliminar carpeta y canciones' : 'Delete folder & songs'}</span>
                </button>
              )
            )}

            {collectionMenu.target.kind === 'playlist' && (
              <>
                {onAddTrackToPlaylist && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = collectionMenu.target;
                      setCollectionMenu(null);
                      if (target.kind === 'playlist') {
                        setAdderPlaylistId(target.playlistId);
                        setAdderModalOpen(true);
                      }
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <Plus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span>{es ? 'Buscar y añadir canciones' : 'Search & add songs'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const target = collectionMenu.target;
                    setCollectionMenu(null);
                    if (target.kind === 'playlist') {
                      setCollectionSelectMode(true);
                      setSelectedCollectionKeys(new Set([`pl_${target.playlistId}`]));
                    }
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <CheckSquare className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Seleccionar playlists' : 'Select playlists'}</span>
                </button>

                {onDeletePlaylists && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = collectionMenu.target;
                      const title = collectionMenu.title;
                      const count = collectionMenu.tracks.length;
                      setCollectionMenu(null);
                      if (target.kind === 'playlist') {
                        setConfirmDeletePlaylists([{ id: target.playlistId, name: title, count }]);
                      }
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{es ? 'Eliminar playlist' : 'Delete playlist'}</span>
                  </button>
                )}
              </>
            )}

            {collectionMenu.target.kind === 'album' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const albumTitle = collectionMenu.title;
                    setCollectionMenu(null);
                    setCollectionSelectMode(true);
                    setSelectedCollectionKeys(new Set([`alb_${albumTitle}`]));
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <CheckSquare className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Seleccionar álbumes' : 'Select albums'}</span>
                </button>

                {onHideAlbums && (
                  <button
                    type="button"
                    onClick={() => {
                      const albumTitle = collectionMenu.title;
                      setCollectionMenu(null);
                      onHideAlbums([albumTitle]);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-zinc-100 flex items-center gap-3 text-left transition-colors"
                  >
                    <EyeOff className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{es ? 'Ocultar álbum' : 'Hide album'}</span>
                  </button>
                )}

                {onDeleteAlbums && (
                  <button
                    type="button"
                    onClick={() => {
                      const albumTitle = collectionMenu.title;
                      const list = collectionMenu.tracks;
                      setCollectionMenu(null);
                      setConfirmDeleteAlbums({ names: [albumTitle], tracks: list });
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{es ? 'Eliminar álbum de biblioteca' : 'Remove album from library'}</span>
                  </button>
                )}
              </>
            )}

            {collectionMenu.importedArtistId && (
              <button
                type="button"
                onClick={() => {
                  const id = collectionMenu.importedArtistId!;
                  setCollectionMenu(null);
                  onRemoveImportedArtist(id);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>{translate(lang, 'remove')}</span>
              </button>
            )}
          </div>
        </div>
        );
      })()}

      {hubCardMenu && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setHubCardMenu(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {es ? 'Acceso rápido' : 'Library shortcut'}
                </p>
                <p className="text-sm font-bold text-white truncate">{hubCardMenu.displayLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setHubCardMenu(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                const fn = hubCardMenu.onClick;
                setHubCardMenu(null);
                fn();
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{es ? 'Abrir sección' : 'Open section'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const key = hubCardMenu.cardKey;
                const orig = hubCardMenu.originalLabel;
                setHubCardMenu(null);
                openRenameDialog(key, orig, 'card');
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <Pencil className="w-4 h-4 shrink-0 mix-neon-icon" />
              <span>{es ? 'Cambiar nombre' : 'Rename'}</span>
            </button>
          </div>
        </div>
      )}

      {subMenu && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[3px] p-3 sm:p-4"
          onClick={() => setSubMenu(null)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] bg-[#141715]/92 backdrop-blur-2xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.8)] p-3 space-y-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-2 pb-2.5 mb-1 border-b border-white/10">
              <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                <CoverArt
                  src={subMenu.cover}
                  alt={subMenu.title}
                  className="w-full h-full"
                  rounded="rounded-xl"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{subMenu.title}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {subMenu.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const sub = subMenu;
                setSubMenu(null);
                onOpenSubscription?.(sub);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{es ? 'Abrir colección' : 'Open collection'}</span>
            </button>

            {onToggleSubscribe && (
              <button
                type="button"
                onClick={() => {
                  const sub = subMenu;
                  setSubMenu(null);
                  onToggleSubscribe(sub);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
              >
                <Bell className="w-4 h-4 shrink-0" />
                <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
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
          playlists={sortedPlaylists}
          allTracks={allTracks}
          initialPlaylistId={adderPlaylistId}
          onClose={() => setAdderModalOpen(false)}
          onAddTrackToPlaylist={onAddTrackToPlaylist}
          onRemoveTrackFromPlaylist={onRemoveTrackFromPlaylist}
          onCreatePlaylist={onCreatePlaylistWithReturn}
        />
      )}

      {/* Rename Folder / Album / Playlist / Card Modal */}
      <RenameItemModal
        isOpen={Boolean(renameTarget)}
        es={es}
        title={
          renameTarget?.kind === 'folder'
            ? es
              ? 'Cambiar nombre de carpeta'
              : 'Rename folder'
            : renameTarget?.kind === 'album'
            ? es
              ? 'Cambiar nombre de álbum'
              : 'Rename album'
            : renameTarget?.kind === 'playlist'
            ? es
              ? 'Cambiar nombre de playlist'
              : 'Rename playlist'
            : es
            ? 'Cambiar nombre'
            : 'Rename'
        }
        description={
          renameTarget?.kind === 'playlist'
            ? es
              ? 'Actualiza el nombre de tu playlist conservando todas sus canciones.'
              : 'Updates your playlist name while keeping all its songs.'
            : es
            ? 'Conserva todas sus canciones, vídeos, carátulas y función original.'
            : 'Keeps all tracks, videos, covers, and original function.'
        }
        initialValue={
          renameTarget ? getCardLabel(renameTarget.key, renameTarget.originalLabel) : ''
        }
        placeholder={renameTarget?.originalLabel}
        accentColor={accentColor}
        canRestore={Boolean(renameTarget && renameTarget.kind !== 'playlist' && cardLabels[renameTarget.key])}
        onRestore={() => {
          if (renameTarget) saveCardLabel(renameTarget.key, '', renameTarget.kind, renameTarget.playlistId);
        }}
        onSave={(next) => {
          if (renameTarget) saveCardLabel(renameTarget.key, next, renameTarget.kind, renameTarget.playlistId);
        }}
        onClose={() => setRenameTarget(null)}
      />
      {/* Floating Multi-Select Accent Pill Action Bar matching reference */}
      {collectionSelectMode && (subtab === 'albums' || subtab === 'artists' || subtab === 'playlists') && (() => {
        const allItems: Array<{ key: string; tracks: Track[] }> =
          subtab === 'albums'
            ? sortedAlbums.map(([name, list]) => ({ key: `alb_${name}`, tracks: list }))
            : subtab === 'artists'
            ? sortedArtists.map((e) => ({ key: `art_${e.name.toLowerCase()}`, tracks: e.tracks }))
            : [
                { key: 'pl_favorites', tracks: allTracks.filter((t) => likedTrackIds.has(t.id)) },
                { key: 'pl_downloads', tracks: offlineDownloads },
                ...visibleLibraryPlaylists.map((pl) => ({ key: `pl_${pl.id}`, tracks: pl.tracks })),
              ];
        const selectedTracks = allItems
          .filter((i) => selectedCollectionKeys.has(i.key))
          .flatMap((i) => i.tracks);
        const totalItems = allItems.length;
        const selectedCount = selectedCollectionKeys.size;

        return (
          <div className="fixed inset-x-0 bottom-[calc(var(--safe-bottom)+132px)] lg:bottom-24 z-[65] flex justify-center px-3 pointer-events-none">
            <div
              className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-full shadow-2xl border border-black/15 max-w-full"
              style={{ backgroundColor: accentColor }}
            >
              <button
                type="button"
                onClick={() => {
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full bg-black/85 text-white flex items-center justify-center shrink-0 active:scale-95 transition-transform"
                aria-label={es ? 'Salir de selección' : 'Exit selection'}
              >
                <X className="w-4 h-4" />
              </button>

              <span className="px-2 text-xs font-bold text-[#070708] font-mono-tabular whitespace-nowrap border-r border-black/20">
                {selectedCount}/{totalItems}
              </span>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  onPlayQueue(selectedTracks, 0);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={translate(lang, 'playAll')}
              >
                <Play className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  if (onPlayNextTracks) {
                    onPlayNextTracks(selectedTracks);
                  } else {
                    onAddTracksToQueue?.(selectedTracks);
                  }
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={es ? 'Reproducir siguiente' : 'Play next'}
              >
                <ListEnd className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  onAddTracksToQueue?.(selectedTracks);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={es ? 'Añadir a la cola' : 'Add to queue'}
              >
                <ListPlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  if (onToggleLike) {
                    let added = 0;
                    for (const t of selectedTracks) {
                      if (!likedTrackIds.has(t.id)) {
                        onToggleLike(t);
                        added++;
                      }
                    }
                    onToast(
                      added > 0
                        ? es
                          ? `${added} añadidas a favoritos`
                          : `${added} added to favorites`
                        : es
                        ? 'Ya están en favoritos'
                        : 'Already in favorites'
                    );
                  }
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={translate(lang, 'favorites')}
              >
                <LikeStarsIcon className="w-4 h-4" filled />
              </button>

              {subtab === 'albums' && onHideAlbums && (
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => {
                    const albumNames = sortedAlbums
                      .filter(([name]) => selectedCollectionKeys.has(`alb_${name}`))
                      .map(([name]) => name);
                    if (!albumNames.length) return;
                    onHideAlbums(albumNames);
                    setCollectionSelectMode(false);
                    setSelectedCollectionKeys(new Set());
                  }}
                  className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                  aria-label={es ? 'Ocultar seleccionados' : 'Hide selected'}
                  title={es ? 'Ocultar' : 'Hide'}
                >
                  <EyeOff className="w-4 h-4" />
                </button>
              )}

              {subtab === 'albums' && onDeleteAlbums && (
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => {
                    const selectedEntries = sortedAlbums.filter(([name]) =>
                      selectedCollectionKeys.has(`alb_${name}`)
                    );
                    if (!selectedEntries.length) return;
                    const names = selectedEntries.map(([name]) => name);
                    const tracks = selectedEntries.flatMap(([, list]) => list);
                    setConfirmDeleteAlbums({ names, tracks });
                  }}
                  className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                  aria-label={es ? 'Eliminar seleccionados' : 'Delete selected'}
                  title={es ? 'Eliminar' : 'Delete'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              {subtab === 'playlists' && onDeletePlaylists && (() => {
                const selectedPlaylists = visibleLibraryPlaylists.filter((pl) =>
                  selectedCollectionKeys.has(`pl_${pl.id}`)
                );
                return (
                  <button
                    type="button"
                    disabled={selectedPlaylists.length === 0}
                    onClick={() => {
                      if (!selectedPlaylists.length) return;
                      setConfirmDeletePlaylists(
                        selectedPlaylists.map((pl) => ({
                          id: pl.id,
                          name: getCardLabel(`pl_${pl.id}`, pl.name),
                          count: pl.tracks.length,
                        }))
                      );
                    }}
                    className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                    aria-label={es ? 'Eliminar playlists seleccionadas' : 'Delete selected playlists'}
                    title={es ? 'Eliminar playlists' : 'Delete playlists'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => {
                  if (selectedCount === totalItems) {
                    setSelectedCollectionKeys(new Set());
                  } else {
                    setSelectedCollectionKeys(new Set(allItems.map((i) => i.key)));
                  }
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 flex items-center justify-center shrink-0"
                aria-label={selectedCount === totalItems ? (es ? 'Desmarcar todo' : 'Clear all') : (es ? 'Marcar todo' : 'Select all')}
                title={selectedCount === totalItems ? (es ? 'Desmarcar todo' : 'Clear all') : (es ? 'Marcar todo' : 'Select all')}
              >
                <CheckSquare className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Hidden Albums Manager Modal */}
      {hiddenAlbumsModalOpen && (
        <div
          className="fixed inset-0 z-[98] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setHiddenAlbumsModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-3 shadow-2xl max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <EyeOff className="w-4.5 h-4.5 shrink-0" style={{ color: accentColor }} />
                <h3 className="text-sm font-bold text-white truncate">
                  {es ? 'Álbumes ocultos' : 'Hidden albums'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHiddenAlbumsModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-1.5 flex-1 min-h-0">
              {hiddenAlbumEntries.length === 0 ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  {es ? 'No hay álbumes ocultos' : 'No hidden albums'}
                </p>
              ) : (
                hiddenAlbumEntries.map(([name, list]) => (
                  <div
                    key={`hidden_alb_${name}`}
                    className="flex items-center gap-3 p-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]"
                  >
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                      <CoverArt
                        track={list.find((t) => t?.cover && !isGenericFallbackCover(t.cover)) || list[0]}
                        alt={name}
                        className="w-full h-full"
                        rounded="rounded-xl"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {list[0]?.artist ? `${list[0].artist} · ` : ''}
                        {list.length} {translate(lang, 'tracks')}
                      </p>
                    </div>
                    {onUnhideAlbum && (
                      <button
                        type="button"
                        onClick={() => {
                          onUnhideAlbum(name);
                          if (hiddenAlbumEntries.length <= 1) setHiddenAlbumsModalOpen(false);
                        }}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white/10 hover:bg-white/20 text-white shrink-0"
                      >
                        {es ? 'Mostrar' : 'Show'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {hiddenAlbumEntries.length > 0 && onRestoreAllHiddenAlbums && (
              <button
                type="button"
                onClick={() => {
                  onRestoreAllHiddenAlbums();
                  setHiddenAlbumsModalOpen(false);
                }}
                className="w-full py-2.5 rounded-2xl text-xs font-bold text-[#070708] transition-transform active:scale-[0.99]"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Mostrar todos los álbumes ocultos' : 'Show all hidden albums'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Confirm Delete Albums Modal */}
      {confirmDeleteAlbums && onDeleteAlbums && (
        <div
          className="fixed inset-0 z-[99] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteAlbums(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">
                {confirmDeleteAlbums.names.length === 1
                  ? es
                    ? `¿Eliminar "${confirmDeleteAlbums.names[0]}"?`
                    : `Remove "${confirmDeleteAlbums.names[0]}"?`
                  : es
                  ? `¿Eliminar ${confirmDeleteAlbums.names.length} álbumes?`
                  : `Remove ${confirmDeleteAlbums.names.length} albums?`}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {es
                  ? `Se quitarán ${confirmDeleteAlbums.tracks.length} pistas de la biblioteca de Melodic. No se borrarán archivos de tu dispositivo.`
                  : `${confirmDeleteAlbums.tracks.length} tracks will be removed from Melodic's library. Files on your device won't be deleted.`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAlbums(null)}
                className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteAlbums;
                  setConfirmDeleteAlbums(null);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                  onDeleteAlbums(target.names, target.tracks);
                }}
                className="flex-1 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
              >
                {es ? 'Eliminar' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Playlists Modal */}
      {confirmDeletePlaylists && onDeletePlaylists && (
        <div
          className="fixed inset-0 z-[99] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDeletePlaylists(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">
                {confirmDeletePlaylists.length === 1
                  ? es
                    ? `¿Eliminar "${confirmDeletePlaylists[0].name}"?`
                    : `Delete "${confirmDeletePlaylists[0].name}"?`
                  : es
                  ? `¿Eliminar ${confirmDeletePlaylists.length} playlists?`
                  : `Delete ${confirmDeletePlaylists.length} playlists?`}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {es
                  ? confirmDeletePlaylists.length === 1
                    ? `Se eliminará la playlist (${confirmDeletePlaylists[0].count} pistas). Las canciones seguirán en tu biblioteca.`
                    : 'Se eliminarán las playlists seleccionadas. Las canciones seguirán en tu biblioteca.'
                  : confirmDeletePlaylists.length === 1
                  ? `This playlist (${confirmDeletePlaylists[0].count} tracks) will be removed. Your songs stay in the library.`
                  : 'The selected playlists will be removed. Your songs stay in the library.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePlaylists(null)}
                className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = confirmDeletePlaylists.map((p) => p.id);
                  setConfirmDeletePlaylists(null);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                  onDeletePlaylists(ids);
                }}
                className="flex-1 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
              >
                {es ? 'Eliminar' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clean Duplicates Modal */}
      {confirmCleanDuplicates && duplicateSummary && onCleanDuplicates && (
        <div
          className="fixed inset-0 z-[99] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmCleanDuplicates(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span>
                  {es ? 'Limpiar música duplicada' : 'Clean duplicate music'}
                </span>
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {es
                  ? `Se detectaron ${duplicateSummary.totalRemovable} copias duplicadas. Se conservará siempre la mejor versión de cada canción sin borrar archivos de tu dispositivo.`
                  : `Found ${duplicateSummary.totalRemovable} duplicate copies. The best copy of each track will be kept without deleting files on your device.`}
              </p>
            </div>

            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5 text-xs text-zinc-300">
              {duplicateSummary.libraryRemoved > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{es ? 'Biblioteca' : 'Library'}</span>
                  <span className="font-semibold text-white">-{duplicateSummary.libraryRemoved}</span>
                </div>
              )}
              {duplicateSummary.playlistRemoved > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{es ? 'Playlists' : 'Playlists'}</span>
                  <span className="font-semibold text-white">-{duplicateSummary.playlistRemoved}</span>
                </div>
              )}
              {duplicateSummary.downloadsRemoved > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{es ? 'Descargas' : 'Downloads'}</span>
                  <span className="font-semibold text-white">-{duplicateSummary.downloadsRemoved}</span>
                </div>
              )}
              {duplicateSummary.recentRemoved > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{es ? 'Historial reciente' : 'Recent history'}</span>
                  <span className="font-semibold text-white">-{duplicateSummary.recentRemoved}</span>
                </div>
              )}
            </div>

            {duplicateSummary.groups.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {duplicateSummary.groups.slice(0, 6).map((group) => (
                  <div
                    key={group.key}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-black/30 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{group.keep.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{group.keep.artist}</p>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-300 shrink-0">
                      +{group.duplicates.length}
                    </span>
                  </div>
                ))}
                {duplicateSummary.groups.length > 6 && (
                  <p className="text-[11px] text-zinc-500 text-center pt-0.5">
                    {es
                      ? `y ${duplicateSummary.groups.length - 6} grupos más...`
                      : `and ${duplicateSummary.groups.length - 6} more groups...`}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCleanDuplicates(false)}
                className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCleanDuplicates(false);
                  onCleanDuplicates();
                }}
                className="flex-1 py-2.5 rounded-2xl text-xs font-bold text-black hover:opacity-90 transition-opacity"
                style={{ backgroundColor: accentColor }}
              >
                {es ? `Limpiar (${duplicateSummary.totalRemovable})` : `Clean (${duplicateSummary.totalRemovable})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
