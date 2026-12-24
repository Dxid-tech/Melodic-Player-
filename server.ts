import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import {
  SESSION_COOKIE_NAME,
  SOUNDCLOUD_API_BASE,
  SOUNDCLOUD_AUTHORIZE_URL,
  SOUNDCLOUD_TOKEN_URL,
  STATE_COOKIE_NAME,
  consumeSoundCloudOAuthState,
  createSoundCloudOAuthState,
  deleteSoundCloudSession,
  getRedirectUri,
  getSoundCloudCredentials,
  isAllowedRequestOrigin,
  isSoundCloudOAuthConfigured,
  refreshSoundCloudSessionIfNeeded,
  renderOAuthCallbackHtml,
  saveSoundCloudSession,
  verifySoundCloudAccessToken,
} from './server/soundcloudOAuth.ts';
import {
  YTM_SESSION_COOKIE_NAME,
  buildYtmAuthHeaders,
  deleteYtmSession,
  extractYtmAccountInfo,
  getSafeYtmStatus,
  getYtmSession,
  hasYtmSessionAuthCookie,
  isAllowedYtmRequestOrigin,
  isYtmResponseSignedOut,
  parseInnerTuneCredential,
  saveYtmSession,
  type YtmCredential,
} from './server/ytmAuth.ts';
import {
  METROLIST_SESSION_COOKIE_NAME,
  deleteMetrolistSession,
  getMetrolistSession,
  getSafeMetrolistStatus,
  parseMetrolistCookieCredential,
  saveMetrolistSession,
} from './server/metrolistAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface RemoteTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  platform: 'youtube' | 'soundcloud' | 'vk' | 'yandex' | 'radio' | 'local';
  cover: string;
  duration: number;
  youtubeId?: string;
  src: string;
  codec?: string;
  mime?: string;
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseDurationText(text: string): number {
  const parts = String(text || '')
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function upgradeServerCoverUrl(rawUrl?: string, youtubeId?: string): string {
  let url = String(rawUrl || '').trim();
  if (url && /^https?:\/\//i.test(url)) {
    if (/googleusercontent\.com|ggpht\.com/i.test(url)) {
      return url
        .replace(/=w\d+-h\d+[^?&]*/gi, '=w1080-h1080-l90-rj')
        .replace(/=s\d+[^?&]*/gi, '=s1080');
    }
    const ytThumb = url.match(
      /^(https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/[\w-]{11}\/)(?:default|mqdefault|hqdefault|sddefault)\.(jpg|webp)(\?.*)?$/i
    );
    if (ytThumb) {
      return `${ytThumb[1]}maxresdefault.jpg`;
    }
    return url;
  }
  const relMatch = url.match(/\/vi(?:_webp)?\/([\w-]{11})\//i);
  const resolvedId = youtubeId || relMatch?.[1];
  return resolvedId ? `https://i.ytimg.com/vi/${resolvedId}/maxresdefault.jpg` : '';
}

function pickLargestYtThumb(thumbContainer: unknown, youtubeId?: string): string {
  const arr = (thumbContainer as { thumbnails?: Array<{ url?: string; width?: number }> })?.thumbnails;
  if (Array.isArray(arr) && arr.length) {
    const sorted = arr
      .filter((t) => t?.url)
      .slice()
      .sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return upgradeServerCoverUrl(sorted[0].url, youtubeId);
  }
  return youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : '';
}

const YTM_ORIGIN = 'https://music.youtube.com';
const YTM_SONGS_FILTER = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D';
const YTM_ARTISTS_FILTER = 'EgWKAQIgAWoMEA4QChADEAQQCRAF';
const YTM_PLAYLIST_FILTERS = ['EgeKAQQoAEABagwQDhAKEAMQBBAJEAU%3D', 'EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D'];
const YTM_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
  'Content-Type': 'application/json',
  Origin: YTM_ORIGIN,
  Referer: `${YTM_ORIGIN}/`,
  'X-Goog-Api-Format-Version': '1',
};

let cachedYtmClientVersion = '1.20261213.16.00';
let cachedYtmVersionAt = 0;

async function getYtmClientVersion(): Promise<string> {
  const now = Date.now();
  if (now - cachedYtmVersionAt < 6 * 60 * 60 * 1000) return cachedYtmClientVersion;
  cachedYtmVersionAt = now;
  try {
    const res = await fetchWithTimeout(
      `${YTM_ORIGIN}/`,
      { headers: { 'User-Agent': YTM_HEADERS['User-Agent'], 'Accept-Language': YTM_HEADERS['Accept-Language'] } },
      4500
    );
    if (res.ok) {
      const html = await res.text();
      const ver = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1];
      if (ver && /^1\.\d{8}\.\d{2}\.\d{2}$/.test(ver)) {
        cachedYtmClientVersion = ver;
      }
    }
  } catch {
    // Keep cached fallback version
  }
  return cachedYtmClientVersion;
}

function ytmContext(cred?: YtmCredential, clientVersion = cachedYtmClientVersion): Record<string, unknown> {
  const client: Record<string, unknown> = {
    clientName: 'WEB_REMIX',
    clientVersion,
    hl: 'es',
    gl: 'ES',
  };
  if (cred?.visitorData) {
    client.visitorData = cred.visitorData;
  }
  const ctx: Record<string, unknown> = { client };
  if (cred?.dataSyncId) {
    ctx.user = { onBehalfOfUser: cred.dataSyncId };
  }
  return ctx;
}

// YouTube Music Innertube request (WEB_REMIX client)
async function ytmPost(endpoint: string, body: Record<string, unknown>, timeoutMs = 6500): Promise<unknown> {
  const clientVersion = await getYtmClientVersion();
  const res = await fetchWithTimeout(
    `${YTM_ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`,
    {
      method: 'POST',
      headers: YTM_HEADERS,
      body: JSON.stringify({ context: ytmContext(undefined, clientVersion), ...body }),
    },
    timeoutMs
  );
  if (!res.ok) throw new Error(`Innertube ${endpoint} HTTP ${res.status}`);
  return res.json();
}

function ytmAuthHeaders(cookie: string): Record<string, string> | null {
  return buildYtmAuthHeaders({ cookie, authMode: 'cookie' });
}

async function ytmPostWithCred(
  endpoint: string,
  body: Record<string, unknown>,
  cred: YtmCredential,
  timeoutMs = 9000
): Promise<unknown> {
  const headers = buildYtmAuthHeaders(cred);
  if (!headers) throw new Error('Credencial inválida: falta SAPISID o token OAuth');
  const clientVersion = await getYtmClientVersion();
  const res = await fetchWithTimeout(
    `${YTM_ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`,
    { method: 'POST', headers, body: JSON.stringify({ context: ytmContext(cred, clientVersion), ...body }) },
    timeoutMs
  );
  if (!res.ok) throw new Error(`Innertube ${endpoint} HTTP ${res.status}`);
  return res.json();
}

async function ytmPostAuth(endpoint: string, body: Record<string, unknown>, cookie: string): Promise<unknown> {
  return ytmPostWithCred(endpoint, body, { cookie, authMode: 'cookie' });
}

async function searchYtMusicServer(query: string): Promise<RemoteTrack[]> {
  const attempt = async (params?: string): Promise<RemoteTrack[]> => {
    const data = await ytmPost('search', { query, ...(params ? { params } : {}) });
    const list = extractTracksFromYtJson(data, 'yt_live', 'YouTube Music', 25);
    if (!list.length) throw new Error('Empty Innertube results');
    return list;
  };
  try {
    return await attempt(YTM_SONGS_FILTER);
  } catch {
    try {
      return await attempt();
    } catch {
      return [];
    }
  }
}

const SOUNDCLOUD_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
let scClientIdCache: { value: string; expiresAt: number } | null = null;
const scAudioBufferCache = new Map<string, { buf: Buffer; mime: string; expiresAt: number }>();

async function getSoundCloudClientId(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && scClientIdCache && scClientIdCache.expiresAt > Date.now()) {
    return scClientIdCache.value;
  }
  try {
    const htmlResp = await fetchWithTimeout(
      'https://soundcloud.com/discover',
      { headers: { 'User-Agent': SOUNDCLOUD_UA } },
      6000
    );
    if (!htmlResp.ok) return null;
    const html = await htmlResp.text();
    const scriptMatches = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map(
      (m) => m[0]
    );
    for (const scriptUrl of scriptMatches.slice(-6).reverse()) {
      try {
        const jsResp = await fetchWithTimeout(scriptUrl, { headers: { 'User-Agent': SOUNDCLOUD_UA } }, 5000);
        if (!jsResp.ok) continue;
        const js = await jsResp.text();
        const match = js.match(/client_id:"([a-zA-Z0-9]{20,40})"/);
        if (match?.[1]) {
          scClientIdCache = { value: match[1], expiresAt: Date.now() + 6 * 60 * 60_000 };
          return match[1];
        }
      } catch {
        // Try next bundle
      }
    }
  } catch {
    // SoundCloud discovery unreachable
  }
  return null;
}

interface SoundCloudTranscoding {
  url?: string;
  preset?: string;
  snipped?: boolean;
  format?: { protocol?: string; mime_type?: string };
}

interface SoundCloudTrackJson {
  id?: number | string;
  title?: string;
  duration?: number;
  artwork_url?: string | null;
  streamable?: boolean;
  policy?: string;
  genre?: string;
  user?: { username?: string; avatar_url?: string | null };
  media?: { transcodings?: SoundCloudTranscoding[] };
}

function pickSoundCloudTranscoding(track: SoundCloudTrackJson): SoundCloudTranscoding | null {
  const list = Array.isArray(track.media?.transcodings) ? track.media!.transcodings! : [];
  const playable = list.filter((tc) => {
    const proto = String(tc.format?.protocol || '').toLowerCase();
    if (!tc.url || tc.snipped) return false;
    return proto === 'progressive' || proto === 'hls';
  });
  if (!playable.length) return null;

  const score = (tc: SoundCloudTranscoding): number => {
    const proto = String(tc.format?.protocol || '').toLowerCase();
    const mime = String(tc.format?.mime_type || '').toLowerCase();
    const preset = String(tc.preset || '').toLowerCase();
    if (proto === 'progressive' && mime.includes('mpeg')) return 100;
    if (proto === 'progressive') return 90;
    if (proto === 'hls' && preset.includes('aac_160k')) return 85;
    if (proto === 'hls' && mime.includes('mp4')) return 80;
    if (proto === 'hls' && mime.includes('mpeg') && !mime.includes('mpegurl')) return 70;
    if (proto === 'hls' && preset.includes('aac_96k')) return 65;
    return 10;
  };
  playable.sort((a, b) => score(b) - score(a));
  return playable[0] || null;
}

function upgradeSoundCloudCover(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.replace(/-large\./i, '-t500x500.');
}

