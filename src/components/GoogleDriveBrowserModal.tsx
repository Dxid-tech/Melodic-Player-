import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Download,
  Folder,
  FolderSync,
  HardDriveDownload,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { resolveLanguage, translate } from '../i18n';
import { getGoogleAccessToken } from '../lib/googleAuth';
import {
  collectDriveFolderAudioFiles,
  downloadAndCacheDriveTrack,
  DriveAuthError,
  driveTrackId,
  formatDriveFileSize,
  getFileExtension,
  isDriveAudioFile,
  isDriveFolder,
  listDriveChildren,
  type DriveFileItem,
} from '../lib/googleDrive';
import type { GoogleAccount, Language, Track } from '../types';

interface BreadcrumbItem {
  id: string;
  name: string;
}

interface GoogleDriveBrowserModalProps {
  open: boolean;
  lang: Language;
  accentColor: string;
  googleAccount: GoogleAccount | null;
  offlineDownloads: Track[];
  onClose: () => void;
  onReconnect: () => Promise<boolean>;
  onTracksCached: (tracks: Track[], folderName?: string, addAsPlaylist?: boolean) => void;
  onPlayTrack?: (track: Track) => void;
  onToast: (msg: string) => void;
}

export const GoogleDriveBrowserModal: React.FC<GoogleDriveBrowserModalProps> = ({
  open,
  lang,
  accentColor,
  googleAccount,
  offlineDownloads,
  onClose,
  onReconnect,
  onTracksCached,
  onPlayTrack,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const rootLabel = es ? 'Mi unidad' : 'My Drive';

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: 'root', name: rootLabel }]);
  const [items, setItems] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [syncProgress, setSyncProgress] = useState<{
    label: string;
    current: number;
    total: number;
    fileName?: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);
  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: rootLabel };

  const cachedById = useMemo(() => {
    const map = new Map<string, Track>();
    offlineDownloads.forEach((tr) => map.set(tr.id, tr));
    return map;
  }, [offlineDownloads]);

  const audioItems = useMemo(() => items.filter(isDriveAudioFile), [items]);
  const folderItems = useMemo(() => items.filter(isDriveFolder), [items]);

  const loadFolder = useCallback(
    async (folderId: string, opts?: { search?: string; appendPageToken?: string }) => {
      const token = getGoogleAccessToken();
      if (!token) {
        setNeedsAuth(true);
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      if (!opts?.appendPageToken) {
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        setLoading(true);
        setErrorMsg(null);
        setNeedsAuth(false);
        setSelectedIds(new Set());
      } else {
        setLoadingMore(true);
      }

      try {
        const res = await listDriveChildren(token, {
          folderId,
          searchQuery: opts?.search,
          pageToken: opts?.appendPageToken,
          signal: abortRef.current?.signal,
        });
        setItems((prev) => (opts?.appendPageToken ? [...prev, ...res.items] : res.items));
        setNextPageToken(res.nextPageToken);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (err instanceof DriveAuthError) {
          setNeedsAuth(true);
          setErrorMsg(
            es
              ? 'Necesitas volver a iniciar sesión con Google para permitir el acceso a tus carpetas de Drive.'
              : 'Please reconnect your Google account to grant read access to Drive.'
          );
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : es
              ? 'No se pudo cargar Google Drive.'
              : 'Could not load Google Drive.'
          );
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [es]
  );

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      syncAbortRef.current?.abort();
      setSyncProgress(null);
      return;
    }
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setItems([]);
      setNextPageToken(undefined);
      return;
    }
    setNeedsAuth(false);
    void loadFolder(currentFolder.id, { search: activeSearch || undefined });
  }, [open, currentFolder.id, activeSearch, loadFolder]);

  const handleReconnect = async () => {
    setReconnecting(true);
    setErrorMsg(null);
    try {
      const ok = await onReconnect();
      if (ok && getGoogleAccessToken()) {
        setNeedsAuth(false);
        await loadFolder(currentFolder.id, { search: activeSearch || undefined });
      }
    } finally {
      setReconnecting(false);
    }
  };

  const enterFolder = (folder: DriveFileItem) => {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const navigateBreadcrumb = (index: number) => {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const toggleSelect = (fileId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const downloadFilesBatch = useCallback(
    async (
      targets: Array<{ file: DriveFileItem; folderName: string }>,
      label: string,
      addAsPlaylist: boolean
    ) => {
      const token = getGoogleAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }

      const toDownload = targets.filter((t) => !cachedById.has(driveTrackId(t.file.id)));
      const alreadyCached = targets
        .map((t) => cachedById.get(driveTrackId(t.file.id)))
        .filter((tr): tr is Track => Boolean(tr));

      if (toDownload.length === 0) {
        if (addAsPlaylist && alreadyCached.length > 0) {
          onTracksCached(alreadyCached, label, true);
        }
        onToast(
          es ? 'Todos estos archivos ya están en caché' : 'All selected files are already cached'
        );
        return;
      }

      syncAbortRef.current?.abort();
      const ctrl = new AbortController();
      syncAbortRef.current = ctrl;

      const savedBatch: Track[] = [];
      let failed = 0;

      setSyncProgress({ label, current: 0, total: toDownload.length, fileName: toDownload[0].file.name });

      try {
        for (let i = 0; i < toDownload.length; i += 1) {
          if (ctrl.signal.aborted) break;
          const { file, folderName } = toDownload[i];
          setSyncProgress({
            label,
            current: i,
            total: toDownload.length,
            fileName: file.name,
          });
          setDownloadingIds((prev) => {
            const next = new Set(prev);
            next.add(file.id);
            return next;
          });

          try {
            const cachedTrack = await downloadAndCacheDriveTrack(token, file, folderName, ctrl.signal);
            savedBatch.push(cachedTrack);
            onTracksCached([cachedTrack], folderName, false);
          } catch (err: unknown) {
            if ((err as { name?: string })?.name === 'AbortError') break;
            if (err instanceof DriveAuthError) {
              setNeedsAuth(true);
              setErrorMsg(
                es
                  ? 'La sesión de Google Drive expiró. Vuelve a conectar tu cuenta.'
                  : 'Google Drive session expired. Please reconnect.'
              );
              break;
            }
            failed += 1;
          } finally {
            setDownloadingIds((prev) => {
              const next = new Set(prev);
              next.delete(file.id);
              return next;
            });
          }
        }

        if (addAsPlaylist && (savedBatch.length > 0 || alreadyCached.length > 0)) {
          onTracksCached([...savedBatch, ...alreadyCached], label, true);
        }

        if (ctrl.signal.aborted) {
          onToast(
            es
              ? `Sincronización detenida (${savedBatch.length} guardadas en caché)`
              : `Sync stopped (${savedBatch.length} cached)`
          );
        } else if (failed > 0) {
          onToast(
            es
              ? `${savedBatch.length} en caché · ${failed} con error`
              : `${savedBatch.length} cached · ${failed} failed`
          );
        } else {
          onToast(
            es
              ? `${savedBatch.length} ${savedBatch.length === 1 ? 'pista guardada' : 'pistas guardadas'} en caché sin conexión`
              : `${savedBatch.length} ${savedBatch.length === 1 ? 'track' : 'tracks'} cached offline`
          );
        }
      } finally {
        setSyncProgress(null);
        setSelectedIds(new Set());
      }
    },
    [cachedById, es, onToast, onTracksCached]
  );

  const handleDownloadSingle = async (file: DriveFileItem) => {
    await downloadFilesBatch([{ file, folderName: currentFolder.name }], currentFolder.name, false);
  };

  const handleDownloadSelected = async () => {
    const selected = audioItems
      .filter((f) => selectedIds.has(f.id))
      .map((file) => ({ file, folderName: currentFolder.name }));
    if (selected.length === 0) return;
    await downloadFilesBatch(selected, currentFolder.name, selected.length > 1);
  };

  const handleSyncEntireFolder = async () => {
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    syncAbortRef.current?.abort();
    const ctrl = new AbortController();
    syncAbortRef.current = ctrl;
    setSyncProgress({
      label: currentFolder.name,
      current: 0,
      total: 0,
      fileName: es ? 'Buscando archivos de audio…' : 'Scanning folder for audio files…',
    });

    try {
      const found = await collectDriveFolderAudioFiles(token, currentFolder.id, currentFolder.name, {
        maxFiles: 250,
        maxDepth: 4,
        signal: ctrl.signal,
        onProgress: (scannedFolders, foundAudio) => {
          setSyncProgress({
            label: currentFolder.name,
            current: 0,
            total: 0,
            fileName: es
              ? `Explorando (${scannedFolders} carpetas · ${foundAudio} audios)`
              : `Scanning (${scannedFolders} folders · ${foundAudio} audio files)`,
          });
        },
      });
      if (ctrl.signal.aborted) {
        setSyncProgress(null);
        return;
      }
      if (found.length === 0) {
        setSyncProgress(null);
        onToast(
          es
            ? 'No se encontraron archivos de audio en esta carpeta'
            : 'No audio files found in this folder'
        );
        return;
      }
      await downloadFilesBatch(found, currentFolder.name, true);
    } catch (err: unknown) {
      setSyncProgress(null);
      if (err instanceof DriveAuthError) {
        setNeedsAuth(true);
      } else {
        onToast(err instanceof Error ? err.message : es ? 'Error al sincronizar carpeta' : 'Folder sync failed');
      }
    }
  };

  if (!open) return null;

  const cachedInViewCount = audioItems.filter((f) => cachedById.has(driveTrackId(f.id))).length;
  const uncachedInViewCount = audioItems.length - cachedInViewCount;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-5">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => {
          if (!syncProgress) onClose();
        }}
      />
      <div className="relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#18181b] border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 fill-current" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-white truncate">Google Drive</h3>
              <p className="text-xs text-zinc-400 truncate">
                {googleAccount?.email || (es ? 'Sincronizar audio sin conexión' : 'Sync offline audio')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!needsAuth && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadFolder(currentFolder.id, { search: activeSearch || undefined })}
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300 disabled:opacity-50"
                aria-label={es ? 'Actualizar' : 'Refresh'}
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label={translate(lang, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {needsAuth ? (
          <div className="p-7 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <HardDriveDownload className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h4 className="font-display text-base font-bold text-white">
                {es ? 'Conecta tu Google Drive' : 'Connect Google Drive'}
              </h4>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {errorMsg ||
                  (es
                    ? 'Inicia sesión con tu cuenta de Google para explorar tus carpetas de audio y descargarlas en la caché sin conexión de Melodic.'
                    : 'Sign in with your Google account to browse your audio folders and download them to Melodic offline cache.')}
              </p>
            </div>
            <button
              type="button"
              disabled={reconnecting}
              onClick={() => void handleReconnect()}
              className="w-full max-w-xs h-11 px-4 rounded-full bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-3 shadow transition-transform active:scale-[0.99] disabled:opacity-60"
            >
              <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {reconnecting
                  ? es
                    ? 'Conectando...'
                    : 'Connecting...'
                  : es
                  ? 'Continuar con Google'
                  : 'Continue with Google'}
              </span>
            </button>
          </div>
        ) : (
          <>
            {/* Search & Breadcrumbs */}
            <div className="px-4 py-3 border-b border-white/[0.06] space-y-2.5 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setActiveSearch(searchInput.trim());
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder={
                      es ? 'Buscar carpetas o archivos de audio…' : 'Search folders or audio files…'
                    }
                    className="w-full h-10 pl-9 pr-8 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                  />
                  {(searchInput || activeSearch) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setActiveSearch('');
                      }}
                      className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 absolute right-2 top-1/2 -translate-y-1/2"
                      aria-label={es ? 'Limpiar búsqueda' : 'Clear search'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white shrink-0"
                >
                  {es ? 'Buscar' : 'Search'}
                </button>
              </form>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                  {activeSearch ? (
                    <span className="text-xs text-zinc-300 font-medium">
                      {es ? `Resultados para "${activeSearch}"` : `Results for "${activeSearch}"`}
                    </span>
                  ) : (
                    breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={crumb.id}>
                          {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />}
                          <button
                            type="button"
                            onClick={() => navigateBreadcrumb(idx)}
                            className={`text-xs px-2 py-1 rounded-lg truncate max-w-[140px] transition-colors ${
                              isLast
                                ? 'bg-white/10 text-white font-semibold'
                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            {crumb.name}
                          </button>
                        </React.Fragment>
                      );
                    })
                  )}
                </div>

                {!activeSearch && (
                  <button
                    type="button"
                    disabled={Boolean(syncProgress) || loading}
                    onClick={() => void handleSyncEntireFolder()}
                    className="h-8 px-3 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                    style={{ backgroundColor: accentColor }}
                  >
                    <FolderSync className="w-3.5 h-3.5" />
                    <span>
                      {es ? 'Sincronizar carpeta' : 'Sync folder'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Sync Progress Banner */}
            {syncProgress && (
              <div className="px-4 py-3 bg-white/[0.04] border-b border-white/[0.06] space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: accentColor }} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {syncProgress.total > 0
                          ? `${syncProgress.label} · ${syncProgress.current + 1}/${syncProgress.total}`
                          : syncProgress.label}
                      </p>
                      {syncProgress.fileName && (
                        <p className="text-[11px] text-zinc-400 truncate">{syncProgress.fileName}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => syncAbortRef.current?.abort()}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white shrink-0"
                  >
                    {translate(lang, 'cancel')}
                  </button>
                </div>
                {syncProgress.total > 0 && (
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, ((syncProgress.current + 0.5) / syncProgress.total) * 100)}%`,
                        backgroundColor: accentColor,
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* File List */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1 min-h-[220px]">
              {errorMsg && (
                <div className="mx-1 mb-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => void loadFolder(currentFolder.id, { search: activeSearch || undefined })}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-100 font-semibold shrink-0"
                  >
                    {es ? 'Reintentar' : 'Retry'}
                  </button>
                </div>
              )}

              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
                  <p className="text-xs">
                    {es ? 'Cargando archivos de Google Drive…' : 'Loading Google Drive files…'}
                  </p>
                </div>
              ) : folderItems.length === 0 && audioItems.length === 0 ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-center px-6">
                  <Folder className="w-9 h-9 text-zinc-600" />
                  <p className="text-sm font-semibold text-zinc-200">
                    {es ? 'No hay carpetas ni audio aquí' : 'No folders or audio files here'}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {activeSearch
                      ? es
                        ? 'Prueba con otro término de búsqueda.'
                        : 'Try a different search term.'
                      : es
                      ? 'Sube tus archivos MP3, FLAC, M4A u OGG a Google Drive para verlos aquí.'
                      : 'Upload MP3, FLAC, M4A, or OGG files to Google Drive to see them here.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Folders */}
                  {folderItems.map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => enterFolder(folder)}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-white/[0.06] flex items-center justify-center text-zinc-300 shrink-0">
                          <Folder className="w-4 h-4 fill-current opacity-80" />
                        </div>
                        <span className="text-sm font-medium text-white truncate">{folder.name}</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                    </button>
                  ))}

                  {/* Audio Files */}
                  {audioItems.length > 0 && (
                    <div className="pt-1.5 space-y-1">
                      <div className="flex items-center justify-between px-3 py-1">
                        <span className="text-[11px] font-medium text-zinc-400">
                          {audioItems.length} {es ? 'archivos de audio' : 'audio files'}
                          {cachedInViewCount > 0
                            ? ` · ${cachedInViewCount} ${es ? 'en caché' : 'cached'}`
                            : ''}
                        </span>
                        {uncachedInViewCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const uncachedIds = audioItems
                                .filter((f) => !cachedById.has(driveTrackId(f.id)))
                                .map((f) => f.id);
                              const allSelected = uncachedIds.every((id) => selectedIds.has(id));
                              setSelectedIds(allSelected ? new Set() : new Set(uncachedIds));
                            }}
                            className="text-[11px] font-semibold hover:underline"
                            style={{ color: accentColor }}
                          >
                            {selectedIds.size > 0
                              ? es
                                ? 'Quitar selección'
                                : 'Clear selection'
                              : es
                              ? 'Seleccionar todos'
                              : 'Select all'}
                          </button>
                        )}
                      </div>

                      {audioItems.map((file) => {
                        const cachedTrack = cachedById.get(driveTrackId(file.id));
                        const isDownloading = downloadingIds.has(file.id);
                        const isSelected = selectedIds.has(file.id);
                        const ext = getFileExtension(file.name).toUpperCase();
                        const sizeLabel = formatDriveFileSize(file.size);

                        return (
                          <div
                            key={file.id}
                            className={`px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 transition-colors ${
                              isSelected ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {cachedTrack ? (
                                <div className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                                  <CheckCircle2 className="w-4 h-4" />
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toggleSelect(file.id)}
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                                    isSelected
                                      ? 'text-zinc-950 border-transparent'
                                      : 'bg-white/[0.04] border-white/10 text-zinc-400 hover:text-white'
                                  }`}
                                  style={isSelected ? { backgroundColor: accentColor } : undefined}
                                  aria-label={es ? 'Seleccionar archivo' : 'Select file'}
                                >
                                  {isSelected ? (
                                    <Check className="w-4 h-4" />
                                  ) : (
                                    <Music className="w-4 h-4" />
                                  )}
                                </button>
                              )}

                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-white truncate">{file.name}</p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {[ext, sizeLabel, cachedTrack ? (es ? 'En caché sin conexión' : 'Cached offline') : '']
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </div>

                            {cachedTrack ? (
                              onPlayTrack && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPlayTrack(cachedTrack);
                                    onClose();
                                  }}
                                  className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span className="hidden sm:inline">{es ? 'Reproducir' : 'Play'}</span>
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                disabled={isDownloading || Boolean(syncProgress)}
                                onClick={() => void handleDownloadSingle(file)}
                                className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                              >
                                {isDownloading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span className="hidden sm:inline">{es ? 'Caché' : 'Cache'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {nextPageToken && (
                    <div className="pt-2 pb-1 flex justify-center">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() =>
                          void loadFolder(currentFolder.id, {
                            search: activeSearch || undefined,
                            appendPageToken: nextPageToken,
                          })
                        }
                        className="h-9 px-4 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{es ? 'Cargar más' : 'Load more'}</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Action Bar */}
            {selectedIds.size > 0 && !syncProgress && (
              <div className="px-4 py-3 border-t border-white/[0.08] bg-zinc-950/90 flex items-center justify-between gap-3 shrink-0">
                <span className="text-xs font-medium text-zinc-200">
                  {selectedIds.size}{' '}
                  {es
                    ? selectedIds.size === 1
                      ? 'archivo seleccionado'
                      : 'archivos seleccionados'
                    : selectedIds.size === 1
                    ? 'file selected'
                    : 'files selected'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="h-9 px-3 rounded-full text-xs font-semibold text-zinc-300 hover:bg-white/10"
                  >
                    {translate(lang, 'cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadSelected()}
                    className="h-9 px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{es ? 'Descargar en caché' : 'Cache offline'}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
