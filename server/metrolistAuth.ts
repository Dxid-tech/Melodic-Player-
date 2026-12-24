import {
  extractSapisid,
  normalizeCookieHeader,
  type YtmCredential,
} from './ytmAuth.ts';

export const METROLIST_SESSION_COOKIE_NAME = 'melodic_metrolist_session';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_SESSIONS = 2000;

export type MetrolistCookieFormat =
  | 'cookie_header'
  | 'netscape'
  | 'cookie_json_array'
  | 'metrolist_json';

export interface MetrolistSessionEntry {
  credential: YtmCredential;
  sourceFormat: MetrolistCookieFormat;
  cookieCount: number;
  accountName?: string;
  accountEmail?: string;
  accountHandle?: string;
  avatarUrl?: string;
  updatedAt: number;
  sessionExpiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __melodicMetrolistSessions?: Map<string, MetrolistSessionEntry>;
};

const sessions = (globalStore.__melodicMetrolistSessions ??= new Map());

function sanitizeHeaderValue(val: string | undefined, maxLen = 8192): string | undefined {
  if (!val) return undefined;
  const cleaned = val.replace(/[\r\n\0]+/g, ' ').trim();
  if (!cleaned || cleaned.length > maxLen) return undefined;
  return cleaned;
}

function sanitizeAuthUser(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const cleaned = val.trim();
  return /^\d{1,2}$/.test(cleaned) ? cleaned : undefined;
}

function isAllowedCookieDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase().replace(/^\.+/, '');
  if (!d) return true;
  return (
    d === 'youtube.com' ||
    d.endsWith('.youtube.com') ||
    d === 'google.com' ||
    d.endsWith('.google.com')
  );
}

function readCaseInsensitive(obj: Record<string, unknown>, keys: string[]): string {
  const lowerEntries = Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const key of keys) {
    const found = lowerEntries.find(([lk]) => lk === key.toLowerCase());
    if (found && (typeof found[1] === 'string' || typeof found[1] === 'number')) {
      const s = String(found[1]).trim();
      if (s) return s;
    }
  }
  return '';
}

function countCookiePairs(cookieHeader: string): number {
  return cookieHeader
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.includes('=')).length;
}

function sanitizeCookieName(name: string): string {
  return name.replace(/[\r\n\0;=\s]+/g, '').trim();
}

function sanitizeCookieValue(val: string): string {
  return val.replace(/[\r\n\0;]+/g, '').trim();
}

function cookieDomainPriority(domain: string): number {
  const d = domain.trim().toLowerCase().replace(/^\.+/, '');
  if (d === 'music.youtube.com') return 3;
  if (d === 'youtube.com' || d.endsWith('.youtube.com')) return 2;
  if (d === 'google.com' || d.endsWith('.google.com')) return 1;
  return 0;
}

/**
 * Parses Netscape cookies.txt exports (used by browsers, yt-dlp, Metrolist guides).
 * Keeps only YouTube / Google domain entries and prefers music.youtube.com > youtube.com > google.com.
 */
function parseNetscapeCookies(raw: string): string | null {
  const lines = raw.split(/\r?\n/);
  const pairs = new Map<string, { value: string; prio: number }>();
  let matchedTabLine = false;

  for (const originalLine of lines) {
    let line = originalLine.trim();
    if (!line) continue;
    // Handle #HttpOnly_ prefix used by Netscape exports
    if (line.startsWith('#HttpOnly_')) {
      line = line.slice('#HttpOnly_'.length);
    } else if (line.startsWith('#')) {
      continue;
    }
    const cols = line.split('\t');
    if (cols.length < 7) continue;
    matchedTabLine = true;
    const domain = cols[0] || '';
    if (!isAllowedCookieDomain(domain)) continue;
    const prio = cookieDomainPriority(domain);
    const name = sanitizeCookieName(cols[5] || '');
    const value = sanitizeCookieValue(cols[6] || '');
    if (name && value) {
      const prev = pairs.get(name);
      if (!prev || prio >= prev.prio) {
        pairs.set(name, { value, prio });
      }
    }
  }

  if (!matchedTabLine || pairs.size === 0) return null;
  return Array.from(pairs.entries())
    .map(([k, v]) => `${k}=${v.value}`)
    .join('; ');
}

/**
 * Parses Cookie-Editor / EditThisCookie JSON arrays: [{ domain, name, value }, ...].
 * Filters strictly to YouTube / Google domains and prefers music.youtube.com > youtube.com > google.com.
 */
function parseCookieJsonArray(parsed: unknown[]): string | null {
  const pairs = new Map<string, { value: string; prio: number }>();
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const domain = typeof rec.domain === 'string' ? rec.domain : '';
    if (domain && !isAllowedCookieDomain(domain)) continue;
    const prio = domain ? cookieDomainPriority(domain) : 2;
    const name = sanitizeCookieName(typeof rec.name === 'string' ? rec.name : '');
    const value = sanitizeCookieValue(typeof rec.value === 'string' ? rec.value : '');
    if (name && value) {
      const prev = pairs.get(name);
      if (!prev || prio >= prev.prio) {
        pairs.set(name, { value, prio });
      }
    }
  }
  if (pairs.size === 0) return null;
  return Array.from(pairs.entries())
    .map(([k, v]) => `${k}=${v.value}`)
    .join('; ');
}

