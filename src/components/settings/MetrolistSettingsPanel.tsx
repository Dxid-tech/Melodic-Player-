import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cookie,
  ExternalLink,
  HelpCircle,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { MetrolistIcon } from '../MetrolistIcon';
import { isAndroidApkRuntime, openExternalUrl } from '../../lib/androidBridge';
import { YTM_GOOGLE_LOGIN_URL, YTM_WEB_URL } from '../../lib/ytmLibrary';
import {
  METROLIST_STATUS_KEY,
  connectMetrolistCookies,
  detectMetrolistCookieFormat,
  disconnectMetrolistSession,
  fetchMetrolistStatus,
  syncMetrolistLibrary,
  type MetrolistSessionStatus,
} from '../../lib/metrolistLibrary';
import type { Track } from '../../types';

interface MetrolistSettingsPanelProps {
  es: boolean;
  accentColor: string;
  onTracksSynced?: (tracks: Track[], sourceName: string) => void;
  onSessionChange?: (status: MetrolistSessionStatus) => void;
  onEnsureAddonInstalled?: (status: MetrolistSessionStatus | null) => void;
  onToast: (msg: string) => void;
}

const FORMAT_LABELS = {
  empty: { es: '', en: '' },
  cookie_header: {
    es: 'Detectado: Cabecera Cookie (SAPISID)',
    en: 'Detected: Cookie Header (SAPISID)',
  },
  netscape: {
    es: 'Detectado: Archivo Netscape cookies.txt',
    en: 'Detected: Netscape cookies.txt file',
  },
  cookie_json_array: {
    es: 'Detectado: JSON Cookie-Editor / EditThisCookie',
    en: 'Detected: Cookie-Editor / EditThisCookie JSON',
  },
  metrolist_json: {
    es: 'Detectado: JSON Metrolist / InnerTune',
    en: 'Detected: Metrolist / InnerTune JSON',
  },
  unknown: {
    es: 'Formato no reconocido (usa Cookie con SAPISID, cookies.txt o JSON)',
    en: 'Unrecognized format (use SAPISID Cookie, cookies.txt or JSON)',
  },
} as const;

const MODE_BADGE_LABELS = {
  cookie_header: { es: 'Cookie', en: 'Cookie' },
  netscape: { es: 'cookies.txt', en: 'cookies.txt' },
  cookie_json_array: { es: 'JSON Cookies', en: 'JSON Cookies' },
  metrolist_json: { es: 'JSON Metrolist', en: 'Metrolist JSON' },
} as const;

