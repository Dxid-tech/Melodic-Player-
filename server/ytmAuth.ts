import crypto from 'node:crypto';
import type { Request } from 'express';

export const YTM_ORIGIN = 'https://music.youtube.com';
export const YTM_SESSION_COOKIE_NAME = 'melodic_ytm_session';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_SESSIONS = 2000;

export const YTM_BASE_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
  'Accept-Language': 'es-ES,es;q=0.9,en-US;q=0.8,en;q=0.7',
  'Content-Type': 'application/json',
  Origin: YTM_ORIGIN,
  Referer: `${YTM_ORIGIN}/`,
  'X-Goog-Api-Format-Version': '1',
};

export type YtmAuthMode = 'innertune' | 'cookie' | 'oauth';

export interface YtmCredential {
  cookie?: string;
  bearerToken?: string;
  visitorData?: string;
  dataSyncId?: string;
  authUser?: string;
  authMode: YtmAuthMode;
  accountName?: string;
  accountEmail?: string;
  accountHandle?: string;
  channelId?: string;
}

export interface YtmSessionEntry {
  credential: YtmCredential;
  accountName?: string;
  accountEmail?: string;
  accountHandle?: string;
  channelId?: string;
  avatarUrl?: string;
  gmailEmail?: string;
  updatedAt: number;
  sessionExpiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __melodicYtmSessions?: Map<string, YtmSessionEntry>;
};

const sessions = (globalStore.__melodicYtmSessions ??= new Map());

