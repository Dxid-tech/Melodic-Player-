import type { Track } from '../types';

const BACKEND_COOLDOWN_MS = 20_000;
let backendDownUntil = 0;

const streamCache = new Map<string, { url: string; codec: string; source: string; expiresAt: number }>();
const searchCache = new Map<string, { tracks: Track[]; expiresAt: number }>();

const CORS_AUDIO_HOST_RE =
  /(?:^|\.)(?:saavncdn\.com|audius\.co|itunes\.apple\.com|nightride\.fm|zeno\.fm|archive\.org|pixabay\.com|freemusicarchive\.org)$/i;

export function isBackendDown(): boolean {
  return Date.now() < backendDownUntil;
}

export function markBackendDown(ms = BACKEND_COOLDOWN_MS): void {
  backendDownUntil = Math.max(backendDownUntil, Date.now() + ms);
}

export function markBackendUp(): void {
  backendDownUntil = 0;
}

export function supportsDirectBrowserCors(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!/^https?:$/i.test(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (CORS_AUDIO_HOST_RE.test(host)) return true;
    if (/creatornode|audius-content|monophonic\.digital|open-audio-validator/i.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function fetchExternalJson<T>(
  url: string,
  timeoutMs = 3500,
  externalSignal?: AbortSignal
): Promise<T | null> {
  if (externalSignal?.aborted) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  const onAbort = () => controller?.abort();
  if (externalSignal && controller) {
    externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const res = await fetch(url, { signal: controller?.signal });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('json') && !ct.includes('javascript') && !ct.includes('text/plain')) {
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer) window.clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
  }
}

export async function safeApiFetchJson<T>(
  pathWithQuery: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T | null> {
  if (isBackendDown()) return null;
  if (init?.signal?.aborted) return null;

  const timeoutMs = init?.timeoutMs ?? 6000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  const onExternalAbort = () => controller?.abort();

  if (init?.signal && controller) {
    init.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const { timeoutMs: _ignored, signal: _extSig, ...restInit } = init || {};
    const res = await fetch(pathWithQuery, {
      ...restInit,
      signal: controller?.signal,
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) {
      // Only trip breaker if endpoint is missing (404) or returned HTML instead of JSON (static host)
      if (!init?.signal?.aborted && (res.status === 404 || ct.includes('text/html'))) {
        markBackendDown();
      }
      return null;
    }
    const data = (await res.json()) as T;
    markBackendUp();
    return data;
  } catch {
    return null;
  } finally {
    if (timer) window.clearTimeout(timer);
    if (init?.signal) init.signal.removeEventListener('abort', onExternalAbort);
  }
}

const cleanStreamSearchQuery = (raw: string): string =>
  decodeHtmlEntities(raw)
    .replace(/\((?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|lyrics?|hd|4k|hq|explicit|audio|video\s*oficial|letra|en\s*vivo|live)\)/gi, ' ')
    .replace(/\[(?:official\s*(?:music\s*)?(?:video|audio)|lyrics?|hd|4k|hq|explicit|audio|video\s*oficial|letra)\]/gi, ' ')
    .replace(/\b(?:official\s+music\s+video|official\s+video|official\s+audio|lyric\s+video|music\s+video|video\s+oficial)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeAudioTokens = (val: string): string[] =>
  decodeHtmlEntities(val)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        !/^(feat|ft|the|and|with|official|video|audio|lyrics|music|hd|4k|vevo|topic)$/.test(w)
    );

function scoreAudioCandidate(params: {
  candTitle: string;
  candArtist: string;
  candDur: number;
  wantTitle: string;
  wantArtist: string;
  wantDur: number;
  videoId?: string;
  sourceKind: 'saavn' | 'audius' | 'itunes';
}): number {
  const ctRaw = decodeHtmlEntities(params.candTitle);
  const caRaw = decodeHtmlEntities(params.candArtist);
  const ct = ctRaw.toLowerCase();
  const ca = caRaw.toLowerCase();
  const wt = cleanStreamSearchQuery(params.wantTitle).toLowerCase();
  const wa = cleanStreamSearchQuery(params.wantArtist).toLowerCase();

  const wantTokensTitle = normalizeAudioTokens(wt);
  const wantTokensArtist = normalizeAudioTokens(wa);
  const candTokensTitle = normalizeAudioTokens(ct);
  const candTokensArtist = normalizeAudioTokens(ca);
  const candTitleSet = new Set(candTokensTitle);
  const candAllSet = new Set([...candTokensTitle, ...candTokensArtist]);

  let score = 0;

  if (params.videoId && ctRaw.includes(params.videoId)) {
    score += 18;
  }

  if (wt && ct) {
    const cleanCandTitle = cleanStreamSearchQuery(ct).toLowerCase();
    if (cleanCandTitle === wt) score += 14;
    else if (cleanCandTitle.includes(wt) || wt.includes(cleanCandTitle)) score += 7;
  }

  let titleHits = 0;
  for (const tok of wantTokensTitle) {
    if (candTitleSet.has(tok) || candAllSet.has(tok)) {
      titleHits++;
      score += 3.5;
    }
  }
  if (wantTokensTitle.length > 0 && titleHits === 0) {
    score -= 10;
  }

  let artistHits = 0;
  const compactCandAll = [...candTokensTitle, ...candTokensArtist].join('');
  const compactWantArtist = wantTokensArtist.join('');
  if (compactWantArtist.length >= 4 && compactCandAll.includes(compactWantArtist)) {
    artistHits++;
    score += 8;
  }
  for (const tok of wantTokensArtist) {
    if (candAllSet.has(tok)) {
      artistHits++;
      score += 3;
    }
  }
  if (wantTokensArtist.length > 0 && artistHits === 0 && !wt.includes(' - ')) {
    score -= 4;
  }

  if (params.wantDur > 20 && params.candDur > 20) {
    const diff = Math.abs(params.wantDur - params.candDur);
    if (diff <= 15) score += 4;
    else if (diff <= 40) score += 1.5;
    else if (diff > 100) score -= 6;
  }

  const noiseTerms = [
    'karaoke',
    'instrumental',
    'tribute',
    'made famous',
    'ringtone',
    '8-bit',
    'lullaby',
    'piano cover',
    'acoustic cover',
    'cover by',
    'remix',
    'slowed',
    'reverb',
    'nightcore',
    'sped up',
    'mashup',
    'bootleg',
  ];
  for (const term of noiseTerms) {
    const inCand = ct.includes(term) || ca.includes(term);
    const inWant = wt.includes(term) || wa.includes(term);
    if (inCand && !inWant) score -= 40;
  }

  if (params.sourceKind === 'saavn') score += 3;
  return score;
}

interface SaavnSongItem {
  id?: string;
  name?: string;
  album?: { name?: string };
  year?: string;
  duration?: string | number;
  primaryArtists?: string;
  featuredArtists?: string;
  image?: Array<{ quality?: string; link?: string; url?: string }>;
  downloadUrl?: Array<{ quality?: string; link?: string; url?: string }>;
}

interface AudiusTrackItem {
  id?: string;
  title?: string;
  duration?: number;
  genre?: string;
  is_streamable?: boolean;
  artwork?: Record<string, string | string[]>;
  user?: { name?: string };
}

interface ItunesResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
}

function pickSaavnCover(images?: Array<{ quality?: string; link?: string; url?: string }>): string {
  if (!Array.isArray(images) || !images.length) return '';
  const best =
    images.find((i) => /500x500/i.test(String(i.quality || ''))) ||
    images[images.length - 1];
  const raw = String(best?.link || best?.url || '').trim();
  return isSafeHttpUrl(raw) ? raw : '';
}

function pickSaavnStream(urls?: Array<{ quality?: string; link?: string; url?: string }>): {
  url: string;
  codec: string;
} | null {
  if (!Array.isArray(urls) || !urls.length) return null;
  const dl320 = urls.find((u) => /320kbps/i.test(String(u.quality || '')));
  const dl160 = urls.find((u) => /160kbps/i.test(String(u.quality || '')));
  const chosen = dl320 || dl160 || urls[urls.length - 1];
  const url = String(chosen?.link || chosen?.url || '').trim();
  if (!url || !isSafeHttpUrl(url)) return null;
  const kbps = dl320 ? '320 kbps' : dl160 ? '160 kbps' : 'AAC';
  return { url, codec: `AAC · ${kbps}` };
}

function pickAudiusCover(artwork?: Record<string, string | string[]>): string {
  if (!artwork || typeof artwork !== 'object') return '';
  const candidate = artwork['1000x1000'] || artwork['480x480'] || artwork['150x150'];
  const raw = typeof candidate === 'string' ? candidate.trim() : '';
  return isSafeHttpUrl(raw) ? raw : '';
}

export async function fetchYtOEmbedClient(
  videoId: string,
  signal?: AbortSignal
): Promise<{ title: string; artist: string }> {
  if (!/^[\w-]{11}$/.test(videoId)) return { title: '', artist: '' };
  const watchUrl = `https://music.youtube.com/watch?v=${videoId}`;

  const data = await fetchExternalJson<{ title?: string; author_name?: string }>(
    `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
    2200,
    signal
  );
  return {
    title: decodeHtmlEntities(String(data?.title || '')).trim(),
    artist: decodeHtmlEntities(String(data?.author_name || '')).trim(),
  };
}

export async function searchMusicDirectClient(
  query: string,
  limit = 24,
  signal?: AbortSignal
): Promise<Track[]> {
  const cleanQ = cleanStreamSearchQuery(query);
  if (!cleanQ || cleanQ.length < 2) return [];

  const cacheKey = `${cleanQ.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tracks;
  }

  const [saavnJson, audiusJson, itunesJson] = await Promise.all([
    fetchExternalJson<{ data?: { results?: SaavnSongItem[] } }>(
      `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(cleanQ)}&limit=14`,
      3800,
      signal
    ),
    fetchExternalJson<{ data?: AudiusTrackItem[] }>(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanQ)}&app_name=Melodic&limit=12`,
      3800,
      signal
    ),
    fetchExternalJson<{ results?: ItunesResultItem[] }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&media=music&entity=song&limit=10`,
      3500,
      signal
    ),
  ]);

  const results: Track[] = [];
  const seenMeta = new Set<string>();

  const pushUnique = (track: Track) => {
    const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
    if (seenMeta.has(key)) return;
    seenMeta.add(key);
    results.push(track);
  };

  for (const item of saavnJson?.data?.results || []) {
    const stream = pickSaavnStream(item.downloadUrl);
    if (!stream) continue;
    const title = decodeHtmlEntities(item.name || '').trim();
    const artist = decodeHtmlEntities(item.primaryArtists || 'Unknown Artist').trim();
    if (!title) continue;
    pushUnique({
      id: `saavn_${item.id || results.length}`,
      title,
      artist,
      album: decodeHtmlEntities(item.album?.name || 'Single').trim(),
      platform: 'deezer',
      cover: pickSaavnCover(item.image) || undefined,
      duration: Number(item.duration) || 0,
      src: stream.url,
      mime: 'audio/mp4',
      codec: stream.codec,
      year: item.year ? String(item.year) : undefined,
    });
  }

  for (const item of audiusJson?.data || []) {
    if (!item.id || item.is_streamable === false) continue;
    const title = decodeHtmlEntities(item.title || '').trim();
    const artist = decodeHtmlEntities(item.user?.name || 'Audius').trim();
    if (!title) continue;
    pushUnique({
      id: `audius_${item.id}`,
      title,
      artist,
      album: item.genre ? decodeHtmlEntities(item.genre) : 'Audius',
      genre: item.genre ? decodeHtmlEntities(item.genre) : undefined,
      platform: 'soundcloud',
      cover: pickAudiusCover(item.artwork) || undefined,
      duration: Number(item.duration) || 0,
      src: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=Melodic`,
      mime: 'audio/mpeg',
      codec: 'MP3',
    });
  }

  for (const item of itunesJson?.results || []) {
    if (!item.previewUrl || !isSafeHttpUrl(item.previewUrl)) continue;
    const title = decodeHtmlEntities(item.trackName || '').trim();
    const artist = decodeHtmlEntities(item.artistName || 'Artist').trim();
    if (!title) continue;
    const rawArt = item.artworkUrl100 || item.artworkUrl60 || '';
    const cover = rawArt ? rawArt.replace(/\d+x\d+bb/i, '600x600bb') : undefined;
    pushUnique({
      id: `itunes_${item.trackId || results.length}`,
      title,
      artist,
      album: decodeHtmlEntities(item.collectionName || 'Single').trim(),
      genre: item.primaryGenreName ? decodeHtmlEntities(item.primaryGenreName) : undefined,
      platform: 'soundcloud',
      cover,
      duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 30,
      src: item.previewUrl,
      mime: 'audio/mp4',
      codec: 'AAC · Preview',
    });
  }

  const sliced = results.slice(0, limit);
  if (sliced.length) {
    searchCache.set(cacheKey, { tracks: sliced, expiresAt: Date.now() + 180_000 });
    if (searchCache.size > 60) {
      const firstKey = searchCache.keys().next().value;
      if (firstKey) searchCache.delete(firstKey);
    }
  }
  return sliced;
}

export async function resolveTrackAudioClient(opts: {
  videoId?: string;
  title?: string;
  artist?: string;
  durationHint?: number;
  allowPreviewFallback?: boolean;
  signal?: AbortSignal;
}): Promise<{ url: string; codec: string; source: string } | null> {
  const cacheKey = `${opts.videoId || ''}|${opts.title || ''}|${opts.artist || ''}|${opts.allowPreviewFallback ? '1' : '0'}`;
  const cached = streamCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { url: cached.url, codec: cached.codec, source: cached.source };
  }

  let wantTitle = String(opts.title || '').trim();
  let wantArtist = String(opts.artist || '').trim();
  const wantDur = Number(opts.durationHint || 0) || 0;

  if (!wantTitle && opts.videoId && /^[\w-]{11}$/.test(opts.videoId)) {
    const oembed = await fetchYtOEmbedClient(opts.videoId, opts.signal);
    wantTitle = oembed.title;
    if (!wantArtist) wantArtist = oembed.artist;
  }

  if (!wantTitle && !wantArtist) return null;

  const combinedRaw = `${wantTitle} ${wantArtist}`.toLowerCase();
  if (
    !opts.allowPreviewFallback &&
    (/24\/7|live\s*stream|beats\s+to\s+relax\/study/i.test(combinedRaw) ||
      (wantDur === 0 && /\bradio\b/i.test(wantTitle) && /lofi\s*girl/i.test(wantArtist)))
  ) {
    return null;
  }

  let searchTitle = cleanStreamSearchQuery(wantTitle);
  let searchArtist = cleanStreamSearchQuery(wantArtist).replace(/\s*-\s*topic$/i, '').trim();

  if (searchTitle.includes(' - ')) {
    const parts = searchTitle.split(' - ');
    const left = parts[0].trim();
    const right = parts.slice(1).join(' - ').trim();
    if (left && right) {
      if (!searchArtist || /vevo|official|youtube|records|music/i.test(searchArtist)) {
        searchArtist = left;
      }
      searchTitle = right;
    }
  }

  const query =
    [searchArtist, searchTitle]
      .filter((s) => s && !/^youtube$/i.test(s))
      .join(' ')
      .trim() ||
    searchTitle ||
    searchArtist;

  if (!query || query.length < 2) return null;

  const [saavnJson, audiusJson] = await Promise.all([
    fetchExternalJson<{ data?: { results?: SaavnSongItem[] } }>(
      `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(query)}&limit=6`,
      2600,
      opts.signal
    ),
    fetchExternalJson<{ data?: AudiusTrackItem[] }>(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=Melodic&limit=6`,
      2600,
      opts.signal
    ),
  ]);

  const candidates: Array<{ url: string; codec: string; score: number; source: string }> = [];

  for (const item of saavnJson?.data?.results || []) {
    const stream = pickSaavnStream(item.downloadUrl);
    if (!stream) continue;
    const score = scoreAudioCandidate({
      candTitle: item.name || '',
      candArtist: item.primaryArtists || '',
      candDur: Number(item.duration) || 0,
      wantTitle: searchTitle || wantTitle,
      wantArtist: searchArtist || wantArtist,
      wantDur,
      videoId: opts.videoId,
      sourceKind: 'saavn',
    });
    candidates.push({ url: stream.url, codec: stream.codec, score, source: 'saavn' });
  }

  for (const item of audiusJson?.data || []) {
    if (!item.id || item.is_streamable === false) continue;
    const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=Melodic`;
    const score = scoreAudioCandidate({
      candTitle: item.title || '',
      candArtist: item.user?.name || '',
      candDur: Number(item.duration) || 0,
      wantTitle: searchTitle || wantTitle,
      wantArtist: searchArtist || wantArtist,
      wantDur,
      videoId: opts.videoId,
      sourceKind: 'audius',
    });
    candidates.push({ url: streamUrl, codec: 'MP3', score, source: 'audius' });
  }

  candidates.sort((a, b) => b.score - a.score);
  const bestFull = candidates[0];
  if (bestFull && bestFull.score >= (opts.allowPreviewFallback ? 4.5 : 8.5)) {
    streamCache.set(cacheKey, { ...bestFull, expiresAt: Date.now() + 600_000 });
    return { url: bestFull.url, codec: bestFull.codec, source: bestFull.source };
  }

  if (!opts.allowPreviewFallback) return null;

  const itunesJson = await fetchExternalJson<{ results?: ItunesResultItem[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`,
    2500,
    opts.signal
  );

  const previews: Array<{ url: string; codec: string; score: number; source: string }> = [];
  for (const item of itunesJson?.results || []) {
    if (!item.previewUrl || !isSafeHttpUrl(item.previewUrl)) continue;
    const score = scoreAudioCandidate({
      candTitle: item.trackName || '',
      candArtist: item.artistName || '',
      candDur: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
      wantTitle: searchTitle || wantTitle,
      wantArtist: searchArtist || wantArtist,
      wantDur,
      sourceKind: 'itunes',
    });
    previews.push({ url: item.previewUrl, codec: 'AAC · Preview', score, source: 'itunes' });
  }

  previews.sort((a, b) => b.score - a.score);
  const bestPrev = previews[0];
  if (bestPrev && bestPrev.score >= 4) {
    streamCache.set(cacheKey, { ...bestPrev, expiresAt: Date.now() + 600_000 });
    return { url: bestPrev.url, codec: bestPrev.codec, source: bestPrev.source };
  }

  return null;
}

export async function fetchArtworkClient(
  artist: string,
  title: string,
  album?: string
): Promise<{ cover: string | null; album?: string }> {
  const cleanArtist = cleanStreamSearchQuery(artist).replace(/\s*-\s*topic$/i, '').trim();
  const cleanTitle = cleanStreamSearchQuery(title);
  const term = [cleanArtist, cleanTitle, album || ''].filter(Boolean).join(' ').trim();
  if (!term) return { cover: null };

  const json = await fetchExternalJson<{ results?: ItunesResultItem[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=5`,
    3200
  );

  const hit = (json?.results || []).find((r) => r.artworkUrl100 || r.artworkUrl60);
  if (!hit) return { cover: null };
  const raw = hit.artworkUrl100 || hit.artworkUrl60 || '';
  const cover = raw ? raw.replace(/\d+x\d+bb/i, '1000x1000bb') : null;
  return {
    cover,
    album: hit.collectionName ? decodeHtmlEntities(hit.collectionName) : undefined,
  };
}

export async function fetchSimilarTracksClient(
  seed: Track,
  excludeSet: Set<string>,
  round = 0,
  limit = 24
): Promise<Track[]> {
  const artist = cleanStreamSearchQuery(seed.artist || '').replace(/\s*-\s*topic$/i, '').trim();
  const genre = cleanStreamSearchQuery(seed.genre || '');
  const title = cleanStreamSearchQuery(seed.title || '');

  const queryPool = [
    genre ? `${genre} ${artist} similar music` : artist ? `${artist} similar artists music` : '',
    genre ? `${genre} music hits` : '',
    title ? `${title} mix` : '',
    artist || title || 'electronic pop indie hits',
  ].filter(Boolean);

  const primaryQuery = queryPool[round % queryPool.length] || artist || title || 'top music hits';
  const rawTracks = await searchMusicDirectClient(primaryQuery, Math.min(limit + 10, 32));

  const seen = new Set<string>(excludeSet);
  const filtered: Track[] = [];
  for (const t of rawTracks) {
    const metaKey = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
    if (seen.has(t.id) || seen.has(metaKey)) continue;
    seen.add(t.id);
    seen.add(metaKey);
    filtered.push(t);
    if (filtered.length >= limit) break;
  }
  return filtered;
}

export async function fetchTextClient(url: string): Promise<string | null> {
  if (!isSafeHttpUrl(url)) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
  try {
    const res = await fetch(url, { signal: controller?.signal });
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 500_000);
  } catch {
    return null;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}
