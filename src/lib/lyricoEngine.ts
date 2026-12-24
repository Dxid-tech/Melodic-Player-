import { loadKv, saveKv } from './storage';
import { saveCustomTrackLyrics } from './lyrics';
import { isGenericFallbackCover, upgradeCoverUrl } from './importers';
import type { Track } from '../types';

/**
 * Lyrico Plugin Architecture Specification
 * References: https://github.com/Replica0110/Lyrico/blob/master/docs/plugins/plugin-functions.md
 * Standard capabilities: searchSongs, getLyrics, searchCovers
 */

export interface LyricoRequest {
  query?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  id?: string;
  config?: Record<string, unknown>;
}

export interface LyricoSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration?: number;
  coverUrl?: string;
  source: string;
}

export interface LyricoLyrics {
  id?: string;
  syncedLyrics?: string;
  plainLyrics?: string;
  translation?: string;
  source: string;
}

export interface LyricoCover {
  url: string;
  width?: number;
  height?: number;
  source: string;
}

export interface LyricoPlugin {
  id: string;
  name: string;
  capabilities: Array<'searchSongs' | 'getLyrics' | 'searchCovers'>;
  searchSongs?: (req: LyricoRequest) => Promise<LyricoSong[]>;
  getLyrics?: (req: LyricoRequest) => Promise<LyricoLyrics | null>;
  searchCovers?: (req: LyricoRequest) => Promise<LyricoCover[]>;
}

export const LYRICO_SYNC_EVENT = 'melodic_lyrico_updated';
const LYRICO_AUTO_SYNC_KEY = 'melodic_lyrico_auto_sync';

