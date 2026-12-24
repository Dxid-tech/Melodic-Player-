import type { Track } from '../types';

const API_URL = 'https://ws.audioscrobbler.com/2.0/';
const STORAGE_KEY = 'melodic_lastfm';
const QUEUE_KEY = 'melodic_lastfm_queue';

export interface LastFmConfig {
  apiKey: string;
  secret: string;
  username: string;
  sessionKey: string;
  enabled: boolean;
}

const EMPTY: LastFmConfig = { apiKey: '', secret: '', username: '', sessionKey: '', enabled: true };

export function loadLastFmConfig(): LastFmConfig {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<LastFmConfig>) };
  } catch {
    return { ...EMPTY };
  }
}

export function saveLastFmConfig(cfg: LastFmConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function isLastFmReady(cfg = loadLastFmConfig()): boolean {
  return Boolean(cfg.enabled && cfg.apiKey && cfg.secret && cfg.sessionKey);
}

// Compact MD5 (Last.fm signatures require it; SubtleCrypto has no MD5)
function md5(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const len = bytes.length;
  const padded = new Uint8Array(((len + 8) >> 6 << 6) + 64);
  padded.set(bytes);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, (len * 8) >>> 0, true);
  dv.setUint32(padded.length - 4, Math.floor((len * 8) / 4294967296), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < padded.length; off += 64) {
    const M = new Uint32Array(16);
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      const s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true));
  return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function call(cfg: LastFmConfig, params: Record<string, string>, signed = true): Promise<any> {
  const all: Record<string, string> = { ...params, api_key: cfg.apiKey };
  if (signed) {
    const base = Object.keys(all)
      .sort()
      .map((k) => k + all[k])
      .join('');
    all.api_sig = md5(base + cfg.secret);
  }
  all.format = 'json';
  const resp = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(all).toString(),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data?.error) throw new Error(data?.message || `Last.fm ${resp.status}`);
  return data;
}

export const LASTFM_CREATE_API_URL = 'https://www.last.fm/api/account/create';
export const LASTFM_API_ACCOUNTS_URL = 'https://www.last.fm/api/accounts';
export const LASTFM_PENDING_TOKEN_KEY = 'melodic_lastfm_pending_token';

export async function lastFmLogin(apiKey: string, secret: string, username: string, password: string): Promise<LastFmConfig> {
  const current = loadLastFmConfig();
  const base: LastFmConfig = { ...current, apiKey: apiKey.trim(), secret: secret.trim(), enabled: current.enabled };
  const data = await call(base, { method: 'auth.getMobileSession', username: username.trim(), password });
  const session = data?.session;
  if (!session?.key) throw new Error('Last.fm: sesión no válida');
  const cfg = { ...base, username: String(session.name || username), sessionKey: String(session.key) };
  saveLastFmConfig(cfg);
  return cfg;
}

export async function lastFmGetToken(apiKey: string, secret: string): Promise<string> {
  const current = loadLastFmConfig();
  const base: LastFmConfig = { ...current, apiKey: apiKey.trim(), secret: secret.trim() };
  saveLastFmConfig(base);
  const data = await call(base, { method: 'auth.getToken' });
  const token = String(data?.token || '').trim();
  if (!token) throw new Error('Last.fm no devolvió un token de autorización.');
  return token;
}

export async function lastFmCompleteSession(apiKey: string, secret: string, token: string): Promise<LastFmConfig> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('Falta el token de autorización de Last.fm.');
  const current = loadLastFmConfig();
  const base: LastFmConfig = { ...current, apiKey: apiKey.trim(), secret: secret.trim(), enabled: current.enabled };
  const data = await call(base, { method: 'auth.getSession', token: cleanToken });
  const session = data?.session;
  if (!session?.key) throw new Error('Last.fm aún no ha autorizado este token.');
  const cfg = {
    ...base,
    username: String(session.name || base.username || 'Last.fm'),
    sessionKey: String(session.key),
  };
  saveLastFmConfig(cfg);
  return cfg;
}

export function buildLastFmWebAuthUrl(params: {
  apiKey: string;
  token?: string;
  callbackUrl?: string;
}): string {
  const qs = new URLSearchParams({ api_key: params.apiKey.trim() });
  if (params.callbackUrl && /^https?:\/\//i.test(params.callbackUrl)) {
    qs.set('cb', params.callbackUrl);
  } else if (params.token) {
    qs.set('token', params.token.trim());
  }
  return `https://www.last.fm/api/auth/?${qs.toString()}`;
}

export function getPendingLastFmQueueCount(): number {
  return readQueue().length;
}

export function lastFmLogout() {
  const cfg = loadLastFmConfig();
  saveLastFmConfig({ ...cfg, sessionKey: '', username: '' });
}

function trackParams(track: Track): Record<string, string> | null {
  const title = String(track.title || '').trim();
  const artist = String(track.artist || '').trim();
  if (!title || !artist || artist === 'YouTube Music') return null;
  const p: Record<string, string> = { track: title, artist };
  if (track.album && track.album !== 'YouTube Music') p.album = String(track.album);
  if (track.duration) p.duration = String(Math.round(track.duration));
  return p;
}

export async function lastFmNowPlaying(track: Track) {
  const cfg = loadLastFmConfig();
  const p = trackParams(track);
  if (!isLastFmReady(cfg) || !p) return;
  try {
    await call(cfg, { method: 'track.updateNowPlaying', sk: cfg.sessionKey, ...p });
  } catch {
    // Now playing is best-effort
  }
}

type QueuedScrobble = Record<string, string>;

function readQueue(): QueuedScrobble[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') as QueuedScrobble[];
  } catch {
    return [];
  }
}

export async function lastFmScrobble(track: Track, startedAtSec: number) {
  const cfg = loadLastFmConfig();
  const p = trackParams(track);
  if (!isLastFmReady(cfg) || !p) return;
  const queue = [...readQueue(), { ...p, timestamp: String(startedAtSec) }].slice(-200);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  await flushLastFmQueue();
}

export async function flushLastFmQueue() {
  const cfg = loadLastFmConfig();
  if (!isLastFmReady(cfg)) return;
  const queue = readQueue();
  const remaining: QueuedScrobble[] = [];
  for (const item of queue) {
    try {
      await call(cfg, { method: 'track.scrobble', sk: cfg.sessionKey, ...item });
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
}
