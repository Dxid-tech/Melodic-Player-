import type { RemoteCollection, Track, YouTubeChannelSummary } from '../types';
import { getGoogleYouTubeToken } from './googleAuth';

const COOKIE_KEY = 'melodic_ytm_cookie';
export const YTM_STATUS_KEY = 'melodic_ytm_status';
export const YTM_WEB_URL = 'https://music.youtube.com/';
export const YTM_GOOGLE_LOGIN_URL =
  'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F';

export type YtmAuthMode = 'innertune' | 'cookie' | 'oauth';

export interface YtmSessionStatus {
  connected: boolean;
  authMode: YtmAuthMode | null;
  accountName: string | null;
  accountEmail: string | null;
  accountHandle: string | null;
  channelId: string | null;
  avatarUrl: string | null;
  myChannel?: YouTubeChannelSummary | null;
  hasVisitorData: boolean;
  hasDataSyncId: boolean;
  updatedAt: number | null;
}

export const EMPTY_YTM_STATUS: YtmSessionStatus = {
  connected: false,
  authMode: null,
  accountName: null,
  accountEmail: null,
  accountHandle: null,
  channelId: null,
  avatarUrl: null,
  myChannel: null,
  hasVisitorData: false,
  hasDataSyncId: false,
  updatedAt: null,
};

export interface YtmLibrarySnapshot {
  playlists: RemoteCollection[];
  artists: RemoteCollection[];
  songs: Track[];
  myChannel?: YouTubeChannelSummary | null;
  errors: string[];
}

export const loadYtmCookie = (): string => {
  try {
    return localStorage.getItem(COOKIE_KEY) || '';
  } catch {
    return '';
  }
};

export const saveYtmCookie = (cookie: string) => {
  try {
    if (cookie) localStorage.setItem(COOKIE_KEY, cookie);
    else localStorage.removeItem(COOKIE_KEY);
  } catch {
    // Ignore storage errors
  }
};

export const normalizeCookie = (raw: string): string =>
  raw
    .replace(/^\s*cookie\s*:\s*/i, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();

export type InnerTuneFormat =
  | 'empty'
  | 'innertune_json'
  | 'innertune_export'
  | 'cookie_json_array'
  | 'netscape'
  | 'oauth_bearer'
  | 'cookie'
  | 'unknown';

export function detectInnerTuneFormat(raw: string): InnerTuneFormat {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return 'cookie_json_array';
    } catch {
      return 'unknown';
    }
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (obj && typeof obj === 'object') return 'innertune_json';
    } catch {
      return 'unknown';
    }
  }
  if (/\*{2,}\s*(?:[A-Z0-9 _-]*COOKIE|VISITOR[\s_]*DATA|DATASYNC[\s_]*ID)\s*\*{2,}\s*[:=]/i.test(trimmed)) {
    return 'innertune_export';
  }
  if (trimmed.includes('\t') && /(?:youtube\.com|google\.com)\t/i.test(trimmed)) {
    return 'netscape';
  }
  if (/^(?:Bearer|OAuth)\s+/i.test(trimmed) || (/^ya29\.[A-Za-z0-9._-]+$/.test(trimmed) && !trimmed.includes(';'))) {
    return 'oauth_bearer';
  }
  if (/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID|__Secure-1PAPISID)=/.test(normalizeCookie(trimmed))) {
    return 'cookie';
  }
  return 'unknown';
}

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'Melodic',
};

