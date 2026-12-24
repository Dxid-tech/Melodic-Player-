import { Playlist, Track } from '../types';
import { isGenericFallbackCover } from './importers';

export interface DuplicateGroup {
  key: string;
  keep: Track;
  duplicates: Track[];
}

export interface PlaylistDuplicateInfo {
  playlistId: string;
  playlistName: string;
  removedCount: number;
  tracks: Track[];
}

export interface DuplicateScanResult {
  totalRemovable: number;
  libraryRemoved: number;
  downloadsRemoved: number;
  playlistRemoved: number;
  recentRemoved: number;
  groups: DuplicateGroup[];
  playlistChanges: PlaylistDuplicateInfo[];
  remapIds: Map<string, string>;
  canonicalById: Map<string, Track>;
  removedLibraryIds: Set<string>;
  removedDownloadIds: Set<string>;
}

export const EMPTY_DUPLICATE_SCAN: DuplicateScanResult = {
  totalRemovable: 0,
  libraryRemoved: 0,
  downloadsRemoved: 0,
  playlistRemoved: 0,
  recentRemoved: 0,
  groups: [],
  playlistChanges: [],
  remapIds: new Map(),
  canonicalById: new Map(),
  removedLibraryIds: new Set(),
  removedDownloadIds: new Set(),
};

const BENIGN_SUFFIX_REGEX =
  /\s*[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer)|video\s*oficial|audio\s*oficial|lyric\s*video|lyrics?|letra|hd|hq|4k|uhd|mv|m\/v|topic)\s*[\)\]]\s*/gi;

const VERSION_QUALIFIER_REGEX =
  /\b(live|en vivo|remix|rmx|acoustic|acustico|acústico|instrumental|karaoke|slowed|reverb|sped up|nightcore|cover|demo|extended|radio edit|vip|edit|version|versión|pt\.?\s*\d+|part\s*\d+)\b/i;

const GENERIC_ALBUM_REGEX = /^single$|^unknown|^desconocido/i;