/**
 * Parses Metrolist cookie credentials in all common formats:
 * - Raw Cookie header ("SID=...; SAPISID=...; __Secure-3PAPISID=...")
 * - Netscape cookies.txt (tab-separated)
 * - Cookie-Editor JSON array ([{ name, value, domain }, ...])
 * - Metrolist / InnerTune JSON object ({ cookie, visitorData, dataSyncId, authUser })
 */
export function parseMetrolistCookieCredential(
  rawInput: string,
  extras?: { visitorData?: string; dataSyncId?: string; authUser?: string }
):
  | {
      ok: true;
      credential: YtmCredential;
      sourceFormat: MetrolistCookieFormat;
      cookieCount: number;
    }
  | { ok: false; error: string } {
  const raw = String(rawInput || '').trim();
  const extraVisitor = sanitizeHeaderValue(extras?.visitorData, 512);
  const extraDataSync = sanitizeHeaderValue(extras?.dataSyncId, 512);
  const extraAuthUser = sanitizeAuthUser(extras?.authUser);

  if (!raw) {
    return {
      ok: false,
      error: 'Pega tus cookies de Metrolist / music.youtube.com o importa un archivo cookies.txt / JSON.',
    };
  }
  if (raw.length > 65_536) {
    return { ok: false, error: 'El archivo o cadena de cookies es demasiado grande (máx. 64 KB).' };
  }

  // 1. Cookie-Editor JSON array
  if (raw.startsWith('[') && raw.endsWith(']')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cookie = parseCookieJsonArray(parsed);
        if (!cookie || !extractSapisid(cookie)) {
          return {
            ok: false,
            error: 'El JSON de cookies no contiene SAPISID / __Secure-3PAPISID para youtube.com.',
          };
        }
        const safeCookie = sanitizeHeaderValue(cookie, 32_768);
        if (!safeCookie) {
          return { ok: false, error: 'La cookie resultante supera el tamaño permitido.' };
        }
        return {
          ok: true,
          sourceFormat: 'cookie_json_array',
          cookieCount: countCookiePairs(safeCookie),
          credential: {
            cookie: safeCookie,
            visitorData: extraVisitor,
            dataSyncId: extraDataSync,
            authUser: extraAuthUser,
            authMode: 'cookie',
          },
        };
      }
    } catch {
      return { ok: false, error: 'El JSON de cookies no tiene un formato válido.' };
    }
  }

  // 2. Metrolist / InnerTune JSON object
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const nested =
        parsed.headers && typeof parsed.headers === 'object' && !Array.isArray(parsed.headers)
          ? (parsed.headers as Record<string, unknown>)
          : parsed;

      const rawCookieVal =
        readCaseInsensitive(nested, ['cookie', 'cookies']) ||
        readCaseInsensitive(parsed, ['cookie', 'cookies']);
      const cookie = normalizeCookieHeader(rawCookieVal);
      const visitorData = sanitizeHeaderValue(
        readCaseInsensitive(nested, ['x-goog-visitor-id', 'visitorData', 'visitor_data', 'VISITOR_DATA']) ||
          readCaseInsensitive(parsed, ['x-goog-visitor-id', 'visitorData', 'visitor_data', 'VISITOR_DATA']) ||
          extraVisitor,
        512
      );
      const dataSyncId = sanitizeHeaderValue(
        readCaseInsensitive(nested, ['x-goog-pageid', 'dataSyncId', 'data_sync_id', 'DATASYNC_ID', 'onBehalfOfUser']) ||
          readCaseInsensitive(parsed, ['x-goog-pageid', 'dataSyncId', 'data_sync_id', 'DATASYNC_ID', 'onBehalfOfUser']) ||
          extraDataSync,
        512
      );
      const authUser = sanitizeAuthUser(
        readCaseInsensitive(nested, ['x-goog-authuser', 'authUser', 'auth_user']) ||
          readCaseInsensitive(parsed, ['x-goog-authuser', 'authUser', 'auth_user']) ||
          extraAuthUser
      );

      if (!cookie || !extractSapisid(cookie)) {
        return {
          ok: false,
          error: 'El JSON de Metrolist debe incluir una propiedad "cookie" válida con SAPISID o __Secure-3PAPISID.',
        };
      }
      const safeCookie = sanitizeHeaderValue(cookie, 32_768);
      if (!safeCookie) {
        return { ok: false, error: 'La cookie del JSON supera el tamaño permitido.' };
      }
      return {
        ok: true,
        sourceFormat: 'metrolist_json',
        cookieCount: countCookiePairs(safeCookie),
        credential: {
          cookie: safeCookie,
          visitorData,
          dataSyncId,
          authUser,
          authMode: 'cookie',
        },
      };
    } catch {
      return { ok: false, error: 'El JSON de Metrolist no es válido.' };
    }
  }

  // 3. Netscape cookies.txt
  if (raw.includes('\t')) {
    const netscapeCookie = parseNetscapeCookies(raw);
    if (netscapeCookie) {
      if (!extractSapisid(netscapeCookie)) {
        return {
          ok: false,
          error: 'El archivo cookies.txt no incluye SAPISID ni __Secure-3PAPISID de youtube.com.',
        };
      }
      const safeCookie = sanitizeHeaderValue(netscapeCookie, 32_768);
      if (!safeCookie) {
        return { ok: false, error: 'Las cookies exportadas superan el tamaño permitido.' };
      }
      return {
        ok: true,
        sourceFormat: 'netscape',
        cookieCount: countCookiePairs(safeCookie),
        credential: {
          cookie: safeCookie,
          visitorData: extraVisitor,
          dataSyncId: extraDataSync,
          authUser: extraAuthUser,
          authMode: 'cookie',
        },
      };
    }
  }

  // 4. Key-value lines (e.g. copied from Metrolist settings: "Cookie: ...\nvisitorData: ...") or raw Cookie header
  let inlineCookie = '';
  let inlineVisitor = extraVisitor;
  let inlineDataSync = extraDataSync;
  let inlineAuthUser = extraAuthUser;

  if (/\n/.test(raw) && /^\s*(?:cookie|visitorData|visitor_data|dataSyncId|data_sync_id|authUser|x-goog-)/im.test(raw)) {
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$/);
      if (!m) continue;
      const key = m[1].toLowerCase().trim();
      const val = m[2].trim();
      if (key === 'cookie' || key === 'cookies') inlineCookie = val;
      else if (key === 'visitordata' || key === 'visitor_data' || key === 'x-goog-visitor-id') {
        inlineVisitor = sanitizeHeaderValue(val, 512) || inlineVisitor;
      } else if (key === 'datasyncid' || key === 'data_sync_id' || key === 'x-goog-pageid') {
        inlineDataSync = sanitizeHeaderValue(val, 512) || inlineDataSync;
      } else if (key === 'authuser' || key === 'auth_user' || key === 'x-goog-authuser') {
        inlineAuthUser = sanitizeAuthUser(val) || inlineAuthUser;
      }
    }
  }

  const normalized = normalizeCookieHeader(inlineCookie || raw);
  if (extractSapisid(normalized)) {
    const safeCookie = sanitizeHeaderValue(normalized, 32_768);
    if (!safeCookie) {
      return { ok: false, error: 'La cabecera Cookie supera el tamaño permitido.' };
    }
    return {
      ok: true,
      sourceFormat: 'cookie_header',
      cookieCount: countCookiePairs(safeCookie),
      credential: {
        cookie: safeCookie,
        visitorData: inlineVisitor,
        dataSyncId: inlineDataSync,
        authUser: inlineAuthUser,
        authMode: 'cookie',
      },
    };
  }

  return {
    ok: false,
    error:
      'Formato no reconocido. Usa cookies de music.youtube.com con SAPISID (cabecera Cookie, cookies.txt Netscape o JSON de Cookie-Editor / Metrolist).',
  };
}