export async function fetchYtmSessionStatus(): Promise<YtmSessionStatus> {
  try {
    const res = await fetch('/api/ytm/status', {
      method: 'GET',
      credentials: 'include',
      headers: { 'X-Requested-With': 'Melodic' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Partial<YtmSessionStatus>;
    return {
      ...EMPTY_YTM_STATUS,
      ...data,
    };
  } catch {
    return { ...EMPTY_YTM_STATUS };
  }
}

export async function connectYtmInnerTune(params: {
  credential: string;
  visitorData?: string;
  dataSyncId?: string;
  authUser?: string;
  gmailEmail?: string;
}): Promise<{ ok: boolean; status?: YtmSessionStatus; error?: string }> {
  try {
    const res = await fetch('/api/ytm/connect', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as YtmSessionStatus & { ok?: boolean; error?: string };
    if (!res.ok || !data.connected) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    // Clear any legacy localStorage cookie once stored safely in the HttpOnly server session
    saveYtmCookie('');
    return { ok: true, status: { ...EMPTY_YTM_STATUS, ...data } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Connection failed' };
  }
}

export async function connectYtmGoogleSession(params: {
  accessToken: string;
  accountName?: string;
  accountEmail?: string;
  avatarUrl?: string;
}): Promise<{ ok: boolean; status?: YtmSessionStatus; error?: string }> {
  try {
    const res = await fetch('/api/ytm/google-connect', {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        accountName: params.accountName,
        accountEmail: params.accountEmail,
        avatarUrl: params.avatarUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as YtmSessionStatus & { ok?: boolean; error?: string };
    if (!res.ok || !data.connected) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, status: { ...EMPTY_YTM_STATUS, ...data } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Connection failed' };
  }
}

export async function disconnectYtmSession(): Promise<boolean> {
  saveYtmCookie('');
  try {
    const res = await fetch('/api/ytm/disconnect', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncYtmLibraryFromSession(
  type: 'all' | 'playlists' | 'artists' | 'songs' = 'all'
): Promise<YtmLibrarySnapshot> {
  const ytToken = getGoogleYouTubeToken();
  const headers: Record<string, string> = { ...DEFAULT_HEADERS };
  if (ytToken) {
    headers.Authorization = `Bearer ${ytToken}`;
  }
  const timeoutMs = type === 'songs' || type === 'all' ? 240_000 : 45_000;
  const res = await Promise.race([
    fetch('/api/ytm/sync', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ type }),
    }),
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), timeoutMs)),
  ]);
  if (res.status === 401 && ytToken && type === 'all') {
    return syncYtmWithGoogleToken(ytToken);
  }
  const data = (await res.json().catch(() => ({}))) as Partial<YtmLibrarySnapshot> & {
    items?: RemoteCollection[];
    tracks?: Track[];
    error?: string;
  };
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return {
    playlists: Array.isArray(data.playlists) ? data.playlists : type === 'playlists' ? data.items || [] : [],
    artists: Array.isArray(data.artists) ? data.artists : type === 'artists' ? data.items || [] : [],
    songs: Array.isArray(data.songs) ? data.songs : type === 'songs' ? data.tracks || [] : [],
    myChannel: data.myChannel || null,
    errors: Array.isArray(data.errors) ? data.errors : [],
  };
}

export async function syncYtmWithGoogleToken(accessToken: string): Promise<YtmLibrarySnapshot> {
  const res = await fetch('/api/ytm/google-sync', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...DEFAULT_HEADERS,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<YtmLibrarySnapshot> & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return {
    playlists: Array.isArray(data.playlists) ? data.playlists : [],
    artists: Array.isArray(data.artists) ? data.artists : [],
    songs: Array.isArray(data.songs) ? data.songs : [],
    myChannel: data.myChannel || null,
    errors: Array.isArray(data.errors) ? data.errors : [],
  };
}

async function call<T>(cookie: string, type: 'playlists' | 'artists' | 'songs'): Promise<T> {
  const res = await Promise.race([
    fetch('/api/ytm-library', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({ cookie, type }),
    }),
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('timeout')), type === 'songs' ? 240000 : 45000)
    ),
  ]);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function fetchYtmLibrary(rawCookie?: string): Promise<YtmLibrarySnapshot> {
  const cookie = rawCookie ? normalizeCookie(rawCookie) : '';
  if (!cookie) {
    return syncYtmLibraryFromSession('all');
  }
  const errors: string[] = [];
  const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : 'error'}`);
      return fallback;
    }
  };
  const [playlists, artists, songs] = await Promise.all([
    safe('playlists', async () => (await call<{ items: RemoteCollection[] }>(cookie, 'playlists')).items || [], []),
    safe('artists', async () => (await call<{ items: RemoteCollection[] }>(cookie, 'artists')).items || [], []),
    safe('songs', async () => (await call<{ tracks: Track[] }>(cookie, 'songs')).tracks || [], []),
  ]);
  return { playlists, artists, songs, errors };
}