async function searchSoundCloudWithToken(
  query: string,
  accessToken: string,
  limit = 24
): Promise<RemoteTrack[]> {
  try {
    const url = `${SOUNDCLOUD_API_BASE}/tracks?q=${encodeURIComponent(query)}&access=playable&limit=${Math.min(40, limit)}`;
    const resp = await fetchWithTimeout(
      url,
      {
        headers: {
          Authorization: `OAuth ${accessToken}`,
          Accept: 'application/json',
          'User-Agent': SOUNDCLOUD_UA,
        },
      },
      6500
    );
    if (!resp.ok) return [];
    const list = (await resp.json().catch(() => [])) as SoundCloudTrackJson[];
    if (!Array.isArray(list)) return [];
    const tracks: RemoteTrack[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      if (tracks.length >= limit) break;
      const id = String(item.id || '').trim();
      if (!id || !/^\d+$/.test(id) || seen.has(id)) continue;
      if (item.streamable === false) continue;
      seen.add(id);
      tracks.push({
        id: `sc_${id}`,
        title: String(item.title || `SoundCloud ${id}`).trim(),
        artist: String(item.user?.username || 'SoundCloud').trim(),
        album: String(item.genre || 'SoundCloud').trim(),
        platform: 'soundcloud',
        cover: upgradeSoundCloudCover(item.artwork_url || item.user?.avatar_url),
        duration: Math.max(0, Math.round(Number(item.duration || 0) / 1000)),
        src: `sc://${id}`,
        codec: 'MP3 · SoundCloud Token',
        mime: 'audio/mpeg',
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

async function searchSoundCloudServer(
  query: string,
  limit = 24,
  accessToken?: string | null
): Promise<RemoteTrack[]> {
  if (accessToken) {
    const authed = await searchSoundCloudWithToken(query, accessToken, limit);
    if (authed.length) return authed;
  }

  const runSearch = async (cid: string): Promise<Response> => {
    const url = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${encodeURIComponent(cid)}&limit=${Math.min(40, limit + 10)}`;
    return fetchWithTimeout(url, { headers: { 'User-Agent': SOUNDCLOUD_UA } }, 6500);
  };

  let cid = await getSoundCloudClientId();
  if (!cid) return [];
  let resp = await runSearch(cid).catch(() => null);
  if (resp && (resp.status === 401 || resp.status === 403)) {
    cid = await getSoundCloudClientId(true);
    if (!cid) return [];
    resp = await runSearch(cid).catch(() => null);
  }
  if (!resp || !resp.ok) return [];

  const data = (await resp.json().catch(() => null)) as { collection?: SoundCloudTrackJson[] } | null;
  const tracks: RemoteTrack[] = [];
  const seen = new Set<string>();
  for (const item of data?.collection || []) {
    if (tracks.length >= limit) break;
    const id = String(item.id || '').trim();
    if (!id || !/^\d+$/.test(id) || seen.has(id)) continue;
    if (item.streamable === false) continue;
    const picked = pickSoundCloudTranscoding(item);
    if (!picked) continue;
    seen.add(id);
    const proto = String(picked.format?.protocol || '').toLowerCase();
    const preset = String(picked.preset || '').toLowerCase();
    const codec =
      proto === 'progressive'
        ? 'MP3 · SoundCloud'
        : preset.includes('160k')
        ? 'AAC · 160k'
        : preset.includes('96k')
        ? 'AAC · 96k'
        : 'AAC · SoundCloud';
    const mime =
      proto === 'progressive' || String(picked.format?.mime_type || '').includes('mpeg')
        ? 'audio/mpeg'
        : 'audio/mp4';
    tracks.push({
      id: `sc_${id}`,
      title: String(item.title || `SoundCloud ${id}`).trim(),
      artist: String(item.user?.username || 'SoundCloud').trim(),
      album: String(item.genre || 'SoundCloud').trim(),
      platform: 'soundcloud',
      cover: upgradeSoundCloudCover(item.artwork_url || item.user?.avatar_url),
      duration: Math.max(0, Math.round(Number(item.duration || 0) / 1000)),
      src: `sc://${id}`,
      codec,
      mime,
    });
  }
  return tracks;
}

async function resolveSoundCloudStreamWithToken(
  trackId: string,
  accessToken: string
): Promise<{ kind: 'progressive'; url: string; mime: string } | null> {
  try {
    const resp = await fetchWithTimeout(
      `${SOUNDCLOUD_API_BASE}/tracks/${encodeURIComponent(trackId)}/streams`,
      {
        headers: {
          Authorization: `OAuth ${accessToken}`,
          Accept: 'application/json',
          'User-Agent': SOUNDCLOUD_UA,
        },
      },
      6000
    );
    if (!resp.ok) return null;
    const streams = (await resp.json().catch(() => ({}))) as {
      http_mp3_128_url?: string;
      preview_mp3_128_url?: string;
    };
    const candidate = streams.http_mp3_128_url || '';
    if (candidate && isSafeExternalUrl(candidate)) {
      return { kind: 'progressive', url: candidate, mime: 'audio/mpeg' };
    }
  } catch {
    // Fall through to discovery resolver
  }
  return null;
}

async function resolveSoundCloudStreamBuffer(
  trackId: string,
  accessToken?: string | null
): Promise<
  | { kind: 'progressive'; url: string; mime: string }
  | { kind: 'buffer'; buf: Buffer; mime: string }
  | null
> {
  if (accessToken) {
    const tokenStream = await resolveSoundCloudStreamWithToken(trackId, accessToken);
    if (tokenStream) return tokenStream;
  }

  const cached = scAudioBufferCache.get(trackId);
  if (cached && cached.expiresAt > Date.now()) {
    return { kind: 'buffer', buf: cached.buf, mime: cached.mime };
  }

  let cid = await getSoundCloudClientId();
  if (!cid) return null;

  const fetchMeta = (idToken: string) =>
    fetchWithTimeout(
      `https://api-v2.soundcloud.com/tracks/${encodeURIComponent(trackId)}?client_id=${encodeURIComponent(idToken)}`,
      { headers: { 'User-Agent': SOUNDCLOUD_UA } },
      6000
    );

  let metaResp = await fetchMeta(cid).catch(() => null);
  if (metaResp && (metaResp.status === 401 || metaResp.status === 403)) {
    cid = await getSoundCloudClientId(true);
    if (!cid) return null;
    metaResp = await fetchMeta(cid).catch(() => null);
  }
  if (!metaResp || !metaResp.ok) return null;

  const track = (await metaResp.json().catch(() => null)) as SoundCloudTrackJson | null;
  if (!track) return null;

  const picked = pickSoundCloudTranscoding(track);
  if (!picked?.url) return null;

  const transResp = await fetchWithTimeout(
    `${picked.url}${picked.url.includes('?') ? '&' : '?'}client_id=${encodeURIComponent(cid)}`,
    { headers: { 'User-Agent': SOUNDCLOUD_UA } },
    6000
  ).catch(() => null);
  if (!transResp || !transResp.ok) return null;

  const transJson = (await transResp.json().catch(() => null)) as { url?: string } | null;
  const mediaUrl = String(transJson?.url || '').trim();
  if (!mediaUrl || !isSafeExternalUrl(mediaUrl)) return null;

  const proto = String(picked.format?.protocol || '').toLowerCase();
  if (proto === 'progressive') {
    return { kind: 'progressive', url: mediaUrl, mime: 'audio/mpeg' };
  }

  // Assemble VOD HLS fMP4/MP3 playlist into a Range-seekable buffer
  const m3uResp = await fetchWithTimeout(mediaUrl, { headers: { 'User-Agent': SOUNDCLOUD_UA } }, 6000).catch(
    () => null
  );
  if (!m3uResp || !m3uResp.ok) return null;
  const m3uText = await m3uResp.text();
  const baseUrl = new URL(mediaUrl);

  const segmentUrls: string[] = [];
  const mapMatch = m3uText.match(/#EXT-X-MAP:URI="([^"]+)"/i);
  if (mapMatch?.[1]) {
    segmentUrls.push(new URL(mapMatch[1], baseUrl).toString());
  }
  for (const rawLine of m3uText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    segmentUrls.push(new URL(line, baseUrl).toString());
  }
  if (!segmentUrls.length || segmentUrls.length > 180) return null;

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const MAX_BYTES = 28 * 1024 * 1024;
  const BATCH = 6;
  for (let i = 0; i < segmentUrls.length; i += BATCH) {
    const batch = segmentUrls.slice(i, i + BATCH);
    const bufs = await Promise.all(
      batch.map(async (segUrl) => {
        if (!isSafeExternalUrl(segUrl)) return null;
        const r = await fetchWithTimeout(segUrl, { headers: { 'User-Agent': SOUNDCLOUD_UA } }, 8000);
        if (!r.ok) return null;
        return Buffer.from(await r.arrayBuffer());
      })
    );
    for (const b of bufs) {
      if (!b) return null;
      totalBytes += b.length;
      if (totalBytes > MAX_BYTES) return null;
      chunks.push(b);
    }
  }

  const combined = Buffer.concat(chunks);
  const mime = mapMatch ? 'audio/mp4' : 'audio/mpeg';
  if (scAudioBufferCache.size >= 12) {
    const oldest = scAudioBufferCache.keys().next().value;
    if (oldest !== undefined) scAudioBufferCache.delete(oldest);
  }
  scAudioBufferCache.set(trackId, {
    buf: combined,
    mime,
    expiresAt: Date.now() + 15 * 60_000,
  });
  return { kind: 'buffer', buf: combined, mime };
}

export interface RemoteCollection {
  kind: 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  cover: string;
}

function extractCollectionsFromYtJson(data: unknown, kind: 'playlist' | 'artist', maxItems: number): RemoteCollection[] {
  const out: RemoteCollection[] = [];
  const seen = new Set<string>();
  const runsText = (node: unknown): string => {
    const runs = (node as { runs?: Array<{ text?: string }> } | undefined)?.runs;
    return Array.isArray(runs) ? runs.map((r) => r.text || '').join('').trim() : '';
  };
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || out.length >= maxItems) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const mr = obj.musicResponsiveListItemRenderer as Record<string, any> | undefined;
    if (mr && mr.musicItemRendererDisplayPolicy !== 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') {
      const rawBrowseId: string =
        mr.navigationEndpoint?.browseEndpoint?.browseId ||
        mr.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint
          ?.browseEndpoint?.browseId ||
        '';
      const browseId = kind === 'artist' ? rawBrowseId.replace(/^MPLA/, '') : rawBrowseId;
      const wanted =
        kind === 'artist'
          ? /^UC[\w-]+$/.test(browseId)
          : /^(?:VL[\w-]+|(?:PL|RDCLAK|OLAK|RDAMPL|LM|SE)[\w-]*)$/.test(browseId);
      if (wanted && !seen.has(browseId)) {
        seen.add(browseId);
        const cols = Array.isArray(mr.flexColumns) ? mr.flexColumns : [];
        const title = runsText(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
        const subtitle = runsText(cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
        const thumbs: Array<{ url?: string }> =
          mr.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const cover = String(thumbs[thumbs.length - 1]?.url || '').replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj');
        if (title) {
          out.push({ kind, id: kind === 'playlist' ? browseId.replace(/^VL/, '') : browseId, title, subtitle, cover });
        }
      }
    }
    const mt = obj.musicTwoRowItemRenderer as Record<string, any> | undefined;
    if (mt) {
      const rawBrowseId: string =
        mt.navigationEndpoint?.browseEndpoint?.browseId ||
        mt.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
        '';
      const browseId = kind === 'artist' ? rawBrowseId.replace(/^MPLA/, '') : rawBrowseId;
      const wanted =
        kind === 'artist'
          ? /^UC[\w-]+$/.test(browseId)
          : /^(?:VL[\w-]+|(?:PL|RDCLAK|OLAK|RDAMPL|LM|SE)[\w-]*)$/.test(browseId);
      if (wanted && !seen.has(browseId)) {
        seen.add(browseId);
        const title = runsText(mt.title) || (/^(VL)?LM$/.test(browseId) ? 'Me gusta' : '');
        const subtitle = runsText(mt.subtitle);
        const thumbs: Array<{ url?: string }> =
          mt.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const cover = String(thumbs[thumbs.length - 1]?.url || '').replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj');
        if (title) {
          out.push({ kind, id: kind === 'playlist' ? browseId.replace(/^VL/, '') : browseId, title, subtitle, cover });
        }
      }
    }
    for (const k of Object.keys(obj)) {
      if (k !== 'musicResponsiveListItemRenderer' && k !== 'musicTwoRowItemRenderer') walk(obj[k]);
    }
  };
  walk(data);
  return out;
}

async function searchYtMusicCollectionsServer(query: string, kind: 'playlist' | 'artist'): Promise<RemoteCollection[]> {
  const filters = kind === 'artist' ? [YTM_ARTISTS_FILTER] : YTM_PLAYLIST_FILTERS;
  const results = await Promise.all(
    filters.map(async (params) => {
      try {
        return extractCollectionsFromYtJson(await ytmPost('search', { query, params }), kind, 20);
      } catch {
        return [] as RemoteCollection[];
      }
    })
  );
  const seen = new Set<string>();
  return results.flat().filter((c) => !seen.has(c.id) && seen.add(c.id)).slice(0, 24);
}

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
};

function decodeXmlEntities(text: string): string {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function extractYtContinuationToken(data: unknown): string | null {
  let token: string | null = null;
  const walk = (node: unknown) => {
    if (token || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const cc = obj.continuationCommand as { token?: string } | undefined;
    if (cc?.token) {
      token = cc.token;
      return;
    }
    const nc = obj.nextContinuationData as { continuation?: string } | undefined;
    if (nc?.continuation) {
      token = nc.continuation;
      return;
    }
    for (const k of Object.keys(obj)) {
      walk(obj[k]);
      if (token) return;
    }
  };
  walk(data);
  return token;
}

function extractTracksFromYtJson(
  data: unknown,
  idPrefix: string,
  fallbackAlbum: string,
  maxItems = Infinity
): RemoteTrack[] {
  const tracks: RemoteTrack[] = [];
  const seen = new Set<string>();

  const readRuns = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const obj = node as { runs?: Array<{ text?: string }>; simpleText?: string };
    if (Array.isArray(obj.runs)) {
      return obj.runs.map((r) => r.text || '').join('').trim();
    }
    return String(obj.simpleText || '').trim();
  };

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || tracks.length >= maxItems) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;

    const vr = (obj.playlistPanelVideoRenderer || obj.playlistVideoRenderer) as Record<string, unknown> | undefined;

    const vrUnplayable = Boolean(vr && (vr.unplayableText || vr.isPlayable === false));
    if (vr && !vrUnplayable && typeof vr.videoId === 'string' && /^[\w-]{11}$/.test(vr.videoId) && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const title = readRuns(vr.title) || `Track ${vr.videoId}`;
      const artist =
        readRuns(vr.shortBylineText).split('•')[0]?.trim() ||
        readRuns(vr.longBylineText).split('•')[0]?.trim() ||
        'YouTube Music';
      const durSec =
        parseInt(String(vr.lengthSeconds || '0'), 10) ||
        parseDurationText(readRuns(vr.lengthText)) ||
        0;
      tracks.push({
        id: `${idPrefix}_${vr.videoId}`,
        title,
        artist,
        album: fallbackAlbum,
        platform: 'youtube',
        youtubeId: vr.videoId,
        src: vr.videoId,
        cover: pickLargestYtThumb(vr.thumbnail, vr.videoId),
        duration: durSec,
      });
    }

    const mr = obj.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
    if (mr && mr.musicItemRendererDisplayPolicy !== 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') {
      const overlayVid = (
        mr.overlay as {
          musicItemThumbnailOverlayRenderer?: {
            content?: { musicPlayButtonRenderer?: { playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } } } };
          };
        }
      )?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
        ?.videoId;
      const vid = (mr.playlistItemData as { videoId?: string } | undefined)?.videoId || overlayVid;
      if (vid && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        type FlexCol = { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } } };
        const flexCols = (Array.isArray(mr.flexColumns) ? mr.flexColumns : []) as FlexCol[];
        const fixedCols = (Array.isArray(mr.fixedColumns) ? mr.fixedColumns : []) as Array<{
          musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } };
        }>;
        const col0 = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const col1 = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const col2 = flexCols[2]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const fixedText = readRuns(fixedCols[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
        const parts = readRuns(col1)
          .split('•')
          .map((x) => x.trim())
          .filter(Boolean);
        if (parts.length && /^(song|video|canci[oó]n|v[ií]deo)$/i.test(parts[0])) parts.shift();
        const durText = [...parts].reverse().find((x) => /^\d{1,2}(:\d{2}){1,2}$/.test(x)) || fixedText;
        const nonDur = parts.filter((x) => !/^\d{1,2}(:\d{2}){1,2}$/.test(x));
        const colAlbum = readRuns(col2);
        const mrThumb = (mr.thumbnail as { musicThumbnailRenderer?: { thumbnail?: unknown } })?.musicThumbnailRenderer
          ?.thumbnail;
        tracks.push({
          id: `${idPrefix}_${vid}`,
          title: readRuns(col0) || `Track ${vid}`,
          artist: nonDur[0] || 'YouTube Music',
          album: colAlbum || nonDur[1] || fallbackAlbum,
          platform: 'youtube',
          youtubeId: vid,
          src: vid,
          cover: pickLargestYtThumb(mrThumb, vid),
          duration: parseDurationText(durText),
        });
      }
    }

    for (const k of Object.keys(obj)) {
      if (
        k !== 'playlistVideoRenderer' &&
        k !== 'playlistPanelVideoRenderer' &&
        k !== 'musicResponsiveListItemRenderer'
      ) {
        walk(obj[k]);
      }
    }
  };

  walk(data);
  return tracks;
}