export function isLyricoAutoSyncEnabled(): boolean {
  try {
    const val = localStorage.getItem(LYRICO_AUTO_SYNC_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setLyricoAutoSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LYRICO_AUTO_SYNC_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

/** Clean common tags that degrade API matching (e.g. Official Video, Remaster, Live) */
export function cleanLyricoQueryTerm(s: string): string {
  return String(s || '')
    .replace(/\((?:official|lyrics?|audio|video|visualizer|remaster(?:ed)?|deluxe|bonus|live|radio edit)[^)]*\)/gi, '')
    .replace(/\[(?:official|lyrics?|audio|video|visualizer|remaster(?:ed)?)[^\]]*\]/gi, '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 1. Apple Music / iTunes Lyrico Plugin
 * High-resolution cover provider (1400x1400 / 2000x2000) and metadata candidate finder.
 */
const appleMusicPlugin: LyricoPlugin = {
  id: 'com.lyrico.applemusic',
  name: 'Apple Music / iTunes',
  capabilities: ['searchSongs', 'searchCovers'],
  async searchSongs(req: LyricoRequest): Promise<LyricoSong[]> {
    const term = cleanLyricoQueryTerm(req.query || [req.artist, req.title].filter(Boolean).join(' '));
    if (!term || term.length < 2) return [];
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=10`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          trackId: number;
          trackName: string;
          artistName: string;
          collectionName?: string;
          trackTimeMillis?: number;
          artworkUrl100?: string;
        }>;
      };
      return (data.results || []).map((r) => {
        const coverRaw = r.artworkUrl100 || '';
        const hdCover = coverRaw.replace(/\/\d+x\d+bb\./i, '/1400x1400bb.');
        return {
          id: String(r.trackId),
          title: r.trackName,
          artist: r.artistName,
          album: r.collectionName || '',
          duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
          coverUrl: hdCover || undefined,
          source: 'Apple Music',
        };
      });
    } catch {
      return [];
    }
  },
  async searchCovers(req: LyricoRequest): Promise<LyricoCover[]> {
    const songs = await this.searchSongs!(req);
    const out: LyricoCover[] = [];
    const seen = new Set<string>();
    for (const s of songs) {
      if (s.coverUrl && !seen.has(s.coverUrl)) {
        seen.add(s.coverUrl);
        out.push({ url: s.coverUrl, width: 1400, height: 1400, source: 'Apple Music' });
      }
    }
    return out;
  },
};

/**
 * 2. LRCLIB Lyrico Plugin
 * Industry-standard synced LRC and plain lyrics provider with millisecond timestamps.
 */
const lrclibPlugin: LyricoPlugin = {
  id: 'net.lrclib.source',
  name: 'LRCLIB Synced Lyrics',
  capabilities: ['searchSongs', 'getLyrics'],
  async searchSongs(req: LyricoRequest): Promise<LyricoSong[]> {
    const title = cleanLyricoQueryTerm(req.title || req.query || '');
    const artist = cleanLyricoQueryTerm(req.artist || '');
    if (!title) return [];
    try {
      const qs = new URLSearchParams({ track_name: title });
      if (artist) qs.set('artist_name', artist);
      const res = await fetch(`https://lrclib.net/api/search?${qs}`);
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        id: number;
        trackName: string;
        artistName: string;
        albumName?: string;
        duration?: number;
        syncedLyrics?: string;
      }>;
      return list.map((item) => ({
        id: String(item.id),
        title: item.trackName,
        artist: item.artistName,
        album: item.albumName || '',
        duration: item.duration ? Math.round(item.duration) : undefined,
        source: 'LRCLIB',
      }));
    } catch {
      return [];
    }
  },
  async getLyrics(req: LyricoRequest): Promise<LyricoLyrics | null> {
    const title = cleanLyricoQueryTerm(req.title || req.query || '');
    const artist = cleanLyricoQueryTerm(req.artist || '');
    if (!title) return null;

    try {
      // 1. Direct exact lookup
      const qs = new URLSearchParams({ track_name: title });
      if (artist) qs.set('artist_name', artist);
      if (req.duration && req.duration > 0) qs.set('duration', String(Math.round(req.duration)));

      const res = await fetch(`https://lrclib.net/api/get?${qs}`);
      if (res.ok) {
        const item = (await res.json()) as {
          id?: number;
          syncedLyrics?: string | null;
          plainLyrics?: string | null;
        };
        if (item.syncedLyrics || item.plainLyrics) {
          return {
            id: item.id ? String(item.id) : undefined,
            syncedLyrics: item.syncedLyrics || undefined,
            plainLyrics: item.plainLyrics || undefined,
            source: 'LRCLIB',
          };
        }
      }

      // 2. Fallback to search list
      const searchRes = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`);
      if (searchRes.ok) {
        const list = (await searchRes.json()) as Array<{
          id: number;
          syncedLyrics?: string | null;
          plainLyrics?: string | null;
        }>;
        const candidate = list.find((x) => x.syncedLyrics) || list[0];
        if (candidate && (candidate.syncedLyrics || candidate.plainLyrics)) {
          return {
            id: String(candidate.id),
            syncedLyrics: candidate.syncedLyrics || undefined,
            plainLyrics: candidate.plainLyrics || undefined,
            source: 'LRCLIB',
          };
        }
      }
    } catch {
      return null;
    }
    return null;
  },
};

/**
 * 3. Deezer Lyrico Plugin
 * Open catalog provider for 1000x1000 studio covers.
 */
const deezerPlugin: LyricoPlugin = {
  id: 'com.deezer.source',
  name: 'Deezer Studio',
  capabilities: ['searchSongs', 'searchCovers'],
  async searchSongs(req: LyricoRequest): Promise<LyricoSong[]> {
    const term = cleanLyricoQueryTerm(req.query || [req.artist, req.title].filter(Boolean).join(' '));
    if (!term) return [];
    try {
      const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=8`);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        data?: Array<{
          id: number;
          title: string;
          artist: { name: string };
          album: { title: string; cover_xl?: string; cover_big?: string };
          duration: number;
        }>;
      };
      return (data.data || []).map((d) => ({
        id: String(d.id),
        title: d.title,
        artist: d.artist?.name || '',
        album: d.album?.title || '',
        duration: d.duration,
        coverUrl: d.album?.cover_xl || d.album?.cover_big,
        source: 'Deezer',
      }));
    } catch {
      return [];
    }
  },
  async searchCovers(req: LyricoRequest): Promise<LyricoCover[]> {
    const songs = await this.searchSongs!(req);
    const out: LyricoCover[] = [];
    const seen = new Set<string>();
    for (const s of songs) {
      if (s.coverUrl && !seen.has(s.coverUrl)) {
        seen.add(s.coverUrl);
        out.push({ url: s.coverUrl, width: 1000, height: 1000, source: 'Deezer' });
      }
    }
    return out;
  },
};

