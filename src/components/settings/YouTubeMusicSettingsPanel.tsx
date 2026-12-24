import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { YouTubeMusicIcon } from '../YouTubeMusicIcon';
import { SavedGoogleAccountsList } from '../SavedGoogleAccountsList';
import { isAndroidApkRuntime, openExternalUrl, readAndroidClipboardText } from '../../lib/androidBridge';
import { fetchGmailSyncSummary, type GmailSyncSummary } from '../../lib/gmailSync';
import {
  getGoogleGmailToken,
  getGoogleYouTubeToken,
  signInWithGoogleYouTube,
  signOutGoogle,
} from '../../lib/googleAuth';
import {
  YTM_GOOGLE_LOGIN_URL,
  YTM_STATUS_KEY,
  YTM_WEB_URL,
  connectYtmGoogleSession,
  connectYtmInnerTune,
  detectInnerTuneFormat,
  disconnectYtmSession,
  fetchYtmSessionStatus,
  loadYtmCookie,
  syncYtmLibraryFromSession,
  syncYtmWithGoogleToken,
  type YtmLibrarySnapshot,
  type YtmSessionStatus,
} from '../../lib/ytmLibrary';
import type { GoogleAccount, Track, YouTubeChannelSummary } from '../../types';

interface YouTubeMusicSettingsPanelProps {
  es: boolean;
  accentColor: string;
  googleAccount?: GoogleAccount | null;
  googleSignedIn?: boolean;
  onGoogleSignedIn?: (account: GoogleAccount) => void;
  onGoogleSignOut?: () => void | Promise<void>;
  onGoogleTracksSynced?: (tracks: Track[], sourceName: string) => void;
  onSessionChange?: (status: YtmSessionStatus) => void;
  onEnsureAddonInstalled?: (status: YtmSessionStatus | null, gmailEmail?: string) => void;
  onToast: (msg: string) => void;
}

const FORMAT_LABELS = {
  empty: { es: '', en: '' },
  innertune_json: { es: 'Detectado: JSON InnerTune / ytmusicapi', en: 'Detected: InnerTune / ytmusicapi JSON' },
  innertune_export: { es: 'Detectado: Token InnerTune / OuterTune', en: 'Detected: InnerTune / OuterTune token' },
  cookie_json_array: { es: 'Detectado: JSON Cookie-Editor / EditThisCookie', en: 'Detected: Cookie-Editor JSON' },
  netscape: { es: 'Detectado: Archivo Netscape cookies.txt', en: 'Detected: Netscape cookies.txt file' },
  oauth_bearer: { es: 'Detectado: Token OAuth Bearer', en: 'Detected: OAuth Bearer token' },
  cookie: { es: 'Detectado: Cookie YouTube Music (SAPISID)', en: 'Detected: YouTube Music Cookie (SAPISID)' },
  unknown: {
    es: 'Formato no reconocido (usa JSON InnerTune/Cookie-Editor, cookies.txt, Cookie con SAPISID o token ya29...)',
    en: 'Unrecognized format (use InnerTune/Cookie-Editor JSON, cookies.txt, SAPISID Cookie, or ya29... token)',
  },
} as const;

