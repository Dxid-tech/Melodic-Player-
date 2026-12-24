import type { Track } from '../types';

const artistKey = (track: Track): string =>
  (track.artist || '').split(',')[0].trim().toLowerCase();

const GENERIC_GENRE_TOKENS = new Set(['music', 'musica', 'música', 'and', 'the', 'of', 'de', 'y', 'mix']);

const genreTokens = (genre?: string): string[] =>
  (genre || '')
    .toLowerCase()
    .split(/[/,&\-|+]+|\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !GENERIC_GENRE_TOKENS.has(t));

export function hasExactOrRelatedGenre(seed: Track, track: Track): boolean {
  const seedRaw = (seed.genre || '').trim().toLowerCase();
  const trackRaw = (track.genre || '').trim().toLowerCase();
  if (!seedRaw || !trackRaw) return false;
  if (seedRaw === trackRaw) return true;
  if (seedRaw.includes(trackRaw) || trackRaw.includes(seedRaw)) return true;
  const seedToks = new Set(genreTokens(seedRaw));
  if (!seedToks.size) return false;
  return genreTokens(trackRaw).some((tok) => seedToks.has(tok));
}

export function hasCompatibleRadioGenre(seed: Track, track: Track): boolean {
  const seedGenre = (seed.genre || '').trim().toLowerCase();
  const trackGenre = (track.genre || '').trim().toLowerCase();
  if (!seedGenre || !trackGenre) return true;
  return hasExactOrRelatedGenre(seed, track);
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function diversifyRadioTracks(tracks: Track[], seed: Track): Track[] {
  const seedArtist = artistKey(seed);
  // Group tracks by primary artist and shuffle both within each artist and across artists
  const byArtist = new Map<string, Track[]>();
  for (const track of shuffleInPlace(tracks.slice())) {
    const key = artistKey(track) || `__unknown_${track.id}`;
    const bucket = byArtist.get(key);
    if (bucket) bucket.push(track);
    else byArtist.set(key, [track]);
  }

  // Prefer artists different from the seed artist first, in random order
  const otherKeys = shuffleInPlace(Array.from(byArtist.keys()).filter((k) => k !== seedArtist));
  const seedKeys = byArtist.has(seedArtist) ? [seedArtist] : [];
  const remaining = [...otherKeys, ...seedKeys].map((k) => ({ key: k, items: byArtist.get(k)! }));

  const result: Track[] = [];
  let previousArtist = seedArtist;
  const usedCounts = new Map<string, number>();

  while (remaining.some((b) => b.items.length > 0)) {
    const active = remaining.filter((b) => b.items.length > 0);
    // Pick from artists different from the previous track with the fewest plays so far
    const diff = active.filter((b) => b.key !== previousArtist);
    const pool = diff.length ? diff : active;
    pool.sort((a, b) => (usedCounts.get(a.key) || 0) - (usedCounts.get(b.key) || 0));
    const lowest = usedCounts.get(pool[0].key) || 0;
    const tied = pool.filter((b) => (usedCounts.get(b.key) || 0) === lowest);
    const pick = tied[Math.floor(Math.random() * tied.length)];
    const track = pick.items.shift()!;
    result.push(track);
    previousArtist = pick.key;
    usedCounts.set(pick.key, (usedCounts.get(pick.key) || 0) + 1);
  }
  return result;
}