/**
 * 4. Melodic Server Artwork Plugin (proxies local backend /api/artwork if online)
 */
const melodicServerPlugin: LyricoPlugin = {
  id: 'app.melodic.artwork',
  name: 'Melodic Artwork Hub',
  capabilities: ['searchCovers'],
  async searchCovers(req: LyricoRequest): Promise<LyricoCover[]> {
    const title = cleanLyricoQueryTerm(req.title || req.query || '');
    const artist = cleanLyricoQueryTerm(req.artist || '');
    const album = cleanLyricoQueryTerm(req.album || '');
    if (!title && !artist) return [];
    try {
      const qs = new URLSearchParams({ title, artist, album });
      const res = await fetch(`/api/artwork?${qs}`);
      if (!res.ok) return [];
      const data = (await res.json()) as { cover?: string };
      if (data.cover) {
        return [{ url: data.cover, width: 1000, height: 1000, source: 'Melodic Hub' }];
      }
    } catch {
      return [];
    }
    return [];
  },
};

export const LYRICO_PLUGINS: LyricoPlugin[] = [
  appleMusicPlugin,
  lrclibPlugin,
  deezerPlugin,
  melodicServerPlugin,
];

/**
 * Unified Lyrico Functions (standard plugin router)
 */
export async function lyricoSearchSongs(req: LyricoRequest): Promise<LyricoSong[]> {
  const providers = LYRICO_PLUGINS.filter((p) => p.capabilities.includes('searchSongs') && p.searchSongs);
  const results = await Promise.allSettled(providers.map((p) => p.searchSongs!(req)));
  const all: LyricoSong[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const s of r.value) {
        const key = `${s.artist.toLowerCase()} - ${s.title.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          all.push(s);
        }
      }
    }
  }
  return all;
}

export async function lyricoGetLyrics(req: LyricoRequest): Promise<LyricoLyrics | null> {
  const providers = LYRICO_PLUGINS.filter((p) => p.capabilities.includes('getLyrics') && p.getLyrics);
  for (const p of providers) {
    try {
      const lyrics = await p.getLyrics!(req);
      if (lyrics?.syncedLyrics || lyrics?.plainLyrics) {
        return lyrics;
      }
    } catch {
      // Continue to next provider
    }
  }
  return null;
}

export async function lyricoSearchCovers(req: LyricoRequest): Promise<LyricoCover[]> {
  const providers = LYRICO_PLUGINS.filter((p) => p.capabilities.includes('searchCovers') && p.searchCovers);
  const results = await Promise.allSettled(providers.map((p) => p.searchCovers!(req)));
  const covers: LyricoCover[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const c of r.value) {
        if (!seen.has(c.url)) {
          seen.add(c.url);
          covers.push(c);
        }
      }
    }
  }
  return covers;
}

/**
 * Auto-match a track with Lyrico:
 * 1. Fetches cover from Apple Music / Deezer / iTunes
 * 2. Fetches synced LRC lyrics from LRCLIB
 * 3. Persists cover to `custom_covers_v1` and track.cover
 * 4. Persists lyrics to `custom_lyrics_map_v1` and track.lyrics
 * 5. Dispatches LYRICO_SYNC_EVENT to update all listening UI
 */
export async function autoMatchTrackWithLyrico(
  track: Track,
  options?: { forceCover?: boolean; forceLyrics?: boolean }
): Promise<{
  coverUpdated: boolean;
  lyricsUpdated: boolean;
  coverUrl?: string;
  hasSyncedLyrics: boolean;
  matchedTitle?: string;
  matchedArtist?: string;
}> {
  if (!track || !track.id) {
    return { coverUpdated: false, lyricsUpdated: false, hasSyncedLyrics: false };
  }

  const req: LyricoRequest = {
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
  };

  const needsCover = options?.forceCover || !track.cover || isGenericFallbackCover(track.cover);
  const needsLyrics = options?.forceLyrics || !track.lyrics;

  let coverUrl: string | undefined = undefined;
  let coverUpdated = false;
  let lyricsUpdated = false;
  let hasSyncedLyrics = false;
  let matchedTitle: string | undefined = undefined;
  let matchedArtist: string | undefined = undefined;

  // Run cover search and lyric search concurrently
  const [covers, lyrics] = await Promise.all([
    needsCover ? lyricoSearchCovers(req) : Promise.resolve([]),
    needsLyrics ? lyricoGetLyrics(req) : Promise.resolve(null),
  ]);

  if (covers.length > 0) {
    coverUrl = upgradeCoverUrl(covers[0].url);
    track.cover = coverUrl;
    coverUpdated = true;

    // Save in persistent custom_covers_v1 map
    try {
      const coversMap = (await loadKv<Record<string, string>>('custom_covers_v1')) || {};
      coversMap[track.id] = coverUrl;
      await saveKv('custom_covers_v1', coversMap);
    } catch {
      // Ignore
    }
  }

  if (lyrics?.syncedLyrics || lyrics?.plainLyrics) {
    const rawLyrics = lyrics.syncedLyrics || lyrics.plainLyrics || '';
    track.lyrics = rawLyrics;
    lyricsUpdated = true;
    hasSyncedLyrics = Boolean(lyrics.syncedLyrics);

    // Save in custom_lyrics_map_v1
    try {
      await saveCustomTrackLyrics(track.id, rawLyrics, `Lyrico (${lyrics.source})`, 'auto');
    } catch {
      // Ignore
    }
  }

  // Dispatch update event so CoverArt, FullPlayerDrawer, and lists re-render seamlessly
  if (coverUpdated || lyricsUpdated) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(LYRICO_SYNC_EVENT, {
          detail: {
            trackId: track.id,
            coverUrl: coverUrl || track.cover,
            hasLyrics: lyricsUpdated || Boolean(track.lyrics),
          },
        })
      );
    }
  }

  return {
    coverUpdated,
    lyricsUpdated,
    coverUrl: coverUrl || track.cover,
    hasSyncedLyrics,
    matchedTitle,
    matchedArtist,
  };
}

/**
 * Batch auto-match a collection (album, playlist, or folder) with Lyrico
 * Processes up to 3 tracks concurrently for high speed without hitting rate-limits.
 */
export async function autoMatchBatchWithLyrico(
  tracks: Track[],
  onProgress?: (done: number, total: number, currentTrack: Track) => void
): Promise<{
  total: number;
  coversUpdated: number;
  lyricsUpdated: number;
}> {
  const total = tracks.length;
  let coversUpdated = 0;
  let lyricsUpdated = 0;
  let done = 0;

  const BATCH_SIZE = 3;
  for (let i = 0; i < tracks.length; i += BATCH_SIZE) {
    const slice = tracks.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      slice.map(async (tr) => {
        const res = await autoMatchTrackWithLyrico(tr);
        done++;
        onProgress?.(done, total, tr);
        return res;
      })
    );

    for (const r of results) {
      if (r.coverUpdated) coversUpdated++;
      if (r.lyricsUpdated) lyricsUpdated++;
    }
  }

  return { total, coversUpdated, lyricsUpdated };
}
