import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Bookmark,
  CalendarClock,
  Cast,
  ChevronRight,
  Copy,
  Disc3,
  ExternalLink,
  FileText,
  Filter,
  ImagePlus,
  ListEnd,
  ListMusic,
  ListPlus,
  MoreVertical,
  Music2,
  Pause,
  Pencil,
  Play,
  Radio,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { LikeStarsIcon } from './LikeStarsIcon';
import { SlidingArtistText } from './SlidingArtistText';
import { StationStarsIcon } from './StationStarsIcon';
import { MelodicBrandMark } from './MelodicBrandMark';
import { SmartMixModal } from './SmartMixModal';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import { triggerBrowserDownload } from '../lib/folderStorage';
import { createCalmTapHandler, createTapAndLongPressHandlers } from '../lib/touchGuard';
import { RenameItemModal } from './RenameItemModal';
import {
  LIBRARY_LABELS_EVENT,
  readLibraryLabels,
  saveLibraryLabel,
  summarizeCollectionCharacteristics,
} from '../lib/libraryLabels';
import { resolveLanguage, translate } from '../i18n';
import type {
  HomeSourceFilter,
  Language,
  Playlist,
  RemoteCollection,
  SpeedDialItem,
  Track,
} from '../types';

interface HomeViewProps {
  lang: Language;
  allTracks: Track[];
  recentHistory: Track[];
  likedTrackIds: Set<string>;
  playCounts: Record<string, number>;
  sourceFilter: HomeSourceFilter;
  usePreviousUi?: boolean;
  reduceEffects?: boolean;
  currentTrack?: Track | null;
  currentTrackId?: string;
  isPlaying: boolean;
  accentColor: string;
  tasteGenres: string[];
  onChangeSourceFilter: (f: HomeSourceFilter) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onTogglePlay: () => void;
  onToggleLike?: (track: Track) => void;
  onOpenPlayer?: () => void;
  onOpenSettings?: () => void;
  eqEnabled?: boolean;
  onOpenEq?: () => void;
  onStartRadio: (track: Track) => void;
  onShuffleAllArtists?: () => void;
  onOpenFavorites: () => void;
  onOpenMix?: (mix: { title: string; subtitle?: string; cover?: string; tracks: Track[] }) => void;
  onSeeAllLibrary: (subtab?: 'songs' | 'favorites' | 'albums' | 'artists' | 'playlists' | 'subscriptions') => void;
  onOpenContext: (track: Track) => void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  onToggleSubscribe?: (item: RemoteCollection) => void;
  playlists?: Playlist[];
  showSpeedDial?: boolean;
  speedDialLimit?: 6 | 9 | 12;
  speedDialItems?: SpeedDialItem[];
  onOpenSpeedDialSettings?: () => void;
  onOpenPlaylist?: (playlistId: string) => void;
  onOpenArtist?: (artistName: string, tracks: Track[]) => void;
  onRenamePlaylist?: (playlistId: string, name: string) => void;
  homeHeroImage?: string;
  homeHeaderImage?: string;
  youtubeActive?: boolean;
  customBgActive?: boolean;
  onUploadHomeHero?: (file: File) => void;
  onResetHomeHero?: () => void;
  onUploadHomeHeader?: (file: File) => void;
  onClearHomeHeader?: () => void;
  onUploadCustomBg?: (file: File) => void;
  onClearCustomBg?: () => void;
  onLoadMoreMultimedia?: () => void;
  isLoadingMultimedia?: boolean;
  onToast?: (msg: string) => void;
  onCreateSmartPlaylist?: (name: string, desc: string, tracks: Track[]) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  onPlayNextTracks?: (tracks: Track[]) => void;
  onOpenStreaming?: () => void;
  refreshTick?: number;
}