export function YouTubeMusicSettingsPanel({
  es,
  accentColor,
  googleAccount,
  googleSignedIn = false,
  onGoogleSignedIn,
  onGoogleSignOut,
  onGoogleTracksSynced,
  onSessionChange,
  onEnsureAddonInstalled,
  onToast,
}: YouTubeMusicSettingsPanelProps) {
  const [status, setStatus] = useState<YtmSessionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [tokenInput, setTokenInput] = useState('');
  const [visitorData, setVisitorData] = useState('');
  const [dataSyncId, setDataSyncId] = useState('');
  const [authUser, setAuthUser] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [gmailSyncBusy, setGmailSyncBusy] = useState(false);
  const [gmailSummary, setGmailSummary] = useState<GmailSyncSummary | null>(null);
  const [ytSyncSummary, setYtSyncSummary] = useState<{
    playlists: number;
    artists: number;
    songs: number;
  } | null>(null);
  const [myChannel, setMyChannel] = useState<YouTubeChannelSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState(() => {
    try {
      return localStorage.getItem(YTM_STATUS_KEY) || '';
    } catch {
      return '';
    }
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const reportStatus = useCallback((msg: string) => {
    setStatusText(msg);
    try {
      localStorage.setItem(YTM_STATUS_KEY, msg);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const next = await fetchYtmSessionStatus();
    setStatus(next);
    if (next.myChannel) setMyChannel(next.myChannel);
    setLoading(false);
    onSessionChange?.(next);
    return next;
  }, [onSessionChange]);

  useEffect(() => {
    void refreshStatus();
    const onStatus = (e: Event) => {
      const msg = String((e as CustomEvent<string>).detail || '');
      setStatusText(msg);
      setSyncing(false);
    };
    const onLibraryData = (e: Event) => {
      const snap = (e as CustomEvent<YtmLibrarySnapshot>).detail;
      if (snap?.myChannel) {
        setMyChannel(snap.myChannel);
      }
      if (snap) {
        setYtSyncSummary({
          playlists: snap.playlists.length,
          artists: snap.artists.length,
          songs: snap.songs.length,
        });
      }
    };
    window.addEventListener('melodic-ytm-status', onStatus);
    window.addEventListener('melodic-ytm-library-data', onLibraryData);
    return () => {
      window.removeEventListener('melodic-ytm-status', onStatus);
      window.removeEventListener('melodic-ytm-library-data', onLibraryData);
    };
  }, [refreshStatus]);

  const detectedFormat = detectInnerTuneFormat(tokenInput);
  const hasLegacyCookie = Boolean(loadYtmCookie());
  const hasLiveYtToken = Boolean(getGoogleYouTubeToken());
  const hasLiveGmailToken = Boolean(getGoogleGmailToken());

  const handleGmailSignIn = async (loginHint?: string) => {
    setError(null);
    setGmailSummary(null);
    setYtSyncSummary(null);
    setGmailBusy(true);
    try {
      const res = await signInWithGoogleYouTube(loginHint ? { loginHint } : undefined);
      if (!res) return; // Redirect initiated
      const acc: GoogleAccount = {
        email: res.user.email || undefined,
        name: res.user.displayName || undefined,
        photoUrl: res.user.photoURL || undefined,
        provider: 'google',
        connectedAt: Date.now(),
      };
      onGoogleSignedIn?.(acc);

      // Establish server-side YouTube Music OAuth session so YTM status stays connected
      let activeSession = status;
      const sessionRes = await connectYtmGoogleSession({
        accessToken: res.accessToken,
        accountName: acc.name,
        accountEmail: acc.email,
        avatarUrl: acc.photoUrl,
      });
      if (sessionRes.ok && sessionRes.status) {
        activeSession = sessionRes.status;
        setStatus(sessionRes.status);
        if (sessionRes.status.myChannel) setMyChannel(sessionRes.status.myChannel);
        onSessionChange?.(sessionRes.status);
        window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: sessionRes.status }));
      }

      onEnsureAddonInstalled?.(activeSession, acc.email);

      const [ytRes, gmailRes] = await Promise.allSettled([
        syncYtmWithGoogleToken(res.accessToken),
        fetchGmailSyncSummary(res.accessToken),
      ]);

      const parts: string[] = [];
      if (ytRes.status === 'fulfilled') {
        const snap = ytRes.value;
        setYtSyncSummary({
          playlists: snap.playlists.length,
          artists: snap.artists.length,
          songs: snap.songs.length,
        });
        window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
        if (snap.songs.length > 0) {
          onGoogleTracksSynced?.(snap.songs, 'YouTube Music');
        }
        parts.push(
          es
            ? `${snap.playlists.length} playlists, ${snap.artists.length} artistas, ${snap.songs.length} me gusta`
            : `${snap.playlists.length} playlists, ${snap.artists.length} artists, ${snap.songs.length} liked`
        );
      }
      if (gmailRes.status === 'fulfilled') {
        setGmailSummary(gmailRes.value);
      }

      const detailText = parts.length ? ` · ${parts.join(' · ')}` : '';
      const successMsg = res.hasYouTubeScope
        ? es
          ? `YouTube Music conectado (${acc.email || acc.name || 'OK'})${detailText}`
          : `YouTube Music connected (${acc.email || acc.name || 'OK'})${detailText}`
        : es
        ? `Google conectado (${acc.email || acc.name || 'OK'})${detailText}`
        : `Google connected (${acc.email || acc.name || 'OK'})${detailText}`;
      reportStatus(successMsg);
      onToast(successMsg);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setError(
          es
            ? `Este dominio (${window.location.hostname}) no está autorizado en Firebase Auth. Usa la sección 2 (Cookies / Token InnerTune) o autoriza el dominio.`
            : `Domain (${window.location.hostname}) is not authorized in Firebase Auth. Use Section 2 (InnerTune / Cookies) or authorize this domain.`
        );
      } else if (code === 'auth/popup-blocked') {
        setError(
          es
            ? 'Permite las ventanas emergentes para iniciar sesión en YouTube Music.'
            : 'Please allow popups to sign in to YouTube Music.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User canceled silently
      } else {
        setError(
          err instanceof Error
            ? err.message
            : es
            ? 'No se pudo iniciar sesión en YouTube Music.'
            : 'Could not sign in to YouTube Music.'
        );
      }
    } finally {
      setGmailBusy(false);
    }
  };

  const handleSyncWithGmail = async () => {
    let token = getGoogleYouTubeToken();
    setError(null);
    setGmailSyncBusy(true);
    try {
      let currentAccount = googleAccount;
      if (!token) {
        const res = await signInWithGoogleYouTube();
        if (!res) return;
        token = res.accessToken;
        currentAccount = {
          email: res.user.email || undefined,
          name: res.user.displayName || undefined,
          photoUrl: res.user.photoURL || undefined,
          provider: 'google',
          connectedAt: Date.now(),
        };
        onGoogleSignedIn?.(currentAccount);
      }

      let activeSession = status;
      const sessionRes = await connectYtmGoogleSession({
        accessToken: token,
        accountName: currentAccount?.name,
        accountEmail: currentAccount?.email,
        avatarUrl: currentAccount?.photoUrl,
      });
      if (sessionRes.ok && sessionRes.status) {
        activeSession = sessionRes.status;
        setStatus(sessionRes.status);
        onSessionChange?.(sessionRes.status);
        window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: sessionRes.status }));
      }

      const [ytRes, gmailRes] = await Promise.allSettled([
        syncYtmWithGoogleToken(token),
        fetchGmailSyncSummary(token),
      ]);

      const parts: string[] = [];
      if (ytRes.status === 'fulfilled') {
        const snap = ytRes.value;
        setYtSyncSummary({
          playlists: snap.playlists.length,
          artists: snap.artists.length,
          songs: snap.songs.length,
        });
        window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
        if (snap.songs.length > 0) {
          onGoogleTracksSynced?.(snap.songs, 'YouTube Music');
        }
        parts.push(
          es
            ? `YouTube Music: ${snap.playlists.length} playlists, ${snap.artists.length} artistas, ${snap.songs.length} me gusta`
            : `YouTube Music: ${snap.playlists.length} playlists, ${snap.artists.length} artists, ${snap.songs.length} liked`
        );
      }

      if (gmailRes.status === 'fulfilled') {
        setGmailSummary(gmailRes.value);
        parts.push(
          es
            ? `Gmail: ${gmailRes.value.messagesTotal.toLocaleString()} mensajes`
            : `Gmail: ${gmailRes.value.messagesTotal.toLocaleString()} messages`
        );
      }

      if (gmailRes.status === 'rejected' && ytRes.status === 'rejected') {
        const firstErr = ytRes.reason instanceof Error ? ytRes.reason : gmailRes.reason;
        throw firstErr instanceof Error ? firstErr : new Error('YouTube Music sync failed');
      }

      const msg = parts.join(' · ');
      reportStatus(msg);
      onToast(msg);
      onEnsureAddonInstalled?.(activeSession, currentAccount?.email);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo sincronizar YouTube Music.'
          : 'Could not sync YouTube Music.';
      setError(msg);
    } finally {
      setGmailSyncBusy(false);
    }
  };

  const runInnerTuneSync = useCallback(async () => {
    setError(null);
    setSyncing(true);
    try {
      const snap = await syncYtmLibraryFromSession('all');
      window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
      if (snap.songs.length > 0) {
        onGoogleTracksSynced?.(snap.songs, 'YouTube Music · InnerTune');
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
          ? `InnerTune: ${snap.artists.length} artistas, ${snap.playlists.length} playlists, ${snap.songs.length} me gusta`
          : `InnerTune: ${snap.artists.length} artists, ${snap.playlists.length} playlists, ${snap.songs.length} liked`;
        const finalMsg = snap.errors.length ? `${summary} · ${snap.errors[0]}` : summary;
        reportStatus(finalMsg);
        onToast(finalMsg);
      }
    } catch (err) {
      const httpStatus = (err as { status?: number })?.status;
      if (httpStatus === 401) {
        const refreshed = await refreshStatus();
        window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: refreshed }));
      }
      const msg =
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo sincronizar YouTube Music / InnerTune.'
          : 'Could not sync YouTube Music / InnerTune.';
      setError(msg);
      reportStatus(msg);
      onToast(msg);
    } finally {
      setSyncing(false);
    }
  }, [es, onGoogleTracksSynced, onToast, refreshStatus, reportStatus]);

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
      setTokenInput(text.trim());
      setError(null);
      onToast(es ? `Archivo cargado: ${file.name}` : `Loaded file: ${file.name}`);
    } catch {
      setError(es ? 'No se pudo leer el archivo seleccionado.' : 'Could not read selected file.');
    }
  };

  const handlePasteFromClipboard = async () => {
    let text = '';
    try {
      text = (await navigator.clipboard?.readText()) || '';
    } catch {
      text = '';
    }
    if (!text.trim() && isAndroidApkRuntime()) {
      text = await readAndroidClipboardText();
    }
    const trimmed = text.trim();
    if (!trimmed) {
      onToast(
        es
          ? 'No se pudo leer el portapapeles automáticamente o está vacío; pégalo en el recuadro.'
          : 'Clipboard is empty or blocked; paste directly in the box.'
      );
      return;
    }
    setTokenInput(trimmed);
    setError(null);
    onToast(es ? 'Credencial pegada del portapapeles' : 'Pasted from clipboard');
  };

  const handleExternalWebLink = (e: React.MouseEvent<HTMLAnchorElement>, url: string, toastMsg: string) => {
    if (isAndroidApkRuntime()) {
      e.preventDefault();
      void openExternalUrl(url).catch(() => {});
    }
    onToast(toastMsg);
  };

  const handleConnectInnerTune = async () => {
    const raw = tokenInput.trim();
    if (!raw) {
      setError(
        es
          ? 'Pega tu token InnerTune (JSON), cookies.txt, Cookie con SAPISID o Bearer OAuth.'
          : 'Paste your InnerTune token (JSON), cookies.txt, SAPISID Cookie, or OAuth Bearer.'
      );
      return;
    }
    setError(null);
    setConnecting(true);
    try {
      const res = await connectYtmInnerTune({
        credential: raw,
        visitorData: visitorData.trim() || undefined,
        dataSyncId: dataSyncId.trim() || undefined,
        authUser: authUser.trim() || undefined,
        gmailEmail: googleAccount?.email,
      });
      if (!res.ok || !res.status) {
        setError(res.error || (es ? 'No se pudo verificar el token InnerTune.' : 'Could not verify InnerTune token.'));
        return;
      }
      setTokenInput('');
      setVisitorData('');
      setDataSyncId('');
      setAuthUser('');
      setStatus(res.status);
      onSessionChange?.(res.status);
      onEnsureAddonInstalled?.(res.status, googleAccount?.email);
      window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: res.status }));
      const syncMsg = es ? 'Token verificado · sincronizando biblioteca…' : 'Token verified · syncing library…';
      reportStatus(syncMsg);
      onToast(syncMsg);
      await runInnerTuneSync();
    } finally {
      setConnecting(false);
    }
  };

  const handleMigrateLegacyCookie = async () => {
    const legacy = loadYtmCookie();
    if (!legacy) return;
    setError(null);
    setConnecting(true);
    try {
      const res = await connectYtmInnerTune({
        credential: legacy,
        gmailEmail: googleAccount?.email,
      });
      if (!res.ok || !res.status) {
        setError(res.error || (es ? 'La cookie anterior caducó.' : 'Previous cookie expired.'));
        return;
      }
      setStatus(res.status);
      onSessionChange?.(res.status);
      onEnsureAddonInstalled?.(res.status, googleAccount?.email);
      window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: res.status }));
      onToast(
        es
          ? 'Sesión migrada al servidor seguro'
          : 'Session migrated to secure server storage'
      );
      await runInnerTuneSync();
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    await disconnectYtmSession();
    const cleared = await refreshStatus();
    reportStatus(es ? 'Sesión de InnerTune eliminada' : 'InnerTune session removed');
    window.dispatchEvent(new CustomEvent('melodic-ytm-status-changed', { detail: cleared }));
    onToast(es ? 'YouTube Music / InnerTune desconectado' : 'YouTube Music / InnerTune disconnected');
  };

  const handleSyncNow = () => {
    if (status?.connected) {
      void runInnerTuneSync();
      return;
    }
    setError(null);
    setSyncing(true);
    reportStatus(es ? 'Sincronizando YouTube Music…' : 'Syncing YouTube Music…');
    window.dispatchEvent(new CustomEvent('melodic-ytm-sync-request'));
  };

  const modeLabel =
    status?.authMode === 'innertune'
      ? es
        ? 'Token InnerTune'
        : 'InnerTune Token'
      : status?.authMode === 'oauth'
      ? 'OAuth Bearer'
      : es
      ? 'Cookie SAPISID'
      : 'SAPISID Cookie';

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-[#FF0033]/15 border border-[#FF0033]/30 flex items-center justify-center shrink-0">
          <YouTubeMusicIcon className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white flex items-center gap-2">
            <span>YouTube Music</span>
            <span className="px-1.5 py-0.5 rounded bg-[#FF0033]/20 text-[#ff4d6d] text-[10px] font-mono-tabular font-semibold">
              INNERTUNE · OAUTH
            </span>
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {es
              ? 'Inicia sesión con tu cuenta de Google / YouTube Music o conecta tu sesión InnerTune para importar playlists, artistas y Me gusta.'
              : 'Sign in with your Google / YouTube Music account or connect an InnerTune session to sync playlists, artists, and liked songs.'}
          </p>
        </div>
      </div>

      {/* 1. Google / YouTube Music Sign-In */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {es ? '1 · Iniciar sesión con Google / YouTube' : '1 · Google / YouTube Sign-In'}
          </p>
          {googleAccount?.email && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {es ? 'Conectado' : 'Connected'}
            </span>
          )}
        </div>

        {googleAccount?.email ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 rounded-xl bg-zinc-950/70 border border-white/5 p-3">
              {googleAccount.photoUrl ? (
                <img
                  src={googleAccount.photoUrl}
                  alt=""
                  className="w-9 h-9 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {(googleAccount.name || googleAccount.email)[0]?.toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {googleAccount.name || 'Google Account'}
                </p>
                <p className="text-xs text-zinc-400 truncate">{googleAccount.email}</p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={gmailSyncBusy}
                onClick={() => void handleSyncWithGmail()}
                className="flex-1 h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gmailSyncBusy ? 'animate-spin' : ''}`} />
                <span>
                  {hasLiveYtToken || hasLiveGmailToken
                    ? es
                      ? 'Sincronizar YouTube Music'
                      : 'Sync YouTube Music'
                    : es
                    ? 'Autorizar y sincronizar YouTube'
                    : 'Authorize & sync YouTube'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGmailSummary(null);
                  setYtSyncSummary(null);
                  if (onGoogleSignOut) {
                    void onGoogleSignOut();
                  } else {
                    void signOutGoogle();
                  }
                }}
                className="h-10 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
                title={es ? 'Cerrar sesión de Google' : 'Sign out Google'}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
            {ytSyncSummary && (
              <div className="rounded-xl bg-zinc-950/70 border border-emerald-500/20 px-3 py-2 flex items-center justify-between text-xs text-emerald-300">
                <span>YouTube Music</span>
                <span className="font-mono-tabular">
                  {es
                    ? `${ytSyncSummary.playlists} playlists · ${ytSyncSummary.artists} canales · ${ytSyncSummary.songs} me gusta`
                    : `${ytSyncSummary.playlists} playlists · ${ytSyncSummary.artists} channels · ${ytSyncSummary.songs} liked`}
                </span>
              </div>
            )}
            {(myChannel || status?.channelId) && (() => {
              const ch: YouTubeChannelSummary = myChannel || {
                id: status!.channelId!,
                title: status?.accountName || googleAccount?.name || 'Mi canal de YouTube Music',
                handle: status?.accountHandle || undefined,
                subtitle: status?.accountHandle || 'Mi canal de YouTube Music',
                cover: status?.avatarUrl || googleAccount?.photoUrl || '',
              };
              return (
                <div className="rounded-xl bg-zinc-950/70 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {ch.cover ? (
                      <img src={ch.cover} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#FF0033]/20 text-[#ff4d6d] flex items-center justify-center shrink-0">
                        <YouTubeMusicIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{ch.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{ch.subtitle}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('melodic-open-yt-channel', { detail: ch }))}
                    className="h-8 px-3 rounded-lg bg-white text-black text-xs font-semibold shrink-0 hover:bg-zinc-200 transition-colors"
                  >
                    {es ? 'Abrir mi canal' : 'Open channel'}
                  </button>
                </div>
              );
            })()}
            {gmailSummary && (
              <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{gmailSummary.emailAddress || googleAccount.email}</span>
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono-tabular">
                    {gmailSummary.messagesTotal.toLocaleString()} {es ? 'mensajes' : 'messages'}
                  </span>
                </div>
                {gmailSummary.messages.length > 0 ? (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {gmailSummary.messages.slice(0, 4).map((m) => (
                      <div key={m.id} className="rounded-lg bg-white/[0.03] px-2.5 py-2 border border-white/5">
                        <p className="text-xs font-medium text-white truncate">{m.subject}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{m.from || m.snippet}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-400">
                    {es
                      ? 'Cuenta de Gmail sincronizada sin mensajes recientes relacionados con música.'
                      : 'Gmail account synced with no recent music-related messages.'}
                  </p>
                )}
              </div>
            )}
            {!googleSignedIn && !status?.connected && (
              <p className="text-[11px] text-amber-300/90">
                {es
                  ? 'Pulsa "Autorizar y sincronizar YouTube" para renovar la sesión de lectura.'
                  : 'Tap "Authorize & sync YouTube" to refresh your read session.'}
              </p>
            )}
            <SavedGoogleAccountsList
              es={es}
              activeEmail={googleAccount?.email}
              busy={gmailBusy || gmailSyncBusy}
              accentColor={accentColor}
              onSelectAccount={(email) => void handleGmailSignIn(email)}
              onAddAccount={() => void handleGmailSignIn()}
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-zinc-400 leading-relaxed">
              {es
                ? 'Inicia sesión con tu cuenta de Google / Gmail para conectar YouTube Music e importar tus playlists, suscripciones y Me gusta.'
                : 'Sign in with your Google / Gmail account to connect YouTube Music and import your playlists, subscriptions, and liked songs.'}
            </p>
            <button
              type="button"
              disabled={gmailBusy}
              onClick={() => void handleGmailSignIn()}
              className="w-full h-11 px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-2.5 shadow transition-transform active:scale-[0.99] disabled:opacity-60"
            >
              <svg viewBox="0 0 48 48" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>
                {gmailBusy
                  ? es
                    ? 'Conectando YouTube Music…'
                    : 'Signing in…'
                  : es
                  ? 'Iniciar sesión con Google / YouTube'
                  : 'Sign in with Google / YouTube'}
              </span>
            </button>
            <SavedGoogleAccountsList
              es={es}
              activeEmail={null}
              busy={gmailBusy || gmailSyncBusy}
              accentColor={accentColor}
              showAddWhenEmpty={false}
              onSelectAccount={(email) => void handleGmailSignIn(email)}
              onAddAccount={() => void handleGmailSignIn()}
            />
          </div>
        )}
      </div>

      {/* 2. InnerTune / InnerTube Token */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#ff4d6d]" />
            <span>{es ? '2 · Sesión directa (InnerTune / Cookies)' : '2 · Direct Session (InnerTune / Cookies)'}</span>
          </p>
          {status?.connected && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {modeLabel}
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-zinc-400">
            {es ? 'Comprobando sesión de InnerTune…' : 'Checking InnerTune session…'}
          </p>
        ) : status?.connected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl bg-zinc-950/70 border border-white/5 p-3">
              {status.avatarUrl ? (
                <img
                  src={status.avatarUrl}
                  alt=""
                  className="w-9 h-9 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[#FF0033]/20 text-[#ff4d6d] flex items-center justify-center shrink-0">
                  <YouTubeMusicIcon className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {status.accountName || status.accountHandle || 'YouTube Music'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {status.accountEmail || modeLabel}
                  {status.hasVisitorData ? ' · Visitor ID' : ''}
                  {status.hasDataSyncId ? ' · DataSync ID' : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(myChannel || status.channelId) && (
                  <button
                    type="button"
                    onClick={() => {
                      const ch: YouTubeChannelSummary = myChannel || {
                        id: status.channelId!,
                        title: status.accountName || status.accountHandle || 'YouTube Music',
                        handle: status.accountHandle || undefined,
                        subtitle: status.accountHandle || 'YouTube Music',
                        cover: status.avatarUrl || '',
                      };
                      window.dispatchEvent(new CustomEvent('melodic-open-yt-channel', { detail: ch }));
                    }}
                    className="h-9 px-3 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <span>{es ? 'Mi canal' : 'Channel'}</span>
                  </button>
                )}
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
            </div>

            <p className="text-[11px] text-zinc-400">
              {es
                ? 'Credencial verificada y protegida en sesión segura del servidor (no se guarda en localStorage).'
                : 'Credential verified and kept in a secure server session (never saved in localStorage).'}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
                className="flex-1 min-w-0 h-11 px-3 rounded-xl font-semibold text-xs sm:text-sm text-zinc-950 inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
                <span className="truncate">{syncing ? (es ? 'Sincronizando…' : 'Syncing…') : es ? 'Sincronizar biblioteca' : 'Sync library'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="shrink-0 h-11 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs sm:text-sm font-semibold text-white whitespace-nowrap"
              >
                {es ? 'Desconectar' : 'Disconnect'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {hasLegacyCookie && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3 space-y-2">
                <p className="text-xs text-amber-200">
                  {es
                    ? 'Hay una cookie anterior guardada en este navegador. Puedes migrarla a una sesión segura del servidor.'
                    : 'A legacy browser cookie was detected. You can migrate it to a secure server session.'}
                </p>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => void handleMigrateLegacyCookie()}
                  className="h-9 px-3 rounded-lg bg-amber-400 text-zinc-950 text-xs font-semibold disabled:opacity-50"
                >
                  {es ? 'Migrar sesión ahora' : 'Migrate session now'}
                </button>
              </div>
            )}

            <div className="rounded-xl bg-zinc-950/70 border border-white/10 p-3 space-y-2">
              <p className="text-xs text-zinc-300 leading-relaxed">
                {es
                  ? 'Abre el login oficial de YouTube Music en tu navegador para iniciar sesión y exportar tu token/cookies (JSON o cookies.txt).'
                  : 'Open the official YouTube Music login in your browser to sign in and export your token/cookies (JSON or cookies.txt).'}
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
                  <ExternalLink className="w-3.5 h-3.5 text-[#ff4d6d] shrink-0" />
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
                ? 'Pega tu JSON de InnerTune / ytmusicapi / Cookie-Editor, importa un archivo cookies.txt, o pega la cabecera Cookie (con SAPISID) / token OAuth (ya29...).'
                : 'Paste your InnerTune / ytmusicapi / Cookie-Editor JSON, import a cookies.txt file, or paste a Cookie header (with SAPISID) / OAuth token (ya29...).'}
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
                <Upload className="w-3.5 h-3.5 text-[#ff4d6d]" />
                <span>{es ? 'Importar cookies.txt / JSON' : 'Import cookies.txt / JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="h-10 px-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#ff4d6d]" />
                <span>{es ? 'Pegar del portapapeles' : 'Paste from clipboard'}</span>
              </button>
            </div>

            <textarea
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              rows={4}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                '{"cookie": "SID=...; SAPISID=...", "visitorData": "...", "dataSyncId": "..."}\n— o —\n[{"domain": ".youtube.com", "name": "SAPISID", "value": "..."}]\n— o —\nSID=...; SAPISID=...; __Secure-3PAPISID=...\n— o —\nya29.a0...'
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

            {/* Collapsible InnerTune Advanced Headers */}
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1"
            >
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {es
                  ? 'Opcionales de InnerTune (Visitor Data, DataSync ID, AuthUser)'
                  : 'Optional InnerTune fields (Visitor Data, DataSync ID, AuthUser)'}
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

            <button
              type="button"
              disabled={connecting || !tokenInput.trim()}
              onClick={() => void handleConnectInnerTune()}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
              style={{ backgroundColor: accentColor }}
            >
              {connecting
                ? es
                  ? 'Verificando token…'
                  : 'Verifying token…'
                : es
                ? 'Conectar token InnerTune y sincronizar'
                : 'Connect InnerTune token & sync'}
            </button>
          </div>
        )}

        {(() => {
          const displayMsg = error || statusText;
          if (!displayMsg) return null;
          const isApiDisabled = /youtube data api v3.*(disabled|not been used)/i.test(displayMsg);
          const urlMatch = displayMsg.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s]+/);
          if (isApiDisabled && urlMatch) {
            return (
              <div
                role="alert"
                className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-3 space-y-2 text-xs text-rose-200"
              >
                <p className="leading-relaxed">
                  {es
                    ? 'YouTube Data API v3 está desactivada en tu proyecto de Google Cloud. Actívala con el botón de abajo, espera 1 minuto y vuelve a pulsar Sincronizar.'
                    : 'YouTube Data API v3 is disabled in your Google Cloud project. Enable it below, wait 1 minute, and tap Sync again.'}
                </p>
                <a
                  href={urlMatch[0]}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-[11px] font-semibold text-rose-100"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>{es ? 'Activar YouTube Data API v3' : 'Enable YouTube Data API v3'}</span>
                </a>
              </div>
            );
          }
          return (
            <p
              role={error ? 'alert' : undefined}
              className={`text-xs break-words [overflow-wrap:anywhere] ${
                error ? 'text-rose-400' : 'text-zinc-300'
              }`}
            >
              {displayMsg}
            </p>
          );
        })()}
      </div>
    </div>
  );
}