export function MetrolistSettingsPanel({
  es,
  accentColor,
  onTracksSynced,
  onSessionChange,
  onEnsureAddonInstalled,
  onToast,
}: MetrolistSettingsPanelProps) {
  const [status, setStatus] = useState<MetrolistSessionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [cookieInput, setCookieInput] = useState('');
  const [visitorData, setVisitorData] = useState('');
  const [dataSyncId, setDataSyncId] = useState('');
  const [authUser, setAuthUser] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState(() => {
    try {
      return localStorage.getItem(METROLIST_STATUS_KEY) || '';
    } catch {
      return '';
    }
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const reportStatus = useCallback((msg: string) => {
    setStatusText(msg);
    try {
      localStorage.setItem(METROLIST_STATUS_KEY, msg);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const next = await fetchMetrolistStatus();
    setStatus(next);
    setLoading(false);
    onSessionChange?.(next);
    return next;
  }, [onSessionChange]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const detectedFormat = detectMetrolistCookieFormat(cookieInput);

  const runLibrarySync = useCallback(async () => {
    setError(null);
    setSyncing(true);
    try {
      const snap = await syncMetrolistLibrary('all');
      window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
      if (snap.songs.length > 0) {
        onTracksSynced?.(snap.songs, 'Metrolist · Cookies');
      }
      const total = snap.artists.length + snap.playlists.length + snap.songs.length;
      if (total === 0) {
        const emptyMsg = es
          ? 'Sesión activa, pero no se encontraron artistas, playlists ni Me gusta en esta cuenta.'
          : 'Session active, but no artists, playlists, or liked songs were found on this account.';
        reportStatus(snap.errors.length ? `${emptyMsg} (${snap.errors[0]})` : emptyMsg);
        onToast(emptyMsg);
      } else {
        const summary = es
          ? `Metrolist: ${snap.artists.length} artistas, ${snap.playlists.length} playlists, ${snap.songs.length} me gusta`
          : `Metrolist: ${snap.artists.length} artists, ${snap.playlists.length} playlists, ${snap.songs.length} liked`;
        const finalMsg = snap.errors.length ? `${summary} · ${snap.errors[0]}` : summary;
        reportStatus(finalMsg);
        onToast(finalMsg);
      }
    } catch (err) {
      const httpStatus = (err as { status?: number })?.status;
      if (httpStatus === 401) {
        const refreshed = await refreshStatus();
        window.dispatchEvent(new CustomEvent('melodic-metrolist-status-changed', { detail: refreshed }));
      }
      const msg =
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo sincronizar la biblioteca de Metrolist.'
          : 'Could not sync Metrolist library.';
      setError(msg);
      reportStatus(msg);
      onToast(msg);
    } finally {
      setSyncing(false);
    }
  }, [es, onToast, onTracksSynced, refreshStatus, reportStatus]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 65_536) {
      setError(
        es
          ? 'El archivo es demasiado grande (máximo 64 KB).'
          : 'File is too large (64 KB max).'
      );
      return;
    }
    try {
      const text = await file.text();
      setCookieInput(text.trim());
      setError(null);
      onToast(
        es
          ? `Archivo cargado: ${file.name}`
          : `Loaded file: ${file.name}`
      );
    } catch {
      setError(es ? 'No se pudo leer el archivo seleccionado.' : 'Could not read selected file.');
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      const trimmed = (text || '').trim();
      if (!trimmed) {
        onToast(es ? 'El portapapeles está vacío.' : 'Clipboard is empty.');
        return;
      }
      setCookieInput(trimmed);
      setError(null);
      onToast(es ? 'Cookies pegadas del portapapeles' : 'Cookies pasted from clipboard');
    } catch {
      onToast(
        es
          ? 'No se pudo leer el portapapeles automáticamente; pégalas en el recuadro.'
          : 'Could not read clipboard automatically; paste directly in the box.'
      );
    }
  };

  const handleExternalWebLink = (e: React.MouseEvent<HTMLAnchorElement>, url: string, toastMsg: string) => {
    if (isAndroidApkRuntime()) {
      e.preventDefault();
      void openExternalUrl(url).catch(() => {});
    }
    onToast(toastMsg);
  };

  const handleConnect = async () => {
    const raw = cookieInput.trim();
    if (!raw) {
      setError(
        es
          ? 'Pega tus cookies de Metrolist / music.youtube.com o importa un archivo.'
          : 'Paste your Metrolist / music.youtube.com cookies or import a file.'
      );
      return;
    }
    setError(null);
    setConnecting(true);
    try {
      const res = await connectMetrolistCookies({
        cookies: raw,
        visitorData: visitorData.trim() || undefined,
        dataSyncId: dataSyncId.trim() || undefined,
        authUser: authUser.trim() || undefined,
      });
      if (!res.ok || !res.status) {
        setError(
          res.error ||
            (es
              ? 'No se pudieron verificar las cookies de Metrolist.'
              : 'Could not verify Metrolist cookies.')
        );
        return;
      }
      setCookieInput('');
      setVisitorData('');
      setDataSyncId('');
      setAuthUser('');
      setStatus(res.status);
      onSessionChange?.(res.status);
      onEnsureAddonInstalled?.(res.status);
      window.dispatchEvent(new CustomEvent('melodic-metrolist-status-changed', { detail: res.status }));
      const msg = es ? 'Cookies verificadas · sincronizando biblioteca…' : 'Cookies verified · syncing library…';
      reportStatus(msg);
      onToast(msg);
      await runLibrarySync();
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    await disconnectMetrolistSession();
    const cleared = await refreshStatus();
    reportStatus(es ? 'Sesión de Metrolist eliminada' : 'Metrolist session removed');
    window.dispatchEvent(new CustomEvent('melodic-metrolist-status-changed', { detail: cleared }));
    onToast(es ? 'Addon Metrolist desconectado' : 'Metrolist addon disconnected');
  };

  const sourceLabel = status?.sourceFormat
    ? es
      ? MODE_BADGE_LABELS[status.sourceFormat].es
      : MODE_BADGE_LABELS[status.sourceFormat].en
    : es
    ? 'Cookies'
    : 'Cookies';

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
          <MetrolistIcon className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white flex items-center gap-2">
            <span>Metrolist Addon</span>
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-mono-tabular font-semibold">
              COOKIES
            </span>
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {es
              ? 'Acceso directo por cookies de YouTube Music compatible con Metrolist (cabecera Cookie, cookies.txt Netscape o JSON).'
              : 'Direct YouTube Music cookie access compatible with Metrolist (Cookie header, Netscape cookies.txt, or JSON).'}
          </p>
        </div>
      </div>

      {/* Main Cookie Session Card */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
            <Cookie className="w-3.5 h-3.5 text-cyan-300" />
            <span>{es ? 'Acceso mediante cookies' : 'Cookie Access'}</span>
          </p>
          {status?.connected && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {sourceLabel}
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-zinc-400">
            {es ? 'Comprobando sesión de Metrolist…' : 'Checking Metrolist session…'}
          </p>
        ) : status?.connected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl bg-zinc-950/70 border border-white/5 p-3">
              {status.avatarUrl && /^https:\/\//i.test(status.avatarUrl) ? (
                <img
                  src={status.avatarUrl}
                  alt=""
                  className="w-9 h-9 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
                  <MetrolistIcon className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {status.accountName || status.accountHandle || 'Metrolist'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {status.accountEmail || sourceLabel}
                  {status.cookieCount > 0 ? ` · ${status.cookieCount} cookies` : ''}
                  {status.authUser && status.authUser !== '0' ? ` · AuthUser ${status.authUser}` : ''}
                </p>
              </div>
              <a
                href={YTM_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) =>
                  handleExternalWebLink(
                    e,
                    YTM_WEB_URL,
                    es ? 'Abriendo music.youtube.com…' : 'Opening music.youtube.com…'
                  )
                }
                className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{es ? 'Abrir web' : 'Open web'}</span>
              </a>
            </div>

            <p className="text-[11px] text-zinc-400">
              {es
                ? 'Cookies verificadas y guardadas solo en una sesión segura del servidor (nunca en localStorage).'
                : 'Cookies verified and kept strictly in a secure server session (never in localStorage).'}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={syncing}
                onClick={() => void runLibrarySync()}
                className="flex-1 h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>
                  {syncing
                    ? es
                      ? 'Sincronizando…'
                      : 'Syncing…'
                    : es
                    ? 'Sincronizar biblioteca'
                    : 'Sync library'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="h-11 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold text-white"
              >
                {es ? 'Desconectar' : 'Disconnect'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 space-y-2">
              <p className="text-xs text-zinc-300 leading-relaxed">
                {es
                  ? '1 · Abre el login de YouTube Music en tu navegador para iniciar sesión y copiar o exportar las cookies.'
                  : '1 · Open YouTube Music login in your browser to sign in and copy or export your cookies.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={YTM_GOOGLE_LOGIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) =>
                    handleExternalWebLink(
                      e,
                      YTM_GOOGLE_LOGIN_URL,
                      es ? 'Abriendo login web de YouTube Music…' : 'Opening YouTube Music web login…'
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>{es ? 'Abrir login en la web' : 'Open web login'}</span>
                </a>
                <a
                  href={YTM_WEB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) =>
                    handleExternalWebLink(
                      e,
                      YTM_WEB_URL,
                      es ? 'Abriendo music.youtube.com…' : 'Opening music.youtube.com…'
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>{es ? 'Abrir music.youtube.com' : 'Open music.youtube.com'}</span>
                </a>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              {es
                ? '2 · Pega tus cookies de music.youtube.com o importa tu archivo cookies.txt / JSON de Cookie-Editor. Solo se envían al servidor seguro para verificar tu cuenta y sincronizar tu música.'
                : '2 · Paste your music.youtube.com cookies or import a cookies.txt / Cookie-Editor JSON file. They are sent strictly to the secure server session to verify your account and sync your music.'}
            </p>

            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.json,text/plain,application/json"
                className="hidden"
                onChange={(e) => void handleImportFile(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-300" />
                <span>{es ? 'Importar cookies.txt / JSON' : 'Import cookies.txt / JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="h-10 px-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-cyan-300" />
                <span>{es ? 'Pegar del portapapeles' : 'Paste from clipboard'}</span>
              </button>
            </div>

            <textarea
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              rows={5}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                'SID=...; SAPISID=...; __Secure-3PAPISID=...\n— o —\n[{"domain": ".youtube.com", "name": "SAPISID", "value": "..."}]\n— o —\n# Netscape HTTP Cookie File'
              }
              className="w-full rounded-xl bg-zinc-950 border border-white/10 px-3 py-2.5 text-xs text-white font-mono placeholder:text-zinc-600"
            />

            {detectedFormat !== 'empty' && (
              <p
                className={`text-[11px] font-medium ${
                  detectedFormat === 'unknown' ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {es ? FORMAT_LABELS[detectedFormat].es : FORMAT_LABELS[detectedFormat].en}
              </p>
            )}

            {/* Collapsible Optional Metrolist Headers */}
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1"
            >
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {es
                  ? 'Opcionales de Metrolist (Visitor Data, DataSync ID, AuthUser)'
                  : 'Optional Metrolist fields (Visitor Data, DataSync ID, AuthUser)'}
              </span>
            </button>

            {showAdvanced && (
              <div className="space-y-2">
                <input
                  value={visitorData}
                  onChange={(e) => setVisitorData(e.target.value)}
                  placeholder="X-Goog-Visitor-Id (visitorData)"
                  autoComplete="off"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white font-mono placeholder:text-zinc-600"
                />
                <input
                  value={dataSyncId}
                  onChange={(e) => setDataSyncId(e.target.value)}
                  placeholder="X-Goog-PageId (dataSyncId)"
                  autoComplete="off"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white font-mono placeholder:text-zinc-600"
                />
                <input
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  placeholder={es ? 'X-Goog-AuthUser (0 = cuenta principal)' : 'X-Goog-AuthUser (0 = primary account)'}
                  autoComplete="off"
                  inputMode="numeric"
                  className="w-full h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white font-mono placeholder:text-zinc-600"
                />
              </div>
            )}

            {/* Collapsible How-to Guide */}
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="text-xs font-medium text-cyan-300/90 hover:text-cyan-200 inline-flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{es ? '¿Cómo obtener las cookies?' : 'How to get cookies?'}</span>
            </button>

            {showGuide && (
              <div className="rounded-xl bg-zinc-950/70 border border-white/5 p-3 text-[11px] text-zinc-400 space-y-1.5 leading-relaxed">
                <p>
                  {es ? '1. Abre ' : '1. Open '}
                  <a
                    href={YTM_WEB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) =>
                      handleExternalWebLink(
                        e,
                        YTM_WEB_URL,
                        es ? 'Abriendo music.youtube.com…' : 'Opening music.youtube.com…'
                      )
                    }
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    music.youtube.com
                  </a>
                  {es
                    ? ' en tu navegador con tu sesión iniciada.'
                    : ' in your browser while signed in.'}
                </p>
                <p>
                  {es
                    ? '2. Exporta tus cookies con Cookie-Editor (JSON / Header) o una extensión cookies.txt (Netscape), o cópialas desde la configuración de Metrolist.'
                    : '2. Export your cookies with Cookie-Editor (JSON / Header) or a cookies.txt (Netscape) extension, or copy them from Metrolist settings.'}
                </p>
                <p>
                  {es
                    ? '3. Pégalas arriba o importa el archivo. Solo se leen cookies de youtube.com y google.com con SAPISID.'
                    : '3. Paste them above or import the file. Only youtube.com / google.com cookies containing SAPISID are used.'}
                </p>
              </div>
            )}

            <button
              type="button"
              disabled={connecting || !cookieInput.trim()}
              onClick={() => void handleConnect()}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
              style={{ backgroundColor: accentColor }}
            >
              {connecting
                ? es
                  ? 'Verificando cookies…'
                  : 'Verifying cookies…'
                : es
                ? 'Conectar Metrolist y sincronizar'
                : 'Connect Metrolist & sync'}
            </button>
          </div>
        )}

        {statusText && <p className="text-xs text-zinc-300">{statusText}</p>}
        {error && (
          <p role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
