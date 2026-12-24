import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Minus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { scanAndroidDeviceAudio } from '../lib/androidBridge';
import type { Track } from '../types';

export interface StagedLocalFileEntry {
  file: File;
  relativePath: string;
  folderId?: string;
  rootFolderName?: string;
  fileHandle?: FileSystemFileHandle;
}

interface ExternalFolderPickerModalProps {
  open: boolean;
  es: boolean;
  accentColor: string;
  isAndroidApk: boolean;
  stagedEntries: StagedLocalFileEntry[];
  stagedFolderMeta?: { folderId?: string; name?: string; handle?: FileSystemDirectoryHandle } | null;
  onClearStaged: () => void;
  onPickExternalFolder: () => void;
  onPickExternalFiles: () => void;
  onImportStagedEntries: (
    entries: StagedLocalFileEntry[],
    folderMeta?: { folderId?: string; name?: string; handle?: FileSystemDirectoryHandle } | null
  ) => void;
  onImportMediaStoreTracks: (tracks: Track[]) => void;
  onClose: () => void;
}

interface FolderNode {
  key: string;
  name: string;
  depth: number;
  children: FolderNode[];
  childMap: Map<string, FolderNode>;
  ownAudioCount: number;
  totalAudioCount: number;
  ownCoverCount: number;
  totalCoverCount: number;
  ownLyricsCount: number;
  totalLyricsCount: number;
  ownTrackIds: string[];
  allTrackIds: string[];
  ownStagedIndices: number[];
  allStagedIndices: number[];
  // All companion (non-audio) indices located in this folder
  ownCompanionIndices: number[];
}

const AUDIO_EXT_RX =
  /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$/i;
const IMAGE_EXT_RX = /\.(jpe?g|png|webp|gif|bmp)$/i;
const LYRICS_EXT_RX = /\.(lrc|vtt|srt|txt)$/i;

function isAudioEntry(file: File): boolean {
  if (file.type?.startsWith('audio/')) return true;
  return AUDIO_EXT_RX.test(file.name || '');
}

function isImageEntry(file: File): boolean {
  if (file.type?.startsWith('image/')) return true;
  return IMAGE_EXT_RX.test(file.name || '');
}

function isLyricsEntry(file: File): boolean {
  return LYRICS_EXT_RX.test(file.name || '');
}

function getDirSegmentsFromPath(relativePath?: string, fallbackFolder?: string): string[] {
  const clean = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length > 1) {
    parts.pop(); // strip file name
    return parts;
  }
  if (fallbackFolder) {
    const fParts = String(fallbackFolder)
      .replace(/\\/g, '/')
      .split('/')
      .filter(Boolean);
    if (fParts.length) return fParts;
  }
  return ['Music'];
}

function createNode(key: string, name: string, depth: number): FolderNode {
  return {
    key,
    name,
    depth,
    children: [],
    childMap: new Map(),
    ownAudioCount: 0,
    totalAudioCount: 0,
    ownCoverCount: 0,
    totalCoverCount: 0,
    ownLyricsCount: 0,
    totalLyricsCount: 0,
    ownTrackIds: [],
    allTrackIds: [],
    ownStagedIndices: [],
    allStagedIndices: [],
    ownCompanionIndices: [],
  };
}

function finalizeNode(node: FolderNode): void {
  node.children = Array.from(node.childMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
  node.totalAudioCount = node.ownAudioCount;
  node.totalCoverCount = node.ownCoverCount;
  node.totalLyricsCount = node.ownLyricsCount;
  node.allTrackIds = [...node.ownTrackIds];
  node.allStagedIndices = [...node.ownStagedIndices];
  for (const child of node.children) {
    finalizeNode(child);
    node.totalAudioCount += child.totalAudioCount;
    node.totalCoverCount += child.totalCoverCount;
    node.totalLyricsCount += child.totalLyricsCount;
    node.allTrackIds.push(...child.allTrackIds);
    node.allStagedIndices.push(...child.allStagedIndices);
  }
}

function collectAllFolderKeys(nodes: FolderNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    out.push(n.key);
    if (n.children.length) collectAllFolderKeys(n.children, out);
  }
  return out;
}

function filterTreeByQuery(nodes: FolderNode[], query: string): FolderNode[] {
  if (!query) return nodes;
  const out: FolderNode[] = [];
  for (const n of nodes) {
    const selfMatch = n.name.toLowerCase().includes(query) || n.key.toLowerCase().includes(query);
    const matchingChildren = filterTreeByQuery(n.children, query);
    if (selfMatch || matchingChildren.length > 0) {
      out.push({
        ...n,
        children: selfMatch && matchingChildren.length === 0 ? n.children : matchingChildren,
      });
    }
  }
  return out;
}

