import { useCallback, useEffect, useRef, useState } from 'react';
import {
  disconnectSoundCloud,
  fetchSoundCloudAuthorizeUrl,
  fetchSoundCloudStatus,
  getAllowPreviewsPref,
  isTrustedOAuthOrigin,
  saveSoundCloudAccessToken,
  setAllowPreviewsPref,
  type SoundCloudAuthStatus,
} from '../../lib/soundcloudClient';

interface SoundCloudSettingsPanelProps {
  es: boolean;
  accentColor: string;
  onStatusChange?: (status: SoundCloudAuthStatus) => void;
  onToast: (msg: string) => void;
}

export function SoundCloudSettingsPanel({
  es,
  accentColor,
  onStatusChange,
  onToast,
}: SoundCloudSettingsPanelProps) {
  const [status, setStatus] = useState<SoundCloudAuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [allowPreviews, setAllowPreviews] = useState<boolean>(() => getAllowPreviewsPref());

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const next = await fetchSoundCloudStatus();
    setStatus(next);
    setLoading(false);
    onStatusChange?.(next);
    return next;
  }, [onStatusChange]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void refreshStatus().then((st) => {
          window.dispatchEvent(new CustomEvent('melodic-soundcloud-status-changed'));
          if (st.connected) {
            onToast(
              es
                ? `SoundCloud conectado${st.username ? ` (@${st.username})` : ''}`
                : `SoundCloud connected${st.username ? ` (@${st.username})` : ''}`
            );
          }
        });
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data.error || (es ? 'Error al conectar con SoundCloud' : 'SoundCloud connection failed')));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [es, onToast, refreshStatus, stopPolling]);

  const handleConnectOAuth = async () => {
    setError(null);
    setConnecting(true);
    const { url, error: urlErr } = await fetchSoundCloudAuthorizeUrl();
    if (!url) {
      setConnecting(false);
      setError(urlErr || (es ? 'No se pudo iniciar el acceso con SoundCloud.' : 'Could not start SoundCloud sign-in.'));
      return;
    }

    const popup = window.open(url, 'soundcloud_oauth_popup', 'width=600,height=700');
    if (!popup) {
      setConnecting(false);
      setError(
        es
          ? 'Permite las ventanas emergentes para conectar tu cuenta de SoundCloud.'
          : 'Please allow popups for this site to connect your SoundCloud account.'
      );
      return;
    }

    popupRef.current = popup;
    stopPolling();
    pollRef.current = window.setInterval(() => {
      if (!popup.closed) return;
      stopPolling();
      popupRef.current = null;
      setConnecting(false);
      void refreshStatus().then((st) => {
        if (st.connected) {
          window.dispatchEvent(new CustomEvent('melodic-soundcloud-status-changed'));
        }
      });
    }, 500);
  };

  const handleSaveToken = async () => {
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setError(es ? 'Pega tu access token de SoundCloud.' : 'Paste your SoundCloud access token.');
      return;
    }
    setError(null);
    setSavingToken(true);
    try {
      const res = await saveSoundCloudAccessToken(trimmed);
      if (!res.ok) {
        setError(res.error || (es ? 'Token inválido.' : 'Invalid token.'));
        return;
      }
      setTokenInput('');
      await refreshStatus();
      window.dispatchEvent(new CustomEvent('melodic-soundcloud-status-changed'));
      onToast(
        es
          ? `SoundCloud conectado con token${res.status?.username ? ` (@${res.status.username})` : ''}`
          : `SoundCloud connected with token${res.status?.username ? ` (@${res.status.username})` : ''}`
      );
    } finally {
      setSavingToken(false);
    }
  };

  const handleDisconnect = async () => {
    const ok = await disconnectSoundCloud();
    if (ok) {
      setError(null);
      await refreshStatus();
      window.dispatchEvent(new CustomEvent('melodic-soundcloud-status-changed'));
      onToast(es ? 'SoundCloud desconectado' : 'SoundCloud disconnected');
    }
  };

  const handleTogglePreviews = () => {
    const next = !allowPreviews;
    setAllowPreviews(next);
    setAllowPreviewsPref(next);
    onToast(
      next
        ? es
          ? 'Vistas previas de 30s activadas'
          : '30s previews enabled'
        : es
        ? 'Vistas previas de 30s bloqueadas'
        : '30s previews blocked'
    );
  };

  const callbackUrl = typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
        {loading ? (
          <p className="text-xs text-zinc-400">{es ? 'Comprobando conexión…' : 'Checking connection…'}</p>
        ) : status?.connected ? (
          <>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">
                {es ? 'Conectado como' : 'Connected as'}{' '}
                <span>{status.displayName || status.username || 'SoundCloud'}</span>
              </p>
              <p className="text-xs text-zinc-400">
                {status.authMode === 'oauth'
                  ? es
                    ? 'Respaldo activo con OAuth 2.1 (token guardado y renovado de forma segura en el servidor).'
                    : 'Backup active via OAuth 2.1 (token stored and refreshed securely on the server).'
                  : es
                  ? 'Respaldo activo con Access Token verificado y guardado de forma segura en el servidor.'
                  : 'Backup active with verified Access Token stored securely on the server.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-semibold"
            >
              {es ? 'Desconectar SoundCloud' : 'Disconnect SoundCloud'}
            </button>
          </>
        ) : (
          <>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {es
                ? 'SoundCloud está configurado como respaldo principal de reproducción (Spotify fue inhabilitado). Conecta tu cuenta con OAuth o pega un Access Token de SoundCloud; se verifica y guarda únicamente en el servidor.'
                : 'SoundCloud is set as the primary playback backup (Spotify is disabled). Connect with OAuth or paste a SoundCloud Access Token — it is verified and stored strictly on the server.'}
            </p>

            {/* Direct Access Token input */}
            <div className="space-y-2 pt-1">
              <label className="block text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                {es ? 'Access Token de SoundCloud' : 'SoundCloud Access Token'}
              </label>
              <input
                type="password"
                autoComplete="off"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder={es ? 'Pega tu token OAuth de SoundCloud…' : 'Paste your SoundCloud OAuth token…'}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500"
              />
              <button
                type="button"
                onClick={handleSaveToken}
                disabled={savingToken || !tokenInput.trim()}
                className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                {savingToken
                  ? es
                    ? 'Verificando token…'
                    : 'Verifying token…'
                  : es
                  ? 'Conectar con Access Token'
                  : 'Connect with Access Token'}
              </button>
            </div>

            <div className="relative py-1">
              <div className="border-t border-white/10" />
              <span className="absolute left-1/2 -translate-x-1/2 -top-2 bg-zinc-900 px-2 text-[10px] uppercase tracking-wider text-zinc-500">
                {es ? 'o vía OAuth' : 'or via OAuth'}
              </span>
            </div>

            {status && !status.configured && (
              <div className="rounded-xl bg-zinc-950/80 border border-white/10 p-3 space-y-1.5 text-xs text-zinc-400">
                <p className="font-semibold text-amber-300">
                  {es
                    ? 'Para usar el inicio de sesión OAuth, configura Settings → Secrets'
                    : 'To use OAuth popup sign-in, configure Settings → Secrets'}
                </p>
                <p>
                  {es
                    ? 'Agrega SOUNDCLOUD_CLIENT_ID y SOUNDCLOUD_CLIENT_SECRET y registra esta Redirect URI en SoundCloud Developers:'
                    : 'Add SOUNDCLOUD_CLIENT_ID and SOUNDCLOUD_CLIENT_SECRET and register this Redirect URI in SoundCloud Developers:'}
                </p>
                <p className="font-mono text-[11px] text-zinc-200 break-all select-all">{callbackUrl}</p>
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-rose-400">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleConnectOAuth}
              disabled={connecting}
              className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {connecting
                ? es
                  ? 'Conectando…'
                  : 'Connecting…'
                : es
                ? 'Conectar con SoundCloud (OAuth)'
                : 'Connect with SoundCloud (OAuth)'}
            </button>
          </>
        )}
      </div>

      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {es ? 'Evitar vistas previas (30s)' : 'Avoid 30s previews'}
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {!allowPreviews
              ? es
                ? 'Activo: usa pistas completas de SoundCloud y no reproduce adelantos cortos de Deezer/iTunes.'
                : 'On: uses full-length SoundCloud tracks and blocks short Deezer/iTunes previews.'
              : es
              ? 'Desactivado: permite adelantos de 30s si no hay audio completo en SoundCloud/YouTube.'
              : 'Off: allows 30s previews when no full-length stream is available.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!allowPreviews}
          onClick={handleTogglePreviews}
          className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${
            !allowPreviews ? '' : 'bg-zinc-700'
          }`}
          style={!allowPreviews ? { backgroundColor: accentColor } : undefined}
        >
          <span
            className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
              !allowPreviews ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