async function collectYtContinuations(
  endpoint: 'browse' | 'next',
  initialData: unknown,
  idPrefix: string,
  playlistTitle: string
): Promise<RemoteTrack[]> {
  const allTracks: RemoteTrack[] = [];
  const seenIds = new Set<string>();
  const appendUnique = (items: RemoteTrack[]) => {
    for (const t of items) {
      const k = t.youtubeId || t.id;
      if (seenIds.has(k)) continue;
      seenIds.add(k);
      allTracks.push(t);
    }
  };

  appendUnique(extractTracksFromYtJson(initialData, idPrefix, playlistTitle, Infinity));
  let contToken = extractYtContinuationToken(initialData);
  const visitedTokens = new Set<string>();

  while (contToken && !visitedTokens.has(contToken)) {
    visitedTokens.add(contToken);
    try {
      const json = await ytmPost(endpoint, { continuation: contToken }, 7000);
      const beforeCount = allTracks.length;
      appendUnique(extractTracksFromYtJson(json, idPrefix, playlistTitle, Infinity));
      if (allTracks.length === beforeCount) break;
      contToken = extractYtContinuationToken(json);
    } catch {
      break;
    }
  }

  return allTracks;
}

async function fetchYtMusicPlaylistServer(
  listId: string,
  opts?: { seedVideoId?: string }
): Promise<{ title: string; tracks: RemoteTrack[] }> {
  let playlistTitle = 'YouTube Music Playlist';

  const readTitle = (data: unknown): string | null => {
    const d = data as {
      header?: Record<string, { title?: { runs?: Array<{ text?: string }> } }>;
      contents?: {
        twoColumnBrowseResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: {
                sectionListRenderer?: {
                  contents?: Array<{
                    musicResponsiveHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } };
                    musicEditablePlaylistDetailHeaderRenderer?: {
                      header?: { musicResponsiveHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } } };
                    };
                  }>;
                };
              };
            };
          }>;
        };
      };
    };
    const first = d?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents?.[0];
    const runs =
      first?.musicResponsiveHeaderRenderer?.title?.runs ||
      first?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicResponsiveHeaderRenderer?.title?.runs ||
      Object.values(d?.header || {})[0]?.title?.runs;
    const t = runs?.map((r) => r.text || '').join('').trim();
    return t || null;
  };

  try {
    const isMix = listId.startsWith('RD') || Boolean(opts?.seedVideoId);
    if (isMix) {
      const nextJson = await ytmPost('next', {
        playlistId: listId,
        ...(opts?.seedVideoId ? { videoId: opts.seedVideoId } : {}),
        isAudioOnly: true,
      });
      const mixTracks = await collectYtContinuations('next', nextJson, `ytpl_${listId}`, playlistTitle);
      if (mixTracks.length) return { title: playlistTitle, tracks: mixTracks };
    }

    const browseId = listId.startsWith('VL') ? listId : `VL${listId}`;
    const data = await ytmPost('browse', { browseId }, 7000);
    playlistTitle = readTitle(data) || playlistTitle;
    const tracks = await collectYtContinuations('browse', data, `ytpl_${listId}`, playlistTitle);
    if (tracks.length) return { title: playlistTitle, tracks };
  } catch {
    // Return empty playlist below
  }

  return { title: playlistTitle, tracks: [] };
}