const MixCoverCollage: React.FC<{
  tracks: Track[];
  fallbackCover: string;
  title: string;
}> = ({ tracks, fallbackCover, title }) => {
  const uniqueCovers = useMemo(() => {
    const seen = new Set<string>();
    const out: { track?: Track; cover: string }[] = [];
    for (const tr of tracks) {
      const c = resolveTrackCover(tr);
      if (c && !seen.has(c)) {
        seen.add(c);
        out.push({ track: tr, cover: c });
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [tracks]);

  if (uniqueCovers.length >= 4) {
    return (
      <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
        {uniqueCovers.slice(0, 4).map((item, idx) => (
          <CoverArt
            key={`${title}_collage_${idx}`}
            track={item.track}
            src={item.cover}
            alt={title}
            className="w-full h-full"
            rounded="rounded-none"
          />
        ))}
      </div>
    );
  }

  return (
    <CoverArt
      track={tracks[0]}
      src={uniqueCovers[0]?.cover || fallbackCover}
      alt={title}
      className="w-full h-full"
      rounded="rounded-none"
    />
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  allTracks,
  recentHistory,
  likedTrackIds,
  playCounts,
  sourceFilter,
  usePreviousUi = false,
  reduceEffects = false,
  currentTrack = null,
  currentTrackId,
  isPlaying,
  accentColor,
  tasteGenres,
  onChangeSourceFilter,
  onPlayQueue,
  onTogglePlay,
  onToggleLike,
  onOpenPlayer,
  onOpenSettings,
  eqEnabled = false,
  onOpenEq,
  onStartRadio,
  onShuffleAllArtists,
  onOpenMix,
  onSeeAllLibrary,
  onOpenContext,
  homeHeroImage,
  homeHeaderImage,
  subscriptions = [],
  onOpenSubscription,
  onToggleSubscribe,
  playlists = [],
  showSpeedDial = true,
  speedDialLimit = 9,
  speedDialItems = [],
  onOpenSpeedDialSettings,
  onOpenPlaylist,
  onOpenArtist,
  onRenamePlaylist,
  youtubeActive = false,
  customBgActive = false,
  onUploadHomeHero,
  onResetHomeHero,
  onUploadHomeHeader,
  onClearHomeHeader,
  onUploadCustomBg,
  onClearCustomBg,
  onToast,
  onCreateSmartPlaylist,
  onAddTracksToQueue,
  onPlayNextTracks,
  onOpenStreaming,
  refreshTick = 0,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [smartMixOpen, setSmartMixOpen] = useState(false);
  const [collectionMenu, setCollectionMenu] = useState<{
    kind: 'mix' | 'sub';
    title: string;
    originalTitle?: string;
    subtitle?: string;
    cover?: string;
    tracks?: Track[];
    sub?: RemoteCollection;
    playlistId?: string;
    albumKey?: string;
    renameKind?: 'playlist' | 'album';
  } | null>(null);
  const [renameTarget, setRenameTarget] = useState<{
    kind: 'playlist' | 'album';
    key: string;
    originalTitle: string;
    playlistId?: string;
  } | null>(null);
  const [customLabels, setCustomLabels] = useState<Record<string, string>>(() => readLibraryLabels());

  useEffect(() => {
    const sync = () => setCustomLabels(readLibraryLabels());
    window.addEventListener(LIBRARY_LABELS_EVENT, sync);
    return () => window.removeEventListener(LIBRARY_LABELS_EVENT, sync);
  }, []);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const heroCarouselRef = useRef<HTMLDivElement | null>(null);
  const railRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [activeReleaseIdx, setActiveReleaseIdx] = useState(0);

  const handleExportCollectionTxt = async (title: string, tracks: Track[]) => {
    if (!tracks.length) {
      onToast?.(es ? 'No hay canciones para exportar' : 'No songs to export');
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
    onToast?.(
      downloaded
        ? es
          ? `Exportadas ${tracks.length} canciones (.txt)`
          : `Exported ${tracks.length} songs (.txt)`
        : es
        ? 'Lista copiada al portapapeles'
        : 'Song list copied to clipboard'
    );
  };

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (headerMenuRef.current && !headerMenuRef.current.contains(target)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [headerMenuOpen]);

  const isLocalTrack = (t: Track) =>
    t.platform === 'local' || t.src.startsWith('offline://') || t.src.startsWith('blob:');

  const filteredPool = useMemo(() => {
    if (sourceFilter === 'local') {
      return allTracks.filter(isLocalTrack);
    }
    if (sourceFilter === 'network') {
      return allTracks.filter((t) => !isLocalTrack(t));
    }
    return allTracks;
  }, [allTracks, sourceFilter]);

  const effectivePool = filteredPool.length ? filteredPool : allTracks;

  const availableGenres = useMemo(
    () => [
      'Dark',
      'Techno',
      'Tech',
      'Melodic Techno',
      'Progressive',
      'Deep',
      'House',
      'Indie',
      'Pop',
      'Rock',
      'Heavy Metal',
      'Rap',
      'Flamenco',
      'Remember',
    ],
    []
  );

  const matchesHomeChip = (t: Track, chip: string): boolean => {
    if (chip === 'all') return true;
    const hay = `${t.genre || ''} ${t.title || ''} ${t.album || ''} ${t.artist || ''}`.toLowerCase();
    const key = chip.toLowerCase();
    if (hay.includes(key)) return true;
    const aliases: Record<string, string[]> = {
      dark: ['dark', 'synthwave', 'nocturne', 'night', 'midnight', 'ambient', 'velvet'],
      techno: ['techno', 'electronic', 'pulse', 'oscillator', 'rave'],
      tech: ['tech', 'tech house', 'techno', 'minimal'],
      'melodic techno': ['melodic techno', 'melodic', 'afterlife', 'techno', 'progressive'],
      progressive: ['progressive', 'synth', 'downtempo', 'trance', 'melodic'],
      deep: ['deep', 'deep house', 'melodic', 'chill', 'ambient', 'downtempo', 'groove'],
      house: ['house', 'deep house', 'nu-disco', 'disco', 'groove'],
      indie: ['indie', 'lo-fi', 'lofi', 'chill', 'pop', 'r&b'],
      pop: ['pop', 'synthpop', 'electro pop', 'indie pop'],
      rock: ['rock', 'alt rock', 'alternative', 'guitar', 'punk'],
      'heavy metal': ['heavy metal', 'metal', 'hard rock', 'thrash', 'death metal'],
      rap: ['rap', 'hip hop', 'hip-hop', 'trap', 'urban'],
      flamenco: ['flamenco', 'rumba', 'buleria', 'bulería', 'sevillana', 'guitarra', 'cante'],
      remember: ['remember', '198', '199', '200', 'retro', 'classic', 'scarface'],
    };
    return (aliases[key] || [key]).some((term) => hay.includes(term));
  };

  useEffect(() => {
    if (selectedGenre !== 'all' && !availableGenres.includes(selectedGenre)) {
      setSelectedGenre('all');
    }
  }, [availableGenres, selectedGenre]);

  const genreFilteredPool = useMemo(() => {
    if (selectedGenre === 'all') return effectivePool;
    const matched = effectivePool.filter((t) => matchesHomeChip(t, selectedGenre));
    return matched.length ? matched : effectivePool;
  }, [effectivePool, selectedGenre]);

  const activeOrFeaturedTrack = useMemo(() => {
    if (currentTrack) return currentTrack;
    if (currentTrackId) {
      const found =
        allTracks.find((t) => t.id === currentTrackId) ||
        recentHistory.find((t) => t.id === currentTrackId);
      if (found) return found;
    }
    return genreFilteredPool[0] || recentHistory[0] || allTracks[0] || null;
  }, [currentTrack, currentTrackId, allTracks, recentHistory, genreFilteredPool]);

  const resolvedPlayingTrack = useMemo(() => {
    if (currentTrack) return currentTrack;
    if (currentTrackId) {
      return (
        allTracks.find((t) => t.id === currentTrackId) ||
        recentHistory.find((t) => t.id === currentTrackId) ||
        null
      );
    }
    return null;
  }, [currentTrack, currentTrackId, allTracks, recentHistory]);

  const activeHeroTrackKey = resolvedPlayingTrack?.id || '';
  useEffect(() => {
    if (!activeHeroTrackKey) return;
    setActiveReleaseIdx(0);
    const el = heroCarouselRef.current;
    if (el && el.scrollLeft > 2) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }, [activeHeroTrackKey]);

  const artistNewReleases = useMemo(() => {
    const subArtistNames = new Set(
      subscriptions
        .filter((s) => s.kind === 'artist')
        .map((s) => String(s.title || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const pool = genreFilteredPool.length ? genreFilteredPool : effectivePool;
    const sorted = [...pool].sort((a, b) => {
      const aArtist = String(a.artist || '').trim().toLowerCase();
      const bArtist = String(b.artist || '').trim().toLowerCase();
      const aSub = subArtistNames.has(aArtist) ? 1 : 0;
      const bSub = subArtistNames.has(bArtist) ? 1 : 0;
      if (bSub !== aSub) return bSub - aSub;
      const aYear = parseInt(String(a.year || ''), 10) || 0;
      const bYear = parseInt(String(b.year || ''), 10) || 0;
      if (bYear !== aYear) return bYear - aYear;
      return Number(b.addedAt || 0) - Number(a.addedAt || 0);
    });

    const out: Track[] = [];
    const seenArtists = new Set<string>();
    const seenIds = new Set<string>();

    // First pass: one newest release per distinct artist
    for (const tr of sorted) {
      if (!tr || !tr.id || seenIds.has(tr.id)) continue;
      const artistKey = String(tr.artist || '').trim().toLowerCase();
      if (artistKey && seenArtists.has(artistKey)) continue;
      if (artistKey) seenArtists.add(artistKey);
      seenIds.add(tr.id);
      out.push(tr);
      if (out.length >= 15) break;
    }

    // Second pass: fill up to 15 releases from remaining newest tracks
    if (out.length < 15) {
      for (const tr of sorted) {
        if (!tr || !tr.id || seenIds.has(tr.id)) continue;
        seenIds.add(tr.id);
        out.push(tr);
        if (out.length >= 15) break;
      }
    }

    const shift = out.length > 0 && refreshTick > 0 ? (refreshTick * 3) % out.length : 0;
    const rotated = shift ? [...out.slice(shift), ...out.slice(0, shift)] : out;

    if (resolvedPlayingTrack) {
      const playingYt = resolvedPlayingTrack.youtubeId;
      const rest = rotated.filter(
        (t) =>
          t.id !== resolvedPlayingTrack.id &&
          (!playingYt || t.youtubeId !== playingYt)
      );
      return [resolvedPlayingTrack, ...rest].slice(0, 15);
    }

    return rotated;
  }, [subscriptions, genreFilteredPool, effectivePool, refreshTick, resolvedPlayingTrack]);

  const featuredStationTrack =
    currentTrack ||
    artistNewReleases[Math.min(activeReleaseIdx, Math.max(0, artistNewReleases.length - 1))] ||
    activeOrFeaturedTrack;

  const mixes = useMemo(() => {
    const preferredTracks = genreFilteredPool.filter((track) =>
      tasteGenres.some((genre) => (track.genre || '').toLowerCase().includes(genre.toLowerCase()))
    );
    const recommendationPool = preferredTracks.length ? preferredTracks : genreFilteredPool;
    const pool = recommendationPool.length ? recommendationPool : effectivePool;
    const rotate = (offset: number, size = 25): Track[] => {
      if (!pool.length) return [];
      const len = pool.length;
      const shift = refreshTick * 5;
      const out: Track[] = [];
      for (let i = 0; i < Math.min(len, size); i++) {
        out.push(pool[(offset + shift + i) % len]);
      }
      return out;
    };

    const t0 = pool[0];
    const t1 = pool[1] || t0;
    const t2 = pool[2] || t0;
    const t3 = pool[3] || t0;

    const baseMixes: Array<
      | {
          key: string;
          title: string;
          leadArtist: string;
          secondArtist: string;
          avatar1: string;
          avatar2: string;
          extraCount: number;
          cover: string;
          tracks: Track[];
        }
      | {
          key: string;
          title: string;
          subtitle: string;
          cover: string;
          tracks: Track[];
        }
    > = [
      {
        key: 'foryou',
        title: translate(lang, 'forYou'),
        leadArtist: t0?.artist || 'Nocturnal',
        secondArtist: t1?.artist || 'Synthwave',
        avatar1: t0?.cover || COVER_ARTWORKS.neonSynth,
        avatar2: t1?.cover || COVER_ARTWORKS.velvetEcho,
        extraCount: Math.max(0, pool.length - 2),
        cover: t0?.cover || COVER_ARTWORKS.neonSynth,
        tracks: pool.slice(0, 50),
      },
      {
        key: 'taste',
        title: translate(lang, 'tasteByTrack'),
        subtitle: t1 ? `${t1.artist} · ${t1.title}` : 'Radio Mix',
        cover: t1?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: [...pool].reverse().slice(0, 50),
      },
      {
        key: 'releases',
        title: translate(lang, 'releases'),
        subtitle: t2 ? `${t2.artist} · ${t2.title}` : es ? 'Novedades y estrenos' : 'New Releases',
        cover: t2?.cover || COVER_ARTWORKS.lofiRain,
        tracks: [...pool].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 40),
      },
      {
        key: 'similar',
        title: translate(lang, 'similarTo'),
        subtitle: t3 ? `${t3.artist} · ${t3.title}` : 'Late Night',
        cover: t3?.cover || COVER_ARTWORKS.grooveRadio,
        tracks: [...pool].sort((a, b) => a.title.localeCompare(b.title)).slice(0, 50),
      },
    ];

    const themedConfigs: Array<{ key: string; titleEs: string; titleEn: string; terms: string[]; fallbackOffset: number }> = [
      { key: 'synth', titleEs: 'Synthwave Nocturno', titleEn: 'Night Synthwave', terms: ['synth', 'retro', 'wave', 'neon'], fallbackOffset: 2 },
      { key: 'elec', titleEs: 'Pulso Electrónico', titleEn: 'Electronic Pulse', terms: ['electronic', 'electro', 'club', 'edm'], fallbackOffset: 4 },
      { key: 'house', titleEs: 'Deep House & Groove', titleEn: 'Deep House & Groove', terms: ['house', 'disco', 'dance', 'groove'], fallbackOffset: 6 },
      { key: 'techno', titleEs: 'Sesión Techno', titleEn: 'Techno Session', terms: ['techno', 'trance', 'rave', 'melodic'], fallbackOffset: 8 },
      { key: 'lofi', titleEs: 'Lo-Fi & Chill', titleEn: 'Lo-Fi & Chill', terms: ['lo-fi', 'lofi', 'chill', 'ambient'], fallbackOffset: 10 },
      { key: 'indie', titleEs: 'Indie & Alternativo', titleEn: 'Indie & Alternative', terms: ['indie', 'rock', 'alt', 'pop'], fallbackOffset: 12 },
      { key: 'remember', titleEs: 'Clásicos Remember', titleEn: 'Remember Classics', terms: ['198', '199', '200', 'classic', 'retro'], fallbackOffset: 14 },
      { key: 'late', titleEs: 'Madrugada & Afterhours', titleEn: 'Late Night Afterhours', terms: ['night', 'dark', 'midnight', 'velvet'], fallbackOffset: 16 },
      { key: 'energy', titleEs: 'Energía & Ritmo', titleEn: 'Energy & Drive', terms: ['pop', 'dance', 'hits', 'bass'], fallbackOffset: 18 },
      { key: 'discovery', titleEs: 'Descubrimiento Multimedia', titleEn: 'Multimedia Discovery', terms: ['music', 'mix', 'live'], fallbackOffset: 20 },
    ];

    for (const cfg of themedConfigs) {
      const matched = pool.filter((tr) => {
        const hay = `${tr.genre || ''} ${tr.title || ''} ${tr.album || ''} ${tr.year || ''}`.toLowerCase();
        return cfg.terms.some((term) => hay.includes(term));
      });
      const list = matched.length >= 4 ? matched.slice(0, 35) : rotate(cfg.fallbackOffset, 25);
      if (list.length) {
        const lead = list[0];
        baseMixes.push({
          key: `mix_${cfg.key}`,
          title: es ? cfg.titleEs : cfg.titleEn,
          subtitle: `${lead.artist} · ${list.length} ${es ? 'pistas' : 'tracks'}`,
          cover: lead.cover || COVER_ARTWORKS.neonSynth,
          tracks: list,
        });
      }
    }

    // Add artist-focused mix cards to multiply cards x10 (~40 total)
    const artistGroups = new Map<string, Track[]>();
    for (const tr of pool) {
      const artist = (tr.artist || '').trim();
      if (!artist || artist.toLowerCase() === 'unknown') continue;
      if (!artistGroups.has(artist)) artistGroups.set(artist, []);
      artistGroups.get(artist)!.push(tr);
    }
    let idx = 0;
    for (const [artistName, artistTracks] of artistGroups.entries()) {
      if (baseMixes.length >= 40) break;
      const related = pool.filter((t) => t.artist !== artistName).slice(idx * 2, idx * 2 + 10);
      const list = [...artistTracks, ...related].slice(0, 24);
      baseMixes.push({
        key: `artist_mix_${idx}_${artistName}`,
        title: `${es ? 'Mix' : 'Mix'} · ${artistName}`,
        subtitle: `${artistTracks[0]?.genre || (es ? 'Selección especial' : 'Curated mix')} · ${list.length} ${es ? 'pistas' : 'tracks'}`,
        cover: artistTracks[0]?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: list,
      });
      idx++;
    }

    // Pad remaining up to 40 multimedia mixes if catalog is large enough
    let sliceStep = 0;
    while (baseMixes.length < 40 && pool.length > 0 && sliceStep < 30) {
      const slice = rotate((sliceStep * 3) % pool.length, 20);
      const lead = slice[0];
      if (!lead) break;
      baseMixes.push({
        key: `radio_mix_${sliceStep}`,
        title: `${es ? 'Emisora' : 'Station'} #${sliceStep + 1} · ${lead.genre || lead.artist}`,
        subtitle: `${lead.artist} · ${lead.title}`,
        cover: lead.cover || COVER_ARTWORKS.grooveRadio,
        tracks: slice,
      });
      sliceStep++;
    }

    return baseMixes.slice(0, 40);
  }, [genreFilteredPool, effectivePool, lang, tasteGenres, es, refreshTick]);

  const dailyDiscoveryMixes = useMemo(() => {
    const pool = effectivePool.length ? effectivePool : allTracks;
    if (!pool.length) return [];

    const uniqueArtists = (list: Track[], max = 4): string => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const t of list) {
        const name = (t.artist || '').trim();
        if (!name || name.toLowerCase() === 'unknown' || name.toLowerCase() === 'archivo local') continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(name);
        if (out.length >= max) break;
      }
      return out.join(', ');
    };

    const pickUnplayed = pool.filter((t) => (playCounts[t.id] || 0) === 0 && !likedTrackIds.has(t.id));
    const discoveryTracks = (pickUnplayed.length >= 4 ? pickUnplayed : [...pool].reverse()).slice(0, 30);

    const likedOrPlayed = pool.filter((t) => likedTrackIds.has(t.id) || (playCounts[t.id] || 0) > 0);
    const knownTracks = (
      likedOrPlayed.length >= 4
        ? [...likedOrPlayed].sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
        : recentHistory.length >= 4
        ? recentHistory
        : pool
    ).slice(0, 30);

    const partyTerms = ['house', 'techno', 'dance', 'club', 'party', 'fiesta', 'remix', 'trance', 'edm', 'electro', 'rave', 'beat', 'bass', 'groove'];
    const partyMatch = pool.filter((t) => {
      const hay = `${t.genre || ''} ${t.title || ''} ${t.album || ''}`.toLowerCase();
      return partyTerms.some((term) => hay.includes(term));
    });
    const partyTracks = (partyMatch.length >= 4 ? partyMatch : pool.slice(Math.min(2, pool.length - 1))).slice(0, 30);

    const chillTerms = ['chill', 'lofi', 'lo-fi', 'ambient', 'calm', 'relax', 'night', 'acoustic', 'soft', 'piano', 'deep', 'slow', 'sunset', 'dream'];
    const chillMatch = pool.filter((t) => {
      const hay = `${t.genre || ''} ${t.title || ''} ${t.album || ''}`.toLowerCase();
      return chillTerms.some((term) => hay.includes(term));
    });
    const chillTracks = (chillMatch.length >= 4 ? chillMatch : [...pool].slice(Math.floor(pool.length / 3))).slice(0, 30);

    const freshTracks = [...pool].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 30);

    const pickCover = (list: Track[], fallback: string): string => {
      for (const tr of list) {
        const c = resolveTrackCover(tr);
        if (c) return upgradeCoverUrl(c);
      }
      return fallback;
    };

    const defs: Array<{
      key: string;
      title: string;
      bigTop: string;
      bigBottom: string;
      bgFrom: string;
      bgTo: string;
      accentDot: string;
      tracks: Track[];
      fallbackCover: string;
    }> = [
      {
        key: 'daily_discover',
        title: es ? 'Mix de descubrimientos' : 'Discover mix',
        bigTop: es ? 'Mix para' : 'Discover',
        bigBottom: es ? 'Descubrir' : 'Daily',
        bgFrom: '#1a2aff',
        bgTo: '#131eb8',
        accentDot: '#d7f43a',
        tracks: discoveryTracks,
        fallbackCover: COVER_ARTWORKS.neonSynth,
      },
      {
        key: 'daily_known',
        title: es ? 'Música conocida' : 'Familiar music',
        bigTop: es ? 'Música' : 'Your',
        bigBottom: es ? 'Conocida' : 'Favorites',
        bgFrom: '#a61b4d',
        bgTo: '#620c2b',
        accentDot: '#ff96b6',
        tracks: knownTracks,
        fallbackCover: COVER_ARTWORKS.velvetEcho,
      },
      {
        key: 'daily_party',
        title: es ? 'Mix de fiesta' : 'Party mix',
        bigTop: es ? 'Ritmo &' : 'Energy &',
        bigBottom: es ? 'Fiesta' : 'Party',
        bgFrom: '#5b1be0',
        bgTo: '#2f0a80',
        accentDot: '#67e8f9',
        tracks: partyTracks,
        fallbackCover: COVER_ARTWORKS.grooveRadio,
      },
      {
        key: 'daily_chill',
        title: es ? 'Mix chill & lo-fi' : 'Chill & lo-fi mix',
        bigTop: es ? 'Chill &' : 'Chill &',
        bigBottom: 'Lo-Fi',
        bgFrom: '#0e6e7a',
        bgTo: '#073f48',
        accentDot: '#fde047',
        tracks: chillTracks,
        fallbackCover: COVER_ARTWORKS.lofiRain,
      },
      {
        key: 'daily_new',
        title: es ? 'Novedades del día' : 'Fresh arrivals',
        bigTop: es ? 'Nuevo' : 'Fresh',
        bigBottom: es ? 'Hoy' : 'Today',
        bgFrom: '#9e3e14',
        bgTo: '#5a1e06',
        accentDot: '#fdba74',
        tracks: freshTracks,
        fallbackCover: COVER_ARTWORKS.neonSynth,
      },
    ];

    return defs
      .filter((d) => d.tracks.length > 0)
      .map((d) => ({
        ...d,
        artistsLine: uniqueArtists(d.tracks, 4) || `${d.tracks.length} ${es ? 'pistas' : 'tracks'}`,
        cover: pickCover(d.tracks, d.fallbackCover),
      }));
  }, [effectivePool, allTracks, playCounts, likedTrackIds, recentHistory, es]);

  const quickPicksPool = useMemo(() => {
    const seen = new Set<string>();
    const list: Track[] = [];
    const add = (items: Track[]) => {
      for (const t of items) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        list.push(t);
        if (list.length >= 100) break;
      }
    };
    if (selectedGenre === 'all') {
      const filteredRecent = recentHistory.filter((t) => {
        if (sourceFilter === 'local') return isLocalTrack(t);
        if (sourceFilter === 'network') return !isLocalTrack(t);
        return true;
      });
      add(filteredRecent);
    }
    add(genreFilteredPool);
    if (list.length < 100) add(effectivePool);
    return list.slice(0, 100);
  }, [recentHistory, genreFilteredPool, effectivePool, sourceFilter, selectedGenre]);

  const recentlyAddedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 100);
  }, [genreFilteredPool]);

  const recentlyPlayedPool = useMemo(() => {
    const base = recentHistory.length ? recentHistory : genreFilteredPool;
    const filtered = base.filter((t) => {
      if (sourceFilter === 'local' && !isLocalTrack(t)) return false;
      if (sourceFilter === 'network' && isLocalTrack(t)) return false;
      if (selectedGenre !== 'all' && !matchesHomeChip(t, selectedGenre)) {
        return false;
      }
      return true;
    });
    const combined = filtered.length ? [...filtered, ...genreFilteredPool] : genreFilteredPool;
    const seen = new Set<string>();
    const unique: Track[] = [];
    for (const tr of combined) {
      if (seen.has(tr.id)) continue;
      seen.add(tr.id);
      unique.push(tr);
      if (unique.length >= 100) break;
    }
    return unique;
  }, [recentHistory, genreFilteredPool, sourceFilter, selectedGenre]);

  const mostPlayedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
      .slice(0, 100);
  }, [genreFilteredPool, playCounts]);

  const isPlayCountText = (val: string) =>
    /^\s*[\d.,]+\s*[kmb]?\s*(plays?|views?|reproducciones?|vistas?|oyentes?|listeners?|escuchas?)\s*$/i.test(
      val.trim()
    );

  const cleanArtistLabel = (val: string) =>
    val
      .replace(
        /\s*[•·\-|]\s*[\d.,]+\s*[kmb]?\s*(plays?|views?|reproducciones?|vistas?|oyentes?|listeners?|escuchas?).*$/i,
        ''
      )
      .trim();

  const resolveAlbumGenre = (tracks: Track[]) => {
    for (const tr of tracks) {
      const g = String(tr.genre || '').trim();
      if (g && g.toLowerCase() !== 'unknown' && !isPlayCountText(g)) {
        return g;
      }
    }
    for (const tr of tracks) {
      const matched = availableGenres.find((chip) => matchesHomeChip(tr, chip));
      if (matched) return matched;
    }
    return es ? 'Música' : 'Music';
  };

  const recentAlbumsList = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        artist: string;
        genre: string;
        cover: string;
        tracks: Track[];
        latestAdded: number;
      }
    >();
    const source = recentlyAddedPool.length ? recentlyAddedPool : effectivePool;
    for (const tr of source) {
      const rawAlbum = String(tr.album || '').trim();
      const albTitle =
        rawAlbum && !isPlayCountText(rawAlbum)
          ? rawAlbum
          : String(tr.title || '').trim();
      if (!albTitle) continue;
      const k = albTitle.toLowerCase();
      const cleanArtist =
        cleanArtistLabel(String(tr.artist || '').trim()) ||
        (es ? 'Artista' : 'Artist');
      const existing = map.get(k);
      if (existing) {
        existing.tracks.push(tr);
        if ((tr.addedAt || 0) > existing.latestAdded) {
          existing.latestAdded = tr.addedAt || 0;
        }
        if (!existing.cover && resolveTrackCover(tr)) {
          existing.cover = resolveTrackCover(tr);
        }
      } else {
        map.set(k, {
          key: k,
          title: albTitle,
          artist: cleanArtist,
          genre: resolveAlbumGenre([tr]),
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
          tracks: [tr],
          latestAdded: tr.addedAt || 0,
        });
      }
    }
    return [...map.values()]
      .map((entry) => ({
        ...entry,
        genre: resolveAlbumGenre(entry.tracks),
      }))
      .sort((a, b) => b.latestAdded - a.latestAdded)
      .slice(0, 16);
  }, [recentlyAddedPool, effectivePool, es, availableGenres]);

  const continueListeningCards = useMemo(() => {
    type ContinueCard = {
      key: string;
      progressLabel: string;
      title: string;
      subtitle: string;
      cover: string;
      track: Track;
      tracks: Track[];
      index: number;
    };
    const out: ContinueCard[] = [];
    const seen = new Set<string>();
    const totalPool = Math.max(effectivePool.length, 1);
    const pushCard = (
      key: string,
      tr: Track | null | undefined,
      subtitle: string,
      tracksList: Track[],
      index: number
    ) => {
      if (!tr || seen.has(key) || out.length >= 10) return;
      seen.add(key);
      const count = Math.max(tracksList.length, 1);
      const pos = Math.min(Math.max(index + 1, 1), count);
      const artist = String(tr.artist || '').trim();
      const extra = subtitle && subtitle !== tr.title && subtitle !== 'Track list' ? subtitle : '';
      out.push({
        key,
        progressLabel: tr.title || `${artist}`,
        title: tr.title,
        subtitle: artist && extra ? `${artist} · ${extra}` : artist || extra || `${pos} / ${count}`,
        cover: resolveTrackCover(tr) || COVER_ARTWORKS.grooveRadio,
        track: tr,
        tracks: tracksList.length ? tracksList : [tr],
        index: Math.max(0, Math.min(index, Math.max(0, tracksList.length - 1))),
      });
    };

    if (activeOrFeaturedTrack) {
      const idx = effectivePool.findIndex((t) => t.id === activeOrFeaturedTrack.id);
      pushCard(
        `active_${activeOrFeaturedTrack.id}`,
        activeOrFeaturedTrack,
        activeOrFeaturedTrack.album || 'Track list',
        effectivePool.length ? effectivePool : [activeOrFeaturedTrack],
        idx >= 0 ? idx : 0
      );
    }

    for (const pl of playlists.slice(0, 3)) {
      if (!pl.tracks?.length) continue;
      pushCard(`pl_${pl.id}`, pl.tracks[0], pl.name, pl.tracks, 0);
    }

    const historySource = recentHistory.length ? recentHistory : recentlyPlayedPool;
    for (let i = 0; i < historySource.length && out.length < 10; i++) {
      const tr = historySource[i];
      if (activeOrFeaturedTrack && tr.id === activeOrFeaturedTrack.id) continue;
      pushCard(
        `hist_${tr.id}`,
        tr,
        tr.album || (es ? 'Escuchado recientemente' : 'Recently played'),
        historySource.slice(0, Math.min(historySource.length, totalPool)),
        i
      );
    }

    return out;
  }, [activeOrFeaturedTrack, playlists, recentHistory, recentlyPlayedPool, effectivePool, es]);

  const rediscoverAlbumsList = useMemo(() => {
    if (!recentAlbumsList.length) return [];
    const shift = (Math.floor(Date.now() / 86400000) + refreshTick * 3) % recentAlbumsList.length;
    const rotated = [...recentAlbumsList.slice(shift), ...recentAlbumsList.slice(0, shift)];
    return rotated.slice(0, 12);
  }, [recentAlbumsList, refreshTick]);

  const recentPlayedAlbumsList = useMemo(() => {
    const map = new Map<
      string,
      { key: string; title: string; artist: string; cover: string; tracks: Track[] }
    >();
    const source = recentlyPlayedPool.length ? recentlyPlayedPool : effectivePool;
    for (const tr of source) {
      const albTitle = String(tr.album || '').trim() || String(tr.title || '').trim();
      if (!albTitle) continue;
      const k = albTitle.toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          title: albTitle,
          artist: tr.artist || (es ? 'Artista' : 'Artist'),
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
          tracks: [tr],
        });
      } else {
        map.get(k)!.tracks.push(tr);
      }
      if (map.size >= 16) break;
    }
    return [...map.values()];
  }, [recentlyPlayedPool, effectivePool, es]);

  const randomArtistsList = useMemo(() => {
    const map = new Map<string, { key: string; name: string; cover: string; track: Track; tracks: Track[] }>();
    const source = effectivePool.length ? effectivePool : allTracks;
    for (const tr of source) {
      const raw = String(tr.artist || '').trim();
      if (!raw || raw.toLowerCase() === 'unknown') continue;
      const first = raw.split(/[,&/]/)[0].trim() || raw;
      const k = first.toLowerCase();
      const existing = map.get(k);
      if (existing) {
        existing.tracks.push(tr);
      } else {
        map.set(k, {
          key: k,
          name: first,
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.velvetEcho,
          track: tr,
          tracks: [tr],
        });
      }
    }
    const items = [...map.values()];
    if (!items.length) return [];
    const shift = (refreshTick * 5 + 3) % items.length;
    return [...items.slice(shift), ...items.slice(0, shift)].slice(0, 16);
  }, [effectivePool, allTracks, refreshTick]);

  const randomAlbumsList = useMemo(() => {
    if (!recentAlbumsList.length) return [];
    const reversed = [...recentAlbumsList].reverse();
    const shift = (refreshTick * 4 + 1) % reversed.length;
    return [...reversed.slice(shift), ...reversed.slice(0, shift)].slice(0, 12);
  }, [recentAlbumsList, refreshTick]);

  const topTracksRows = useMemo(() => {
    const list = mostPlayedPool.length ? mostPlayedPool : effectivePool;
    return list.slice(0, 5);
  }, [mostPlayedPool, effectivePool]);

  const handleCycleSourceFilter = () => {
    const order: HomeSourceFilter[] = ['all', 'local', 'network'];
    const next = order[(order.indexOf(sourceFilter) + 1) % order.length];
    onChangeSourceFilter(next);
    const label =
      next === 'all'
        ? es
          ? 'Filtro: Todo'
          : 'Filter: All'
        : next === 'local'
        ? es
          ? 'Filtro: Local'
          : 'Filter: Local'
        : es
        ? 'Filtro: Red / Streaming'
        : 'Filter: Network';
    onToast?.(label);
  };

  const handleLaunchHomeMix = (kind: 'tracks' | 'album' | 'decade') => {
    const pool = effectivePool.length ? effectivePool : allTracks;
    if (!pool.length) {
      onToast?.(es ? 'No hay pistas disponibles' : 'No tracks available');
      return;
    }
    const shuffleCopy = (arr: Track[]) => {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };
    if (kind === 'tracks') {
      const queue = shuffleCopy(pool).slice(0, 60);
      onPlayQueue(queue, 0);
      onToast?.(es ? 'Mix de pistas iniciado' : 'Tracks mix started');
      return;
    }
    if (kind === 'album') {
      const picked =
        recentAlbumsList.length > 0
          ? recentAlbumsList[Math.floor(Math.random() * Math.min(recentAlbumsList.length, 10))]
          : null;
      if (picked && picked.tracks.length) {
        onPlayQueue(picked.tracks, 0);
        onToast?.(es ? `Mix de álbum: ${picked.title}` : `Album mix: ${picked.title}`);
        return;
      }
      onPlayQueue(shuffleCopy(pool).slice(0, 40), 0);
      return;
    }
    const decadeMatches = pool.filter((t) => {
      const yr = String(t.year || '');
      return /^(198|199|200|201|202)/.test(yr);
    });
    const decadeQueue = shuffleCopy(decadeMatches.length >= 4 ? decadeMatches : pool).slice(0, 50);
    onPlayQueue(decadeQueue, 0);
    onToast?.(es ? 'Mix de la década iniciado' : 'Decade mix started');
  };

  const speedDialCards = useMemo(() => {
    type Card = {
      key: string;
      title: string;
      cover: string;
      tracks: Track[];
      kind: 'playlist' | 'artist' | 'album' | 'track';
      playlistId?: string;
      artistName?: string;
      track?: Track;
    };
    const out: Card[] = [];
    const seen = new Set<string>();
    const maxCards = Math.max(speedDialLimit, 17); // leaves room for the trailing 3-dots tile to form clean pages of 6
    const push = (c: Card) => {
      const k = `${c.kind}:${c.key.toLowerCase()}`;
      if (seen.has(k) || out.length >= maxCards) return;
      seen.add(k);
      out.push(c);
    };

    // 1. User-pinned items from Settings -> Marcador rápido
    for (const item of speedDialItems) {
      if (out.length >= maxCards) break;
      if (item.kind === 'playlist') {
        const pl = playlists.find((p) => p.id === item.id || p.name === item.title);
        if (pl) {
          push({
            key: pl.id,
            title: pl.name,
            cover: pl.tracks[0] ? resolveTrackCover(pl.tracks[0]) : item.cover || COVER_ARTWORKS.neonSynth,
            tracks: pl.tracks,
            kind: 'playlist',
            playlistId: pl.id,
          });
        }
      } else if (item.kind === 'artist') {
        const artistTracks = allTracks.filter(
          (t) => String(t.artist || '').toLowerCase().includes(item.title.toLowerCase())
        );
        push({
          key: item.id || item.title,
          title: item.title,
          cover: item.cover || (artistTracks[0] ? resolveTrackCover(artistTracks[0]) : COVER_ARTWORKS.neonSynth),
          tracks: artistTracks,
          kind: 'artist',
          artistName: item.title,
        });
      } else if (item.kind === 'track') {
        const tr = allTracks.find((t) => t.id === item.id);
        if (tr) {
          push({
            key: tr.id,
            title: tr.title,
            cover: resolveTrackCover(tr) || item.cover || COVER_ARTWORKS.neonSynth,
            tracks: [tr],
            kind: 'track',
            track: tr,
          });
        }
      } else {
        const albumTracks = allTracks.filter(
          (t) => String(t.album || '').toLowerCase() === item.title.toLowerCase()
        );
        push({
          key: item.id || item.title,
          title: item.title,
          cover: item.cover || (albumTracks[0] ? resolveTrackCover(albumTracks[0]) : COVER_ARTWORKS.neonSynth),
          tracks: albumTracks,
          kind: 'album',
        });
      }
    }

    // 2. Auto-fill with playlists (iconic 2x2 collage look)
    for (const pl of playlists) {
      if (out.length >= maxCards) break;
      if (!pl.tracks.length) continue;
      push({
        key: pl.id,
        title: pl.name,
        cover: resolveTrackCover(pl.tracks[0]) || COVER_ARTWORKS.neonSynth,
        tracks: pl.tracks,
        kind: 'playlist',
        playlistId: pl.id,
      });
    }

    // 3. Auto-fill with top tracks from quickPicksPool
    for (const tr of quickPicksPool) {
      if (out.length >= maxCards) break;
      push({
        key: tr.id,
        title: tr.title,
        cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
        tracks: [tr],
        kind: 'track',
        track: tr,
      });
    }

    return out;
  }, [allTracks, playlists, quickPicksPool, speedDialItems, speedDialLimit]);

  const handleShuffleSpeedDial = () => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const card of speedDialCards) {
      for (const tr of card.tracks) {
        if (!tr?.id || seen.has(tr.id)) continue;
        seen.add(tr.id);
        combined.push(tr);
      }
    }
    if (!combined.length) {
      onToast?.(es ? 'No hay canciones en Marcador rápido' : 'No songs in Speed dial');
      return;
    }
    const shuffled = combined.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    onPlayQueue(shuffled, 0);
    onToast?.(
      es
        ? `Aleatorio: ${shuffled.length} canciones marcadas`
        : `Shuffle: ${shuffled.length} pinned songs`
    );
  };

  const handleHeroPlay = () => {
    if (currentTrackId) {
      onTogglePlay();
    } else if (activeOrFeaturedTrack) {
      const idx = genreFilteredPool.findIndex((t) => t.id === activeOrFeaturedTrack.id);
      if (idx >= 0) {
        onPlayQueue(genreFilteredPool, idx);
      } else {
        onPlayQueue([activeOrFeaturedTrack, ...genreFilteredPool], 0);
      }
    } else if (genreFilteredPool.length) {
      onPlayQueue(genreFilteredPool, 0);
    }
  };

  const renderAccesoRapidoTrackCard = (
    tr: Track,
    idx: number,
    pool: Track[],
    keyPrefix: string
  ) => {
    const active = tr.id === currentTrackId;
    return (
      <div
        key={`${keyPrefix}_${tr.id}_${idx}`}
        role="button"
        tabIndex={0}
        {...createTapAndLongPressHandlers(
          () => onPlayQueue(pool, idx),
          () => onOpenContext(tr)
        )}
        className={`group relative w-[43vw] max-w-[192px] sm:w-[184px] aspect-square shrink-0 snap-start rounded-[20px] overflow-hidden bg-zinc-900 border transition-all cursor-pointer select-none shadow-lg ${
          active ? 'ring-2 border-transparent' : 'border-white/[0.08] hover:border-white/25'
        }`}
        style={
          {
            touchAction: 'pan-x pan-y',
            ...(active ? { '--tw-ring-color': accentColor } : {}),
          } as React.CSSProperties
        }
      >
        <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />

        {active && (
          <span
            className="absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center text-black shadow-md pointer-events-none"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenContext(tr);
          }}
          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
          aria-label={es ? `Opciones de ${tr.title}` : `Options for ${tr.title}`}
        >
          <MoreVertical className="w-3.5 h-3.5" />
        </button>

        <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
          <p
            className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight"
            style={active ? { color: accentColor } : undefined}
          >
            {tr.title}
          </p>
          <p className="text-[11px] text-zinc-300 truncate mt-0.5">{tr.artist}</p>
        </div>
      </div>
    );
  };

  const HorizontalCardRail = ({
    railKey,
    title,
    tracks,
    onSeeAll,
  }: {
    railKey: string;
    title: string;
    tracks: Track[];
    onSeeAll: () => void;
  }) => {
    if (!tracks.length) return null;
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
            {title}
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSeeAll}
              className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {translate(lang, 'seeAll')}
            </button>
          </div>
        </div>
        <div
          ref={(el) => {
            railRefs.current[railKey] = el;
          }}
          className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          {tracks.map((tr, idx) => renderAccesoRapidoTrackCard(tr, idx, tracks, railKey))}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 min-w-0 max-w-full">
      {/* Full-Bleed Single Release Hero reaching top edge; Melodic logo top-left & 3-dots + Equalizer top-right */}
      <div className="relative -mx-4 sm:-mx-8 overflow-x-clip">
        {/* Subtle whitish pearlescent top header fade */}
        <div
          className="absolute top-0 inset-x-0 z-20 h-28 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(244,247,255,0.10) 40%, transparent 100%)',
          }}
          aria-hidden="true"
        />

        {/* Floating Top-Left Brand Logo & Wordmark */}
        <div className="absolute top-[max(0.9rem,calc(var(--safe-top)+0.55rem))] left-4 sm:left-8 z-30 pointer-events-none flex items-center gap-2.5 drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
          <span
            className="mix-neon-card !rounded-xl w-9 h-9 flex items-center justify-center shrink-0"
            style={{ ['--mix-delay' as string]: '0s' }}
          >
            <span className="mix-neon-border-layer" aria-hidden="true">
              <span className="mix-neon-ring" />
            </span>
            <MelodicBrandMark className="relative z-[1] w-[32px] h-[32px] rounded-[10px]" />
          </span>
          <span className="font-display text-[19px] sm:text-xl font-extrabold tracking-tight text-white">
            Melodic
          </span>
        </div>

        {/* Minimal floating top-right Star Like + Options buttons */}
        <div
          ref={headerMenuRef}
          className="absolute top-[max(0.85rem,calc(var(--safe-top)+0.5rem))] right-3.5 sm:right-6 z-30"
        >
          {(() => {
            const heroActionTrack =
              resolvedPlayingTrack ||
              artistNewReleases[Math.min(activeReleaseIdx, Math.max(0, artistNewReleases.length - 1))] ||
              featuredStationTrack;
            const heroLiked = heroActionTrack ? likedTrackIds.has(heroActionTrack.id) : false;
            return (
              <div className="flex items-center gap-2">
                {heroActionTrack && onToggleLike && (
                  <button
                    type="button"
                    onClick={() => onToggleLike(heroActionTrack)}
                    className="mix-neon-card !rounded-full w-9 h-9 flex items-center justify-center text-white transition-all active:scale-95"
                    style={{ ['--mix-delay' as string]: '-0.6s' }}
                    aria-label={translate(lang, 'favorites')}
                    aria-pressed={heroLiked}
                    title={`${translate(lang, 'favorites')} · ${heroActionTrack.title}`}
                  >
                    <span className="mix-neon-border-layer" aria-hidden="true">
                      <span className="mix-neon-ring" />
                    </span>
                    <LikeStarsIcon
                      className="relative z-[1] w-[18px] h-[18px]"
                      filled={heroLiked}
                      style={
                        heroLiked
                          ? { color: accentColor, filter: `drop-shadow(0 0 8px ${accentColor}88)` }
                          : undefined
                      }
                    />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setHeaderMenuOpen((v) => !v)}
                  className="mix-neon-card !rounded-full w-9 h-9 flex items-center justify-center text-white transition-all"
                  style={{ ['--mix-delay' as string]: '-1.2s' }}
                  aria-label={es ? 'Opciones' : 'Options'}
                  aria-expanded={headerMenuOpen}
                  title={es ? 'Opciones' : 'Options'}
                >
                  <span className="mix-neon-border-layer" aria-hidden="true">
                    <span className="mix-neon-ring" />
                  </span>
                  <MoreVertical className="relative z-[1] w-[18px] h-[18px] mix-neon-icon" strokeWidth={2} />
                </button>
              </div>
            );
          })()}

          {headerMenuOpen && (
            <div className="absolute right-0 mt-2 w-68 max-h-[75vh] overflow-y-auto rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-40">
              {/* Source filter (Todo / Local / Red) */}
              <div className="px-1.5 pt-1 pb-2 mb-1 border-b border-white/10">
                <div
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10"
                  role="group"
                  aria-label="Source filter"
                >
                  {(
                    [
                      ['all', translate(lang, 'all')],
                      ['local', translate(lang, 'local')],
                      ['network', translate(lang, 'network')],
                    ] as const
                  ).map(([id, label]) => {
                    const active = sourceFilter === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeSourceFilter(id)}
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          active ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Genre chips inside menu */}
              {availableGenres.length > 0 && (
                <div className="px-1.5 pt-1 pb-2 mb-1 border-b border-white/10">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedGenre('all')}
                      className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        selectedGenre === 'all'
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {translate(lang, 'all')}
                    </button>
                    {availableGenres.map((genre) => {
                      const active = selectedGenre === genre;
                      return (
                        <button
                          key={genre}
                          type="button"
                          onClick={() => setSelectedGenre(active ? 'all' : genre)}
                          className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:text-white'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {genre}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Primary Navigation Actions */}
              {featuredStationTrack && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onStartRadio(featuredStationTrack);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <StationStarsIcon className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span className="truncate">{translate(lang, 'startRadio')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      if (onShuffleAllArtists) {
                        onShuffleAllArtists();
                      } else if (artistNewReleases.length > 0) {
                        const shuffled = [...artistNewReleases].sort(() => Math.random() - 0.5);
                        onPlayQueue(shuffled, 0);
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{es ? 'Reproducción aleatoria' : 'Shuffle'}</span>
                  </button>

                  {onPlayNextTracks && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = artistNewReleases[activeReleaseIdx] || featuredStationTrack;
                        setHeaderMenuOpen(false);
                        onPlayNextTracks([target]);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                    >
                      <ListEnd className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span className="truncate">{translate(lang, 'playNext')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = artistNewReleases[activeReleaseIdx] || featuredStationTrack;
                      setHeaderMenuOpen(false);
                      onOpenContext(target);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{es ? 'Opciones del lanzamiento' : 'Release options'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onSeeAllLibrary('subscriptions');
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
              >
                {subscriptions.length > 0 ? (
                  <BellRing className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                ) : (
                  <Bell className="w-4 h-4 shrink-0 text-zinc-300" />
                )}
                <span className="truncate">{es ? 'Suscripciones' : 'Subscriptions'}</span>
              </button>

              {(onUploadHomeHeader || onUploadHomeHero || onUploadCustomBg || homeHeaderImage || homeHeroImage || customBgActive) && (
                <div className="pt-1 mt-1 border-t border-white/10 space-y-0.5">
                  {onUploadHomeHeader && (
                    <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                      <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">
                        {es ? 'Cambiar imagen / GIF cabecera' : 'Change header image / GIF'}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          setHeaderMenuOpen(false);
                          if (file) onUploadHomeHeader(file);
                        }}
                      />
                    </label>
                  )}

                  {onUploadHomeHero && (
                    <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                      <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                      <span className="truncate">
                        {es ? 'Cambiar imagen / GIF principal' : 'Change home image / GIF'}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          setHeaderMenuOpen(false);
                          if (file) onUploadHomeHero(file);
                        }}
                      />
                    </label>
                  )}

                  {onUploadCustomBg && (
                    <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                      <ImagePlus className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span className="truncate">
                        {es ? 'Subir fondo de pantalla amplio' : 'Upload full screen wallpaper'}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          setHeaderMenuOpen(false);
                          if (file) onUploadCustomBg(file);
                        }}
                      />
                    </label>
                  )}

                  {homeHeaderImage && onClearHomeHeader && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onClearHomeHeader();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {es ? 'Quitar imagen / GIF cabecera' : 'Remove header image / GIF'}
                      </span>
                    </button>
                  )}

                  {homeHeroImage && onResetHomeHero && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onResetHomeHero();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-zinc-300 flex items-center gap-2.5 text-left transition-colors"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0 text-zinc-400" />
                      <span className="truncate">
                        {es ? 'Restaurar carátula dinámica' : 'Restore dynamic cover'}
                      </span>
                    </button>
                  )}

                  {customBgActive && onClearCustomBg && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onClearCustomBg();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {es ? 'Quitar fondo de pantalla' : 'Remove wallpaper'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top Full-Bleed Single Release Stage (horizontal touch-swipe through 15 releases) */}
        {!usePreviousUi ? (
          <section className="relative z-10 w-full">
            {youtubeActive ? (
              <div className="relative flex items-center justify-center w-full pt-safe-top bg-black shadow-2xl">
                <div
                  id="melodic-yt-home-target"
                  className="w-full max-w-[640px] min-h-[220px] aspect-video bg-black"
                  aria-label={es ? 'Vídeo en reproducción' : 'Video playback'}
                />
              </div>
            ) : artistNewReleases.length > 0 ? (
              <div
                ref={heroCarouselRef}
                className="flex w-full overflow-x-auto no-scrollbar snap-x snap-mandatory"
                style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const slideWidth = Math.max(1, el.clientWidth);
                  const nextIdx = Math.round(el.scrollLeft / slideWidth);
                  if (nextIdx !== activeReleaseIdx && nextIdx >= 0 && nextIdx < artistNewReleases.length) {
                    setActiveReleaseIdx(nextIdx);
                  }
                }}
              >
                {artistNewReleases.map((tr, idx) => {
                  const active = currentTrackId === tr.id;
                  const isHeroPlayingTrack = Boolean(resolvedPlayingTrack && tr.id === resolvedPlayingTrack.id);
                  const coverRaw =
                    idx === 0 && homeHeroImage && !isHeroPlayingTrack
                      ? homeHeroImage
                      : resolveTrackCover(tr);
                  const coverHi = coverRaw ? upgradeCoverUrl(coverRaw) : COVER_ARTWORKS.neonSynth;
                  return (
                    <div
                      key={`rel_hero_${tr.id}_${idx}`}
                      role="button"
                      tabIndex={0}
                      {...createCalmTapHandler(() => {
                        if (active && onOpenPlayer) {
                          onOpenPlayer();
                        } else {
                          onPlayQueue(artistNewReleases, idx);
                        }
                      })}
                      className="relative w-full min-w-full shrink-0 snap-center h-[clamp(318px,52dvh,490px)] sm:h-[525px] overflow-hidden bg-transparent cursor-pointer select-none"
                      style={{ touchAction: 'pan-x pan-y' }}
                    >
                      {/* Masked cover artwork dissolves smoothly at both top and bottom edges */}
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          WebkitMaskImage:
                            'linear-gradient(to bottom, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.52) 9%, #000 20%, #000 50%, rgba(0,0,0,0.88) 60%, rgba(0,0,0,0.62) 72%, rgba(0,0,0,0.34) 83%, rgba(0,0,0,0.12) 92%, rgba(0,0,0,0.03) 97%, transparent 100%)',
                          maskImage:
                            'linear-gradient(to bottom, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.52) 9%, #000 20%, #000 50%, rgba(0,0,0,0.88) 60%, rgba(0,0,0,0.62) 72%, rgba(0,0,0,0.34) 83%, rgba(0,0,0,0.12) 92%, rgba(0,0,0,0.03) 97%, transparent 100%)',
                        }}
                      >
                        <CoverArt
                          track={tr}
                          src={coverHi}
                          alt={tr.title}
                          className="w-full h-full"
                          rounded="rounded-none"
                        />
                      </div>

                      {/* Soft frosted whitish top edge gradient */}
                      <div
                        className="absolute inset-x-0 top-0 h-32 backdrop-blur-[3px] pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(to bottom, rgba(255,255,255,0.28) 0%, rgba(248,250,255,0.14) 44%, transparent 100%)',
                          WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, #000 48%, transparent 100%)',
                          maskImage: 'linear-gradient(to bottom, #000 0%, #000 48%, transparent 100%)',
                        }}
                      />
                      {/* Elongated bell-feathered bottom blur: builds gently from poquito to peak, then feathers cleanly out */}
                      <div
                        className="absolute inset-x-0 bottom-0 h-[74%] backdrop-blur-[6px] pointer-events-none"
                        style={{
                          WebkitMaskImage:
                            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.12) 18%, rgba(0,0,0,0.44) 42%, rgba(0,0,0,0.82) 66%, rgba(0,0,0,0.42) 84%, rgba(0,0,0,0.12) 94%, transparent 100%)',
                          maskImage:
                            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.12) 18%, rgba(0,0,0,0.44) 42%, rgba(0,0,0,0.82) 66%, rgba(0,0,0,0.42) 84%, rgba(0,0,0,0.12) 94%, transparent 100%)',
                        }}
                      />
                      {/* Extended soft legibility cushion + gradual whitish frosted mist at lower profile */}
                      <div
                        className="absolute inset-x-0 bottom-0 h-[76%] pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(to bottom, transparent 0%, rgba(12,12,16,0.14) 22%, rgba(22,22,28,0.34) 46%, rgba(28,30,38,0.28) 64%, rgba(232,238,252,0.15) 79%, rgba(255,255,255,0.22) 89%, rgba(255,255,255,0.09) 96%, transparent 100%)',
                        }}
                      />

                      {/* Bottom-Left Iniciar emisora + Typography */}
                      <div className="absolute inset-x-0 bottom-0 px-5 sm:px-8 pb-7 sm:pb-9 pointer-events-none">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onTouchEnd={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartRadio(tr);
                          }}
                          className="pointer-events-auto mb-1.5 min-h-[28px] px-0 py-0.5 bg-transparent border-0 text-[12px] font-semibold text-white/95 hover:text-white inline-flex items-center gap-1.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.92)] transition-transform active:scale-95"
                          aria-label={translate(lang, 'startRadio')}
                          title={translate(lang, 'startRadio')}
                        >
                          <StationStarsIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                          <span>{es ? 'Iniciar emisora' : translate(lang, 'startRadio')}</span>
                        </button>
                        <h1 className="font-display text-[26px] sm:text-4xl font-extrabold leading-[1.08] tracking-tight text-white line-clamp-2 drop-shadow-[0_2px_16px_rgba(0,0,0,0.95)]">
                          {tr.title}
                        </h1>
                        <div className="flex items-center gap-2 mt-1.5 min-w-0 w-full overflow-hidden">
                          {active && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: accentColor }}
                              aria-hidden="true"
                            />
                          )}
                          <SlidingArtistText
                            text={`${tr.artist}${tr.year ? ` · ${tr.year}` : ''}`}
                            className="flex-1 min-w-0 text-[15px] sm:text-base text-zinc-200/95 font-medium drop-shadow-[0_1px_10px_rgba(0,0,0,0.9)]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="relative h-[395px] sm:h-[435px] w-full overflow-hidden bg-transparent flex items-end justify-between gap-4 px-5 sm:px-8 pb-8">
                {homeHeaderImage && (
                  <img
                    src={homeHeaderImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                    style={{
                      WebkitMaskImage:
                        'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 8%, #000 20%, #000 48%, rgba(0,0,0,0.78) 62%, rgba(0,0,0,0.42) 78%, rgba(0,0,0,0.12) 92%, transparent 100%)',
                      maskImage:
                        'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 8%, #000 20%, #000 48%, rgba(0,0,0,0.78) 62%, rgba(0,0,0,0.42) 78%, rgba(0,0,0,0.12) 92%, transparent 100%)',
                    }}
                  />
                )}
                <div
                  className="absolute inset-0 backdrop-blur-[6px] pointer-events-none"
                  style={{
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.14) 24%, rgba(0,0,0,0.48) 48%, rgba(0,0,0,0.78) 70%, rgba(0,0,0,0.28) 88%, transparent 100%)',
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.14) 24%, rgba(0,0,0,0.48) 48%, rgba(0,0,0,0.78) 70%, rgba(0,0,0,0.28) 88%, transparent 100%)',
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.06) 24%, rgba(16,16,22,0.22) 52%, rgba(24,24,32,0.30) 68%, rgba(235,240,252,0.16) 82%, rgba(255,255,255,0.20) 90%, rgba(255,255,255,0.06) 96%, transparent 100%)',
                  }}
                />
                <div className="relative z-10 min-w-0">
                  <h1 className="font-display text-3xl font-extrabold text-white">
                    {translate(lang, 'homeGreeting')}
                  </h1>
                  <p className="text-sm text-zinc-300 mt-1">{translate(lang, 'homeGreetingSub')}</p>
                </div>
                {onOpenPlayer && (
                  <button
                    type="button"
                    onClick={handleHeroPlay}
                    className="relative z-10 w-12 h-12 rounded-full text-black flex items-center justify-center shrink-0"
                    style={{ backgroundColor: accentColor }}
                    aria-label={translate(lang, 'playAll')}
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                )}
              </div>
            )}
          </section>
        ) : (
          <div className="relative h-[max(6.25rem,calc(var(--safe-top)+4.75rem))] w-full overflow-hidden">
            {homeHeaderImage && (
              <>
                <img
                  src={homeHeaderImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 14%, #000 32%, #000 62%, rgba(0,0,0,0.42) 84%, transparent 100%)',
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 14%, #000 32%, #000 62%, rgba(0,0,0,0.42) 84%, transparent 100%)',
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(255,255,255,0.24) 0%, transparent 34%, transparent 56%, rgba(255,255,255,0.22) 100%)',
                  }}
                />
              </>
            )}
          </div>
        )}

        {sourceFilter === 'local' && filteredPool.length === 0 && (
          <div className="relative z-10 mx-4 sm:mx-8 mt-3 rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3 text-xs text-zinc-400">
            {es
              ? 'Aún no hay archivos locales importados — mostrando todo tu catálogo.'
              : 'No local files imported yet — showing full catalog.'}
          </div>
        )}
      </div>

      {/* Quick Accent Action Toolbar + 3 Solid Mix Tiles matching reference proportions */}
      <section className="!mt-2.5 sm:!mt-3.5 space-y-1.5">
        {/* 3-icon accent toolbar matching reference */}
        <div className="grid grid-cols-3 items-center justify-items-center">
          <button
            type="button"
            onClick={handleCycleSourceFilter}
            className="min-w-[44px] min-h-[32px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Filtrar origen de música' : 'Filter music source'}
            title={
              sourceFilter === 'all'
                ? es
                  ? 'Filtro: Todo'
                  : 'Filter: All'
                : sourceFilter === 'local'
                ? es
                  ? 'Filtro: Local'
                  : 'Filter: Local'
                : es
                ? 'Filtro: Red'
                : 'Filter: Network'
            }
          >
            <Filter className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>

          <button
            type="button"
            onClick={() => handleLaunchHomeMix('tracks')}
            className="min-w-[44px] min-h-[32px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Reproducir cola aleatoria' : 'Play shuffled queue'}
            title={es ? 'Reproducir cola aleatoria' : 'Play shuffled queue'}
          >
            <ListMusic className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenStreaming) {
                onOpenStreaming();
              } else if (activeOrFeaturedTrack) {
                onStartRadio(activeOrFeaturedTrack);
              } else {
                onOpenEq?.();
              }
            }}
            className="min-w-[44px] min-h-[32px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
            title={es ? 'Radios y streaming' : 'Radio & streaming'}
          >
            <Cast className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>
        </div>

        {/* 4 Neon Rotating Luminous Border Mix Tiles (uniform height & hairline sheen) */}
        <div className="grid grid-cols-4 gap-2 sm:gap-2.5 pt-0.5 items-stretch">
          {[
            {
              key: 'tracks',
              label: es ? 'Canciones' : 'Songs',
              aria: es ? 'Crear mix de canciones' : 'Create songs mix',
              delay: '0s',
              Icon: Music2,
              onClick: () => handleLaunchHomeMix('tracks'),
            },
            {
              key: 'album',
              label: es ? 'Álbumes' : 'Albums',
              aria: es ? 'Crear mix de álbumes' : 'Create album mix',
              delay: '-0.95s',
              Icon: Disc3,
              onClick: () => handleLaunchHomeMix('album'),
            },
            {
              key: 'decade',
              label: es ? 'Décadas' : 'Decades',
              aria: es ? 'Crear mix de décadas' : 'Create decade mix',
              delay: '-1.9s',
              Icon: CalendarClock,
              onClick: () => handleLaunchHomeMix('decade'),
            },
            {
              key: 'smart',
              label: es ? 'Inteligente' : 'Smart mix',
              aria: es ? 'Crear mix inteligente personalizado' : 'Create custom smart mix',
              delay: '-2.85s',
              Icon: Sparkles,
              onClick: () => setSmartMixOpen(true),
            },
          ].map(({ key, label, aria, delay, Icon, onClick }) => (
            <button
              key={key}
              type="button"
              onClick={onClick}
              aria-label={aria}
              title={aria}
              className="mix-neon-card w-full h-[74px] sm:h-[88px] min-w-0 text-center"
              style={{ ['--mix-delay' as string]: delay }}
            >
              <span className="mix-neon-border-layer" aria-hidden="true">
                <span className="mix-neon-ring" />
              </span>
              <span className="mix-neon-inner flex flex-col items-center justify-center gap-1.5 px-1 py-2 min-w-0">
                <Icon
                  className="w-[22px] h-[22px] sm:w-[28px] sm:h-[28px] mix-neon-icon shrink-0"
                  strokeWidth={1.9}
                />
                <span className="text-[10.5px] sm:text-[12px] font-semibold text-zinc-100 leading-none tracking-[0.01em] truncate max-w-full">
                  {label}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Continuar escuchando — wide horizontal cards matching reference */}
      {continueListeningCards.length > 0 && (
        <section className="!mt-3.5 sm:!mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Continuar escuchando' : 'Continue listening'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('songs')}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todas las canciones' : 'See all songs'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {continueListeningCards.map((card) => (
              <div
                key={card.key}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(card.tracks, card.index))}
                className="relative snap-start shrink-0 w-[82vw] max-w-[330px] h-[78px] rounded-2xl overflow-hidden bg-zinc-950/90 border border-white/[0.08] cursor-pointer active:scale-[0.985] transition-transform flex items-center gap-3 p-2"
              >
                {/* Dimmed full-width cover backdrop */}
                <img
                  src={upgradeCoverUrl(card.cover)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-30 scale-105 pointer-events-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#070708]/95 via-[#070708]/75 to-[#070708]/85 pointer-events-none"
                  aria-hidden="true"
                />

                {/* Square thumbnail with circular play badge bottom-left */}
                <div className="relative z-10 w-[62px] h-[62px] rounded-xl overflow-hidden shrink-0 shadow-md ring-1 ring-white/10">
                  <CoverArt track={card.track} alt={card.title} className="w-full h-full" rounded="rounded-xl" />
                  <span
                    className="absolute bottom-1 left-1 w-6 h-6 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                    aria-hidden="true"
                  >
                    <Play className="w-3 h-3 fill-current ml-0.5" style={{ color: accentColor }} />
                  </span>
                </div>

                {/* Clean Title + Artist */}
                <div className="relative z-10 min-w-0 flex-1 self-center pr-1">
                  <p className="text-[13.5px] font-semibold text-white leading-snug truncate drop-shadow-sm">
                    {card.progressLabel}
                  </p>
                  <p className="text-[11.5px] text-zinc-300/85 leading-snug truncate mt-0.5">
                    {card.subtitle}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Álbumes añadidos recientemente — square cover strip matching reference */}
      {recentAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Álbumes añadidos recientemente' : 'Recently added albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentAlbumsList.map((alb) => (
              <div
                key={alb.key}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="snap-start shrink-0 w-[132px] sm:w-[152px] cursor-pointer group active:scale-[0.98] transition-transform"
              >
                <div className="w-full aspect-square rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] shadow-md">
                  <CoverArt
                    track={alb.tracks[0]}
                    alt={alb.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                    rounded="rounded-xl"
                  />
                </div>
                <p className="text-[13px] font-semibold text-white truncate mt-2 leading-tight">
                  {alb.title}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5 leading-tight">
                  {alb.artist}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Redescubrir álbumes — large square cards with overlaid artist & album title */}
      {rediscoverAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Redescubrir álbumes' : 'Rediscover albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {rediscoverAlbumsList.map((alb) => (
              <div
                key={`redisc_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="relative snap-start shrink-0 w-[52vw] max-w-[204px] aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.06] shadow-lg cursor-pointer group active:scale-[0.98] transition-transform"
              >
                <CoverArt
                  track={alb.tracks[0]}
                  alt={alb.title}
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                  rounded="rounded-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 p-3 pointer-events-none">
                  <p className="text-[11px] font-medium text-zinc-200 truncate">{alb.artist}</p>
                  <p className="text-sm font-bold text-white truncate leading-tight mt-0.5">{alb.title}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Últimos álbumes reproducidos — 2-row horizontal scrollable grid matching reference */}
      {recentPlayedAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Últimos álbumes reproducidos' : 'Recently played albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="grid grid-flow-col grid-rows-2 auto-cols-[68vw] sm:auto-cols-[248px] gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentPlayedAlbumsList.map((alb) => (
              <div
                key={`recplay_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="relative snap-start h-[138px] rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] cursor-pointer group active:scale-[0.985] transition-transform"
              >
                <CoverArt
                  track={alb.tracks[0]}
                  alt={alb.title}
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                  rounded="rounded-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/20 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <p className="absolute inset-x-3 bottom-2.5 text-center text-[13px] font-semibold text-white truncate drop-shadow pointer-events-none">
                  {alb.title}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Artistas aleatorios — circular avatars matching reference */}
      {randomArtistsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Artistas aleatorios' : 'Random artists'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('artists')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver artistas' : 'See artists'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {randomArtistsList.map((artist) => (
              <div
                key={`rand_art_${artist.key}`}
                role="button"
                tabIndex={0}
                {...createTapAndLongPressHandlers(
                  () => {
                    if (onOpenArtist) {
                      onOpenArtist(artist.name, artist.tracks);
                    } else {
                      onPlayQueue(artist.tracks, 0);
                    }
                  },
                  () =>
                    setCollectionMenu({
                      kind: 'mix',
                      title: artist.name,
                      subtitle: `${artist.tracks.length} ${translate(lang, 'tracks')}`,
                      cover: artist.track?.cover,
                      tracks: artist.tracks,
                    })
                )}
                className="snap-start shrink-0 w-[120px] sm:w-[136px] flex flex-col items-center cursor-pointer group active:scale-[0.97] transition-transform select-none"
              >
                <div className="w-[120px] h-[120px] sm:w-[136px] sm:h-[136px] rounded-full overflow-hidden bg-zinc-900 border border-white/[0.08] shadow-md">
                  <CoverArt
                    track={artist.track}
                    alt={artist.name}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                    rounded="rounded-full"
                  />
                </div>
                <p className="text-[13px] font-medium text-white truncate max-w-full mt-2.5 text-center">
                  {artist.name}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Álbumes aleatorios — wide landscape backdrop cards matching reference */}
      {randomAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Álbumes aleatorios' : 'Random albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {randomAlbumsList.map((alb) => (
              <div
                key={`rand_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createTapAndLongPressHandlers(
                  () => onPlayQueue(alb.tracks, 0),
                  () => {
                    const origTitle = alb.title || alb.key;
                    const displayTitle = customLabels[`alb_${origTitle}`]?.trim() || origTitle;
                    setCollectionMenu({
                      kind: 'mix',
                      title: displayTitle,
                      originalTitle: origTitle,
                      subtitle: `${alb.artist || ''} · ${alb.tracks.length} ${translate(lang, 'tracks')}`,
                      cover: alb.cover,
                      tracks: alb.tracks,
                      albumKey: `alb_${origTitle}`,
                      renameKind: 'album',
                    });
                  }
                )}
                className="relative snap-start shrink-0 w-[72vw] max-w-[280px] h-[82px] rounded-xl overflow-hidden bg-zinc-950 border border-white/[0.06] cursor-pointer active:scale-[0.985] transition-transform flex items-center gap-3 p-2.5 select-none"
              >
                <img
                  src={upgradeCoverUrl(alb.cover)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105 pointer-events-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#070708]/92 via-[#070708]/68 to-[#070708]/82 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="relative z-10 w-[62px] h-[62px] rounded-lg overflow-hidden shrink-0 ring-1 ring-white/10 shadow-md">
                  <CoverArt track={alb.tracks[0]} alt={alb.title} className="w-full h-full" rounded="rounded-lg" />
                  <span
                    className="absolute bottom-1 left-1 w-6 h-6 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                    aria-hidden="true"
                  >
                    <Play className="w-3 h-3 fill-current ml-0.5" style={{ color: accentColor }} />
                  </span>
                </div>
                <div className="relative z-10 min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white truncate">{alb.genre}</p>
                  <p className="text-xs text-zinc-300/90 truncate mt-0.5">{alb.artist}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Continuar escuchando el álbum — compact square covers with play badge bottom-left */}
      {recentAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Continuar escuchando el álbum' : 'Continue listening to album'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentAlbumsList.slice(0, 12).map((alb) => (
              <div
                key={`cont_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(alb.tracks, 0))}
                className="relative snap-start shrink-0 w-[100px] h-[100px] rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] cursor-pointer active:scale-[0.97] transition-transform"
              >
                <CoverArt track={alb.tracks[0]} alt={alb.title} className="w-full h-full" rounded="rounded-xl" />
                <span
                  className="absolute bottom-1.5 left-1.5 w-7 h-7 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                  aria-hidden="true"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" style={{ color: accentColor }} />
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pistas más reproducidas — clean vertical list matching reference */}
      {topTracksRows.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Pistas más reproducidas' : 'Most played tracks'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('songs')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todas las canciones' : 'See all songs'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div className="space-y-1">
            {topTracksRows.map((tr, idx) => (
              <div
                key={`top_row_${tr.id}`}
                role="button"
                tabIndex={0}
                {...createTapAndLongPressHandlers(
                  () => onPlayQueue(mostPlayedPool, idx),
                  () => onOpenContext(tr)
                )}
                className="flex items-center gap-3 px-1.5 py-2 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] cursor-pointer transition-colors select-none"
              >
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-zinc-900 shrink-0 border border-white/[0.06]">
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-lg" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-white truncate leading-tight">{tr.title}</p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5 leading-tight">
                    {[tr.artist, tr.year].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">
                  {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenContext(tr);
                  }}
                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
                  aria-label={es ? `Opciones de ${tr.title}` : `Options for ${tr.title}`}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Marcador rápido — swipeable horizontal columns/pages of 6 large icons */}
      {showSpeedDial && speedDialCards.length > 0 && (() => {
        const tiles: Array<
          | { isConfig: false; card: (typeof speedDialCards)[number] }
          | { isConfig: true }
        > = [
          ...speedDialCards.map((card) => ({ isConfig: false as const, card })),
          { isConfig: true as const },
        ];
        const pages: Array<typeof tiles> = [];
        for (let i = 0; i < tiles.length; i += 6) {
          pages.push(tiles.slice(i, i + 6));
        }
        return (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {es ? 'Marcador rápido' : 'Speed dial'}
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleShuffleSpeedDial}
                  className="min-h-[34px] px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors active:scale-95"
                  aria-label={es ? 'Reproducir marcador rápido en aleatorio' : 'Shuffle speed dial'}
                  title={es ? 'Reproducir todo lo marcado en aleatorio' : 'Shuffle all pinned items'}
                >
                  <Shuffle className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                  <span>{es ? 'Aleatorio' : 'Shuffle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenSpeedDialSettings ? onOpenSpeedDialSettings() : onOpenSettings?.())}
                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
                  aria-label={es ? 'Opciones de marcador rápido' : 'Speed dial options'}
                  title={es ? 'Opciones de marcador rápido' : 'Speed dial options'}
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
              style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
            >
              {pages.map((page, pageIdx) => (
                <div
                  key={`sd_page_${pageIdx}`}
                  className="snap-start shrink-0 w-[88vw] max-w-[420px] sm:w-[404px] rounded-[28px] bg-[#141418]/92 border border-white/[0.08] p-3 shadow-xl"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {page.map((entry, idx) => {
                      if (entry.isConfig) {
                        return (
                          <button
                            key={`sd_cfg_${pageIdx}_${idx}`}
                            type="button"
                            onClick={() => (onOpenSpeedDialSettings ? onOpenSpeedDialSettings() : onOpenSettings?.())}
                            className="aspect-square rounded-[20px] bg-[#2c2c31] hover:bg-[#38383f] active:scale-95 border border-white/[0.06] flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
                            aria-label={es ? 'Configurar marcador rápido' : 'Configure speed dial'}
                            title={es ? 'Configurar marcador rápido' : 'Configure speed dial'}
                          >
                            <MoreVertical className="w-11 h-11 text-white" />
                            <span className="text-[11px] font-medium text-zinc-300">
                              {es ? 'Editar' : 'Edit'}
                            </span>
                          </button>
                        );
                      }
                      const { card } = entry;
                      const handleTap = () => {
                        if (card.kind === 'playlist' && card.playlistId && onOpenPlaylist) {
                          onOpenPlaylist(card.playlistId);
                        } else if (card.kind === 'artist' && card.artistName && onOpenArtist) {
                          onOpenArtist(card.artistName, card.tracks);
                        } else if (card.kind === 'track' && card.track) {
                          const trackIdx = quickPicksPool.findIndex((t) => t.id === card.track!.id);
                          if (trackIdx >= 0) onPlayQueue(quickPicksPool, trackIdx);
                          else onPlayQueue([card.track], 0);
                        } else if (card.tracks.length > 0) {
                          if (onOpenMix) {
                            onOpenMix({
                              title: card.title,
                              cover: card.cover,
                              tracks: card.tracks,
                            });
                          } else {
                            onPlayQueue(card.tracks, 0);
                          }
                        }
                      };
                      return (
                        <div
                          key={`${card.kind}_${card.key}`}
                          role="button"
                          tabIndex={0}
                          {...createTapAndLongPressHandlers(handleTap, () => {
                            if (card.kind === 'track' && card.track) {
                              onOpenContext(card.track);
                            } else {
                              setCollectionMenu({
                                kind: 'mix',
                                title: card.title,
                                originalTitle: card.title,
                                subtitle: `${card.tracks.length} ${translate(lang, 'tracks')}`,
                                cover: card.cover,
                                tracks: card.tracks,
                                playlistId: card.kind === 'playlist' ? card.playlistId : undefined,
                                renameKind: card.kind === 'playlist' ? 'playlist' : undefined,
                              });
                            }
                          })}
                          className="group relative aspect-square rounded-[20px] overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/25 transition-all cursor-pointer select-none shadow-md"
                          style={{ touchAction: 'pan-x pan-y' }}
                        >
                          {card.tracks.length > 1 ? (
                            <MixCoverCollage
                              tracks={card.tracks}
                              fallbackCover={card.cover}
                              title={card.title}
                            />
                          ) : (
                            <CoverArt
                              track={card.track || card.tracks[0]}
                              src={card.cover}
                              alt={card.title}
                              className="w-full h-full"
                              rounded="rounded-none"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/25 to-transparent pointer-events-none" />

                          {/* Top-right white bookmark badge */}
                          <span
                            className="absolute top-2.5 right-2.5 pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                            aria-hidden="true"
                          >
                            <Bookmark className="w-4 h-4 text-white fill-white" />
                          </span>

                          <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-center justify-between gap-1.5 pointer-events-none">
                            <p className="text-[13px] font-bold text-white truncate leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                              {card.title}
                            </p>
                            <ChevronRight className="w-4 h-4 text-white/90 shrink-0" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {subscriptions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Suscripciones' : 'Subscriptions'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('subscriptions')}
              className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {translate(lang, 'seeAll')}
            </button>
          </div>
          <div
            ref={(el) => {
              railRefs.current.subscriptions = el;
            }}
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {subscriptions.map((sub) => (
              <div
                key={`${sub.kind}_${sub.id}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onOpenSubscription?.(sub))}
                className="group relative w-[43vw] max-w-[192px] sm:w-[184px] aspect-square shrink-0 snap-start rounded-[20px] overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/25 transition-all cursor-pointer select-none shadow-lg"
                style={{ touchAction: 'pan-x pan-y' }}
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
                    setCollectionMenu({
                      kind: 'sub',
                      title: sub.title,
                      subtitle: sub.subtitle || (sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'),
                      cover: sub.cover,
                      sub,
                    });
                  }}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-white hover:bg-black/90 flex items-center justify-center opacity-100 sm:opacity-85 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                  aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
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
        </section>
      )}

      {/* Tu descubrimiento diario (Editorial Mix Carousel matching reference) */}
      {dailyDiscoveryMixes.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[22px] sm:text-2xl font-extrabold tracking-tight text-white">
              {es ? 'Tu descubrimiento diario' : 'Your daily discovery'}
            </h2>
            <button
              type="button"
              onClick={() => railRefs.current.dailyDiscovery?.scrollBy({ left: 320, behavior: 'smooth' })}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver más mixes diarios' : 'More daily mixes'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            ref={(el) => {
              railRefs.current.dailyDiscovery = el;
            }}
            className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {dailyDiscoveryMixes.map((card) => (
              <div
                key={card.key}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(card.tracks, 0))}
                className="group relative w-[78vw] max-w-[320px] sm:w-[296px] aspect-square shrink-0 snap-start rounded-[22px] overflow-hidden cursor-pointer select-none shadow-2xl border border-white/10"
                style={{
                  background: `linear-gradient(155deg, ${card.bgFrom} 0%, ${card.bgTo} 100%)`,
                  touchAction: 'pan-x pan-y',
                }}
              >
                {/* Subtle vertical editorial stripes */}
                <div
                  className="absolute inset-0 pointer-events-none opacity-20"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(to right, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 1px, transparent 1px, transparent 58px)',
                  }}
                  aria-hidden="true"
                />

                {/* Top-right framed cover artwork */}
                <div className="absolute top-0 right-0 w-[76%] h-[68%] overflow-hidden pointer-events-none">
                  <CoverArt
                    track={card.tracks[0]}
                    src={card.cover}
                    alt={card.title}
                    className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
                    rounded="rounded-none"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(180deg, rgba(0,0,0,0.48) 0%, transparent 45%, ${card.bgFrom}dd 100%)`,
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(90deg, ${card.bgFrom}d8 0%, transparent 38%)`,
                    }}
                  />
                </div>

                {/* Decorative subtle accent dots */}
                <span
                  className="absolute left-0 top-[68%] w-3 h-3 rounded-full -translate-x-1/2 pointer-events-none opacity-85"
                  style={{ backgroundColor: card.accentDot }}
                  aria-hidden="true"
                />
                <span
                  className="absolute left-[64%] bottom-0 w-3.5 h-3.5 rounded-full translate-y-1/2 pointer-events-none opacity-80"
                  style={{ backgroundColor: card.accentDot }}
                  aria-hidden="true"
                />

                {/* Three-dots quick menu */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollectionMenu({
                      kind: 'mix',
                      title: card.title,
                      subtitle: card.artistsLine,
                      cover: card.cover,
                      tracks: card.tracks,
                    });
                  }}
                  className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-sm border border-white/15 text-white flex items-center justify-center transition-colors"
                  aria-label={es ? `Opciones de ${card.title}` : `Options for ${card.title}`}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {/* Top-left title & real artists line */}
                <div className="relative z-10 p-4 pr-12">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onOpenMix) {
                        onOpenMix({
                          title: card.title,
                          subtitle: card.artistsLine,
                          cover: card.cover,
                          tracks: card.tracks,
                        });
                      } else {
                        onPlayQueue(card.tracks, 0);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-left font-display text-[17px] font-bold text-white leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] hover:underline"
                  >
                    <span className="truncate max-w-[215px]">{card.title}</span>
                    <ChevronRight className="w-4 h-4 shrink-0 text-white/90" />
                  </button>
                  <p className="text-[13px] text-white/80 font-medium truncate mt-0.5 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                    {card.artistsLine}
                  </p>
                </div>

                {/* Bottom-left bold editorial typography */}
                <div className="absolute inset-x-0 bottom-0 p-4 pb-3.5 pointer-events-none">
                  <p className="font-display text-[36px] sm:text-[34px] font-bold leading-[0.94] tracking-tight text-black/90">
                    {card.bigTop}
                  </p>
                  <p className="font-display text-[38px] sm:text-[36px] font-extrabold leading-[0.96] tracking-tight text-white/95 drop-shadow-[0_2px_14px_rgba(0,0,0,0.28)]">
                    {card.bigBottom}
                  </p>
                </div>

                {/* Play badge on hover/bottom-right */}
                <div className="absolute bottom-3.5 right-3.5 z-10 w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shadow-lg group-active:scale-95 transition-transform pointer-events-none">
                  <Play className="w-4.5 h-4.5 fill-white ml-0.5" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Right-aligned Personalizar action matching reference */}
      {onOpenSettings && (
        <div className="flex justify-end pt-2 pb-1">
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[40px] px-4 rounded-xl text-sm font-medium text-zinc-200 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors active:scale-95"
          >
            <Pencil className="w-4 h-4 text-zinc-300" />
            <span>{es ? 'Personalizar' : 'Customize'}</span>
          </button>
        </div>
      )}

      {/* Three-dots Quick Options Sheet for Mix & Subscription Cards */}
      {collectionMenu && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setCollectionMenu(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 pb-2.5 border-b border-white/10">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                <CoverArt
                  track={collectionMenu.tracks?.[0]}
                  src={collectionMenu.cover}
                  alt={collectionMenu.title}
                  className="w-full h-full"
                  rounded="rounded-2xl"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{collectionMenu.title}</p>
                {collectionMenu.subtitle && (
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{collectionMenu.subtitle}</p>
                )}
                {collectionMenu.tracks && collectionMenu.tracks.length > 0 && (() => {
                  const chars = summarizeCollectionCharacteristics(collectionMenu.tracks, es);
                  return (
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
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={() => setCollectionMenu(null)}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {collectionMenu.renameKind && (
              <button
                type="button"
                onClick={() => {
                  const item = collectionMenu;
                  setCollectionMenu(null);
                  setRenameTarget({
                    kind: item.renameKind!,
                    key: item.albumKey || `pl_${item.playlistId || ''}`,
                    originalTitle: item.originalTitle || item.title,
                    playlistId: item.playlistId,
                  });
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
              >
                <Pencil className="w-4 h-4 shrink-0 mix-neon-icon" />
                <span>
                  {collectionMenu.renameKind === 'playlist'
                    ? es
                      ? 'Cambiar nombre de playlist'
                      : 'Rename playlist'
                    : es
                    ? 'Cambiar nombre de álbum'
                    : 'Rename album'}
                </span>
              </button>
            )}

            {collectionMenu.kind === 'mix' && collectionMenu.tracks && collectionMenu.tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const list = collectionMenu.tracks!;
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Play className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>{translate(lang, 'playAll')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const list = [...collectionMenu.tracks!].sort(() => Math.random() - 0.5);
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Reproducir en aleatorio' : 'Shuffle play'}</span>
                </button>

                {onPlayNextTracks && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = collectionMenu.tracks!;
                      setCollectionMenu(null);
                      onPlayNextTracks(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListEnd className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'playNext')}</span>
                  </button>
                )}

                {onAddTracksToQueue && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = collectionMenu.tracks!;
                      setCollectionMenu(null);
                      onAddTracksToQueue(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'toQueue')}</span>
                  </button>
                )}

                {onOpenMix && (
                  <button
                    type="button"
                    onClick={() => {
                      const item = collectionMenu;
                      setCollectionMenu(null);
                      onOpenMix({
                        title: item.title,
                        subtitle: item.subtitle,
                        cover: item.cover,
                        tracks: item.tracks!,
                      });
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const item = collectionMenu;
                    setCollectionMenu(null);
                    void handleExportCollectionTxt(item.title, item.tracks!);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Exportar canciones (.txt)' : 'Export songs (.txt)'}</span>
                </button>
              </>
            )}

            {collectionMenu.kind === 'sub' && collectionMenu.sub && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const sub = collectionMenu.sub!;
                    setCollectionMenu(null);
                    onOpenSubscription?.(sub);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>{es ? 'Abrir colección' : 'Open collection'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const title = collectionMenu.title;
                    setCollectionMenu(null);
                    try {
                      if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(title);
                        onToast?.(es ? 'Nombre copiado' : 'Name copied');
                      }
                    } catch {
                      // Ignore
                    }
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Copy className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Copiar nombre' : 'Copy name'}</span>
                </button>

                {onToggleSubscribe && (
                  <button
                    type="button"
                    onClick={() => {
                      const sub = collectionMenu.sub!;
                      setCollectionMenu(null);
                      onToggleSubscribe(sub);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
                  >
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <SmartMixModal
        open={smartMixOpen}
        es={es}
        allTracks={effectivePool.length ? effectivePool : allTracks}
        subscriptions={subscriptions}
        likedTrackIds={likedTrackIds}
        playCounts={playCounts}
        recentHistory={recentHistory}
        tasteGenres={tasteGenres}
        onClose={() => setSmartMixOpen(false)}
        onPlayMix={(tracks, title) => {
          onPlayQueue(tracks, 0);
          onToast?.(es ? `${title} iniciado` : `${title} started`);
        }}
        onSavePlaylist={onCreateSmartPlaylist}
        onToast={onToast}
      />

      <RenameItemModal
        isOpen={Boolean(renameTarget)}
        es={es}
        title={
          renameTarget?.kind === 'playlist'
            ? es
              ? 'Cambiar nombre de playlist'
              : 'Rename playlist'
            : es
            ? 'Cambiar nombre de álbum'
            : 'Rename album'
        }
        initialValue={
          renameTarget
            ? customLabels[renameTarget.key] || renameTarget.originalTitle
            : ''
        }
        placeholder={renameTarget?.originalTitle}
        accentColor={accentColor}
        canRestore={Boolean(renameTarget && renameTarget.kind === 'album' && customLabels[renameTarget.key])}
        onRestore={() => {
          if (renameTarget) setCustomLabels(saveLibraryLabel(renameTarget.key, ''));
          setRenameTarget(null);
          onToast?.(es ? 'Nombre original restaurado' : 'Original name restored');
        }}
        onSave={(next) => {
          const trimmed = next.trim();
          if (renameTarget?.kind === 'playlist' && renameTarget.playlistId && onRenamePlaylist && trimmed) {
            onRenamePlaylist(renameTarget.playlistId, trimmed);
            saveLibraryLabel(renameTarget.key, '');
            onToast?.(es ? `Playlist renombrada a "${trimmed}"` : `Playlist renamed to "${trimmed}"`);
          } else if (renameTarget?.kind === 'album') {
            setCustomLabels(saveLibraryLabel(renameTarget.key, trimmed));
            onToast?.(
              trimmed
                ? es
                  ? `Álbum renombrado a "${trimmed}"`
                  : `Album renamed to "${trimmed}"`
                : es
                ? 'Nombre original restaurado'
                : 'Original name restored'
            );
          }
          setRenameTarget(null);
        }}
        onClose={() => setRenameTarget(null)}
      />
    </div>
  );
};