export function normalizeDuplicateText(value: string | undefined | null): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(BENIGN_SUFFIX_REGEX, ' ')
    .toLowerCase()
    .replace(/['"`´’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPersistentUri(uri: string | undefined): boolean {
  if (!uri) return false;
  return (
    uri.startsWith('content://') ||
    uri.startsWith('file://') ||
    uri.startsWith('http://') ||
    uri.startsWith('https://')
  );
}

interface TrackMeta {
  ytKey: string | null;
  uriKey: string | null;
  taKey: string | null;
  duration: number;
}

const metaCache = new WeakMap<Track, TrackMeta>();

function getTrackMeta(track: Track): TrackMeta {
  const cached = metaCache.get(track);
  if (cached) return cached;
  const ytKey =
    typeof track.youtubeId === 'string' && track.youtubeId.trim().length > 4
      ? `yt:${track.youtubeId.trim()}`
      : null;
  const uriKey =
    typeof track.storageUri === 'string' && isPersistentUri(track.storageUri)
      ? `uri:${track.storageUri.trim().toLowerCase()}`
      : null;
  const titleNorm = normalizeDuplicateText(track.title);
  const artistNorm = normalizeDuplicateText(track.artist);
  let taKey: string | null = null;
  if (titleNorm.length >= 2 && artistNorm.length >= 2) {
    const versionFlag = VERSION_QUALIFIER_REGEX.test(String(track.title || '')) ? ':v' : '';
    taKey = `ta:${titleNorm}|${artistNorm}${versionFlag}`;
  }
  const meta: TrackMeta = {
    ytKey,
    uriKey,
    taKey,
    duration: Number(track.duration || 0),
  };
  metaCache.set(track, meta);
  return meta;
}

export function getTrackDuplicateKey(track: Track): string | null {
  if (!track || typeof track !== 'object') return null;
  const meta = getTrackMeta(track);
  return meta.taKey || meta.ytKey || meta.uriKey;
}

function areMetasDuplicate(aId: string, a: TrackMeta, bId: string, b: TrackMeta): boolean {
  if (aId && bId && aId === bId) return true;
  if (a.ytKey && b.ytKey && a.ytKey === b.ytKey) return true;
  if (a.uriKey && b.uriKey && a.uriKey === b.uriKey) return true;
  if (!a.taKey || !b.taKey || a.taKey !== b.taKey) return false;
  if (a.duration > 0 && b.duration > 0 && Math.abs(a.duration - b.duration) > 6) {
    return false;
  }
  return true;
}

export function areTracksDuplicate(a: Track, b: Track): boolean {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return areMetasDuplicate(a.id, getTrackMeta(a), b.id, getTrackMeta(b));
}

export function scoreTrackQuality(
  track: Track,
  likedIds: Set<string>,
  offlineIds: Set<string>
): number {
  let score = 0;
  if (offlineIds.has(track.id)) score += 100;
  if (typeof track.storageUri === 'string' && isPersistentUri(track.storageUri)) score += 40;
  if (likedIds.has(track.id)) score += 30;
  if (track.cover && !isGenericFallbackCover(track.cover)) score += 20;
  if (track.src && !String(track.src).startsWith('blob:')) score += 15;
  if (track.youtubeId) score += 10;
  if (track.album && !GENERIC_ALBUM_REGEX.test(track.album.trim())) score += 8;
  if (Number(track.duration || 0) > 0) score += 5;
  if (track.year) score += 2;
  return score;
}

function buildDuplicateClusters(
  tracks: Track[],
  likedIds: Set<string>,
  offlineIds: Set<string>
): DuplicateGroup[] {
  // Single O(N) pass using union-like bucket merging by ytKey, uriKey, and taKey
  const byBucket = new Map<string, Track[]>();
  const seenIds = new Set<string>();

  for (const track of tracks) {
    if (!track || typeof track !== 'object' || !track.id || seenIds.has(track.id)) continue;
    seenIds.add(track.id);
    const meta = getTrackMeta(track);
    const primaryKey = meta.taKey || meta.ytKey || meta.uriKey;
    if (!primaryKey) continue;
    let bucket = byBucket.get(primaryKey);
    if (!bucket) {
      bucket = [track];
      byBucket.set(primaryKey, bucket);
    } else {
      bucket.push(track);
    }
  }

  // Also link tracks that share the same ytKey or uriKey even if titles differed slightly
  const byExactIdKey = new Map<string, Track[]>();
  for (const track of seenIds.size ? tracks : []) {
    if (!track || typeof track !== 'object' || !track.id) continue;
    const meta = getTrackMeta(track);
    if (meta.ytKey) {
      let b = byExactIdKey.get(meta.ytKey);
      if (!b) {
        b = [track];
        byExactIdKey.set(meta.ytKey, b);
      } else if (!b.some((x) => x.id === track.id)) {
        b.push(track);
      }
    }
    if (meta.uriKey) {
      let b = byExactIdKey.get(meta.uriKey);
      if (!b) {
        b = [track];
        byExactIdKey.set(meta.uriKey, b);
      } else if (!b.some((x) => x.id === track.id)) {
        b.push(track);
      }
    }
  }

  const emittedPairs = new Set<string>();
  const groups: DuplicateGroup[] = [];

  const processBucket = (key: string, list: Track[]) => {
    if (list.length < 2) return;
    const clusters: Array<{ meta: TrackMeta; id: string; items: Track[] }> = [];
    for (const track of list) {
      const meta = getTrackMeta(track);
      const matched = clusters.find((c) => areMetasDuplicate(c.id, c.meta, track.id, meta));
      if (matched) {
        if (!matched.items.some((x) => x.id === track.id)) matched.items.push(track);
      } else {
        clusters.push({ meta, id: track.id, items: [track] });
      }
    }
    for (let i = 0; i < clusters.length; i++) {
      const items = clusters[i].items;
      if (items.length < 2) continue;
      const sig = items.map((t) => t.id).sort().join('|');
      if (emittedPairs.has(sig)) continue;
      emittedPairs.add(sig);

      const ranked = items
        .map((track, idx) => ({
          track,
          score: scoreTrackQuality(track, likedIds, offlineIds),
          idx,
        }))
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
      groups.push({
        key: `${key}#${i}`,
        keep: ranked[0].track,
        duplicates: ranked.slice(1).map((r) => r.track),
      });
    }
  };

  for (const [key, list] of byExactIdKey.entries()) {
    processBucket(key, list);
  }
  for (const [key, list] of byBucket.entries()) {
    processBucket(key, list);
  }

  // Collapse overlapping groups (e.g., ytKey subset of taKey) so each song appears once in preview
  const mergedByKeep = new Map<string, DuplicateGroup>();
  for (const group of groups) {
    const existing = mergedByKeep.get(group.keep.id);
    if (!existing) {
      mergedByKeep.set(group.keep.id, group);
    } else {
      const seenDup = new Set(existing.duplicates.map((d) => d.id));
      for (const dup of group.duplicates) {
        if (dup.id !== existing.keep.id && !seenDup.has(dup.id)) {
          seenDup.add(dup.id);
          existing.duplicates.push(dup);
        }
      }
    }
  }
  return Array.from(mergedByKeep.values());
}

function dedupeSingleList(
  list: Track[],
  remapIds: Map<string, string>,
  canonicalById: Map<string, Track>,
  likedIds: Set<string>,
  offlineIds: Set<string>
): { tracks: Track[]; removed: number } {
  const result: Track[] = [];
  const seenIds = new Map<string, number>();
  const seenYt = new Map<string, number>();
  const seenUri = new Map<string, number>();
  const seenTa = new Map<string, number[]>();
  const resultMetas: TrackMeta[] = [];
  const resultScores: number[] = [];
  let removed = 0;

  const replaceIfBetter = (idx: number, candidate: Track, meta: TrackMeta) => {
    const candScore = scoreTrackQuality(candidate, likedIds, offlineIds);
    if (candScore > resultScores[idx]) {
      result[idx] = candidate;
      resultMetas[idx] = meta;
      resultScores[idx] = candScore;
    }
  };

  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || !raw.id) {
      removed++;
      continue;
    }
    const targetId = remapIds.get(raw.id) || raw.id;
    const candidate = canonicalById.get(targetId) || raw;

    if (seenIds.has(targetId)) {
      removed++;
      continue;
    }

    const meta = getTrackMeta(candidate);
    let dupIdx = -1;

    if (meta.ytKey && seenYt.has(meta.ytKey)) {
      dupIdx = seenYt.get(meta.ytKey)!;
    } else if (meta.uriKey && seenUri.has(meta.uriKey)) {
      dupIdx = seenUri.get(meta.uriKey)!;
    } else if (meta.taKey && seenTa.has(meta.taKey)) {
      const candidates = seenTa.get(meta.taKey)!;
      for (let i = 0; i < candidates.length; i++) {
        const idx = candidates[i];
        if (areMetasDuplicate(result[idx].id, resultMetas[idx], candidate.id, meta)) {
          dupIdx = idx;
          break;
        }
      }
    }

    if (dupIdx >= 0) {
      replaceIfBetter(dupIdx, candidate, meta);
      removed++;
      continue;
    }

    const newIdx = result.length;
    result.push(candidate);
    resultMetas.push(meta);
    resultScores.push(scoreTrackQuality(candidate, likedIds, offlineIds));
    seenIds.set(targetId, newIdx);
    if (meta.ytKey) seenYt.set(meta.ytKey, newIdx);
    if (meta.uriKey) seenUri.set(meta.uriKey, newIdx);
    if (meta.taKey) {
      let arr = seenTa.get(meta.taKey);
      if (!arr) {
        arr = [newIdx];
        seenTa.set(meta.taKey, arr);
      } else {
        arr.push(newIdx);
      }
    }
  }

  return { tracks: result, removed };
}

