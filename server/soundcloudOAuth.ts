import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_SESSIONS = 5000;
const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

export const SOUNDCLOUD_AUTHORIZE_URL = 'https://secure.soundcloud.com/authorize';
export const SOUNDCLOUD_TOKEN_URL = 'https://secure.soundcloud.com/oauth/token';
export const SOUNDCLOUD_API_BASE = 'https://api.soundcloud.com';

export const STATE_COOKIE_NAME = 'soundcloud_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'soundcloud_oauth_session';

export interface PendingSoundCloudState {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SoundCloudSessionEntry {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  authMode: 'oauth' | 'token';
  sessionExpiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __soundcloudOAuthPendingStates?: Map<string, PendingSoundCloudState>;
  __soundcloudOAuthSessions?: Map<string, SoundCloudSessionEntry>;
  __soundcloudDefaultToken?: string | null;
};

const pendingStates = (globalStore.__soundcloudOAuthPendingStates ??= new Map());
const sessions = (globalStore.__soundcloudOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getSoundCloudCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: String(process.env['SOUNDCLOUD_CLIENT_ID'] || '').trim(),
    clientSecret: String(process.env['SOUNDCLOUD_CLIENT_SECRET'] || '').trim(),
  };
}

export function isSoundCloudOAuthConfigured(): boolean {
  const { clientId, clientSecret } = getSoundCloudCredentials();
  return Boolean(clientId && clientSecret);
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createSoundCloudOAuthState(): { state: string; nonce: string; codeChallenge: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(48));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeSoundCloudOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { codeVerifier: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return { codeVerifier: entry.codeVerifier };
}

export function saveSoundCloudSession(
  sessionId: string,
  entry: Omit<SoundCloudSessionEntry, 'sessionExpiresAt'>
): void {
  const now = Date.now();
  for (const [key, item] of sessions.entries()) {
    if (item.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    ...entry,
    sessionExpiresAt: now + SESSION_TTL_MS,
  });
}

export function getSoundCloudSession(sessionId: string | undefined): SoundCloudSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSoundCloudSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export async function refreshSoundCloudSessionIfNeeded(
  sessionId: string | undefined
): Promise<SoundCloudSessionEntry | null> {
  const session = getSoundCloudSession(sessionId);
  if (!session || !sessionId) return null;
  if (session.authMode === 'token' || session.expiresAt === 0 || session.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS) {
    return session;
  }
  if (!session.refreshToken) {
    deleteSoundCloudSession(sessionId);
    return null;
  }
  const { clientId, clientSecret } = getSoundCloudCredentials();
  if (!clientId || !clientSecret) return session;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(SOUNDCLOUD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: session.refreshToken,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      deleteSoundCloudSession(sessionId);
      return null;
    }
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) {
      deleteSoundCloudSession(sessionId);
      return null;
    }
    const updated: Omit<SoundCloudSessionEntry, 'sessionExpiresAt'> = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000,
      username: session.username,
      displayName: session.displayName,
      avatarUrl: session.avatarUrl,
      authMode: 'oauth',
    };
    saveSoundCloudSession(sessionId, updated);
    return getSoundCloudSession(sessionId);
  } catch {
    return session.expiresAt > Date.now() ? session : null;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifySoundCloudAccessToken(
  rawToken: string
): Promise<{ ok: boolean; username?: string; displayName?: string; avatarUrl?: string; error?: string }> {
  const token = String(rawToken || '').trim().replace(/^(?:OAuth|Bearer)\s+/i, '');
  if (!token || token.length < 10 || token.length > 512 || /[\r\n]/.test(token)) {
    return { ok: false, error: 'Token de acceso de SoundCloud inválido.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(`${SOUNDCLOUD_API_BASE}/me`, {
      headers: {
        Authorization: `OAuth ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        ok: false,
        error:
          resp.status === 401 || resp.status === 403
            ? 'SoundCloud rechazó el token (expirado o inválido).'
            : `Error al verificar el token con SoundCloud (HTTP ${resp.status}).`,
      };
    }
    const me = (await resp.json().catch(() => ({}))) as {
      username?: string;
      full_name?: string;
      avatar_url?: string;
    };
    return {
      ok: true,
      username: me.username || undefined,
      displayName: me.full_name || me.username || 'SoundCloud',
      avatarUrl: me.avatar_url || undefined,
    };
  } catch {
    return { ok: false, error: 'No se pudo conectar con SoundCloud para verificar el token.' };
  } finally {
    clearTimeout(timer);
  }
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'SoundCloud conectado. Esta ventana se cerrará automáticamente.'
    : 'No se pudo conectar con SoundCloud. Puedes cerrar esta ventana e intentarlo de nuevo.';

  return `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>SoundCloud OAuth</title></head>
  <body style="font-family:system-ui,sans-serif;background:#111;color:#fff;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