function collectDirectAudioKeys(node: FolderNode, out: string[]): void {
  if (node.ownAudioCount > 0) out.push(node.key);
  for (const c of node.children) collectDirectAudioKeys(c, out);
}

function getFolderCheckState(
  node: FolderNode,
  selectedKeys: Set<string>
): 'checked' | 'indeterminate' | 'unchecked' {
  const leafKeys: string[] = [];
  collectDirectAudioKeys(node, leafKeys);
  if (leafKeys.length === 0) {
    return selectedKeys.has(node.key) ? 'checked' : 'unchecked';
  }
  let count = 0;
  for (const k of leafKeys) {
    if (selectedKeys.has(k)) count++;
  }
  if (count === 0) return 'unchecked';
  if (count === leafKeys.length) return 'checked';
  return 'indeterminate';
}

export const ExternalFolderPickerModal: React.FC<ExternalFolderPickerModalProps> = ({
  open,
  es,
  accentColor,
  isAndroidApk,
  stagedEntries,
  stagedFolderMeta,
  onClearStaged,
  onPickExternalFolder,
  onPickExternalFiles,
  onImportStagedEntries,
  onImportMediaStoreTracks,
  onClose,
}) => {
  const [msLoading, setMsLoading] = useState(false);
  const [msPermissionDenied, setMsPermissionDenied] = useState(false);
  const [msTracks, setMsTracks] = useState<Track[]>([]);
  const [query, setQuery] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [selectedFolderKeys, setSelectedFolderKeys] = useState<Set<string>>(() => new Set());
  const lastModeRef = useRef<'staged' | 'mediastore' | null>(null);

  const sourceMode: 'staged' | 'mediastore' =
    stagedEntries.length > 0 ? 'staged' : isAndroidApk ? 'mediastore' : 'staged';

  const loadAndroidMediaStore = useCallback(async () => {
    if (!isAndroidApk) return;
    setMsLoading(true);
    setMsPermissionDenied(false);
    try {
      const res = await scanAndroidDeviceAudio({ requestPermission: true });
      if (!res.granted) {
        setMsPermissionDenied(true);
        setMsTracks([]);
      } else {
        setMsTracks(res.tracks || []);
      }
    } catch {
      setMsPermissionDenied(true);
      setMsTracks([]);
    } finally {
      setMsLoading(false);
    }
  }, [isAndroidApk]);

  useEffect(() => {
    if (!open) return;
    if (isAndroidApk && stagedEntries.length === 0) {
      void loadAndroidMediaStore();
    }
  }, [open, isAndroidApk, stagedEntries.length, loadAndroidMediaStore]);

  const rootNodes = useMemo<FolderNode[]>(() => {
    const virtualRoot = createNode('', '', -1);

    const ensurePath = (segments: string[]): FolderNode => {
      let cur = virtualRoot;
      let pathAcc = '';
      segments.forEach((seg, idx) => {
        pathAcc = pathAcc ? `${pathAcc}/${seg}` : seg;
        let child = cur.childMap.get(seg);
        if (!child) {
          child = createNode(pathAcc, seg, idx);
          cur.childMap.set(seg, child);
        }
        cur = child;
      });
      return cur;
    };

    if (sourceMode === 'staged') {
      stagedEntries.forEach((entry, idx) => {
        const segs = getDirSegmentsFromPath(entry.relativePath, entry.rootFolderName);
        const node = ensurePath(segs);
        if (isAudioEntry(entry.file)) {
          node.ownAudioCount++;
          node.ownStagedIndices.push(idx);
        } else if (isImageEntry(entry.file)) {
          node.ownCoverCount++;
          node.ownCompanionIndices.push(idx);
        } else if (isLyricsEntry(entry.file)) {
          node.ownLyricsCount++;
          node.ownCompanionIndices.push(idx);
        }
      });
    } else {
      msTracks.forEach((tr) => {
        const segs = getDirSegmentsFromPath(tr.relativePath, tr.folder);
        const node = ensurePath(segs);
        node.ownAudioCount++;
        node.ownTrackIds.push(tr.id);
        if (tr.cover && !tr.cover.startsWith('data:image/svg')) {
          node.ownCoverCount++;
        }
      });
    }

    finalizeNode(virtualRoot);
    return virtualRoot.children;
  }, [sourceMode, stagedEntries, msTracks]);

  const allDirectAudioKeys = useMemo(() => {
    const keys: string[] = [];
    for (const n of rootNodes) collectDirectAudioKeys(n, keys);
    return keys;
  }, [rootNodes]);

  const allFolderKeys = useMemo(() => collectAllFolderKeys(rootNodes, []), [rootNodes]);

  const nodeByKey = useMemo(() => {
    const map = new Map<string, FolderNode>();
    const walk = (nodes: FolderNode[]) => {
      for (const n of nodes) {
        map.set(n.key, n);
        walk(n.children);
      }
    };
    walk(rootNodes);
    return map;
  }, [rootNodes]);

  // Pre-select all folders by default when data arrives or switches source (Poweramp/AIMP convenience)
  useEffect(() => {
    if (!open) {
      lastModeRef.current = null;
      return;
    }
    if (allDirectAudioKeys.length > 0 && lastModeRef.current !== sourceMode) {
      lastModeRef.current = sourceMode;
      setSelectedFolderKeys(new Set(allDirectAudioKeys));
      setExpandedKeys(new Set(rootNodes.map((n) => n.key)));
    }
  }, [open, sourceMode, allDirectAudioKeys, rootNodes]);

  const visibleNodes = useMemo(
    () => filterTreeByQuery(rootNodes, query.trim().toLowerCase()),
    [rootNodes, query]
  );

  const selectedSummary = useMemo(() => {
    let folders = 0;
    let tracks = 0;
    let covers = 0;
    let lyrics = 0;
    for (const key of selectedFolderKeys) {
      const node = nodeByKey.get(key);
      if (!node || node.ownAudioCount === 0) continue;
      folders++;
      tracks += node.ownAudioCount;
      covers += node.ownCoverCount;
      lyrics += node.ownLyricsCount;
    }
    return { folders, tracks, covers, lyrics };
  }, [selectedFolderKeys, nodeByKey]);

  const allSelected =
    allDirectAudioKeys.length > 0 &&
    allDirectAudioKeys.every((k) => selectedFolderKeys.has(k));

  const toggleAllFolders = () => {
    if (allSelected) {
      setSelectedFolderKeys(new Set());
    } else {
      setSelectedFolderKeys(new Set(allDirectAudioKeys));
    }
  };

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleExpandAll = () => {
    if (expandedKeys.size >= allFolderKeys.length) {
      setExpandedKeys(new Set(rootNodes.map((n) => n.key)));
    } else {
      setExpandedKeys(new Set(allFolderKeys));
    }
  };

  const toggleNodeSelection = (node: FolderNode) => {
    const leafKeys: string[] = [];
    collectDirectAudioKeys(node, leafKeys);
    if (!leafKeys.length) return;
    const state = getFolderCheckState(node, selectedFolderKeys);
    setSelectedFolderKeys((prev) => {
      const next = new Set(prev);
      if (state === 'checked') {
        leafKeys.forEach((k) => next.delete(k));
      } else {
        leafKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const handleConfirmImport = () => {
    if (sourceMode === 'staged') {
      const chosenIndices = new Set<number>();
      for (const key of selectedFolderKeys) {
        const node = nodeByKey.get(key);
        if (!node) continue;
        node.ownStagedIndices.forEach((idx) => chosenIndices.add(idx));
        // Always bring along companion covers & lyrics from selected folders
        node.ownCompanionIndices.forEach((idx) => chosenIndices.add(idx));
      }
      // Also keep top-level companion images/lyrics if any exist (shared album cover/folder art)
      stagedEntries.forEach((entry, idx) => {
        if ((isImageEntry(entry.file) || isLyricsEntry(entry.file)) && !chosenIndices.has(idx)) {
          const segs = getDirSegmentsFromPath(entry.relativePath, entry.rootFolderName);
          if (segs.length === 1 && selectedFolderKeys.size > 0) {
            chosenIndices.add(idx);
          }
        }
      });
      const chosenEntries = Array.from(chosenIndices)
        .sort((a, b) => a - b)
        .map((idx) => stagedEntries[idx]);
      if (!chosenEntries.length) return;
      onClose();
      onImportStagedEntries(chosenEntries, stagedFolderMeta);
      return;
    }

    const chosenTrackIds = new Set<string>();
    for (const key of selectedFolderKeys) {
      const node = nodeByKey.get(key);
      if (!node) continue;
      node.ownTrackIds.forEach((id) => chosenTrackIds.add(id));
    }
    const chosenTracks = msTracks.filter((tr) => chosenTrackIds.has(tr.id));
    if (!chosenTracks.length) return;
    onClose();
    onImportMediaStoreTracks(chosenTracks);
  };

  const renderNode = (node: FolderNode): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedKeys.has(node.key) || query.trim().length > 0;
    const checkState = getFolderCheckState(node, selectedFolderKeys);
    const padLeft = 10 + Math.min(node.depth, 5) * 18;

    return (
      <div key={node.key}>
        <div
          className="flex items-center gap-2 pr-3 py-2.5 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.09] transition select-none"
          style={{ paddingLeft: `${padLeft}px` }}
        >
          <button
            type="button"
            onClick={() => (hasChildren ? toggleExpand(node.key) : toggleNodeSelection(node))}
            aria-label={hasChildren ? (es ? 'Expandir carpeta' : 'Toggle folder') : node.name}
            className="w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0"
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )
            ) : (
              <span className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleNodeSelection(node)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition"
              style={
                checkState === 'checked' || checkState === 'indeterminate'
                  ? { backgroundColor: accentColor, borderColor: accentColor }
                  : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.28)' }
              }
            >
              {checkState === 'checked' ? (
                <Check className="w-3.5 h-3.5 text-black stroke-[3]" />
              ) : checkState === 'indeterminate' ? (
                <Minus className="w-3.5 h-3.5 text-black stroke-[3]" />
              ) : null}
            </span>

            {hasChildren && isExpanded ? (
              <FolderOpen className="w-4.5 h-4.5 shrink-0" style={{ color: accentColor }} />
            ) : (
              <Folder className="w-4.5 h-4.5 shrink-0 text-zinc-400" />
            )}

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">{node.name}</p>
              {node.depth > 0 && (
                <p className="text-[10px] text-zinc-500 truncate">{node.key}</p>
              )}
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {node.totalCoverCount > 0 && (
              <span
                title={es ? 'Portadas detectadas' : 'Detected covers'}
                className="inline-flex items-center gap-0.5 text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-1.5 py-0.5"
              >
                <ImageIcon className="w-2.5 h-2.5" />
                {node.totalCoverCount}
              </span>
            )}
            {node.totalLyricsCount > 0 && (
              <span
                title={es ? 'Letras externas detectadas' : 'Detected lyrics'}
                className="inline-flex items-center gap-0.5 text-[10px] text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-md px-1.5 py-0.5"
              >
                <FileText className="w-2.5 h-2.5" />
                {node.totalLyricsCount}
              </span>
            )}
            <span className="font-mono-tabular text-[11px] text-zinc-300 bg-white/[0.06] rounded-md px-1.5 py-0.5 min-w-[26px] text-center">
              {node.totalAudioCount}
            </span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="border-l border-white/[0.07] ml-5">
            {node.children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-white/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">
              {es ? 'Carpetas y subcarpetas' : 'Folders & subfolders'}
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {sourceMode === 'staged' && stagedFolderMeta?.name
                ? stagedFolderMeta.name
                : isAndroidApk
                ? es
                  ? 'MediaStore + metadatos ID3, portadas y letras'
                  : 'MediaStore + ID3 tags, covers & lyrics'
                : es
                ? 'Selecciona carpetas externas para importar'
                : 'Select external folders to import'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={es ? 'Cerrar' : 'Close'}
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 py-3 space-y-2.5 border-b border-white/[0.06] bg-zinc-900/50">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={es ? 'Buscar carpeta o subcarpeta…' : 'Search folder or subfolder…'}
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-black/50 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
              />
            </div>

            {isAndroidApk && stagedEntries.length === 0 && (
              <button
                type="button"
                onClick={() => void loadAndroidMediaStore()}
                disabled={msLoading}
                title={es ? 'Reescanear dispositivo' : 'Rescan device'}
                className="h-9 w-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${msLoading ? 'animate-spin' : ''}`} />
              </button>
            )}

            {sourceMode === 'staged' && stagedEntries.length > 0 && isAndroidApk && (
              <button
                type="button"
                onClick={onClearStaged}
                className="h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 shrink-0"
              >
                {es ? 'Teléfono' : 'Device'}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleAllFolders}
              disabled={allDirectAudioKeys.length === 0}
              className="inline-flex items-center gap-2 h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white disabled:opacity-40 transition"
            >
              <span
                className="w-4 h-4 rounded flex items-center justify-center border"
                style={
                  allSelected
                    ? { backgroundColor: accentColor, borderColor: accentColor }
                    : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.3)' }
                }
              >
                {allSelected && <Check className="w-3 h-3 text-black stroke-[3]" />}
              </span>
              <span>
                {allSelected
                  ? es
                    ? 'Ninguna'
                    : 'Clear all'
                  : es
                  ? 'Todas'
                  : 'Select all'}
              </span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] text-zinc-400 truncate font-mono-tabular">
                {selectedSummary.folders} {es ? 'carp.' : 'dir'} · {selectedSummary.tracks}{' '}
                {es ? 'temas' : 'tracks'}
                {selectedSummary.covers > 0 ? ` · ${selectedSummary.covers} img` : ''}
                {selectedSummary.lyrics > 0 ? ` · ${selectedSummary.lyrics} lrc` : ''}
              </span>
              {allFolderKeys.length > 1 && (
                <button
                  type="button"
                  onClick={toggleExpandAll}
                  className="text-[11px] font-medium text-zinc-300 hover:text-white underline underline-offset-2 shrink-0"
                >
                  {expandedKeys.size >= allFolderKeys.length
                    ? es
                      ? 'Contraer'
                      : 'Collapse'
                    : es
                    ? 'Expandir'
                    : 'Expand'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tree Body */}
        <div className="flex-1 overflow-y-auto px-2 py-2 min-h-[220px]">
          {msLoading ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center px-6">
              <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
              <p className="text-sm font-medium text-white">
                {es ? 'Leyendo carpetas del teléfono…' : 'Reading device folders…'}
              </p>
              <p className="text-xs text-zinc-500">
                {es
                  ? 'Analizando MediaStore, ID3 y rutas de subcarpetas'
                  : 'Scanning MediaStore, ID3 and subfolder paths'}
              </p>
            </div>
          ) : msPermissionDenied && sourceMode === 'mediastore' ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center px-6">
              <Folder className="w-10 h-10 text-zinc-600" />
              <p className="text-sm font-semibold text-white">
                {es ? 'Permiso de audio necesario' : 'Audio permission required'}
              </p>
              <p className="text-xs text-zinc-400">
                {es
                  ? 'Concede acceso al almacenamiento para listar tus carpetas o añade archivos manualmente.'
                  : 'Grant storage access to browse your folders or add files manually.'}
              </p>
              <button
                type="button"
                onClick={() => void loadAndroidMediaStore()}
                className="mt-1 px-4 h-9 rounded-xl text-xs font-semibold text-black"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Reintentar permiso' : 'Retry permission'}
              </button>
            </div>
          ) : visibleNodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center px-6">
              <FolderOpen className="w-10 h-10 text-zinc-600" />
              <p className="text-sm font-semibold text-white">
                {query.trim()
                  ? es
                    ? 'Sin carpetas coincidentes'
                    : 'No matching folders'
                  : es
                  ? 'Elige una carpeta externa'
                  : 'Choose an external folder'}
              </p>
              <p className="text-xs text-zinc-400 max-w-xs">
                {query.trim()
                  ? es
                    ? 'Prueba con otro nombre de carpeta.'
                    : 'Try another folder name.'
                  : es
                  ? 'Soporta MP3, FLAC, M4A, OGG, WAV, metadatos ID3, portadas (cover.jpg) y letras externas (.lrc / .txt).'
                  : 'Supports MP3, FLAC, M4A, OGG, WAV, ID3 tags, folder covers (cover.jpg) and sidecar lyrics (.lrc / .txt).'}
              </p>
              {!query.trim() && (
                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={onPickExternalFolder}
                    className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl text-xs font-semibold text-black"
                    style={{ backgroundColor: accentColor }}
                  >
                    <FolderPlus className="w-4 h-4" />
                    {es ? 'Elegir carpeta' : 'Pick folder'}
                  </button>
                  <button
                    type="button"
                    onClick={onPickExternalFiles}
                    className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl text-xs font-semibold text-white bg-white/[0.08] hover:bg-white/[0.14]"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    {es ? 'Archivos' : 'Files'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">{visibleNodes.map((n) => renderNode(n))}</div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-zinc-900/70 space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPickExternalFolder}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 transition"
            >
              <FolderPlus className="w-3.5 h-3.5" style={{ color: accentColor }} />
              {es ? 'Añadir carpeta' : 'Add folder'}
            </button>
            <button
              type="button"
              onClick={onPickExternalFiles}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 transition"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-zinc-300" />
              {es ? 'Añadir archivos' : 'Add files'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={selectedSummary.tracks === 0}
            className="w-full h-11 rounded-2xl text-sm font-bold text-black disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-[0.99]"
            style={{ backgroundColor: accentColor }}
          >
            {es
              ? `Importar en segundo plano (${selectedSummary.tracks})`
              : `Import in background (${selectedSummary.tracks})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