export function scanLibraryDuplicates(params: {
  importedTracks: Track[];
  offlineDownloads: Track[];
  recentHistory: Track[];
  playlists: Playlist[];
  likedTrackIds: Set<string>;
}): DuplicateScanResult {
  const importedTracks = Array.isArray(params.importedTracks) ? params.importedTracks : [];
  const offlineDownloads = Array.isArray(params.offlineDownloads) ? params.offlineDownloads : [];
  const recentHistory = Array.isArray(params.recentHistory) ? params.recentHistory : [];
  const playlists = Array.isArray(params.playlists) ? params.playlists : [];
  const likedTrackIds = params.likedTrackIds instanceof Set ? params.likedTrackIds : new Set<string>();
  const offlineIds = new Set(offlineDownloads.filter((t) => t && t.id).map((t) => t.id));

  const pool: Track[] = [
    ...offlineDownloads,
    ...importedTracks,
    ...recentHistory,
    ...playlists.flatMap((pl) => (Array.isArray(pl?.tracks) ? pl.tracks : [])),
  ];
  const groups = buildDuplicateClusters(pool, likedTrackIds, offlineIds);

  const remapIds = new Map<string, string>();
  const canonicalById = new Map<string, Track>();
  for (const t of pool) {
    if (t && typeof t === 'object' && t.id && !canonicalById.has(t.id)) {
      canonicalById.set(t.id, t);
    }
  }
  for (const group of groups) {
    canonicalById.set(group.keep.id, group.keep);
    for (const dup of group.duplicates) {
      if (dup.id !== group.keep.id) {
        remapIds.set(dup.id, group.keep.id);
      }
    }
  }

  // Imported tracks cleanup count
  const removedLibraryIds = new Set<string>();
  const seenImp = new Set<string>();
  let libraryRemoved = 0;
  for (const tr of importedTracks) {
    if (!tr || !tr.id) {
      libraryRemoved++;
      continue;
    }
    const mapped = remapIds.get(tr.id);
    if (mapped && mapped !== tr.id) {
      removedLibraryIds.add(tr.id);
      libraryRemoved++;
      continue;
    }
    if (seenImp.has(tr.id)) {
      libraryRemoved++;
      continue;
    }
    seenImp.add(tr.id);
  }

  // Downloads cleanup count
  const removedDownloadIds = new Set<string>();
  const seenDl = new Set<string>();
  let downloadsRemoved = 0;
  for (const tr of offlineDownloads) {
    if (!tr || !tr.id) {
      downloadsRemoved++;
      continue;
    }
    const mapped = remapIds.get(tr.id);
    if (mapped && mapped !== tr.id) {
      removedDownloadIds.add(tr.id);
      downloadsRemoved++;
      continue;
    }
    if (seenDl.has(tr.id)) {
      downloadsRemoved++;
      continue;
    }
    seenDl.add(tr.id);
  }

  // Recent history cleanup count
  const recentRes = dedupeSingleList(recentHistory, remapIds, canonicalById, likedTrackIds, offlineIds);
  const recentRemoved = recentRes.removed;

  // Playlists cleanup
  const playlistChanges: PlaylistDuplicateInfo[] = [];
  let playlistRemoved = 0;
  for (const pl of playlists) {
    if (!pl || !pl.id) continue;
    const plTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
    const res = dedupeSingleList(plTracks, remapIds, canonicalById, likedTrackIds, offlineIds);
    if (res.removed > 0) {
      playlistRemoved += res.removed;
      playlistChanges.push({
        playlistId: pl.id,
        playlistName: pl.name,
        removedCount: res.removed,
        tracks: res.tracks,
      });
    }
  }

  const totalRemovable = libraryRemoved + downloadsRemoved + playlistRemoved + recentRemoved;
  return {
    totalRemovable,
    libraryRemoved,
    downloadsRemoved,
    playlistRemoved,
    recentRemoved,
    groups,
    playlistChanges,
    remapIds,
    canonicalById,
    removedLibraryIds,
    removedDownloadIds,
  };
}