async function fetchSongRadioServer(
  seed: { videoId?: string; title?: string; artist?: string; genre?: string },
  opts?: { limit?: number; exclude?: string[]; round?: number }
): Promise<RemoteTrack[]> {
  const limit = Math.max(12, Math.min(48, opts?.limit ?? 36));
  const round = Math.max(0, opts?.round ?? 0);
  const seen = new Set<string>();
  if (seed.videoId) seen.add(seed.videoId);
  if (opts?.exclude) {
    for (const id of opts.exclude) {
      if (id) seen.add(id);
    }
  }
  const collected: RemoteTrack[] = [];

  const pushUnique = (list: RemoteTrack[]) => {
    for (const t of list) {
      const ytKey = t.youtubeId || '';
      const fullKey = t.id || '';
      const metaKey = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
      if ((ytKey && seen.has(ytKey)) || (fullKey && seen.has(fullKey)) || seen.has(metaKey)) continue;
      if (ytKey) seen.add(ytKey);
      if (fullKey) seen.add(fullKey);
      seen.add(metaKey);
      collected.push(t);
      if (collected.length >= limit) break;
    }
  };

  if (seed.videoId && /^[\w-]{11}$/.test(seed.videoId)) {
    try {
      const json = await ytmPost(
        'next',
        { videoId: seed.videoId, playlistId: `RD${seed.videoId}`, isAudioOnly: true },
        6000
      );
      pushUnique(extractTracksFromYtJson(json, `radio_${seed.videoId}`, `${seed.title || 'Radio'} Mix`, 50));
    } catch {
      // Continue to search fallback
    }
  }

  if (collected.length < limit && (seed.artist || seed.title || seed.genre)) {
    const cleanArtist = (seed.artist || '').split(',')[0].trim();
    const roundModifiers = [
      ['similar songs', 'radio mix', 'playlist'],
      ['essential tracks', 'like', 'top mix'],
      ['deep cuts', 'vibes mix', 'sessions'],
      ['discover mix', 'afterhours playlist', 'radio'],
    ];
    const mods = roundModifiers[round % roundModifiers.length];

    const queries = [
      [cleanArtist, seed.title, mods[0]].filter(Boolean).join(' ').trim(),
      cleanArtist ? `${cleanArtist} ${mods[1]}`.trim() : `${seed.title || ''} ${mods[1]}`.trim(),
      seed.genre
        ? `${seed.genre} ${cleanArtist || seed.title || ''} ${mods[2]}`.trim()
        : [cleanArtist || seed.title, mods[2]].filter(Boolean).join(' ').trim(),
    ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

    const results = await Promise.all(
      queries.map((q) => searchYtMusicServer(q).catch(() => [] as RemoteTrack[]))
    );
    for (const batch of results) {
      pushUnique(batch);
      if (collected.length >= limit) break;
    }
  }

  return collected;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const SESSION_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };

  const YTM_SESSION_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    partitioned: true,
    path: '/',
  };

  const getYtmCookieOpts = (req: express.Request) => {
    const origin = String(req.headers.origin || '');
    const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const isHttps = req.secure || fwdProto === 'https' || /^https:/i.test(origin);
    if (isHttps) {
      return YTM_SESSION_COOKIE_OPTS;
    }
    return {
      httpOnly: true,
      secure: false,
      sameSite: 'lax' as const,
      path: '/',
    };
  };

  const STATE_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.use('/api', (req, res, next) => {
    const isCookieAuthedPath =
      req.path.startsWith('/auth/') ||
      req.path.startsWith('/ytm/') ||
      req.path.startsWith('/metrolist/') ||
      req.path === '/ytm-library' ||
      req.path === '/search' ||
      req.path === '/fallback-audio' ||
      req.path === '/yt-audio' ||
      req.path.startsWith('/soundcloud-audio/');
    if (isCookieAuthedPath) {
      res.setHeader('Cache-Control', 'no-store');
      next();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Range'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Helper to obtain the active SoundCloud access token from the HttpOnly session cookie
  const getActiveSoundCloudToken = async (req: express.Request): Promise<string | null> => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = await refreshSoundCloudSessionIfNeeded(sid);
    return session?.accessToken || null;
  };

  // Disabled Spotify endpoints (Spotify removed completely)
  app.all(['/api/auth/spotify/*', '/api/spotify/*'], (_req, res) => {
    res.status(410).json({ error: 'Spotify ha sido inhabilitado. Usa SoundCloud como respaldo.' });
  });

  // SoundCloud OAuth 2.1 (PKCE) & Access Token routes
  app.get('/api/auth/soundcloud/url', (_req, res) => {
    const { clientId } = getSoundCloudCredentials();
    if (!isSoundCloudOAuthConfigured() || !clientId) {
      res.status(503).json({
        error:
          'SOUNDCLOUD_CLIENT_ID y SOUNDCLOUD_CLIENT_SECRET no están configurados en Settings > Secrets. También puedes pegar un access token de SoundCloud directamente.',
      });
      return;
    }

    const { state, nonce, codeChallenge } = createSoundCloudOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: getRedirectUri('/auth/callback'),
      state,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
    });
    res.json({ url: `${SOUNDCLOUD_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTS);

    const consumed = error || !code ? null : consumeSoundCloudOAuthState(state, stateNonce);
    if (!consumed) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
      return;
    }

    const { clientId, clientSecret } = getSoundCloudCredentials();
    if (!clientId || !clientSecret) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'SoundCloud OAuth credentials not configured'));
      return;
    }

    try {
      const tokenResp = await fetchWithTimeout(
        SOUNDCLOUD_TOKEN_URL,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: getRedirectUri('/auth/callback'),
            code_verifier: consumed.codeVerifier,
            code: code!,
          }),
        },
        7000
      );

      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const verified = await verifySoundCloudAccessToken(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSoundCloudSession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Date.now() + Math.max(60, Number(tokenData.expires_in || 3600)) * 1000,
        username: verified.username,
        displayName: verified.displayName || 'SoundCloud',
        avatarUrl: verified.avatarUrl,
        authMode: 'oauth',
      });

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...SESSION_COOKIE_OPTS,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'No se pudo completar el acceso con SoundCloud'));
    }
  });

  // Last.fm Web Auth Callback (receives ?token=... after user clicks "Yes, allow access" on last.fm)
  app.get('/api/lastfm/callback', (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const token = /^[A-Za-z0-9_-]{8,128}$/.test(rawToken) ? rawToken : '';
    const safeTokenLiteral = JSON.stringify(token);
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Last.fm · Melodic</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:420px;width:100%;background:#18181b;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:24px;text-align:center}
    h1{font-size:18px;margin:0 0 8px}
    p{font-size:13px;color:#a1a1aa;line-height:1.5;margin:0 0 16px}
    .tok{font-family:monospace;font-size:12px;background:#09090b;border:1px solid rgba(255,255,255,.1);padding:10px 12px;border-radius:12px;word-break:break-all;user-select:all;margin-bottom:16px}
    button{background:#f59e0b;color:#09090b;border:0;border-radius:12px;padding:10px 18px;font-weight:700;font-size:13px;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>${token ? 'Last.fm autorizado' : 'No se recibió token'}</h1>
    <p>${
      token
        ? 'La sincronización con Melodic se completará automáticamente. Puedes cerrar esta ventana y volver a la app.'
        : 'Vuelve a Melodic e intenta abrir el enlace de autorización de Last.fm de nuevo.'
    }</p>
    ${token ? `<div class="tok">${token}</div>` : ''}
    <button type="button" onclick="window.close()">Cerrar ventana</button>
  </div>
  <script>
    (function(){
      var t = ${safeTokenLiteral};
      if (!t) return;
      try { localStorage.setItem('melodic_lastfm_pending_token', t); } catch (e) {}
      try {
        var ch = new BroadcastChannel('melodic_lastfm_auth');
        ch.postMessage({ type: 'LASTFM_AUTH_TOKEN', token: t });
        ch.close();
      } catch (e) {}
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ type: 'LASTFM_AUTH_TOKEN', token: t }, window.location.origin);
        }
      } catch (e) {}
      setTimeout(function(){ try { window.close(); } catch (e) {} }, 1200);
    })();
  </script>
</body>
</html>`);
  });

  app.get('/api/auth/soundcloud/status', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = await refreshSoundCloudSessionIfNeeded(sid);
    res.json({
      configured: isSoundCloudOAuthConfigured(),
      connected: Boolean(session),
      authMode: session?.authMode || null,
      username: session?.username || null,
      displayName: session?.displayName || null,
      avatarUrl: session?.avatarUrl || null,
      expiresAt: session?.expiresAt || null,
    });
  });

  // Save a user-supplied SoundCloud OAuth access token strictly server-side behind HttpOnly session cookie
  app.post('/api/auth/soundcloud/token', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const rawToken = String((req.body as { accessToken?: string })?.accessToken || '')
      .trim()
      .replace(/^(?:OAuth|Bearer)\s+/i, '');
    if (!rawToken) {
      res.status(400).json({ error: 'Ingresa un access token de SoundCloud.' });
      return;
    }
    const verified = await verifySoundCloudAccessToken(rawToken);
    if (!verified.ok) {
      res.status(401).json({ error: verified.error || 'Token de SoundCloud inválido.' });
      return;
    }
    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSoundCloudSession(sessionId, {
      accessToken: rawToken,
      expiresAt: 0,
      username: verified.username,
      displayName: verified.displayName || 'SoundCloud',
      avatarUrl: verified.avatarUrl,
      authMode: 'token',
    });
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_OPTS,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    res.json({
      ok: true,
      connected: true,
      authMode: 'token',
      username: verified.username || null,
      displayName: verified.displayName || 'SoundCloud',
      avatarUrl: verified.avatarUrl || null,
    });
  });

  app.post('/api/auth/soundcloud/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSoundCloudSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTS);
    res.json({ ok: true });
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const platformParam = String(req.query.platform || 'youtube').trim().toLowerCase();
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const scToken = await getActiveSoundCloudToken(req);
    if (platformParam === 'soundcloud') {
      const tracks = await searchSoundCloudServer(q, 24, scToken);
      res.json({ tracks });
      return;
    }
    if (platformParam === 'all') {
      const [ytTracks, scTracks] = await Promise.all([
        searchYtMusicServer(q).catch(() => [] as RemoteTrack[]),
        searchSoundCloudServer(q, 10, scToken).catch(() => [] as RemoteTrack[]),
      ]);
      res.json({ tracks: [...ytTracks.slice(0, 18), ...scTracks] });
      return;
    }
    const tracks = await searchYtMusicServer(q);
    res.json({ tracks });
  });

  app.get('/api/soundcloud-audio/:trackId', async (req, res) => {
    const trackId = String(req.params.trackId || '').trim();
    if (!/^\d+$/.test(trackId)) {
      res.status(400).json({ error: 'Invalid SoundCloud track ID' });
      return;
    }
    try {
      const scToken = await getActiveSoundCloudToken(req);
      const resolved = await resolveSoundCloudStreamBuffer(trackId, scToken);
      if (!resolved) {
        res.status(404).json({ error: 'SoundCloud stream unavailable' });
        return;
      }
      if (resolved.kind === 'progressive') {
        const headers: Record<string, string> = { 'User-Agent': SOUNDCLOUD_UA };
        if (typeof req.headers.range === 'string') headers.Range = req.headers.range;
        const upstream = await fetchWithTimeout(resolved.url, { headers }, 8000);
        if (!upstream.ok && upstream.status !== 206) {
          res.status(upstream.status).end();
          return;
        }
        res.status(upstream.status);
        res.setHeader('Content-Type', upstream.headers.get('content-type') || resolved.mime);
        const contentLen = upstream.headers.get('content-length');
        if (contentLen) res.setHeader('Content-Length', contentLen);
        const contentRange = upstream.headers.get('content-range');
        if (contentRange) res.setHeader('Content-Range', contentRange);
        res.setHeader('Accept-Ranges', 'bytes');
        if (upstream.body) {
          Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
        } else {
          res.end();
        }
        return;
      }

      const { buf, mime } = resolved;
      const total = buf.length;
      res.setHeader('Content-Type', mime);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=600');
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
      const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.end(buf.subarray(start, end + 1));
        return;
      }
      res.setHeader('Content-Length', String(total));
      res.end(buf);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'SoundCloud stream failed' });
      } else {
        res.end();
      }
    }
  });

  // Helper to fetch YouTube Music playlists, artists, or liked songs with an InnerTune/Cookie/OAuth credential
  const fetchYtmLibraryByType = async (
    cred: YtmCredential,
    type: string
  ): Promise<{ items?: RemoteCollection[]; tracks?: RemoteTrack[] }> => {
    if (type === 'songs') {
      const tracks: RemoteTrack[] = [];
      let sawSignedOut = false;
      for (const browseId of ['VLLM', 'FEmusic_liked_videos', 'FEmusic_liked_songs']) {
        try {
          let data = await ytmPostWithCred('browse', { browseId }, cred);
          if (isYtmResponseSignedOut(data)) {
            sawSignedOut = true;
            continue;
          }
          const seenToken = new Set<string>();
          for (let page = 0; page < 100; page++) {
            tracks.push(...extractTracksFromYtJson(data, 'ytliked', 'YouTube Music', Infinity));
            const token = extractYtContinuationToken(data);
            if (!token || seenToken.has(token)) break;
            seenToken.add(token);
            data = await ytmPostWithCred('browse', { continuation: token }, cred);
          }
          if (tracks.length > 0) break;
        } catch {
          // Try next liked browseId fallback
        }
      }
      if (tracks.length === 0 && sawSignedOut) {
        const err = new Error('AUTH_EXPIRED');
        (err as { code?: string }).code = 'AUTH_EXPIRED';
        throw err;
      }
      const seen = new Set<string>();
      return { tracks: tracks.filter((t) => !seen.has(t.id) && seen.add(t.id)) };
    }

    const kind = type === 'artists' ? 'artist' : 'playlist';
    const browseIds =
      kind === 'artist'
        ? ['FEmusic_library_corpus_artists', 'FEmusic_library_corpus_track_artists', 'FEmusic_library_landing']
        : ['FEmusic_liked_playlists', 'FEmusic_library_landing'];

    const merged: RemoteCollection[] = [];
    const seen = new Set<string>();
    let sawSignedOut = false;

    for (const browseId of browseIds) {
      try {
        const data = await ytmPostWithCred('browse', { browseId }, cred);
        if (isYtmResponseSignedOut(data)) {
          sawSignedOut = true;
          continue;
        }
        for (const item of extractCollectionsFromYtJson(data, kind, 300)) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        if (merged.length > 0 && browseId !== 'FEmusic_library_corpus_artists') break;
      } catch {
        // Try next browseId fallback
      }
    }
    if (merged.length === 0 && sawSignedOut) {
      const err = new Error('AUTH_EXPIRED');
      (err as { code?: string }).code = 'AUTH_EXPIRED';
      throw err;
    }
    return { items: merged };
  };

  const fetchGoogleUserProfileAndYouTube = async (
    accessToken: string
  ): Promise<{
    ok: boolean;
    status: number;
    accountName?: string;
    accountEmail?: string;
    avatarUrl?: string;
    error?: string;
  }> => {
    const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };
    const [infoResp, chanResp] = await Promise.allSettled([
      fetchWithTimeout('https://www.googleapis.com/oauth2/v3/userinfo', { headers }, 6000),
      fetchWithTimeout(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=1',
        { headers },
        6000
      ),
    ]);

    let accountName: string | undefined;
    let accountEmail: string | undefined;
    let avatarUrl: string | undefined;
    let infoOk = false;
    let chanOk = false;
    let lastErrStatus = 401;
    let lastErrMsg = '';

    if (infoResp.status === 'fulfilled') {
      if (infoResp.value.ok) {
        infoOk = true;
        const info = (await infoResp.value.json().catch(() => ({}))) as {
          name?: string;
          email?: string;
          picture?: string;
        };
        if (typeof info.name === 'string' && info.name.trim()) accountName = info.name.trim();
        if (typeof info.email === 'string' && info.email.trim()) accountEmail = info.email.trim();
        if (typeof info.picture === 'string' && /^https:\/\//i.test(info.picture.trim())) {
          avatarUrl = info.picture.trim();
        }
      } else {
        lastErrStatus = infoResp.value.status;
      }
    }

    if (chanResp.status === 'fulfilled') {
      if (chanResp.value.ok) {
        chanOk = true;
        const chanData = (await chanResp.value.json().catch(() => ({}))) as {
          items?: Array<{
            snippet?: {
              title?: string;
              customUrl?: string;
              thumbnails?: Record<string, { url?: string }>;
            };
          }>;
        };
        const ch = chanData.items?.[0]?.snippet;
        if (ch?.title && !accountName) accountName = ch.title;
        const thumb = ch?.thumbnails?.high?.url || ch?.thumbnails?.medium?.url || ch?.thumbnails?.default?.url;
        if (!avatarUrl && thumb && /^https:\/\//i.test(thumb)) avatarUrl = thumb;
      } else {
        lastErrStatus = chanResp.value.status;
        const errBody = (await chanResp.value.json().catch(() => ({}))) as { error?: { message?: string } };
        if (errBody?.error?.message) lastErrMsg = errBody.error.message;
      }
    }

    if (!infoOk && !chanOk) {
      return {
        ok: false,
        status: lastErrStatus,
        error: lastErrMsg || 'No se pudo validar la sesión de Google / YouTube.',
      };
    }

    return { ok: true, status: 200, accountName, accountEmail, avatarUrl };
  };

  const fetchYtmLibraryByGoogleToken = async (
    accessToken: string
  ): Promise<{
    playlists: RemoteCollection[];
    artists: RemoteCollection[];
    songs: RemoteTrack[];
    errors: string[];
  }> => {
    const ytHeaders = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };
    const playlists: RemoteCollection[] = [];
    const seenPl = new Set<string>();
    const artists: RemoteCollection[] = [];
    const seenArt = new Set<string>();
    const songs: RemoteTrack[] = [];
    const seenSongs = new Set<string>();
    const errors: string[] = [];

    // 1. Playlists (paginated up to 3 pages)
    let plPageToken = '';
    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({
        part: 'snippet,contentDetails',
        mine: 'true',
        maxResults: '50',
      });
      if (plPageToken) qs.set('pageToken', plPageToken);
      const plResp = await fetchWithTimeout(
        `https://www.googleapis.com/youtube/v3/playlists?${qs.toString()}`,
        { headers: ytHeaders },
        8000
      );
      if (plResp.status === 401) {
        const err = new Error('Tu sesión de Google / YouTube caducó. Vuelve a iniciar sesión.') as Error & {
          status?: number;
          code?: string;
        };
        err.status = 401;
        err.code = 'AUTH_EXPIRED';
        throw err;
      }
      if (plResp.status === 403) {
        const errJson = (await plResp.json().catch(() => ({}))) as { error?: { message?: string } };
        const err = new Error(
          errJson?.error?.message ||
            'Tu cuenta necesita permiso de lectura de YouTube (youtube.readonly) o habilitar YouTube Data API v3.'
        ) as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      if (!plResp.ok) {
        errors.push(`playlists: HTTP ${plResp.status}`);
        break;
      }
      const plData = (await plResp.json().catch(() => ({}))) as {
        nextPageToken?: string;
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: Record<string, { url?: string }>;
          };
          contentDetails?: { itemCount?: number };
        }>;
      };
      for (const item of plData.items || []) {
        if (!item.id || !item.snippet?.title || seenPl.has(item.id)) continue;
        seenPl.add(item.id);
        const th = item.snippet.thumbnails;
        const cover = th?.maxres?.url || th?.high?.url || th?.medium?.url || th?.default?.url || '';
        const count = item.contentDetails?.itemCount ?? 0;
        playlists.push({
          kind: 'playlist',
          id: item.id,
          title: item.snippet.title,
          subtitle: `${count} tracks${item.snippet.channelTitle ? ` · ${item.snippet.channelTitle}` : ''}`,
          cover,
        });
      }
      if (!plData.nextPageToken) break;
      plPageToken = plData.nextPageToken;
    }

    // 2. Subscribed artists / channels (paginated up to 2 pages)
    try {
      let subPageToken = '';
      for (let page = 0; page < 2; page++) {
        const qs = new URLSearchParams({
          part: 'snippet',
          mine: 'true',
          maxResults: '50',
        });
        if (subPageToken) qs.set('pageToken', subPageToken);
        const subResp = await fetchWithTimeout(
          `https://www.googleapis.com/youtube/v3/subscriptions?${qs.toString()}`,
          { headers: ytHeaders },
          8000
        );
        if (!subResp.ok) break;
        const subData = (await subResp.json().catch(() => ({}))) as {
          nextPageToken?: string;
          items?: Array<{
            snippet?: {
              title?: string;
              description?: string;
              resourceId?: { channelId?: string };
              thumbnails?: Record<string, { url?: string }>;
            };
          }>;
        };
        for (const item of subData.items || []) {
          const chId = item.snippet?.resourceId?.channelId;
          const title = item.snippet?.title?.trim();
          if (!chId || !title || seenArt.has(chId)) continue;
          seenArt.add(chId);
          const th = item.snippet?.thumbnails;
          const cover = th?.high?.url || th?.medium?.url || th?.default?.url || '';
          artists.push({
            kind: 'artist',
            id: chId,
            title: title.replace(/\s*-\s*Topic$/i, ''),
            subtitle: 'YouTube Music',
            cover,
          });
        }
        if (!subData.nextPageToken) break;
        subPageToken = subData.nextPageToken;
      }
    } catch {
      // Subscriptions are optional
    }

    // 3. Liked music/videos (playlist LL, paginated up to 4 pages)
    try {
      let likedPageToken = '';
      for (let page = 0; page < 4; page++) {
        const qs = new URLSearchParams({
          part: 'snippet',
          playlistId: 'LL',
          maxResults: '50',
        });
        if (likedPageToken) qs.set('pageToken', likedPageToken);
        const likedResp = await fetchWithTimeout(
          `https://www.googleapis.com/youtube/v3/playlistItems?${qs.toString()}`,
          { headers: ytHeaders },
          8000
        );
        if (!likedResp.ok) break;
        const likedData = (await likedResp.json().catch(() => ({}))) as {
          nextPageToken?: string;
          items?: Array<{
            snippet?: {
              title?: string;
              videoOwnerChannelTitle?: string;
              channelTitle?: string;
              resourceId?: { videoId?: string };
              thumbnails?: Record<string, { url?: string }>;
            };
          }>;
        };
        for (const item of likedData.items || []) {
          const vid = item.snippet?.resourceId?.videoId;
          const title = item.snippet?.title;
          if (
            !vid ||
            !/^[\w-]{11}$/.test(vid) ||
            !title ||
            title === 'Deleted video' ||
            title === 'Private video' ||
            seenSongs.has(vid)
          ) {
            continue;
          }
          seenSongs.add(vid);
          const th = item.snippet?.thumbnails;
          const cover = th?.maxres?.url || th?.high?.url || th?.medium?.url || th?.default?.url || '';
          songs.push({
            id: `ytg_liked_${vid}`,
            title,
            artist: (item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'YouTube Music').replace(
              /\s*-\s*Topic$/i,
              ''
            ),
            album: 'YouTube Music',
            platform: 'youtube',
            youtubeId: vid,
            src: vid,
            cover: upgradeServerCoverUrl(cover, vid),
            duration: 0,
          });
        }
        if (!likedData.nextPageToken) break;
        likedPageToken = likedData.nextPageToken;
      }

      if (songs.length === 0) {
        const ratingResp = await fetchWithTimeout(
          'https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=50',
          { headers: ytHeaders },
          8000
        ).catch(() => null);
        if (ratingResp && ratingResp.ok) {
          const ratingData = (await ratingResp.json().catch(() => ({}))) as {
            items?: Array<{
              id?: string;
              snippet?: {
                title?: string;
                channelTitle?: string;
                thumbnails?: Record<string, { url?: string }>;
              };
            }>;
          };
          for (const item of ratingData.items || []) {
            const vid = item.id;
            const title = item.snippet?.title;
            if (!vid || !/^[\w-]{11}$/.test(vid) || !title || seenSongs.has(vid)) continue;
            seenSongs.add(vid);
            const th = item.snippet?.thumbnails;
            const cover = th?.maxres?.url || th?.high?.url || th?.medium?.url || th?.default?.url || '';
            songs.push({
              id: `ytg_liked_${vid}`,
              title,
              artist: (item.snippet?.channelTitle || 'YouTube Music').replace(/\s*-\s*Topic$/i, ''),
              album: 'YouTube Music',
              platform: 'youtube',
              youtubeId: vid,
              src: vid,
              cover: upgradeServerCoverUrl(cover, vid),
              duration: 0,
            });
          }
        }
      }
    } catch {
      // Liked tracks fallback is best-effort
    }

    return { playlists, artists, songs, errors };
  };

  // Safe session status for YouTube Music / InnerTune (never exposes stored credentials)
  app.get('/api/ytm/status', (req, res) => {
    const sid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
    const session = getYtmSession(sid);
    res.json(getSafeYtmStatus(session));
  });

  // Connect & verify YouTube Music via InnerTune JSON, SAPISID Cookie, or OAuth Bearer token
  app.post('/api/ytm/connect', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const body = (req.body || {}) as {
      credential?: string;
      cookie?: string;
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      gmailEmail?: string;
    };
    const rawCredential = String(body.credential || body.cookie || '').trim();
    const parsed = parseInnerTuneCredential(rawCredential, {
      visitorData: typeof body.visitorData === 'string' ? body.visitorData : undefined,
      dataSyncId: typeof body.dataSyncId === 'string' ? body.dataSyncId : undefined,
      authUser: typeof body.authUser === 'string' ? body.authUser : undefined,
    });
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    let activeCred = parsed.credential;
    let accountInfo: {
      accountName?: string;
      accountEmail?: string;
      accountHandle?: string;
      avatarUrl?: string;
    } = {};

    try {
      const verifyCred = async (c: YtmCredential) => {
        const [menuResult, libResult] = await Promise.allSettled([
          ytmPostWithCred('account/account_menu', {}, c, 7000),
          ytmPostWithCred('browse', { browseId: 'FEmusic_liked_playlists' }, c, 7000),
        ]);
        const info = menuResult.status === 'fulfilled' ? extractYtmAccountInfo(menuResult.value) : {};
        const libSignedOut = libResult.status === 'fulfilled' && isYtmResponseSignedOut(libResult.value);
        const hasVerified = Boolean(info.accountName || info.accountEmail || info.accountHandle);
        return { menuResult, libResult, info, libSignedOut, hasVerified };
      };

      let check = await verifyCred(activeCred);
      if (
        check.menuResult.status === 'rejected' &&
        check.libResult.status === 'rejected' &&
        (activeCred.visitorData || activeCred.dataSyncId)
      ) {
        const strippedCred: YtmCredential = {
          ...activeCred,
          visitorData: undefined,
          dataSyncId: undefined,
        };
        const retryCheck = await verifyCred(strippedCred);
        if (retryCheck.menuResult.status === 'fulfilled' || retryCheck.libResult.status === 'fulfilled') {
          activeCred = strippedCred;
          check = retryCheck;
        }
      }

      accountInfo = check.info;
      const { menuResult, libResult, libSignedOut, hasVerified: hasVerifiedAccount } = check;
      if (menuResult.status === 'rejected' && libResult.status === 'rejected') {
        if (activeCred.bearerToken) {
          const gCheck = await fetchGoogleUserProfileAndYouTube(activeCred.bearerToken);
          if (gCheck.ok) {
            const prevSid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
            if (prevSid) deleteYtmSession(prevSid);
            const sessionId = crypto.randomBytes(32).toString('hex');
            const saved = saveYtmSession(sessionId, {
              credential: { ...activeCred, authMode: 'oauth' },
              accountName: gCheck.accountName || activeCred.accountName,
              accountEmail: gCheck.accountEmail || activeCred.accountEmail,
              avatarUrl: gCheck.avatarUrl,
              gmailEmail: gCheck.accountEmail,
            });
            res.cookie(YTM_SESSION_COOKIE_NAME, sessionId, {
              ...getYtmCookieOpts(req),
              maxAge: 30 * 24 * 60 * 60 * 1000,
            });
            res.json({ ok: true, ...getSafeYtmStatus(saved) });
            return;
          }
        }
        const msg =
          libResult.reason instanceof Error ? libResult.reason.message : 'YouTube Music rechazó la credencial';
        console.warn('[YTM /api/ytm/connect] rejected:', {
          menuErr: menuResult.reason instanceof Error ? menuResult.reason.message : String(menuResult.reason),
          libErr: msg,
        });
        res.status(401).json({
          error: /401|403/.test(msg)
            ? 'Token InnerTune o cookie caducada/rechazada por YouTube Music (HTTP 401/403).'
            : `No se pudo verificar con YouTube Music: ${msg}`,
        });
        return;
      }
      if (!hasVerifiedAccount && (libSignedOut || libResult.status === 'rejected')) {
        if (activeCred.bearerToken) {
          const gCheck = await fetchGoogleUserProfileAndYouTube(activeCred.bearerToken);
          if (gCheck.ok) {
            const prevSid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
            if (prevSid) deleteYtmSession(prevSid);
            const sessionId = crypto.randomBytes(32).toString('hex');
            const saved = saveYtmSession(sessionId, {
              credential: { ...activeCred, authMode: 'oauth' },
              accountName: gCheck.accountName || activeCred.accountName,
              accountEmail: gCheck.accountEmail || activeCred.accountEmail,
              avatarUrl: gCheck.avatarUrl,
              gmailEmail: gCheck.accountEmail,
            });
            res.cookie(YTM_SESSION_COOKIE_NAME, sessionId, {
              ...getYtmCookieOpts(req),
              maxAge: 30 * 24 * 60 * 60 * 1000,
            });
            res.json({ ok: true, ...getSafeYtmStatus(saved) });
            return;
          }
        }
        if (activeCred.cookie && !hasYtmSessionAuthCookie(activeCred.cookie)) {
          res.status(400).json({
            error:
              'Faltan cookies HttpOnly de sesión (SID, HSID, SSID o __Secure-3PSID). No uses document.cookie: copia la cabecera Cookie completa desde DevTools → Red (Network) o usa Cookie-Editor / cookies.txt.',
          });
          return;
        }
        res.status(401).json({
          error:
            'YouTube Music respondió sin sesión iniciada. Asegúrate de exportar las cookies completas (incluyendo SID / __Secure-3PSID) o indica el AuthUser correcto si usas cuenta secundaria.',
        });
        return;
      }
      const prevSid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
      if (prevSid) deleteYtmSession(prevSid);

      const sessionId = crypto.randomBytes(32).toString('hex');
      const gmailEmail =
        typeof body.gmailEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.gmailEmail.trim())
          ? body.gmailEmail.trim()
          : undefined;
      const saved = saveYtmSession(sessionId, {
        credential: activeCred,
        accountName: accountInfo.accountName || activeCred.accountName,
        accountEmail: accountInfo.accountEmail || activeCred.accountEmail,
        accountHandle: accountInfo.accountHandle || activeCred.accountHandle,
        avatarUrl: accountInfo.avatarUrl,
        gmailEmail,
      });

      res.cookie(YTM_SESSION_COOKIE_NAME, sessionId, {
        ...getYtmCookieOpts(req),
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.json({ ok: true, ...getSafeYtmStatus(saved) });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo conectar con YouTube Music.',
      });
    }
  });

  // Establish a YouTube Music OAuth session from a signed-in Google / YouTube Bearer token
  app.post('/api/ytm/google-connect', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1]?.trim() || '';
    if (!accessToken || accessToken.length < 20 || /[\r\n\0\s]/.test(accessToken)) {
      res.status(401).json({ error: 'Falta el token OAuth de Google / YouTube.' });
      return;
    }
    try {
      const check = await fetchGoogleUserProfileAndYouTube(accessToken);
      if (!check.ok) {
        res.status(check.status === 403 ? 403 : 401).json({
          error: check.error || 'No se pudo verificar la cuenta de Google para YouTube Music.',
        });
        return;
      }
      const body = (req.body || {}) as {
        accountName?: string;
        accountEmail?: string;
        avatarUrl?: string;
      };
      const prevSid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
      if (prevSid) deleteYtmSession(prevSid);

      const sessionId = crypto.randomBytes(32).toString('hex');
      const fallbackEmail =
        typeof body.accountEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.accountEmail.trim())
          ? body.accountEmail.trim()
          : undefined;
      const fallbackName =
        typeof body.accountName === 'string' ? body.accountName.trim().slice(0, 120) || undefined : undefined;
      const fallbackAvatar =
        typeof body.avatarUrl === 'string' && /^https:\/\//i.test(body.avatarUrl.trim())
          ? body.avatarUrl.trim().slice(0, 512)
          : undefined;

      const saved = saveYtmSession(sessionId, {
        credential: {
          bearerToken: accessToken,
          authMode: 'oauth',
          accountName: check.accountName || fallbackName,
          accountEmail: check.accountEmail || fallbackEmail,
        },
        accountName: check.accountName || fallbackName,
        accountEmail: check.accountEmail || fallbackEmail,
        avatarUrl: check.avatarUrl || fallbackAvatar,
        gmailEmail: check.accountEmail || fallbackEmail,
      });

      res.cookie(YTM_SESSION_COOKIE_NAME, sessionId, {
        ...getYtmCookieOpts(req),
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.json({ ok: true, ...getSafeYtmStatus(saved) });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo iniciar sesión con YouTube Music.',
      });
    }
  });

  // Sync YouTube Music library using the HttpOnly server-side InnerTune or OAuth session
  app.post('/api/ytm/sync', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
    const session = getYtmSession(sid);
    if (!session) {
      res.status(401).json({ error: 'No hay sesión activa de YouTube Music.' });
      return;
    }
    const type = String((req.body as { type?: string } | undefined)?.type || 'all');
    try {
      if (session.credential.authMode === 'oauth' && session.credential.bearerToken) {
        try {
          const gLib = await fetchYtmLibraryByGoogleToken(session.credential.bearerToken);
          if (type === 'playlists') {
            res.json({ items: gLib.playlists });
            return;
          }
          if (type === 'artists') {
            res.json({ items: gLib.artists });
            return;
          }
          if (type === 'songs') {
            res.json({ tracks: gLib.songs });
            return;
          }
          res.json(gLib);
          return;
        } catch (oauthErr) {
          const status = (oauthErr as { status?: number })?.status;
          if (status === 401) {
            deleteYtmSession(sid);
            res.clearCookie(YTM_SESSION_COOKIE_NAME, getYtmCookieOpts(req));
            res.status(401).json({
              error: 'Tu sesión de Google / YouTube Music caducó. Vuelve a iniciar sesión.',
            });
            return;
          }
          throw oauthErr;
        }
      }

      if (type === 'songs' || type === 'playlists' || type === 'artists') {
        const result = await fetchYtmLibraryByType(session.credential, type);
        res.json(result);
        return;
      }
      const errors: string[] = [];
      const [playlistsRes, artistsRes, songsRes] = await Promise.allSettled([
        fetchYtmLibraryByType(session.credential, 'playlists'),
        fetchYtmLibraryByType(session.credential, 'artists'),
        fetchYtmLibraryByType(session.credential, 'songs'),
      ]);
      const authExpired = [playlistsRes, artistsRes, songsRes].some(
        (r) => r.status === 'rejected' && (r.reason as { code?: string })?.code === 'AUTH_EXPIRED'
      );
      const playlists =
        playlistsRes.status === 'fulfilled'
          ? playlistsRes.value.items || []
          : (errors.push(`playlists: ${playlistsRes.reason instanceof Error ? playlistsRes.reason.message : 'error'}`), []);
      const artists =
        artistsRes.status === 'fulfilled'
          ? artistsRes.value.items || []
          : (errors.push(`artists: ${artistsRes.reason instanceof Error ? artistsRes.reason.message : 'error'}`), []);
      const songs =
        songsRes.status === 'fulfilled'
          ? songsRes.value.tracks || []
          : (errors.push(`songs: ${songsRes.reason instanceof Error ? songsRes.reason.message : 'error'}`), []);
      if (authExpired && playlists.length === 0 && artists.length === 0 && songs.length === 0) {
        deleteYtmSession(sid);
        res.clearCookie(YTM_SESSION_COOKIE_NAME, getYtmCookieOpts(req));
        res.status(401).json({
          error: 'Tu sesión de YouTube Music caducó. Vuelve a pegar un token o cookie actualizada.',
        });
        return;
      }
      res.json({ playlists, artists, songs, errors });
    } catch (err) {
      if ((err as { code?: string })?.code === 'AUTH_EXPIRED') {
        deleteYtmSession(sid);
        res.clearCookie(YTM_SESSION_COOKIE_NAME, getYtmCookieOpts(req));
        res.status(401).json({ error: 'Tu sesión de YouTube Music caducó. Vuelve a conectar.' });
        return;
      }
      const status = (err as { status?: number })?.status;
      res.status(status === 403 ? 403 : 502).json({ error: err instanceof Error ? err.message : 'YouTube Music error' });
    }
  });

  // Disconnect & clear server-side InnerTune session
  app.post('/api/ytm/disconnect', (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
    deleteYtmSession(sid);
    res.clearCookie(YTM_SESSION_COOKIE_NAME, getYtmCookieOpts(req));
    res.json({ ok: true });
  });

  // Safe session status for Metrolist Cookies addon (never exposes raw cookies)
  app.get('/api/metrolist/status', (req, res) => {
    const sid = req.cookies?.[METROLIST_SESSION_COOKIE_NAME] as string | undefined;
    const session = getMetrolistSession(sid);
    res.json(getSafeMetrolistStatus(session));
  });

  // Connect & verify Metrolist cookie credential (Cookie header, Netscape cookies.txt, Cookie-Editor JSON, or Metrolist JSON)
  app.post('/api/metrolist/connect', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const body = (req.body || {}) as {
      cookies?: string;
      cookie?: string;
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
    };
    const rawCookies = String(body.cookies || body.cookie || '').trim();
    const parsed = parseMetrolistCookieCredential(rawCookies, {
      visitorData: typeof body.visitorData === 'string' ? body.visitorData : undefined,
      dataSyncId: typeof body.dataSyncId === 'string' ? body.dataSyncId : undefined,
      authUser: typeof body.authUser === 'string' ? body.authUser : undefined,
    });
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const cred = parsed.credential;
    let accountInfo: {
      accountName?: string;
      accountEmail?: string;
      accountHandle?: string;
      avatarUrl?: string;
    } = {};

    try {
      const [menuResult, libResult] = await Promise.allSettled([
        ytmPostWithCred('account/account_menu', {}, cred, 7000),
        ytmPostWithCred('browse', { browseId: 'FEmusic_liked_playlists' }, cred, 7000),
      ]);
      if (menuResult.status === 'fulfilled') {
        accountInfo = extractYtmAccountInfo(menuResult.value);
      }
      const libSignedOut = libResult.status === 'fulfilled' && isYtmResponseSignedOut(libResult.value);
      const hasVerifiedAccount = Boolean(accountInfo.accountName || accountInfo.accountEmail || accountInfo.accountHandle);
      if (menuResult.status === 'rejected' && libResult.status === 'rejected') {
        const msg =
          libResult.reason instanceof Error ? libResult.reason.message : 'YouTube Music rechazó las cookies';
        res.status(401).json({
          error: /401|403/.test(msg)
            ? 'Cookies de Metrolist caducadas o rechazadas por YouTube Music (HTTP 401/403).'
            : `No se pudieron verificar las cookies: ${msg}`,
        });
        return;
      }
      if (!hasVerifiedAccount && (libSignedOut || libResult.status === 'rejected')) {
        if (cred.cookie && !hasYtmSessionAuthCookie(cred.cookie)) {
          res.status(400).json({
            error:
              'Faltan cookies HttpOnly de sesión (SID, HSID, SSID o __Secure-3PSID). Exporta desde Cookie-Editor / cookies.txt o DevTools → Network, no desde document.cookie.',
          });
          return;
        }
        res.status(401).json({
          error:
            'YouTube Music respondió sin sesión iniciada. Exporta de nuevo las cookies completas (con SID / __Secure-3PSID / SAPISID) o indica el AuthUser correcto si usas cuenta secundaria.',
        });
        return;
      }

      const prevSid = req.cookies?.[METROLIST_SESSION_COOKIE_NAME] as string | undefined;
      if (prevSid) deleteMetrolistSession(prevSid);

      const sessionId = crypto.randomBytes(32).toString('hex');
      const saved = saveMetrolistSession(sessionId, {
        credential: cred,
        sourceFormat: parsed.sourceFormat,
        cookieCount: parsed.cookieCount,
        accountName: accountInfo.accountName,
        accountEmail: accountInfo.accountEmail,
        accountHandle: accountInfo.accountHandle,
        avatarUrl: accountInfo.avatarUrl,
      });

      res.cookie(METROLIST_SESSION_COOKIE_NAME, sessionId, {
        ...YTM_SESSION_COOKIE_OPTS,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.json({ ok: true, ...getSafeMetrolistStatus(saved) });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo conectar con Metrolist / YouTube Music.',
      });
    }
  });

  // Sync library using the HttpOnly server-side Metrolist cookie session
  app.post('/api/metrolist/sync', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[METROLIST_SESSION_COOKIE_NAME] as string | undefined;
    const session = getMetrolistSession(sid);
    if (!session) {
      res.status(401).json({ error: 'No hay sesión activa de Metrolist (Cookies).' });
      return;
    }
    const type = String((req.body as { type?: string } | undefined)?.type || 'all');
    try {
      if (type === 'songs' || type === 'playlists' || type === 'artists') {
        const result = await fetchYtmLibraryByType(session.credential, type);
        res.json(result);
        return;
      }
      const errors: string[] = [];
      const [playlistsRes, artistsRes, songsRes] = await Promise.allSettled([
        fetchYtmLibraryByType(session.credential, 'playlists'),
        fetchYtmLibraryByType(session.credential, 'artists'),
        fetchYtmLibraryByType(session.credential, 'songs'),
      ]);
      const authExpired = [playlistsRes, artistsRes, songsRes].some(
        (r) => r.status === 'rejected' && (r.reason as { code?: string })?.code === 'AUTH_EXPIRED'
      );
      const playlists =
        playlistsRes.status === 'fulfilled'
          ? playlistsRes.value.items || []
          : (errors.push(`playlists: ${playlistsRes.reason instanceof Error ? playlistsRes.reason.message : 'error'}`), []);
      const artists =
        artistsRes.status === 'fulfilled'
          ? artistsRes.value.items || []
          : (errors.push(`artists: ${artistsRes.reason instanceof Error ? artistsRes.reason.message : 'error'}`), []);
      const songs =
        songsRes.status === 'fulfilled'
          ? songsRes.value.tracks || []
          : (errors.push(`songs: ${songsRes.reason instanceof Error ? songsRes.reason.message : 'error'}`), []);
      if (authExpired && playlists.length === 0 && artists.length === 0 && songs.length === 0) {
        deleteMetrolistSession(sid);
        res.clearCookie(METROLIST_SESSION_COOKIE_NAME, YTM_SESSION_COOKIE_OPTS);
        res.status(401).json({
          error: 'Las cookies de Metrolist caducaron en YouTube Music. Vuelve a exportarlas.',
        });
        return;
      }
      res.json({ playlists, artists, songs, errors });
    } catch (err) {
      if ((err as { code?: string })?.code === 'AUTH_EXPIRED') {
        deleteMetrolistSession(sid);
        res.clearCookie(METROLIST_SESSION_COOKIE_NAME, YTM_SESSION_COOKIE_OPTS);
        res.status(401).json({ error: 'Las cookies de Metrolist caducaron. Vuelve a conectar.' });
        return;
      }
      res.status(502).json({ error: err instanceof Error ? err.message : 'Metrolist sync error' });
    }
  });

  // Disconnect & clear server-side Metrolist cookie session
  app.post('/api/metrolist/disconnect', (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[METROLIST_SESSION_COOKIE_NAME] as string | undefined;
    deleteMetrolistSession(sid);
    res.clearCookie(METROLIST_SESSION_COOKIE_NAME, YTM_SESSION_COOKIE_OPTS);
    res.json({ ok: true });
  });

  // Sync playlists, subscribed artists & liked videos from signed-in Gmail / Google OAuth Bearer token (never stored in localStorage)
  app.post('/api/ytm/google-sync', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1]?.trim() || '';
    if (!accessToken || accessToken.length < 20 || /[\r\n]/.test(accessToken)) {
      res.status(401).json({ error: 'Falta el token OAuth de Gmail / Google (Authorization: Bearer).' });
      return;
    }

    try {
      const lib = await fetchYtmLibraryByGoogleToken(accessToken);
      res.json({ ok: true, ...lib });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        res.status(status).json({
          error:
            err instanceof Error
              ? err.message
              : 'Tu cuenta Gmail necesita permiso de lectura de YouTube o habilitar YouTube Data API v3.',
        });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo consultar la API de YouTube.',
      });
    }
  });

  // Legacy-compatible YouTube Music library route (supports session cookie, InnerTune JSON, Bearer, or SAPISID cookie)
  app.post('/api/ytm-library', async (req, res) => {
    if (!isAllowedYtmRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const rawCred = String(req.body?.credential || req.body?.cookie || '').trim();
    const type = String(req.body?.type || '');
    let cred: YtmCredential | null = null;
    if (rawCred) {
      const parsed = parseInnerTuneCredential(rawCred);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      cred = parsed.credential;
    } else {
      const sid = req.cookies?.[YTM_SESSION_COOKIE_NAME] as string | undefined;
      cred = getYtmSession(sid)?.credential || null;
    }
    if (!cred || !buildYtmAuthHeaders(cred)) {
      res.status(400).json({ error: 'Credencial inválida: falta SAPISID o token OAuth' });
      return;
    }
    try {
      res.json(await fetchYtmLibraryByType(cred, type));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'YouTube Music error' });
    }
  });

  app.get('/api/search-collections', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const kind = req.query.type === 'artists' ? 'artist' : 'playlist';
    if (!q) {
      res.json({ items: [] });
      return;
    }
    res.json({ items: await searchYtMusicCollectionsServer(q, kind) });
  });

  const artworkCache = new Map<
    string,
    { cover: string | null; album?: string; artist?: string; title?: string }
  >();

  const cleanArtworkToken = (val: string): string =>
    val
      .replace(/\.(mp3|flac|m4a|aac|ogg|opus|wav|webm|wma)$/i, '')
      .replace(/^\s*\d{1,3}[\s._-]+/, '')
      .replace(/\[(official|lyrics?|audio|hd|4k|320\s*kbps|explicit|clean|music\s*video)[^\]]*\]/gi, ' ')
      .replace(/\((official|lyrics?|audio|hd|4k|explicit|clean|visualizer|remaster(?:ed)?(?:\s*\d{4})?|music\s*video)[^)]*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const isGenericAlbumOrArtist = (v: string, kind: 'artist' | 'album' | 'title'): boolean => {
    const s = v.trim();
    if (!s || s.length < 2) return true;
    if (/^(archivo local|local file|archivos locales|local files|unknown|desconocido|stream|various artists|varios artistas|m3u|csv|import)$/i.test(s)) {
      return true;
    }
    if (kind === 'artist' && /^(youtube|soundcloud|spotify|deezer|vk|yandex|radio)$/i.test(s)) {
      return true;
    }
    if (
      kind === 'album' &&
      /^(youtube|soundcloud|spotify|deezer|vk|yandex|radio|downloads?|descargas?|m[úu]sica|music|audio|tracks?|songs?|singles?|imported playlist|m3u import|csv import|spotify playlist|links?|enlaces?)$/i.test(
        s
      )
    ) {
      return true;
    }
    return false;
  };

  const normMatchWords = (val: string): string[] =>
    val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^(feat|ft|the|and|los|las|del|con|remaster|remastered)$/.test(w));

  const scoreArtworkHit = (
    candTitle: string,
    candArtist: string,
    candAlbum: string,
    wantTitle: string,
    wantArtist: string,
    wantAlbum: string
  ): number => {
    const ct = candTitle.toLowerCase();
    const ca = candArtist.toLowerCase();
    const cal = candAlbum.toLowerCase();
    const wt = wantTitle.toLowerCase();
    const wa = wantArtist.toLowerCase();
    const wal = wantAlbum.toLowerCase();
    let score = 0;

    if (wa && ca) {
      if (ca === wa) score += 8;
      else if (ca.includes(wa) || wa.includes(ca)) score += 5;
      const waWords = normMatchWords(wa);
      const caWords = new Set(normMatchWords(ca));
      for (const w of waWords) {
        if (caWords.has(w)) score += 2.5;
      }
    }

    if (wt && ct) {
      if (ct === wt) score += 9;
      else if (ct.includes(wt) || wt.includes(ct)) score += 5;
      const wtWords = normMatchWords(wt);
      const ctWords = new Set(normMatchWords(ct));
      for (const w of wtWords) {
        if (ctWords.has(w)) score += 2.5;
      }
    }

    if (wal && cal) {
      if (cal === wal) score += 5;
      else if (cal.includes(wal) || wal.includes(cal)) score += 3;
    }

    const noiseTerms = ['karaoke', 'tribute', 'made famous', 'ringtone', '8-bit', 'lullaby', 'cover band', 'piano cover'];
    for (const term of noiseTerms) {
      const inCand = ct.includes(term) || ca.includes(term) || cal.includes(term);
      const inWant = wt.includes(term) || wa.includes(term) || wal.includes(term);
      if (inCand && !inWant) score -= 12;
    }

    return score;
  };

  app.get('/api/artwork', async (req, res) => {
    let artist = cleanArtworkToken(String(req.query.artist || ''));
    let title = cleanArtworkToken(String(req.query.title || ''));
    let album = cleanArtworkToken(String(req.query.album || ''));

    if (isGenericAlbumOrArtist(artist, 'artist')) artist = '';
    if (isGenericAlbumOrArtist(title, 'title')) title = '';
    if (isGenericAlbumOrArtist(album, 'album')) album = '';

    // Split "Artist - Title" when artist is missing or generic
    if (!artist && title.includes(' - ')) {
      const dashIdx = title.indexOf(' - ');
      const left = title.slice(0, dashIdx).trim();
      const right = title.slice(dashIdx + 3).trim();
      if (left && right) {
        artist = left;
        title = right;
      }
    }

    const primaryQuery = [artist, title].filter(Boolean).join(' ').trim() || [artist, album].filter(Boolean).join(' ').trim();
    if (!primaryQuery || primaryQuery.length < 2) {
      res.json({ cover: null });
      return;
    }

    const cacheKey = `${artist.toLowerCase()}|${title.toLowerCase()}|${album.toLowerCase()}`;
    if (artworkCache.has(cacheKey)) {
      res.json(artworkCache.get(cacheKey) || { cover: null });
      return;
    }

    interface ScoredArtwork {
      cover: string;
      album?: string;
      artist?: string;
      title?: string;
      score: number;
    }

    const candidates: ScoredArtwork[] = [];

    const searchItunes = async (term: string, entity: 'song' | 'album') => {
      try {
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=10`;
        const resp = await fetchWithTimeout(itunesUrl, { headers: BROWSER_HEADERS }, 3500);
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          results?: Array<{
            artworkUrl100?: string;
            artworkUrl60?: string;
            artistName?: string;
            trackName?: string;
            collectionName?: string;
          }>;
        };
        for (const r of data.results || []) {
          const rawArt = r.artworkUrl100 || r.artworkUrl60;
          if (!rawArt) continue;
          const cover = rawArt.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.');
          const candTitle = r.trackName || r.collectionName || '';
          const candArtist = r.artistName || '';
          const candAlbum = r.collectionName || '';
          const score = scoreArtworkHit(candTitle, candArtist, candAlbum, title, artist, album);
          candidates.push({ cover, album: candAlbum || undefined, artist: candArtist || undefined, title: candTitle || undefined, score });
        }
      } catch {
        // Ignore transient iTunes failures
      }
    };

    const searchDeezer = async (term: string) => {
      try {
        const dzUrl = `https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=8`;
        const resp = await fetchWithTimeout(dzUrl, { headers: BROWSER_HEADERS }, 3500);
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          data?: Array<{
            title?: string;
            artist?: { name?: string };
            album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
          }>;
        };
        for (const r of data.data || []) {
          const cover = r.album?.cover_xl || r.album?.cover_big || r.album?.cover_medium;
          if (!cover) continue;
          const candTitle = r.title || '';
          const candArtist = r.artist?.name || '';
          const candAlbum = r.album?.title || '';
          const score = scoreArtworkHit(candTitle, candArtist, candAlbum, title, artist, album);
          candidates.push({ cover, album: candAlbum || undefined, artist: candArtist || undefined, title: candTitle || undefined, score });
        }
      } catch {
        // Ignore transient Deezer failures
      }
    };

    await Promise.all([
      searchItunes(primaryQuery, 'song'),
      searchDeezer(primaryQuery),
      album && title ? searchItunes(`${artist} ${album}`.trim(), 'album') : Promise.resolve(),
    ]);

    candidates.sort((a, b) => b.score - a.score);
    let best = candidates[0] && candidates[0].score >= 2 ? candidates[0] : candidates[0];

    if (!best?.cover) {
      try {
        const tracks = await searchYtMusicServer(primaryQuery);
        if (tracks[0]?.cover) {
          best = { cover: tracks[0].cover, score: 1 };
        }
      } catch {
        // No fallback available
      }
    }

    const payload = best?.cover
      ? {
          cover: best.cover,
          album: best.album,
          artist: best.artist,
          title: best.title,
        }
      : { cover: null };

    if (artworkCache.size >= 800) {
      const firstKey = artworkCache.keys().next().value;
      if (firstKey !== undefined) artworkCache.delete(firstKey);
    }
    artworkCache.set(cacheKey, payload);
    res.json(payload);
  });

  app.get('/api/radio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim() || undefined;
    const title = String(req.query.title || '').trim() || undefined;
    const artist = String(req.query.artist || '').trim() || undefined;
    const genre = String(req.query.genre || '').trim() || undefined;
    const limitRaw = Number(req.query.limit || 36);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 36;
    const roundRaw = Number(req.query.round || 0);
    const round = Number.isFinite(roundRaw) ? roundRaw : 0;
    const excludeRaw = String(req.query.exclude || '').trim();
    const exclude = excludeRaw
      ? excludeRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 200)
      : [];
    const tracks = await fetchSongRadioServer(
      { videoId, title, artist, genre },
      { limit, exclude, round }
    );
    res.json({ tracks });
  });

  const decodeHtmlEntities = (text: string): string =>
    String(text || '')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

  const cleanStreamSearchQuery = (val: string): string =>
    decodeHtmlEntities(val)
      .replace(/\[(official|lyrics?|audio|hd|4k|video|visualizer|explicit|clean|sub\s*espa[nñ]ol)[^\]]*\]/gi, ' ')
      .replace(/\((official|lyrics?|audio|hd|4k|video|visualizer|explicit|clean|music\s*video)[^)]*\)/gi, ' ')
      .replace(/\[[\w-]{11}\]/g, ' ')
      .replace(/\b(official\s*(music\s*)?(video|audio)|lyric\s*video|visualizer)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizeAudioTokens = (val: string): string[] =>
    decodeHtmlEntities(val)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^(feat|ft|the|and|with|official|video|audio|lyrics|music|hd|4k|vevo|topic)$/.test(w));

  const scoreAudioCandidate = (params: {
    candTitle: string;
    candArtist: string;
    candDur: number;
    wantTitle: string;
    wantArtist: string;
    wantDur: number;
    videoId?: string;
    sourceKind: 'soundcloud' | 'saavn' | 'audius' | 'deezer' | 'itunes';
  }): number => {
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

    if (params.sourceKind === 'soundcloud') score += 6;
    else if (params.sourceKind === 'saavn') score += 3;
    return score;
  };

  const audioResolutionCache = new Map<string, { url: string | null; source?: string; expiresAt: number }>();

  const fetchYtOEmbedMeta = async (videoId: string): Promise<{ title: string; artist: string }> => {
    try {
      const data = await ytmPost('next', { videoId, isAudioOnly: true }, 2500);
      const hit = extractTracksFromYtJson(data, 'meta', 'YouTube Music', 5).find((t) => t.youtubeId === videoId);
      if (hit) return { title: hit.title, artist: hit.artist };
    } catch {
      // Ignore metadata errors
    }
    return { title: '', artist: '' };
  };

  const resolveDirectMusicStream = async (opts: {
    videoId?: string;
    title?: string;
    artist?: string;
    durationHint?: number;
    allowPreviewFallback?: boolean;
    soundcloudAccessToken?: string | null;
  }): Promise<{ url: string; source: string } | null> => {
    let wantTitle = String(opts.title || '').trim();
    let wantArtist = String(opts.artist || '').trim();
    const wantDur = Number(opts.durationHint || 0) || 0;

    if (!wantTitle && opts.videoId && /^[\w-]{11}$/.test(opts.videoId)) {
      const oembed = await fetchYtOEmbedMeta(opts.videoId);
      wantTitle = oembed.title;
      if (!wantArtist) wantArtist = oembed.artist;
    }

    if (!wantTitle && !wantArtist) {
      return null;
    }

    // Preserve live 24/7 radio streams on YouTube embed unless preview/fallback was explicitly requested
    const combinedRaw = `${wantTitle} ${wantArtist}`.toLowerCase();
    if (
      !opts.allowPreviewFallback &&
      (/24\/7|live\s*stream|beats\s+to\s+relax\/study/i.test(combinedRaw) ||
        (opts.durationHint === 0 && /\bradio\b/i.test(wantTitle) && /lofi\s*girl/i.test(wantArtist)))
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

    const query = [searchArtist, searchTitle]
      .filter((s) => s && !/^youtube$/i.test(s))
      .join(' ')
      .trim() || searchTitle || searchArtist;

    if (!query || query.length < 2) return null;

    const candidates: Array<{ url: string; score: number; source: string }> = [];

    const searchSaavn = async () => {
      try {
        const resp = await fetchWithTimeout(
          `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(query)}&limit=6`,
          { headers: BROWSER_HEADERS },
          2300
        );
        if (!resp.ok) return;
        const json = (await resp.json()) as {
          data?: {
            results?: Array<{
              name?: string;
              primaryArtists?: string;
              duration?: string | number;
              downloadUrl?: Array<{ quality?: string; link?: string; url?: string }>;
            }>;
          };
        };
        for (const item of json.data?.results || []) {
          const urls = item.downloadUrl || [];
          const bestDl =
            urls.find((u) => /320kbps/i.test(String(u.quality || ''))) ||
            urls.find((u) => /160kbps/i.test(String(u.quality || ''))) ||
            urls[urls.length - 1];
          const streamUrl = String(bestDl?.link || bestDl?.url || '').trim();
          if (!streamUrl || !isSafeExternalUrl(streamUrl)) continue;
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
          candidates.push({ url: streamUrl, score, source: 'saavn' });
        }
      } catch {
        // Ignore transient Saavn errors
      }
    };

    const searchAudius = async () => {
      try {
        const resp = await fetchWithTimeout(
          `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=Melodic&limit=6`,
          { headers: BROWSER_HEADERS },
          2300
        );
        if (!resp.ok) return;
        const json = (await resp.json()) as {
          data?: Array<{
            id?: string;
            title?: string;
            duration?: number;
            is_streamable?: boolean;
            user?: { name?: string };
          }>;
        };
        for (const item of json.data || []) {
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
          candidates.push({ url: streamUrl, score, source: 'audius' });
        }
      } catch {
        // Ignore transient Audius errors
      }
    };

    const searchSoundCloudBackup = async () => {
      try {
        const scTracks = await searchSoundCloudServer(query, 6, opts.soundcloudAccessToken);
        for (const item of scTracks) {
          const scId = item.src.startsWith('sc://') ? item.src.slice('sc://'.length).trim() : '';
          if (!/^\d+$/.test(scId)) continue;
          const score = scoreAudioCandidate({
            candTitle: item.title || '',
            candArtist: item.artist || '',
            candDur: Number(item.duration) || 0,
            wantTitle: searchTitle || wantTitle,
            wantArtist: searchArtist || wantArtist,
            wantDur,
            videoId: opts.videoId,
            sourceKind: 'soundcloud',
          });
          candidates.push({
            url: `/api/soundcloud-audio/${encodeURIComponent(scId)}`,
            score: score + (opts.soundcloudAccessToken ? 4 : 0),
            source: 'soundcloud',
          });
        }
      } catch {
        // Ignore transient SoundCloud errors
      }
    };

    await Promise.all([searchSoundCloudBackup(), searchSaavn(), searchAudius()]);
    candidates.sort((a, b) => b.score - a.score);

    const bestFull = candidates[0];
    if (bestFull && bestFull.score >= (opts.allowPreviewFallback ? 5 : 9)) {
      return { url: bestFull.url, source: bestFull.source };
    }

    if (!opts.allowPreviewFallback) return null;

    // Preview fallback via Deezer & iTunes when full-length streams (SoundCloud/Saavn/Audius) are unavailable
    const previewCandidates: Array<{ url: string; score: number; source: string }> = [];
    await Promise.all([
      (async () => {
        try {
          const resp = await fetchWithTimeout(
            `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=5`,
            { headers: BROWSER_HEADERS },
            2200
          );
          if (!resp.ok) return;
          const json = (await resp.json()) as {
            data?: Array<{ title?: string; artist?: { name?: string }; duration?: number; preview?: string }>;
          };
          for (const item of json.data || []) {
            if (!item.preview || !isSafeExternalUrl(item.preview)) continue;
            const score = scoreAudioCandidate({
              candTitle: item.title || '',
              candArtist: item.artist?.name || '',
              candDur: Number(item.duration) || 0,
              wantTitle: searchTitle || wantTitle,
              wantArtist: searchArtist || wantArtist,
              wantDur,
              sourceKind: 'deezer',
            });
            previewCandidates.push({ url: item.preview, score, source: 'deezer' });
          }
        } catch {
          // Ignore Deezer errors
        }
      })(),
      (async () => {
        try {
          const resp = await fetchWithTimeout(
            `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`,
            { headers: BROWSER_HEADERS },
            2200
          );
          if (!resp.ok) return;
          const json = (await resp.json()) as {
            results?: Array<{ trackName?: string; artistName?: string; trackTimeMillis?: number; previewUrl?: string }>;
          };
          for (const item of json.results || []) {
            if (!item.previewUrl || !isSafeExternalUrl(item.previewUrl)) continue;
            const score = scoreAudioCandidate({
              candTitle: item.trackName || '',
              candArtist: item.artistName || '',
              candDur: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
              wantTitle: searchTitle || wantTitle,
              wantArtist: searchArtist || wantArtist,
              wantDur,
              sourceKind: 'itunes',
            });
            previewCandidates.push({ url: item.previewUrl, score, source: 'itunes' });
          }
        } catch {
          // Ignore iTunes errors
        }
      })(),
    ]);

    previewCandidates.sort((a, b) => b.score - a.score);
    const bestPreview = previewCandidates[0];
    if (bestPreview && bestPreview.score >= 3) {
      return { url: bestPreview.url, source: bestPreview.source };
    }
    return bestFull && bestFull.score >= 3 ? { url: bestFull.url, source: bestFull.source } : null;
  };

  let cachedVisitorData = '';
  let visitorDataExpiresAt = 0;

  const getYtVisitorData = async (): Promise<string> => {
    if (cachedVisitorData && Date.now() < visitorDataExpiresAt) return cachedVisitorData;
    try {
      const resp = await fetchWithTimeout(
        'https://music.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip' },
          body: JSON.stringify({ context: { client: { clientName: 'ANDROID_VR', clientVersion: '1.56.21', hl: 'en', gl: 'US' } } }),
        },
        900
      );
      if (resp.ok) {
        const json = (await resp.json()) as { responseContext?: { visitorData?: string } };
        const vd = String(json?.responseContext?.visitorData || '').trim();
        if (vd) {
          cachedVisitorData = vd;
          visitorDataExpiresAt = Date.now() + 10 * 60_000;
          return vd;
        }
      }
    } catch {
      // Ignore visitor id fetch failure
    }
    return '';
  };

  app.get('/api/yt-audio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const durationHintRaw = Number(req.query.duration || 0);
    const durationHint = Number.isFinite(durationHintRaw) ? durationHintRaw : 0;
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }

    const cacheKey = `${videoId}|${title.toLowerCase()}|${artist.toLowerCase()}`;
    const cached = audioResolutionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ url: cached.url, source: cached.source });
      return;
    }

    const pickAudioFromFormats = (
      formats?: Array<{ url?: string; mimeType?: string; type?: string; bitrate?: number; audioBitrate?: number }>
    ): string | null => {
      if (!Array.isArray(formats)) return null;
      const audioOnly = formats.filter((f) => {
        const mime = String(f?.mimeType || f?.type || '').toLowerCase();
        return Boolean(f?.url && isSafeExternalUrl(f.url) && (!mime || mime.includes('audio')));
      });
      audioOnly.sort((a, b) => {
        const aMime = String(a.mimeType || a.type || '').toLowerCase();
        const bMime = String(b.mimeType || b.type || '').toLowerCase();
        const aScore = (a.bitrate || a.audioBitrate || 0) + (aMime.includes('audio/mp4') ? 10000 : 0);
        const bScore = (b.bitrate || b.audioBitrate || 0) + (bMime.includes('audio/mp4') ? 10000 : 0);
        return bScore - aScore;
      });
      return audioOnly[0]?.url || null;
    };

    const tryYtMusicExtractors = async (): Promise<{ url: string; source: string } | null> => {
      const visitorData = await getYtVisitorData();

      const tryInnerTubeClient = async (client: {
        name: string;
        version: string;
        ua: string;
        clientId: string;
        androidSdk?: number;
      }): Promise<string> => {
        const clientObj: Record<string, unknown> = {
          clientName: client.name,
          clientVersion: client.version,
          hl: 'en',
          gl: 'US',
        };
        if (client.androidSdk) clientObj.androidSdkVersion = client.androidSdk;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': client.ua,
          'X-YouTube-Client-Name': client.clientId,
          'X-YouTube-Client-Version': client.version,
        };
        if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
        const resp = await fetchWithTimeout(
          'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              videoId,
              context: { client: clientObj },
              contentCheckOk: true,
              racyCheckOk: true,
            }),
          },
          2200
        );
        if (!resp.ok) throw new Error(`InnerTube HTTP ${resp.status}`);
        const data = (await resp.json()) as {
          streamingData?: {
            adaptiveFormats?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
            formats?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
          };
        };
        const picked =
          pickAudioFromFormats(data.streamingData?.adaptiveFormats) ||
          pickAudioFromFormats(data.streamingData?.formats);
        if (!picked) throw new Error('No InnerTube stream');
        return picked;
      };

      const ytClients = [
        {
          name: 'ANDROID_MUSIC',
          version: '7.27.52',
          ua: 'com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; en_US) gzip',
          clientId: '21',
          androidSdk: 34,
        },
        {
          name: 'ANDROID_VR',
          version: '1.56.21',
          ua: 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip',
          clientId: '28',
          androidSdk: 32,
        },
        {
          name: 'IOS_MUSIC',
          version: '7.27.0',
          ua: 'com.google.ios.youtubemusic/7.27.0 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)',
          clientId: '26',
        },
      ];

      try {
        const url = await Promise.any(ytClients.map(tryInnerTubeClient));
        return { url, source: 'ytmusic' };
      } catch {
        return null;
      }
    };

    let picked = await tryYtMusicExtractors();
    if (!picked && req.query.fallback !== '0' && (title || artist)) {
      const scToken = await getActiveSoundCloudToken(req);
      picked = await resolveDirectMusicStream({
        videoId,
        title,
        artist,
        durationHint,
        allowPreviewFallback: false,
        soundcloudAccessToken: scToken,
      });
    }

    if (audioResolutionCache.size >= 400) {
      const oldestKey = audioResolutionCache.keys().next().value;
      if (oldestKey !== undefined) audioResolutionCache.delete(oldestKey);
    }
    audioResolutionCache.set(cacheKey, {
      url: picked?.url || null,
      source: picked?.source,
      expiresAt: Date.now() + (picked ? 12 * 60_000 : 20_000),
    });

    res.json({ url: picked?.url || null, source: picked?.source || null });
  });

  app.get('/api/spotify-preview', (_req, res) => {
    res.status(410).json({ error: 'Spotify ha sido inhabilitado', url: null, source: null });
  });

  app.get('/api/fallback-audio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim() || undefined;
    const title = String(req.query.title || '').trim() || undefined;
    const artist = String(req.query.artist || '').trim() || undefined;
    const durationHintRaw = Number(req.query.duration || 0);
    const durationHint = Number.isFinite(durationHintRaw) ? durationHintRaw : 0;
    const allowPreviews = String(req.query.allowPreviews || '') === '1';

    if (!title && !artist && !videoId) {
      res.json({ url: null, source: null });
      return;
    }

    const scToken = await getActiveSoundCloudToken(req);
    const picked = await resolveDirectMusicStream({
      videoId,
      title,
      artist,
      durationHint,
      allowPreviewFallback: allowPreviews,
      soundcloudAccessToken: scToken,
    });
    res.json({ url: picked?.url || null, source: picked?.source || null });
  });

  app.get('/api/playlist', async (req, res) => {
    const listId = String(req.query.listId || '').trim();
    const rawUrl = String(req.query.url || '').trim();
    const seedVideoId = String(req.query.videoId || '').trim() || undefined;

    if (/open\.spotify\.com\//i.test(rawUrl)) {
      res.status(410).json({ error: 'Spotify ha sido inhabilitado. Usa YouTube Music o SoundCloud.' });
      return;
    }

    if (!listId || !/^[\w-]+$/.test(listId)) {
      res.status(400).json({ error: 'Invalid playlist ID' });
      return;
    }
    const data = await fetchYtMusicPlaylistServer(listId, {
      seedVideoId: seedVideoId && /^[\w-]{11}$/.test(seedVideoId) ? seedVideoId : undefined,
    });
    res.json(data);
  });

  app.get('/api/oembed', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }
    try {
      const data = await ytmPost('next', { videoId, isAudioOnly: true }, 5000);
      const hit = extractTracksFromYtJson(data, 'meta', 'YouTube Music', 5).find((t) => t.youtubeId === videoId);
      res.json({ title: hit?.title || `YouTube Music ${videoId}`, author_name: hit?.artist || 'YouTube Music' });
    } catch {
      res.json({ title: `YouTube Music ${videoId}`, author_name: 'YouTube Music' });
    }
  });

  app.options('/api/audio-proxy', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.status(204).end();
  });

  app.get('/api/audio-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or unsafe audio URL' });
      return;
    }

    const controller = new AbortController();
    let timedOut = false;
    const connectTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 8000);
    res.on('close', () => {
      clearTimeout(connectTimer);
      if (!res.writableEnded) controller.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': BROWSER_HEADERS['User-Agent'],
      };
      if (typeof req.headers.range === 'string') {
        forwardHeaders.Range = req.headers.range;
      }
      const upstream = await fetch(rawUrl, {
        headers: forwardHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(connectTimer);

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).end();
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      clearTimeout(connectTimer);
      if (!res.headersSent) {
        res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'Audio stream timeout' : 'Audio stream unavailable' });
      } else {
        res.end();
      }
    }
  });

  app.get('/api/audio-meta', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or unsafe audio URL' });
      return;
    }

    const probe = async (method: 'HEAD' | 'GET') => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      try {
        const resp = await fetch(rawUrl, {
          method,
          headers: { 'User-Agent': BROWSER_HEADERS['User-Agent'], 'Icy-MetaData': '1' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        const contentType = resp.headers.get('content-type') || '';
        const icyBr = resp.headers.get('icy-br') || '';
        const icySr = resp.headers.get('icy-sr') || '';
        const contentLength = resp.headers.get('content-length') || '';
        await resp.body?.cancel().catch(() => {});
        return { ok: resp.ok, status: resp.status, contentType, icyBr, icySr, contentLength };
      } catch (err) {
        clearTimeout(timer);
        throw err;
      }
    };

    try {
      let info = await probe('HEAD').catch(() => null);
      if (!info || (!info.ok && info.status !== 206) || !info.contentType) {
        info = await probe('GET').catch(() => null);
      }
      if (!info) {
        res.json({ contentType: '', bitrateKbps: 0, sampleRateHz: 0, contentLength: 0 });
        return;
      }
      const bitrateKbps = parseInt(String(info.icyBr || '').split(',')[0].trim(), 10) || 0;
      const sampleRateHz = parseInt(String(info.icySr || '').trim(), 10) || 0;
      const contentLength = parseInt(String(info.contentLength || '').trim(), 10) || 0;
      res.json({
        contentType: info.contentType.split(';')[0].trim().toLowerCase(),
        bitrateKbps,
        sampleRateHz,
        contentLength,
      });
    } catch {
      res.json({ contentType: '', bitrateKbps: 0, sampleRateHz: 0, contentLength: 0 });
    }
  });

  app.post('/api/fetch-text', async (req, res) => {
    const url = String((req.body as { url?: string })?.url || '').trim();
    if (!url || !isSafeExternalUrl(url)) {
      res.status(400).json({ error: 'Invalid or unsafe URL' });
      return;
    }
    try {
      const resp = await fetchWithTimeout(url, {}, 7000);
      if (!resp.ok) {
        res.status(resp.status).json({ error: 'Failed to fetch resource' });
        return;
      }
      const text = await resp.text();
      res.json({ text: text.slice(0, 500_000) });
    } catch {
      res.status(502).json({ error: 'Remote request failed' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Melodic server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
