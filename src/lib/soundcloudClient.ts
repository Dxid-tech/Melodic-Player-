export const ALLOW_PREVIEWS_STORAGE_KEY = 'melodic_allow_previews';

export interface SoundCloudAuthStatus {
  configured: boolean;
  connected: boolean;
  authMode: 'oauth' | 'token' | null;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  expiresAt: number | null;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function getAllowPreviewsPref(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ALLOW_PREVIEWS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAllowPreviewsPref(allow: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ALLOW_PREVIEWS_STORAGE_KEY, allow ? '1' : '0');
    }
  } catch {
    // Ignore storage error
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('melodic-allow-previews-changed', { detail: allow }));
  }
}

export async function fetchSoundCloudStatus(): Promise<SoundCloudAuthStatus> {
  try {
    const res = await fetch('/api/auth/soundcloud/status', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        configured: false,
        connected: false,
        authMode: null,
        username: null,
        displayName: null,
        avatarUrl: null,
        expiresAt: null,
      };
    }
    const data = (await res.json()) as Partial<SoundCloudAuthStatus>;
    return {
      configured: Boolean(data.configured),
      connected: Boolean(data.connected),
      authMode: data.authMode === 'oauth' || data.authMode === 'token' ? data.authMode : null,
      username: data.username || null,
      displayName: data.displayName || null,
      avatarUrl: data.avatarUrl || null,
      expiresAt: data.expiresAt || null,
    };
  } catch {
    return {
      configured: false,
      connected: false,
      authMode: null,
      username: null,
      displayName: null,
      avatarUrl: null,
      expiresAt: null,
    };
  }
}

export async function fetchSoundCloudAuthorizeUrl(): Promise<{ url?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/soundcloud/url', {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      return { error: data.error || 'No se pudo obtener la URL de SoundCloud.' };
    }
    return { url: data.url };
  } catch {
    return { error: 'Error de red al conectar con SoundCloud.' };
  }
}

export async function saveSoundCloudAccessToken(
  accessToken: string
): Promise<{ ok: boolean; status?: SoundCloudAuthStatus; error?: string }> {
  const token = accessToken.trim();
  if (!token) {
    return { ok: false, error: 'Ingresa un access token de SoundCloud.' };
  }
  try {
    const res = await fetch('/api/auth/soundcloud/token', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: token }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      connected?: boolean;
      authMode?: 'token';
      username?: string | null;
      displayName?: string | null;
      avatarUrl?: string | null;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'No se pudo validar el token de SoundCloud.' };
    }
    return {
      ok: true,
      status: {
        configured: false,
        connected: true,
        authMode: 'token',
        username: data.username || null,
        displayName: data.displayName || 'SoundCloud',
        avatarUrl: data.avatarUrl || null,
        expiresAt: null,
      },
    };
  } catch {
    return { ok: false, error: 'Error de red al guardar el token de SoundCloud.' };
  }
}

export async function disconnectSoundCloud(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/soundcloud/logout', {
      method: 'POST',
      credentials: 'include',
    });
    return res.ok;
  } catch {
    return false;
  }
}