export function normalizeCookieHeader(raw: string): string {
  return raw
    .replace(/^\s*cookie\s*:\s*/i, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();
}

export function extractCookieValue(cookie: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|;\\s*)${escaped}=([^;\\s]+)`).exec(cookie);
  const raw = match?.[1] || null;
  return raw ? raw.replace(/^["']|["']$/g, '') : null;
}

export function extractSapisid(cookie: string): string | null {
  return (
    extractCookieValue(cookie, 'SAPISID') ||
    extractCookieValue(cookie, '__Secure-3PAPISID') ||
    extractCookieValue(cookie, '__Secure-1PAPISID')
  );
}

/**
 * Checks whether the cookie string likely contains at least one HttpOnly session cookie
 * (document.cookie in DevTools omits SID/HSID/SSID/__Secure-3PSID/__Secure-1PSID/LOGIN_INFO).
 */
export function hasYtmSessionAuthCookie(cookie: string): boolean {
  return Boolean(
    extractCookieValue(cookie, 'SID') ||
      extractCookieValue(cookie, 'HSID') ||
      extractCookieValue(cookie, 'SSID') ||
      extractCookieValue(cookie, '__Secure-1PSID') ||
      extractCookieValue(cookie, '__Secure-3PSID') ||
      extractCookieValue(cookie, 'LOGIN_INFO')
  );
}

/**
 * Detects whether an Innertube HTTP 200 JSON payload represents a signed-out response
 * (YouTube Music returns HTTP 200 with signInEndpoint when cookies are expired or incomplete).
 */
export function isYtmResponseSignedOut(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  let foundSignIn = false;
  let foundAccountHeader = false;
  let foundLibraryItem = false;

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.activeAccountHeaderRenderer) foundAccountHeader = true;
    if (obj.signInEndpoint) foundSignIn = true;
    if (obj.musicResponsiveListItemRenderer || obj.musicTwoRowItemRenderer) {
      foundLibraryItem = true;
    }
    for (const k of Object.keys(obj)) {
      walk(obj[k]);
    }
  };

  walk(data);
  if (foundAccountHeader || foundLibraryItem) return false;
  return foundSignIn;
}

function readCaseInsensitive(obj: Record<string, unknown>, keys: string[]): string {
  const lowerEntries = Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const key of keys) {
    const found = lowerEntries.find(([lk]) => lk === key.toLowerCase());
    if (found && typeof found[1] === 'string' && found[1].trim()) {
      return found[1].trim();
    }
  }
  return '';
}

function sanitizeHeaderValue(val: string | undefined, maxLen = 8192): string | undefined {
  if (!val) return undefined;
  // HTTP headers must be valid ByteStrings (ASCII 0x20-0x7E) without CR/LF/NUL or Unicode surrogates
  const cleaned = val
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/[^\x20-\x7E]+/g, '')
    .trim();
  if (!cleaned || cleaned.length > maxLen) return undefined;
  return cleaned;
}

function sanitizeAuthUser(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const cleaned = val.trim();
  return /^\d{1,2}$/.test(cleaned) ? cleaned : undefined;
}

export function normalizeDataSyncId(val: string | undefined): string | undefined {
  const cleaned = sanitizeHeaderValue(val, 512);
  if (!cleaned) return undefined;
  if (cleaned.includes('||')) {
    const [first, second] = cleaned.split('||');
    if (!second || !second.trim()) return undefined;
    return first.trim() || undefined;
  }
  return cleaned;
}

function isAllowedYtmCookieDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase().replace(/^\.+/, '');
  if (!d) return true;
  return (
    d === 'youtube.com' ||
    d.endsWith('.youtube.com') ||
    d === 'google.com' ||
    d.endsWith('.google.com')
  );
}

function ytmCookieDomainPriority(domain: string): number {
  const d = domain.trim().toLowerCase().replace(/^\.+/, '');
  if (d === 'music.youtube.com') return 3;
  if (d === 'youtube.com' || d.endsWith('.youtube.com')) return 2;
  if (d === 'google.com' || d.endsWith('.google.com')) return 1;
  return 0;
}

function parseNetscapeYtmCookies(raw: string): string | null {
  const lines = raw.split(/\r?\n/);
  const pairs = new Map<string, { value: string; prio: number }>();
  let matchedTabLine = false;
  for (const originalLine of lines) {
    let line = originalLine.trim();
    if (!line) continue;
    if (line.startsWith('#HttpOnly_')) line = line.slice('#HttpOnly_'.length);
    else if (line.startsWith('#')) continue;
    const cols = line.split('\t');
    if (cols.length < 7) continue;
    matchedTabLine = true;
    const domain = cols[0] || '';
    if (!isAllowedYtmCookieDomain(domain)) continue;
    const prio = ytmCookieDomainPriority(domain);
    const name = (cols[5] || '').replace(/[\r\n\0;=\s]+/g, '').trim();
    const value = (cols[6] || '').replace(/[\r\n\0;]+/g, '').trim();
    if (name && value) {
      const prev = pairs.get(name);
      if (!prev || prio >= prev.prio) pairs.set(name, { value, prio });
    }
  }
  if (!matchedTabLine || pairs.size === 0) return null;
  return Array.from(pairs.entries())
    .map(([k, v]) => `${k}=${v.value}`)
    .join('; ');
}

function parseYtmCookieJsonArray(parsed: unknown[]): string | null {
  const pairs = new Map<string, { value: string; prio: number }>();
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const domain = typeof rec.domain === 'string' ? rec.domain : '';
    if (domain && !isAllowedYtmCookieDomain(domain)) continue;
    const prio = domain ? ytmCookieDomainPriority(domain) : 2;
    const name = (typeof rec.name === 'string' ? rec.name : '').replace(/[\r\n\0;=\s]+/g, '').trim();
    const value = (typeof rec.value === 'string' ? rec.value : '').replace(/[\r\n\0;]+/g, '').trim();
    if (name && value) {
      const prev = pairs.get(name);
      if (!prev || prio >= prev.prio) pairs.set(name, { value, prio });
    }
  }
  if (pairs.size === 0) return null;
  return Array.from(pairs.entries())
    .map(([k, v]) => `${k}=${v.value}`)
    .join('; ');
}

/**
 * Parses YouTube Music / InnerTune credentials from any common format:
 * - Raw cookie header ("SAPISID=...; __Secure-3PAPISID=...")
 * - Netscape cookies.txt (tab-separated)
 * - Cookie-Editor JSON array ([{ domain, name, value }, ...])
 * - InnerTune / OuterTune / Metrolist / ytmusicapi JSON export
 * - Key-value lines ("Cookie: ...\nvisitorData: ...")
 * - Direct OAuth Bearer token ("ya29...." or "Bearer ...")
 */
export function parseInnerTuneCredential(
  rawInput: string,
  extras?: { visitorData?: string; dataSyncId?: string; authUser?: string }
): { ok: true; credential: YtmCredential } | { ok: false; error: string } {
  const raw = String(rawInput || '').trim();
  const extraVisitor = sanitizeHeaderValue(extras?.visitorData, 512);
  const extraDataSync = normalizeDataSyncId(extras?.dataSyncId);
  const extraAuthUser = sanitizeAuthUser(extras?.authUser);

  if (!raw) {
    return { ok: false, error: 'Pega un token InnerTune, JSON de sesión, cookies.txt o cookie con SAPISID.' };
  }
  if (raw.length > 131_072) {
    return { ok: false, error: 'La credencial es demasiado larga.' };
  }

  // 0. Cookie-Editor JSON array
  if (raw.startsWith('[') && raw.endsWith(']')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cookie = parseYtmCookieJsonArray(parsed);
        if (!cookie || !extractSapisid(cookie)) {
          return {
            ok: false,
            error: 'El JSON de cookies no contiene SAPISID / __Secure-3PAPISID para youtube.com.',
          };
        }
        return {
          ok: true,
          credential: {
            cookie: sanitizeHeaderValue(cookie, 32_768),
            visitorData: extraVisitor,
            dataSyncId: extraDataSync,
            authUser: extraAuthUser,
            authMode: 'innertune',
          },
        };
      }
    } catch {
      return { ok: false, error: 'El formato JSON de cookies no es válido.' };
    }
  }

  // 1. JSON format (InnerTune / OuterTune / Metrolist / ytmusicapi headers.json / oauth.json)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const nested =
        parsed.headers && typeof parsed.headers === 'object' && !Array.isArray(parsed.headers)
          ? (parsed.headers as Record<string, unknown>)
          : parsed;

      const jsonCookie = normalizeCookieHeader(
        readCaseInsensitive(nested, ['cookie', 'cookies']) ||
          readCaseInsensitive(parsed, ['cookie', 'cookies'])
      );
      const rawAuth =
        readCaseInsensitive(nested, ['authorization', 'access_token', 'token', 'bearer']) ||
        readCaseInsensitive(parsed, ['authorization', 'access_token', 'token', 'bearer']);
      const visitorData = sanitizeHeaderValue(
        readCaseInsensitive(nested, ['x-goog-visitor-id', 'visitorData', 'visitor_data', 'VISITOR_DATA']) ||
          readCaseInsensitive(parsed, ['x-goog-visitor-id', 'visitorData', 'visitor_data', 'VISITOR_DATA']) ||
          extraVisitor,
        512
      );
      const dataSyncId = normalizeDataSyncId(
        readCaseInsensitive(nested, ['x-goog-pageid', 'dataSyncId', 'data_sync_id', 'DATASYNC_ID', 'onBehalfOfUser']) ||
          readCaseInsensitive(parsed, ['x-goog-pageid', 'dataSyncId', 'data_sync_id', 'DATASYNC_ID', 'onBehalfOfUser']) ||
          extraDataSync
      );
      const authUser = sanitizeAuthUser(
        readCaseInsensitive(nested, ['x-goog-authuser', 'authUser', 'auth_user']) ||
          readCaseInsensitive(parsed, ['x-goog-authuser', 'authUser', 'auth_user']) ||
          extraAuthUser
      );

      if (jsonCookie && extractSapisid(jsonCookie)) {
        return {
          ok: true,
          credential: {
            cookie: sanitizeHeaderValue(jsonCookie, 32_768),
            visitorData,
            dataSyncId,
            authUser,
            authMode: 'innertune',
          },
        };
      }

      if (rawAuth) {
        const cleanedToken = rawAuth.replace(/^(?:Bearer|OAuth)\s+/i, '').trim();
        if (cleanedToken && !/^SAPISIDHASH/i.test(cleanedToken) && cleanedToken.length >= 20) {
          return {
            ok: true,
            credential: {
              bearerToken: sanitizeHeaderValue(cleanedToken, 4096),
              visitorData,
              dataSyncId,
              authUser,
              authMode: 'innertune',
            },
          };
        }
      }

      return {
        ok: false,
        error: 'El JSON no contiene una cookie válida con SAPISID ni un access_token OAuth.',
      };
    } catch {
      return { ok: false, error: 'El formato JSON del token InnerTune no es válido.' };
    }
  }

  // 2. Netscape cookies.txt
  if (raw.includes('\t')) {
    const netscapeCookie = parseNetscapeYtmCookies(raw);
    if (netscapeCookie) {
      if (!extractSapisid(netscapeCookie)) {
        return {
          ok: false,
          error: 'El archivo cookies.txt no incluye SAPISID ni __Secure-3PAPISID de youtube.com.',
        };
      }
      return {
        ok: true,
        credential: {
          cookie: sanitizeHeaderValue(netscapeCookie, 32_768),
          visitorData: extraVisitor,
          dataSyncId: extraDataSync,
          authUser: extraAuthUser,
          authMode: 'innertune',
        },
      };
    }
  }

  // 3. Direct OAuth Bearer token (e.g. ya29.... or "Bearer ...")
  if (/^(?:Bearer|OAuth)\s+/i.test(raw) || (/^ya29\.[A-Za-z0-9._-]+$/.test(raw) && !raw.includes(';'))) {
    const cleanedToken = raw.replace(/^(?:Bearer|OAuth)\s+/i, '').trim();
    if (cleanedToken.length < 20 || /[\r\n\s]/.test(cleanedToken)) {
      return { ok: false, error: 'El token Bearer OAuth no es válido.' };
    }
    return {
      ok: true,
      credential: {
        bearerToken: sanitizeHeaderValue(cleanedToken, 4096),
        visitorData: extraVisitor,
        dataSyncId: extraDataSync,
        authUser: extraAuthUser,
        authMode: 'oauth',
      },
    };
  }

  // 4. InnerTune / OuterTune ***KEY***=VALUE export, key-value lines, or raw cookie string
  let inlineCookie = '';
  let inlineVisitor = extraVisitor;
  let inlineDataSync = extraDataSync;
  let inlineAuthUser = extraAuthUser;
  let inlineAccountName: string | undefined;
  let inlineAccountEmail: string | undefined;
  let inlineAccountHandle: string | undefined;

  const normalizeExportKey = (k: string) =>
    k
      .replace(/^\*+|\*+$/g, '')
      .replace(/[\s_-]+/g, '')
      .toLowerCase()
      .trim();

  const applyExportField = (rawKey: string, rawVal: string) => {
    const key = normalizeExportKey(rawKey);
    const val = rawVal.trim();
    if (!val) return;
    if (key === 'cookie' || key === 'cookies' || key.endsWith('cookie')) {
      inlineCookie = val;
    } else if (key === 'visitordata' || key === 'xgoogvisitorid') {
      inlineVisitor = sanitizeHeaderValue(val, 512) || inlineVisitor;
    } else if (key === 'datasyncid' || key === 'xgoogpageid' || key === 'onbehalfofuser') {
      inlineDataSync = normalizeDataSyncId(val) || inlineDataSync;
    } else if (key === 'authuser' || key === 'xgoogauthuser') {
      inlineAuthUser = sanitizeAuthUser(val) || inlineAuthUser;
    } else if (key === 'accountname') {
      inlineAccountName = val;
    } else if (key === 'accountemail') {
      inlineAccountEmail = val;
    } else if (key === 'accountchannelhandle' || key === 'accounthandle' || key === 'channelhandle') {
      inlineAccountHandle = val;
    }
  };

  const starMarkerRegex = /\*{2,}\s*([A-Za-z0-9 _-]+?)\s*\*{2,}\s*[:=]\s*/g;
  const starMatches = Array.from(raw.matchAll(starMarkerRegex));
  if (starMatches.length > 0) {
    for (let i = 0; i < starMatches.length; i++) {
      const m = starMatches[i];
      const key = m[1] || '';
      const valStart = (m.index ?? 0) + m[0].length;
      const valEnd = i + 1 < starMatches.length ? (starMatches[i + 1].index ?? raw.length) : raw.length;
      applyExportField(key, raw.slice(valStart, valEnd));
    }
  } else if (
    /\n/.test(raw) &&
    /^\s*(?:\*{2,})?\s*(?:[a-z0-9 _-]*cookie|visitor[\s_]*data|data[\s_]*sync[\s_]*id|auth[\s_]*user|account[\s_]*(?:name|email|channel[\s_]*handle)|x-goog-)/im.test(
      raw
    )
  ) {
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([^:=]+?)\s*[:=]\s*(.*)\s*$/);
      if (!m) continue;
      applyExportField(m[1], m[2]);
    }
  }

  const candidateCookieSource = starMatches.length > 0 ? inlineCookie : inlineCookie || raw;
  const cookie = sanitizeHeaderValue(normalizeCookieHeader(candidateCookieSource), 32_768) || '';
  if (cookie && extractSapisid(cookie)) {
    return {
      ok: true,
      credential: {
        cookie,
        visitorData: inlineVisitor,
        dataSyncId: inlineDataSync,
        authUser: inlineAuthUser,
        authMode: inlineVisitor || inlineDataSync || starMatches.length > 0 ? 'innertune' : 'cookie',
        accountName: inlineAccountName,
        accountEmail: inlineAccountEmail,
        accountHandle: inlineAccountHandle,
      },
    };
  }

  // 5. Reject unknown tokens clearly
  return {
    ok: false,
    error:
      'Credencial no reconocida. Usa una cookie de YouTube Music con SAPISID, cookies.txt Netscape, JSON de InnerTune/Cookie-Editor o un token OAuth Bearer (ya29...).',
  };
}

function makeSapisidHash(scheme: string, ts: number, sid: string): string {
  const hash = crypto.createHash('sha1').update(`${ts} ${sid} ${YTM_ORIGIN}`).digest('hex');
  return `${scheme} ${ts}_${hash}`;
}

export function buildYtmAuthHeaders(cred: YtmCredential): Record<string, string> | null {
  const headers: Record<string, string> = {
    ...YTM_BASE_HEADERS,
    'X-Goog-AuthUser': cred.authUser && /^\d{1,2}$/.test(cred.authUser) ? cred.authUser : '0',
    'X-Origin': YTM_ORIGIN,
  };

  if (cred.visitorData) {
    headers['X-Goog-Visitor-Id'] = cred.visitorData;
  }
  if (cred.dataSyncId) {
    headers['X-Goog-PageId'] = cred.dataSyncId;
  }

  if (cred.cookie) {
    const sapisid = extractCookieValue(cred.cookie, 'SAPISID');
    const p1 = extractCookieValue(cred.cookie, '__Secure-1PAPISID');
    const p3 = extractCookieValue(cred.cookie, '__Secure-3PAPISID');
    const primary = sapisid || p3 || p1;
    if (!primary) return null;
    const ts = Math.floor(Date.now() / 1000);
    const authParts = [makeSapisidHash('SAPISIDHASH', ts, primary)];
    if (p1) authParts.push(makeSapisidHash('SAPISID1PHASH', ts, p1));
    if (p3) authParts.push(makeSapisidHash('SAPISID3PHASH', ts, p3));
    headers.Cookie = cred.cookie;
    headers.Authorization = authParts.join(' ');
    return headers;
  }

  if (cred.bearerToken) {
    headers.Authorization = `Bearer ${cred.bearerToken}`;
    return headers;
  }

  return null;
}

export function extractYtmAccountInfo(data: unknown): {
  accountName?: string;
  accountEmail?: string;
  accountHandle?: string;
  channelId?: string;
  avatarUrl?: string;
} {
  let accountName: string | undefined;
  let accountEmail: string | undefined;
  let accountHandle: string | undefined;
  let channelId: string | undefined;
  let avatarUrl: string | undefined;

  const readText = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const obj = node as { simpleText?: string; runs?: Array<{ text?: string }> };
    if (typeof obj.simpleText === 'string') return obj.simpleText.trim();
    if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('').trim();
    return '';
  };

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const be = obj.browseEndpoint as { browseId?: string } | undefined;
    if (!channelId && be?.browseId && /^UC[A-Za-z0-9_-]{18,32}$/.test(be.browseId)) {
      channelId = be.browseId;
    }
    const hdr = obj.activeAccountHeaderRenderer as Record<string, unknown> | undefined;
    if (hdr) {
      accountName = accountName || readText(hdr.accountName) || undefined;
      accountEmail = accountEmail || readText(hdr.email) || undefined;
      accountHandle = accountHandle || readText(hdr.channelHandle) || undefined;
      const thumbs = (hdr.accountPhoto as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
      if (!avatarUrl && Array.isArray(thumbs) && thumbs.length) {
        const last = thumbs[thumbs.length - 1]?.url;
        if (last && /^https:\/\//i.test(last)) avatarUrl = last;
      }
    }
    for (const k of Object.keys(obj)) {
      walk(obj[k]);
    }
  };

  walk(data);
  return { accountName, accountEmail, accountHandle, channelId, avatarUrl };
}

export function saveYtmSession(
  sessionId: string,
  entry: Omit<YtmSessionEntry, 'sessionExpiresAt' | 'updatedAt'>
): YtmSessionEntry {
  const now = Date.now();
  for (const [key, item] of sessions.entries()) {
    if (item.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  const full: YtmSessionEntry = {
    ...entry,
    updatedAt: now,
    sessionExpiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(sessionId, full);
  return full;
}

export function getYtmSession(sessionId: string | undefined): YtmSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteYtmSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function getSafeYtmStatus(session: YtmSessionEntry | null) {
  if (!session) {
    return {
      connected: false,
      authMode: null as YtmAuthMode | null,
      accountName: null as string | null,
      accountEmail: null as string | null,
      accountHandle: null as string | null,
      channelId: null as string | null,
      avatarUrl: null as string | null,
      hasVisitorData: false,
      hasDataSyncId: false,
      updatedAt: null as number | null,
    };
  }
  return {
    connected: true,
    authMode: session.credential.authMode,
    accountName: session.accountName || null,
    accountEmail: session.accountEmail || session.gmailEmail || null,
    accountHandle: session.accountHandle || null,
    channelId: session.channelId || session.credential.channelId || null,
    avatarUrl: session.avatarUrl || null,
    hasVisitorData: Boolean(session.credential.visitorData),
    hasDataSyncId: Boolean(session.credential.dataSyncId),
    updatedAt: session.updatedAt,
  };
}

/**
 * Verifies same-origin or Capacitor APK origin for cookie/token-authenticated mutating routes.
 */
export function isAllowedYtmRequestOrigin(req: Request): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) {
    return req.headers['x-requested-with'] === 'Melodic';
  }
  try {
    const parsedOrigin = new URL(origin);
    if (
      parsedOrigin.origin === 'https://localhost' ||
      parsedOrigin.origin === 'http://localhost' ||
      parsedOrigin.origin === 'capacitor://localhost' ||
      parsedOrigin.origin === 'http://127.0.0.1' ||
      parsedOrigin.origin === 'https://127.0.0.1'
    ) {
      return true;
    }
    const originHost = parsedOrigin.host.toLowerCase();
    const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    const host = String(req.headers.host || '').trim().toLowerCase();
    if (fwdHost && originHost === fwdHost) return true;
    if (host && originHost === host) return true;
    const appUrl = process.env['APP_URL'];
    if (appUrl) {
      const expected = new URL(appUrl).origin;
      if (parsedOrigin.origin === expected) return true;
    }
    return false;
  } catch {
    return false;
  }
}