export function saveMetrolistSession(
  sessionId: string,
  entry: Omit<MetrolistSessionEntry, 'sessionExpiresAt' | 'updatedAt'>
): MetrolistSessionEntry {
  const now = Date.now();
  for (const [key, item] of sessions.entries()) {
    if (item.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  const full: MetrolistSessionEntry = {
    ...entry,
    updatedAt: now,
    sessionExpiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(sessionId, full);
  return full;
}

export function getMetrolistSession(sessionId: string | undefined): MetrolistSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteMetrolistSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function getSafeMetrolistStatus(session: MetrolistSessionEntry | null) {
  if (!session) {
    return {
      connected: false,
      sourceFormat: null as MetrolistCookieFormat | null,
      cookieCount: 0,
      accountName: null as string | null,
      accountEmail: null as string | null,
      accountHandle: null as string | null,
      avatarUrl: null as string | null,
      hasVisitorData: false,
      hasDataSyncId: false,
      authUser: '0',
      updatedAt: null as number | null,
    };
  }
  return {
    connected: true,
    sourceFormat: session.sourceFormat,
    cookieCount: session.cookieCount,
    accountName: session.accountName || null,
    accountEmail: session.accountEmail || null,
    accountHandle: session.accountHandle || null,
    avatarUrl: session.avatarUrl && /^https:\/\//i.test(session.avatarUrl) ? session.avatarUrl : null,
    hasVisitorData: Boolean(session.credential.visitorData),
    hasDataSyncId: Boolean(session.credential.dataSyncId),
    authUser: session.credential.authUser || '0',
    updatedAt: session.updatedAt,
  };
}
