import React, { useState } from 'react';
import {
  Cast,
  ChevronRight,
  Cloud,
  CloudOff,
  Disc3,
  FolderSync,
  Globe,
  ListMusic,
  MoreVertical,
  Plug,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { resolveLanguage, translate } from '../i18n';
import { authorizeGoogleDrive, getGoogleAccessToken } from '../lib/googleAuth';
import {
  STREAMING_PLUGIN_CATALOG,
  syncStreamingPlugin,
  type StreamingPluginMeta,
} from '../lib/streamingPlugins';
import { GoogleDriveBrowserModal } from './GoogleDriveBrowserModal';
import { YouTubeMusicIcon } from './YouTubeMusicIcon';
import { YouTubeMusicSettingsPanel } from './settings/YouTubeMusicSettingsPanel';
import { MetrolistIcon } from './MetrolistIcon';
import { MetrolistSettingsPanel } from './settings/MetrolistSettingsPanel';
import { fetchYtmSessionStatus, type YtmSessionStatus } from '../lib/ytmLibrary';
import { fetchMetrolistStatus, type MetrolistSessionStatus } from '../lib/metrolistLibrary';
import type {
  CloudStorageEntry,
  Language,
  NetworkStorageEntry,
  StreamingPluginEntry,
  StreamingSettings,
  GoogleAccount,
  Track,
} from '../types';

interface StreamingViewProps {
  lang: Language;
  accentColor: string;
  streaming: StreamingSettings;
  googleAccount: GoogleAccount | null;
  googleSignedIn?: boolean;
  offlineDownloads?: Track[];
  onUpdateStreaming: (patch: Partial<StreamingSettings>) => void;
  onOpenBrowserLinkImport: () => void;
  onOpenGoogleLogin: () => void;
  onGoogleSignIn?: () => Promise<boolean>;
  onGoogleAccountUpdated?: (acc: GoogleAccount) => void;
  onSignOutGoogle?: () => void | Promise<void>;
  onImportStreamUrl: (url: string, title?: string, artist?: string) => Promise<void>;
  onImportPluginTracks?: (tracks: Track[], sourceName: string) => void;
  onDriveTracksCached?: (tracks: Track[], folderName?: string, addAsPlaylist?: boolean) => void;
  onPlayTrack?: (track: Track) => void;
  onToast: (msg: string) => void;
}

export const StreamingView: React.FC<StreamingViewProps> = ({
  lang,
  accentColor,
  streaming,
  googleAccount,
  googleSignedIn = false,
  offlineDownloads = [],
  onUpdateStreaming,
  onOpenBrowserLinkImport,
  onOpenGoogleLogin,
  onGoogleSignIn,
  onGoogleAccountUpdated,
  onSignOutGoogle,
  onImportStreamUrl,
  onImportPluginTracks,
  onDriveTracksCached,
  onPlayTrack,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [driveBrowserOpen, setDriveBrowserOpen] = useState(false);
  const [oneDriveModalOpen, setOneDriveModalOpen] = useState(false);
  const [oneDriveEmail, setOneDriveEmail] = useState('');
  const [netModalOpen, setNetModalOpen] = useState(false);
  const [netProtocol, setNetProtocol] = useState<NetworkStorageEntry['protocol']>('WebDAV');
  const [netName, setNetName] = useState('');
  const [netHost, setNetHost] = useState('');
  const [netUsername, setNetUsername] = useState('');
  const [netPath, setNetPath] = useState('');
  const [cloudMenuId, setCloudMenuId] = useState<string | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState('');
  const [browserLoading, setBrowserLoading] = useState(false);
  const [pluginModalMeta, setPluginModalMeta] = useState<StreamingPluginMeta | null>(null);
  const [pluginName, setPluginName] = useState('');
  const [pluginUrl, setPluginUrl] = useState('');
  const [pluginUser, setPluginUser] = useState('');
  const [pluginSecret, setPluginSecret] = useState('');
  const [syncingPluginId, setSyncingPluginId] = useState<string | null>(null);
  const [ytmModalOpen, setYtmModalOpen] = useState(false);
  const [ytmStatus, setYtmStatus] = useState<YtmSessionStatus | null>(null);
  const [metrolistModalOpen, setMetrolistModalOpen] = useState(false);
  const [metrolistStatus, setMetrolistStatus] = useState<MetrolistSessionStatus | null>(null);

  React.useEffect(() => {
    void fetchYtmSessionStatus().then(setYtmStatus);
    void fetchMetrolistStatus().then(setMetrolistStatus);
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<YtmSessionStatus>).detail;
      if (detail) setYtmStatus(detail);
      else void fetchYtmSessionStatus().then(setYtmStatus);
    };
    const onMetrolistChanged = (e: Event) => {
      const detail = (e as CustomEvent<MetrolistSessionStatus>).detail;
      if (detail) setMetrolistStatus(detail);
      else void fetchMetrolistStatus().then(setMetrolistStatus);
    };
    window.addEventListener('melodic-ytm-status-changed', onChanged);
    window.addEventListener('melodic-metrolist-status-changed', onMetrolistChanged);
    return () => {
      window.removeEventListener('melodic-ytm-status-changed', onChanged);
      window.removeEventListener('melodic-metrolist-status-changed', onMetrolistChanged);
    };
  }, []);

  const installedPlugins = streaming.plugins || [];

  const ensureYtmAddonInstalled = (session?: YtmSessionStatus | null, gmailEmail?: string) => {
    const existing = installedPlugins.find((p) => p.pluginId === 'youtube_music');
    const labelEmail = session?.accountEmail || gmailEmail || googleAccount?.email;
    const labelName = session?.accountName || (labelEmail ? `YouTube Music · ${labelEmail.split('@')[0]}` : 'YouTube Music');
    if (existing) {
      onUpdateStreaming({
        plugins: installedPlugins.map((p) =>
          p.id === existing.id
            ? {
                ...p,
                name: labelName,
                username: labelEmail || p.username,
                enabled: true,
                lastSyncAt: Date.now(),
              }
            : p
        ),
      });
      return;
    }
    const entry: StreamingPluginEntry = {
      id: `plg_youtube_music_${Date.now()}`,
      pluginId: 'youtube_music',
      name: labelName,
      serverUrl: 'https://music.youtube.com',
      username: labelEmail || undefined,
      enabled: true,
      addedAt: Date.now(),
      lastSyncAt: Date.now(),
    };
    onUpdateStreaming({ plugins: [entry, ...installedPlugins] });
  };

  const ensureMetrolistAddonInstalled = (session?: MetrolistSessionStatus | null) => {
    const existing = installedPlugins.find((p) => p.pluginId === 'metrolist');
    const labelEmail = session?.accountEmail;
    const labelName =
      session?.accountName ||
      (labelEmail ? `Metrolist · ${labelEmail.split('@')[0]}` : 'Metrolist (Cookies)');
    if (existing) {
      onUpdateStreaming({
        plugins: installedPlugins.map((p) =>
          p.id === existing.id
            ? {
                ...p,
                name: labelName,
                username: labelEmail || p.username,
                enabled: true,
                lastSyncAt: Date.now(),
              }
            : p
        ),
      });
      return;
    }
    const entry: StreamingPluginEntry = {
      id: `plg_metrolist_${Date.now()}`,
      pluginId: 'metrolist',
      name: labelName,
      serverUrl: 'https://music.youtube.com',
      username: labelEmail || undefined,
      enabled: true,
      addedAt: Date.now(),
      lastSyncAt: Date.now(),
    };
    onUpdateStreaming({ plugins: [entry, ...installedPlugins] });
  };

  const handleSyncPlugin = async (entry: StreamingPluginEntry) => {
    setSyncingPluginId(entry.id);
    try {
      const res = await syncStreamingPlugin(entry);
      if (res.ok && res.tracks.length > 0) {
        onImportPluginTracks?.(res.tracks, entry.name);
        onUpdateStreaming({
          plugins: installedPlugins.map((p) =>
            p.id === entry.id
              ? { ...p, trackCount: res.tracks.length, lastSyncAt: Date.now() }
              : p
          ),
        });
        onToast(
          es
            ? `${entry.name}: ${res.tracks.length} pistas cargadas`
            : `${entry.name}: ${res.tracks.length} tracks loaded`
        );
      } else {
        onToast(
          res.error
            ? `${entry.name}: ${res.error}`
            : es
            ? `${entry.name}: sin pistas encontradas`
            : `${entry.name}: no tracks found`
        );
      }
    } finally {
      setSyncingPluginId(null);
    }
  };

  const openPluginSetup = (meta: StreamingPluginMeta) => {
    if (meta.id === 'youtube_music') {
      setYtmModalOpen(true);
      return;
    }
    if (meta.id === 'metrolist') {
      setMetrolistModalOpen(true);
      return;
    }
    setPluginModalMeta(meta);
    setPluginName(meta.name);
    setPluginUrl(meta.defaultUrl);
    setPluginUser('');
    setPluginSecret('');
  };

  const handleInstallPlugin = async () => {
    if (!pluginModalMeta) return;
    if (pluginModalMeta.needsServerUrl && !pluginUrl.trim()) {
      onToast(es ? 'Introduce la URL del servidor o plugin' : 'Enter server or plugin URL');
      return;
    }
    const entry: StreamingPluginEntry = {
      id: `plg_${pluginModalMeta.id}_${Date.now()}`,
      pluginId: pluginModalMeta.id,
      name: pluginName.trim() || pluginModalMeta.name,
      serverUrl: pluginUrl.trim() || pluginModalMeta.defaultUrl,
      username: pluginUser.trim() || undefined,
      tokenOrPassword: pluginSecret.trim() || undefined,
      enabled: true,
      addedAt: Date.now(),
    };
    const nextPlugins = [entry, ...installedPlugins];
    onUpdateStreaming({ plugins: nextPlugins });
    setPluginModalMeta(null);
    onToast(es ? `Plugin añadido: ${entry.name}` : `Plugin added: ${entry.name}`);
    setSyncingPluginId(entry.id);
    try {
      const res = await syncStreamingPlugin(entry);
      if (res.ok && res.tracks.length > 0) {
        onImportPluginTracks?.(res.tracks, entry.name);
        onUpdateStreaming({
          plugins: nextPlugins.map((p) =>
            p.id === entry.id
              ? { ...p, trackCount: res.tracks.length, lastSyncAt: Date.now() }
              : p
          ),
        });
        onToast(
          es
            ? `${entry.name}: ${res.tracks.length} pistas añadidas`
            : `${entry.name}: ${res.tracks.length} tracks added`
        );
      }
    } finally {
      setSyncingPluginId(null);
    }
  };

  const Toggle = ({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className={`settings-toggle w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${active ? '' : 'bg-zinc-700'}`}
      style={active ? { backgroundColor: accentColor } : undefined}
      aria-pressed={active}
      role="switch"
      aria-label={label}
    >
      <div
        className={`settings-toggle-thumb w-5 h-5 rounded-full bg-white shadow transition-transform ${
          active ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );

  const handleReconnectGoogleDrive = async (): Promise<boolean> => {
    try {
      const authRes = await authorizeGoogleDrive();
      if (authRes?.accessToken) {
        const emailLabel = authRes.user.email || googleAccount?.email;
        if (authRes.user.email) {
          onGoogleAccountUpdated?.({
            email: authRes.user.email,
            name: authRes.user.displayName || googleAccount?.name,
            photoUrl: authRes.user.photoURL || googleAccount?.photoUrl,
            provider: 'google',
            connectedAt: Date.now(),
          });
        }
        if (emailLabel) {
          const exists = streaming.cloudStorages.some(
            (c) => c.provider === 'google_drive' && c.accountLabel === emailLabel
          );
          if (!exists) {
            onUpdateStreaming({
              cloudStorages: [
                {
                  id: `cloud_gd_${Date.now()}`,
                  provider: 'google_drive',
                  accountLabel: emailLabel,
                  connectedAt: Date.now(),
                },
                ...streaming.cloudStorages,
              ],
            });
          }
        }
        return true;
      }
      return false;
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo autorizar Google Drive.'
          : 'Could not authorize Google Drive.'
      );
      return false;
    }
  };

  const handleConnectGoogleDrive = async () => {
    setCloudModalOpen(false);
    const hasToken = Boolean(getGoogleAccessToken());
    if (googleAccount?.email) {
      const exists = streaming.cloudStorages.some(
        (c) => c.provider === 'google_drive' && c.accountLabel === googleAccount.email
      );
      if (!exists) {
        const entry: CloudStorageEntry = {
          id: `cloud_gd_${Date.now()}`,
          provider: 'google_drive',
          accountLabel: googleAccount.email,
          connectedAt: Date.now(),
        };
        onUpdateStreaming({ cloudStorages: [entry, ...streaming.cloudStorages] });
      }
      setDriveBrowserOpen(true);
      if (!hasToken) {
        onToast(
          es
            ? 'Pulsa "Continuar con Google" para explorar tus carpetas'
            : 'Tap "Continue with Google" to browse your folders'
        );
      }
    } else if (onGoogleSignIn) {
      setDriveBrowserOpen(true);
    } else {
      onOpenGoogleLogin();
    }
  };

  const handleAddOneDrive = () => {
    const label = oneDriveEmail.trim();
    if (!label) return;
    const entry: CloudStorageEntry = {
      id: `cloud_od_${Date.now()}`,
      provider: 'onedrive',
      accountLabel: label,
      connectedAt: Date.now(),
    };
    onUpdateStreaming({ cloudStorages: [entry, ...streaming.cloudStorages] });
    setOneDriveEmail('');
    setOneDriveModalOpen(false);
    onToast(`OneDrive · ${label}`);
  };

  const handleAddNetworkStorage = () => {
    const host = netHost.trim();
    if (!host) {
      onToast(es ? 'Introduce la dirección del servidor' : 'Enter server host or URL');
      return;
    }
    const entry: NetworkStorageEntry = {
      id: `net_${Date.now()}`,
      protocol: netProtocol,
      name: netName.trim() || `${netProtocol} Storage`,
      host,
      username: netUsername.trim() || undefined,
      path: netPath.trim() || undefined,
      addedAt: Date.now(),
    };
    onUpdateStreaming({ networkStorages: [entry, ...streaming.networkStorages] });
    setNetName('');
    setNetHost('');
    setNetUsername('');
    setNetPath('');
    setNetModalOpen(false);
    onToast(`${entry.protocol}: ${entry.name}`);
  };

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return (
    <div className="space-y-7 pb-8 max-w-3xl">
      <div className="flex items-center justify-between pt-2">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
          {translate(lang, 'streaming')}
        </h1>
      </div>

      {/* Browser Quick Tile */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setBrowserOpen(true)}
          className="w-36 h-28 rounded-2xl bg-[#101827] hover:bg-[#152136] border border-blue-500/20 flex flex-col items-center justify-center gap-2.5 transition-colors"
        >
          <Globe className="w-9 h-9 text-blue-500" />
          <span className="text-sm font-medium text-zinc-200">{es ? 'Navegador' : 'Browser'}</span>
        </button>
      </div>

      {/* Streaming Plugins & Self-Hosted Servers (Navidrome, Subsonic/SBB, Jellyfin, Plex, Funkwhale, Radio Browser, etc.) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Plug className="w-5 h-5 shrink-0" style={{ color: accentColor }} />
            <h2 className="font-display text-lg font-bold text-zinc-200 truncate">
              {es ? 'Plugins y Servidores' : 'Plugins & Music Servers'}
            </h2>
          </div>
          <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
            {STREAMING_PLUGIN_CATALOG.length} {es ? 'disponibles' : 'available'}
          </span>
        </div>

        {/* Horizontal Touch-Swipeable Plugin Catalog */}
        <div
          className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          {STREAMING_PLUGIN_CATALOG.map((meta) => {
            const installedCount = installedPlugins.filter((p) => p.pluginId === meta.id).length;
            return (
              <button
                key={meta.id}
                type="button"
                onClick={() => openPluginSetup(meta)}
                className="group relative w-40 sm:w-44 shrink-0 snap-start rounded-2xl bg-zinc-900/85 hover:bg-zinc-900 border border-white/[0.08] hover:border-white/20 p-3.5 text-left transition-all flex flex-col justify-between gap-2.5"
                style={{ touchAction: 'pan-x pan-y' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {meta.id === 'youtube_music' && (
                      <YouTubeMusicIcon className="w-4.5 h-4.5 shrink-0" />
                    )}
                    {meta.id === 'metrolist' && (
                      <MetrolistIcon className="w-4.5 h-4.5 shrink-0" />
                    )}
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono-tabular font-bold tracking-wide text-black"
                      style={{ backgroundColor: meta.color, color: meta.id === 'youtube_music' ? '#FFFFFF' : '#09090B' }}
                    >
                      {meta.shortBadge}
                    </span>
                  </div>
                  {installedCount > 0 ||
                  (meta.id === 'youtube_music' && (ytmStatus?.connected || googleAccount?.email)) ||
                  (meta.id === 'metrolist' && metrolistStatus?.connected) ? (
                    <span className="text-[10px] font-semibold text-emerald-400">
                      ✓ {installedCount || 1}
                    </span>
                  ) : (
                    <Plus className="w-4 h-4 text-zinc-400 group-hover:text-white" />
                  )}
                </div>

                <div>
                  <p className="text-sm font-bold text-white truncate">{meta.name}</p>
                  <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5 leading-snug">
                    {es ? meta.descEs : meta.descEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Installed Plugins List */}
        {installedPlugins.length > 0 && (
          <div className="space-y-2.5 pt-1">
            {installedPlugins.map((plg) => {
              const meta = STREAMING_PLUGIN_CATALOG.find((m) => m.id === plg.pluginId);
              const isSyncing = syncingPluginId === plg.id;
              return (
                <div
                  key={plg.id}
                  className="rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-black"
                      style={{
                        backgroundColor:
                          plg.pluginId === 'youtube_music'
                            ? 'rgba(255,0,51,0.16)'
                            : plg.pluginId === 'metrolist'
                            ? 'rgba(34,211,238,0.14)'
                            : meta?.color || accentColor,
                      }}
                    >
                      {plg.pluginId === 'youtube_music' ? (
                        <YouTubeMusicIcon className="w-6 h-6" />
                      ) : plg.pluginId === 'metrolist' ? (
                        <MetrolistIcon className="w-6 h-6" />
                      ) : (
                        <Disc3 className="w-5 h-5" />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (plg.pluginId === 'youtube_music') setYtmModalOpen(true);
                        else if (plg.pluginId === 'metrolist') setMetrolistModalOpen(true);
                      }}
                      className={`min-w-0 flex-1 text-left ${
                        plg.pluginId === 'youtube_music' || plg.pluginId === 'metrolist'
                          ? 'cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{plg.name}</p>
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono-tabular text-zinc-300 shrink-0">
                          {meta?.shortBadge || plg.pluginId.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {plg.pluginId === 'youtube_music'
                          ? ytmStatus?.connected
                            ? `${ytmStatus.authMode === 'innertune' ? 'InnerTune' : ytmStatus.authMode === 'oauth' ? 'OAuth' : 'Cookie'}${ytmStatus.accountEmail || googleAccount?.email ? ` · ${ytmStatus.accountEmail || googleAccount?.email}` : ''}`
                            : googleAccount?.email
                            ? `Gmail · ${googleAccount.email}`
                            : es
                            ? 'Pulsa para conectar Gmail o InnerTune'
                            : 'Tap to connect Gmail or InnerTune'
                          : plg.pluginId === 'metrolist'
                          ? metrolistStatus?.connected
                            ? `Cookies${metrolistStatus.cookieCount ? ` (${metrolistStatus.cookieCount})` : ''}${metrolistStatus.accountEmail ? ` · ${metrolistStatus.accountEmail}` : ''}`
                            : es
                            ? 'Pulsa para importar tus cookies de Metrolist'
                            : 'Tap to import your Metrolist cookies'
                          : plg.serverUrl || meta?.defaultUrl}
                        {typeof plg.trackCount === 'number'
                          ? ` · ${plg.trackCount} ${translate(lang, 'tracks')}`
                          : ''}
                      </p>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void handleSyncPlugin(plg)}
                      className="min-h-[34px] px-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                      title={es ? 'Sincronizar pistas' : 'Sync tracks'}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">{es ? 'Cargar' : 'Sync'}</span>
                    </button>

                    <Toggle
                      active={plg.enabled}
                      label={plg.name}
                      onClick={() =>
                        onUpdateStreaming({
                          plugins: installedPlugins.map((p) =>
                            p.id === plg.id ? { ...p, enabled: !p.enabled } : p
                          ),
                        })
                      }
                    />

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStreaming({
                          plugins: installedPlugins.filter((p) => p.id !== plg.id),
                        })
                      }
                      className="min-w-[36px] min-h-[36px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-rose-400"
                      aria-label={translate(lang, 'remove')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Cloud Storage */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-zinc-200">
            {es ? 'Almacenamiento en la nube' : 'Cloud storage'}
          </h2>
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className="min-h-[36px] px-3 rounded-full hover:bg-white/10 text-sm font-semibold text-zinc-200 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{es ? 'Añadir' : 'Add'}</span>
          </button>
        </div>

        {streaming.cloudStorages.length === 0 ? (
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className="w-full rounded-2xl bg-zinc-900/70 border border-white/10 hover:border-white/20 p-6 flex flex-col items-center justify-center gap-2 text-center transition-colors"
          >
            <Cloud className="w-8 h-8 text-zinc-500" />
            <p className="text-sm font-semibold text-zinc-200">
              {es ? 'Sin almacenamiento en la nube' : 'No cloud storage connected'}
            </p>
            <p className="text-xs text-zinc-400">
              {es ? 'Pulsa para añadir Google Drive o OneDrive' : 'Tap to connect Google Drive or OneDrive'}
            </p>
          </button>
        ) : (
          <div className="space-y-2.5">
            {streaming.cloudStorages.map((entry) => {
              const isGd = entry.provider === 'google_drive';
              const menuOpen = cloudMenuId === entry.id;
              const driveReady = isGd && googleSignedIn && Boolean(getGoogleAccessToken());
              return (
                <div
                  key={entry.id}
                  className="relative rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isGd) {
                        setDriveBrowserOpen(true);
                      } else {
                        onOpenBrowserLinkImport();
                      }
                    }}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        isGd ? 'bg-emerald-500/15 text-emerald-400' : 'bg-sky-500/15 text-sky-400'
                      }`}
                    >
                      <Cloud className="w-6 h-6 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {isGd ? 'Google Drive' : 'OneDrive'}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {entry.accountLabel}
                        {isGd
                          ? driveReady
                            ? es
                              ? ' · Listo para sincronizar'
                              : ' · Ready to sync'
                            : es
                            ? ' · Pulsa para reconectar'
                            : ' · Tap to reconnect'
                          : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {isGd && (
                      <button
                        type="button"
                        onClick={() => setDriveBrowserOpen(true)}
                        className="min-h-[34px] px-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                      >
                        <FolderSync className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{es ? 'Explorar' : 'Browse'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCloudMenuId(menuOpen ? null : entry.id)}
                      className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
                      aria-label="Cloud options"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>

                  {menuOpen && (
                    <div className="absolute right-3 top-14 z-20 w-48 rounded-xl bg-zinc-950 border border-white/15 shadow-2xl overflow-hidden py-1">
                      {isGd && (
                        <button
                          type="button"
                          onClick={() => {
                            setCloudMenuId(null);
                            setDriveBrowserOpen(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/10"
                        >
                          {es ? 'Explorar y caché sin conexión' : 'Browse & cache offline'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCloudMenuId(null);
                          onOpenBrowserLinkImport();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        {es ? 'Importar enlace o archivo' : 'Import link or playlist'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCloudMenuId(null);
                          onUpdateStreaming({
                            cloudStorages: streaming.cloudStorages.filter((c) => c.id !== entry.id),
                          });
                          onToast(es ? 'Cuenta desconectada' : 'Disconnected');
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-rose-400 hover:bg-white/10"
                      >
                        {es ? 'Desconectar' : 'Disconnect'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Network Storage */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-zinc-200">
            {es ? 'Almacenamiento en red' : 'Network Storage'}
          </h2>
          <button
            type="button"
            onClick={() => setNetModalOpen(true)}
            className="min-h-[36px] px-3 rounded-full hover:bg-white/10 text-sm font-semibold text-zinc-200 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{es ? 'Añadir' : 'Add'}</span>
          </button>
        </div>

        {streaming.networkStorages.length === 0 ? (
          <button
            type="button"
            onClick={() => setNetModalOpen(true)}
            className="w-full rounded-2xl bg-zinc-900/70 border border-white/10 hover:border-white/20 py-10 px-5 flex flex-col items-center justify-center gap-2.5 text-center transition-colors"
          >
            <CloudOff className="w-9 h-9 text-zinc-500" />
            <p className="text-sm font-semibold text-zinc-200">
              {es ? 'Sin almacenamiento en red' : 'No network storage'}
            </p>
            <p className="text-xs text-zinc-400">
              {es ? 'Pulsa para añadir SMB, FTP, SFTP o WebDAV' : 'Tap to add SMB, FTP, SFTP, or WebDAV'}
            </p>
          </button>
        ) : (
          <div className="space-y-2.5">
            {streaming.networkStorages.map((net) => (
              <div
                key={net.id}
                className="rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(net.host)) {
                      void onImportStreamUrl(net.host, net.name, net.protocol);
                    } else {
                      onUpdateStreaming({
                        networkIndexingFolders: Array.from(
                          new Set([`${net.protocol.toLowerCase()}://${net.host}${net.path || ''}`, ...streaming.networkIndexingFolders])
                        ),
                      });
                      onToast(es ? `${net.name} indexado en Biblioteca` : `${net.name} added to network index`);
                    }
                  }}
                  className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                >
                  <div className="w-10 h-10 rounded-xl bg-zinc-800 flex items-center justify-center shrink-0">
                    <Server className="w-5 h-5 text-zinc-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {net.name}{' '}
                      <span className="ml-1.5 text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">
                        {net.protocol}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {net.host}
                      {net.path ? net.path : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateStreaming({
                      networkStorages: streaming.networkStorages.filter((n) => n.id !== net.id),
                    });
                  }}
                  className="min-w-[38px] min-h-[38px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-rose-400"
                  aria-label={translate(lang, 'remove')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* DLNA / Cast */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-zinc-200">
          <Cast className="w-5 h-5 text-zinc-400" />
          <h2 className="font-display text-lg font-bold">DLNA / Cast</h2>
        </div>
        <p className="text-xs text-zinc-400">
          {isOnline
            ? es
              ? 'Red lista para compartir medios y emisión.'
              : 'Network ready for media sharing & casting.'
            : es
            ? 'Conéctate a una red Wi-Fi para usar DLNA.'
            : 'Connect to a Wi-Fi network to use DLNA.'}
        </p>

        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <ListMusic className="w-5 h-5 text-zinc-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Media Server</p>
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Explora y reproduce la música de este dispositivo desde otros equipos DLNA'
                    : "Browse and play this device's music from other DLNA devices"}
                </p>
              </div>
            </div>
            <Toggle
              active={streaming.dlnaMediaServer}
              label="Media Server"
              onClick={() => onUpdateStreaming({ dlnaMediaServer: !streaming.dlnaMediaServer })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <Radio className="w-5 h-5 text-zinc-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">UPnP Renderer (Receive)</p>
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Reproduce música enviada desde otros dispositivos o apps a esta app'
                    : 'Play music sent from other devices/apps to this app'}
                </p>
              </div>
            </div>
            <Toggle
              active={streaming.dlnaUpnpRenderer}
              label="UPnP Renderer (Receive)"
              onClick={() => onUpdateStreaming({ dlnaUpnpRenderer: !streaming.dlnaUpnpRenderer })}
            />
          </div>
        </div>
      </section>

      {/* Cloud Storage Picker Modal (Screenshot 2) */}
      {cloudModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setCloudModalOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-2xl font-bold text-white">
              {es ? 'Almacenamiento en la nube' : 'Cloud storage'}
            </h3>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void handleConnectGoogleDrive()}
                className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 text-left transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                    <Cloud className="w-6 h-6 text-emerald-500 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">Google Drive</p>
                    <p className="text-xs text-zinc-400 truncate">
                      {googleAccount?.email || (es ? 'Cuenta de Google' : 'Google account')}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setCloudModalOpen(false);
                  setOneDriveModalOpen(true);
                }}
                className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 text-left transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-sky-500/15 flex items-center justify-center shrink-0">
                    <Cloud className="w-6 h-6 text-sky-500 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">OneDrive</p>
                    <p className="text-xs text-zinc-400 truncate">
                      {es ? 'Cuenta de Microsoft' : 'Microsoft account'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setCloudModalOpen(false)}
                className="px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OneDrive Connect Modal */}
      {oneDriveModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setOneDriveModalOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">OneDrive</h3>
              <button
                type="button"
                onClick={() => setOneDriveModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={oneDriveEmail}
              onChange={(e) => setOneDriveEmail(e.target.value)}
              placeholder="name@outlook.com"
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOneDriveModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleAddOneDrive}
                className="px-4 py-2 text-xs font-semibold text-zinc-950 rounded-xl"
                style={{ backgroundColor: accentColor }}
              >
                {translate(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Network Storage Modal */}
      {netModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setNetModalOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {es ? 'Añadir almacenamiento en red' : 'Add Network Storage'}
              </h3>
              <button
                type="button"
                onClick={() => setNetModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(['WebDAV', 'SMB', 'FTP', 'SFTP'] as const).map((proto) => (
                <button
                  key={proto}
                  type="button"
                  onClick={() => setNetProtocol(proto)}
                  className={`h-9 rounded-xl text-xs font-semibold transition-colors ${
                    netProtocol === proto
                      ? 'text-zinc-950'
                      : 'bg-zinc-900 text-zinc-300 border border-white/10'
                  }`}
                  style={netProtocol === proto ? { backgroundColor: accentColor } : undefined}
                >
                  {proto}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <input
                value={netName}
                onChange={(e) => setNetName(e.target.value)}
                placeholder={es ? 'Nombre (ej. NAS Casa)' : 'Display name (e.g. Home NAS)'}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <input
                value={netHost}
                onChange={(e) => setNetHost(e.target.value)}
                placeholder={
                  netProtocol === 'WebDAV'
                    ? 'https://nas.local/music/playlist.m3u'
                    : '192.168.1.50'
                }
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={netUsername}
                  onChange={(e) => setNetUsername(e.target.value)}
                  placeholder={es ? 'Usuario (opcional)' : 'Username (optional)'}
                  className="h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
                />
                <input
                  value={netPath}
                  onChange={(e) => setNetPath(e.target.value)}
                  placeholder={es ? 'Ruta (/Music)' : 'Path (/Music)'}
                  className="h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNetModalOpen(false)}
                className="px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleAddNetworkStorage}
                className="px-5 py-2.5 text-xs font-semibold text-zinc-950 rounded-xl"
                style={{ backgroundColor: accentColor }}
              >
                {translate(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Built-in Stream Browser Modal */}
      {browserOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setBrowserOpen(false)} />
          <div className="relative z-10 w-full max-w-lg rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-blue-400" />
                <h3 className="font-display text-lg font-bold text-white">
                  {es ? 'Navegador de audio' : 'Stream Browser'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBrowserOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              {es
                ? 'Introduce cualquier URL de radio, MP3, FLAC, M3U o playlist pública de YouTube Music/SoundCloud para reproducir y capturar audio.'
                : 'Enter any stream URL, MP3/FLAC file, M3U playlist, or YouTube Music/SoundCloud URL to load and play directly.'}
            </p>
            <div className="flex gap-2">
              <input
                value={browserUrl}
                onChange={(e) => setBrowserUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <button
                type="button"
                disabled={browserLoading || !browserUrl.trim()}
                onClick={async () => {
                  setBrowserLoading(true);
                  try {
                    await onImportStreamUrl(browserUrl.trim());
                    setBrowserUrl('');
                    setBrowserOpen(false);
                  } finally {
                    setBrowserLoading(false);
                  }
                }}
                className="px-5 h-11 rounded-xl font-semibold text-xs text-zinc-950 disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                {browserLoading ? '...' : es ? 'Abrir' : 'Open'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Plugin Configuration Modal */}
      {pluginModalMeta && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setPluginModalMeta(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="px-2 py-0.5 rounded-md text-[10px] font-mono-tabular font-bold text-black shrink-0"
                  style={{ backgroundColor: pluginModalMeta.color }}
                >
                  {pluginModalMeta.shortBadge}
                </span>
                <h3 className="font-display text-lg font-bold text-white truncate">
                  {pluginModalMeta.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPluginModalMeta(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              {es ? pluginModalMeta.descEs : pluginModalMeta.descEn}
            </p>

            <div className="space-y-3">
              <input
                value={pluginName}
                onChange={(e) => setPluginName(e.target.value)}
                placeholder={es ? 'Nombre del conector' : 'Plugin name'}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />

              <input
                value={pluginUrl}
                onChange={(e) => setPluginUrl(e.target.value)}
                placeholder={pluginModalMeta.urlPlaceholder}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />

              {pluginModalMeta.needsAuth && (
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    value={pluginUser}
                    onChange={(e) => setPluginUser(e.target.value)}
                    placeholder={
                      pluginModalMeta.id === 'monochrome'
                        ? es
                          ? 'Usuario (opcional)'
                          : 'Username (optional)'
                        : es
                        ? 'Usuario'
                        : 'Username'
                    }
                    className="h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
                  />
                  <input
                    type="password"
                    value={pluginSecret}
                    onChange={(e) => setPluginSecret(e.target.value)}
                    placeholder={
                      pluginModalMeta.id === 'jellyfin' || pluginModalMeta.id === 'plex'
                        ? 'API Key / Token'
                        : pluginModalMeta.id === 'monochrome'
                        ? es
                          ? 'Token / Pass (opcional)'
                          : 'Token / Pass (optional)'
                        : es
                        ? 'Contraseña / Token'
                        : 'Password / Token'
                    }
                    className="h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPluginModalMeta(null)}
                className="px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleInstallPlugin()}
                className="px-5 py-2.5 text-xs font-semibold text-zinc-950 rounded-xl"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Conectar y cargar' : 'Connect & load'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* YouTube Music Addon Modal (Gmail + InnerTune Token) */}
      {ytmModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setYtmModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md max-h-[88vh] overflow-y-auto no-scrollbar rounded-3xl bg-[#18181b] border border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <YouTubeMusicIcon className="w-6 h-6 shrink-0" />
                <h3 className="font-display text-lg font-bold text-white truncate">
                  {es ? 'Addon YouTube Music' : 'YouTube Music Addon'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setYtmModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <YouTubeMusicSettingsPanel
              es={es}
              accentColor={accentColor}
              googleAccount={googleAccount}
              googleSignedIn={googleSignedIn}
              onGoogleSignedIn={(acc) => onGoogleAccountUpdated?.(acc)}
              onGoogleSignOut={onSignOutGoogle}
              onGoogleTracksSynced={(tracks, src) => onImportPluginTracks?.(tracks, src)}
              onSessionChange={(st) => setYtmStatus(st)}
              onEnsureAddonInstalled={(st, email) => ensureYtmAddonInstalled(st, email)}
              onToast={onToast}
            />

            <div className="flex justify-end gap-2 pt-1">
              {!installedPlugins.some((p) => p.pluginId === 'youtube_music') && (
                <button
                  type="button"
                  onClick={() => {
                    ensureYtmAddonInstalled(ytmStatus, googleAccount?.email);
                    onToast(es ? 'Addon YouTube Music añadido' : 'YouTube Music addon added');
                    setYtmModalOpen(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-zinc-950 rounded-xl"
                  style={{ backgroundColor: accentColor }}
                >
                  {es ? 'Añadir a Plugins' : 'Add to Plugins'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setYtmModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {es ? 'Cerrar' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {metrolistModalOpen && (
        <div className="fixed inset-0 z-[72] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMetrolistModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md max-h-[88vh] overflow-y-auto no-scrollbar rounded-3xl bg-[#18181b] border border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <MetrolistIcon className="w-6 h-6 shrink-0" />
                <h3 className="font-display text-lg font-bold text-white truncate">
                  {es ? 'Addon Metrolist (Cookies)' : 'Metrolist Addon (Cookies)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMetrolistModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <MetrolistSettingsPanel
              es={es}
              accentColor={accentColor}
              onTracksSynced={(tracks, src) => onImportPluginTracks?.(tracks, src)}
              onSessionChange={(st) => setMetrolistStatus(st)}
              onEnsureAddonInstalled={(st) => ensureMetrolistAddonInstalled(st)}
              onToast={onToast}
            />

            <div className="flex justify-end gap-2 pt-1">
              {!installedPlugins.some((p) => p.pluginId === 'metrolist') && (
                <button
                  type="button"
                  onClick={() => {
                    ensureMetrolistAddonInstalled(metrolistStatus);
                    onToast(es ? 'Addon Metrolist añadido' : 'Metrolist addon added');
                    setMetrolistModalOpen(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-zinc-950 rounded-xl"
                  style={{ backgroundColor: accentColor }}
                >
                  {es ? 'Añadir a Plugins' : 'Add to Plugins'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMetrolistModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {es ? 'Cerrar' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleDriveBrowserModal
        open={driveBrowserOpen}
        lang={lang}
        accentColor={accentColor}
        googleAccount={googleAccount}
        offlineDownloads={offlineDownloads}
        onClose={() => setDriveBrowserOpen(false)}
        onReconnect={handleReconnectGoogleDrive}
        onTracksCached={(tracks, folderName, addAsPlaylist) =>
          onDriveTracksCached?.(tracks, folderName, addAsPlaylist)
        }
        onPlayTrack={onPlayTrack}
        onToast={onToast}
      />
    </div>
  );
};
