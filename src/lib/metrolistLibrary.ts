import type { RemoteCollection, Track } from '../types';

export type MetrolistCookieFormat =
  | 'cookie_header'
  | 'netscape'
  | 'cookie_json_array'
  | 'metrolist_json';

export interface MetrolistSessionStatus {
  connected: boolean;
  sourceFormat: MetrolistCookieFormat | null;
  cookieCount: number;
  accountName: string | null;
  accountEmail: string | null;
  accountHandle: string | null;
  avatarUrl: string | null;
  hasVisitorData: boolean;
  hasDataSyncId: boolean;
  authUser: string;
  updatedAt: number | null;
}

export interface MetrolistLibrarySnapshot {
  playlists: RemoteCollection[];
  artists: RemoteCollection[];
  songs: Track[];
  errors: string[];
}

export const METROLIST_STATUS_KEY = 'melodic_metrolist_status';

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'Melodic',
};

const EMPTY_STATUS: MetrolistSessionStatus = {
  connected: false,
  sourceFormat: null,
  cookieCount: 0,
  accountName: null,
  accountEmail: null,
  accountHandle: null,
  avatarUrl: null,
  hasVisitorData: false,
  hasDataSyncId: false,
  authUser: '0',
  updatedAt: null,
};

export function detectMetrolistCookieFormat(
  raw: string
): 'empty' | MetrolistCookieFormat | 'unknown' {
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
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') return 'metrolist_json';
    } catch {
      return 'unknown';
    }
  }
  if (
    trimmed.includes('\t') &&
    /(?:youtube\.com|google\.com)\t/i.test(trimmed)
  ) {
    return 'netscape';
  }
  const normalized = trimmed.replace(/^\s*cookie\s*:\s*/i, '').replace(/[\r\n]+/g, ' ');
  if (/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID|__Secure-1PAPISID)=/.test(normalized)) {
    return 'cookie_header';
  }
  return 'unknown';
}

export async function fetchMetrolistStatus(): Promise<MetrolistSessionStatus> {
  try {
    const res = await fetch('/api/metrolist/status', {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as MetrolistSessionStatus;
  } catch {
    return EMPTY_STATUS;
  }
}

export async function connectMetrolistCookies(params: {
  cookies: string;
  visitorData?: string;
  dataSyncId?: string;
  authUser?: string;
}): Promise<{ ok: boolean; status?: MetrolistSessionStatus; error?: string }> {
  try {
    const res = await fetch('/api/metrolist/connect', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as MetrolistSessionStatus & {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !data.connected) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, status: data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Connection failed' };
  }
}

export async function disconnectMetrolistSession(): Promise<boolean> {
  try {
    const res = await fetch('/api/metrolist/disconnect', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncMetrolistLibrary(
  type: 'all' | 'playlists' | 'artists' | 'songs' = 'all'
): Promise<MetrolistLibrarySnapshot> {
  const timeoutMs = type === 'songs' || type === 'all' ? 240_000 : 45_000;
  const res = await Promise.race([
    fetch('/api/metrolist/sync', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({ type }),
    }),
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), timeoutMs)),
  ]);
  const data = (await res.json().catch(() => ({}))) as Partial<MetrolistLibrarySnapshot> & {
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
    errors: Array.isArray(data.errors) ? data.errors : [],
  };
}
