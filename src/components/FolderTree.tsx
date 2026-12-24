import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  ChevronRight,
  ChevronsDownUp,
  ExternalLink,
  Folder,
  FolderOpen,
  Home,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { RenameItemModal } from './RenameItemModal';
import { LyricoIcon } from './LyricoIcon';
import { autoMatchBatchWithLyrico } from '../lib/lyricoEngine';
import {
  LIBRARY_LABELS_EVENT,
  readLibraryLabels,
  saveLibraryLabel,
  summarizeCollectionCharacteristics,
} from '../lib/libraryLabels';
import { createTapAndLongPressHandlers } from '../lib/touchGuard';
import type { Track } from '../types';

interface FolderTreeProps {
  tracks: Track[];
  es: boolean;
  accentColor: string;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onRemoveTracks: (tracks: Track[]) => void;
}

interface Node {
  name: string;
  path: string[];
  children: Map<string, Node>;
  own: Track[];
  total: Track[];
}

const newNode = (name: string, path: string[]): Node => ({
  name,
  path,
  children: new Map(),
  own: [],
  total: [],
});

function dirSegments(t: Track): string[] {
  const rel = String(t.relativePath || '').replace(/\\/g, '/');
  const parts = rel.split('/').filter(Boolean);
  parts.pop(); // file name
  if (parts.length) return parts;
  return t.folder ? [t.folder] : [];
}

export const FolderTree: React.FC<FolderTreeProps> = ({
  tracks,
  es,
  accentColor,
  onOpenCollection,
  onRemoveTracks,
}) => {
  const [path, setPath] = useState<string[]>([]);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [sortMode, setSortMode] = useState<'name-asc' | 'name-desc' | 'count-desc'>('name-asc');
  const [labels, setLabels] = useState<Record<string, string>>(() => readLibraryLabels());
  const [menuNode, setMenuNode] = useState<Node | null>(null);
  const [renameNode, setRenameNode] = useState<Node | null>(null);

  useEffect(() => {
    const sync = () => setLabels(readLibraryLabels());
    window.addEventListener(LIBRARY_LABELS_EVENT, sync);
    return () => window.removeEventListener(LIBRARY_LABELS_EVENT, sync);
  }, []);

  const getDisplayName = (node: Node) => {
    const key = `ft_${node.path.join('/')}`;
    const custom = labels[key];
    return custom && custom.trim() ? custom.trim() : node.name;
  };

  const root = useMemo(() => {
    const r = newNode('', []);
    for (const t of tracks) {
      if (t.platform !== 'local') continue;
      let node = r;
      node.total.push(t);
      for (const seg of dirSegments(t)) {
        let child = node.children.get(seg);
        if (!child) {
          child = newNode(seg, [...node.path, seg]);
          node.children.set(seg, child);
        }
        node = child;
        node.total.push(t);
      }
      node.own.push(t);
    }
    return r;
  }, [tracks]);

  if (!root.total.length) return null;

  let current = root;
  for (const seg of path) {
    const next = current.children.get(seg);
    if (!next) break;
    current = next;
  }

  const children = [...current.children.values()].sort((a, b) => {
    if (sortMode === 'count-desc' && b.total.length !== a.total.length) {
      return b.total.length - a.total.length;
    }
    const cmp = getDisplayName(a).localeCompare(getDisplayName(b), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    return sortMode === 'name-desc' ? -cmp : cmp;
  });

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'name-asc' ? 'name-desc' : prev === 'name-desc' ? 'count-desc' : 'name-asc'
    );
  };

  const sortLabel =
    sortMode === 'name-asc' ? 'A–Z' : sortMode === 'name-desc' ? 'Z–A' : es ? 'Más' : 'Top';

  const allSelected =
    children.length > 0 && children.every((c) => selectedKeys.has(c.path.join('/')));

  const selectedTracks = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const c of children) {
      if (!selectedKeys.has(c.path.join('/'))) continue;
      for (const t of c.total) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
      }
    }
    return out;
  }, [children, selectedKeys]);

  const toggleSelect = (key: string) => {
    setConfirmBulk(false);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setConfirmBulk(false);
    if (allSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(children.map((c) => c.path.join('/'))));
    }
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelectedKeys(new Set());
    setConfirmBulk(false);
  };

  const [syncingFolderKey, setSyncingFolderKey] = useState<string | null>(null);

  const handleLyricoSync = async (node: Node) => {
    const key = node.path.join('/');
    if (syncingFolderKey === key || !node.total.length) return;
    setSyncingFolderKey(key);
    try {
      await autoMatchBatchWithLyrico(node.total);
    } catch {
      // Ignore
    } finally {
      setSyncingFolderKey(null);
    }
  };

  const menuChars = menuNode ? summarizeCollectionCharacteristics(menuNode.total, es) : null;
  const renameKey = renameNode ? `ft_${renameNode.path.join('/')}` : '';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-white">
          {es ? 'Carpetas indexadas' : 'Indexed folders'}
        </h3>
        {children.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {path.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPath([]);
                  setConfirmKey(null);
                  exitSelect();
                }}
                className="min-h-[32px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
                <span>{es ? 'Contraer' : 'Collapse'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={cycleSort}
              title={es ? 'Ordenar' : 'Sort'}
              className="min-h-[32px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
            >
              <ArrowUpDown className="w-3 h-3" />
              <span>{sortLabel}</span>
            </button>
            <div className="inline-flex rounded-full bg-white/10 border border-white/10 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={es ? 'Vista cuadrícula' : 'Grid view'}
                className={`w-7 h-7 rounded-full flex items-center justify-center ${
                  viewMode === 'grid' ? 'bg-white/20 text-white' : 'text-zinc-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label={es ? 'Vista lista' : 'List view'}
                className={`w-7 h-7 rounded-full flex items-center justify-center ${
                  viewMode === 'list' ? 'bg-white/20 text-white' : 'text-zinc-400'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
            {selectMode ? (
              <>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                >
                  {allSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  <span>{allSelected ? (es ? 'Desmarcar' : 'Clear') : es ? 'Marcar todas' : 'Select all'}</span>
                </button>
                <button
                  type="button"
                  onClick={exitSelect}
                  className="min-w-[32px] min-h-[32px] rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
                  aria-label={es ? 'Cancelar selección' : 'Cancel selection'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setSelectMode(true)}
                className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{es ? 'Seleccionar' : 'Select'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {selectMode && selectedTracks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5">
          <span className="text-xs font-semibold text-rose-200">
            {es
              ? `${selectedKeys.size} carpetas · ${selectedTracks.length} canciones marcadas`
              : `${selectedKeys.size} folders · ${selectedTracks.length} songs selected`}
          </span>
          {confirmBulk ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onRemoveTracks(selectedTracks);
                  exitSelect();
                }}
                className="min-h-[32px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
              >
                {es ? 'Sí, eliminar' : 'Yes, delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulk(false)}
                className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
              >
                {es ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmBulk(true)}
              className="min-h-[32px] px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{es ? `Eliminar (${selectedTracks.length})` : `Delete (${selectedTracks.length})`}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 text-xs text-zinc-400">
        <button
          type="button"
          onClick={() => {
            setPath([]);
            setConfirmKey(null);
            exitSelect();
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 text-zinc-100"
        >
          <Home className="w-3 h-3" />
          {es ? 'Raíz' : 'Root'}
        </button>
        {path.map((seg, i) => {
          const crumbKey = `ft_${path.slice(0, i + 1).join('/')}`;
          const crumbLabel = labels[crumbKey]?.trim() || seg;
          return (
            <React.Fragment key={`${i}_${seg}`}>
              <ChevronRight className="w-3 h-3" />
              <button
                type="button"
                onClick={() => {
                  setPath(path.slice(0, i + 1));
                  setConfirmKey(null);
                  exitSelect();
                }}
                className="px-2 py-1 rounded-full bg-white/10 text-zinc-100 max-w-[40vw] truncate"
              >
                {crumbLabel}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
        {children.map((child) => {
          const key = child.path.join('/');
          const displayName = getDisplayName(child);
          const checked = selectedKeys.has(key);

          const openFolder = () => {
            if (selectMode) {
              toggleSelect(key);
            } else if (child.children.size > 0) {
              setPath(child.path);
            } else {
              onOpenCollection({ kind: 'folder', title: displayName, tracks: child.total });
            }
          };

          const gestureProps = createTapAndLongPressHandlers(
            openFolder,
            () => {
              if (!selectMode) {
                setConfirmKey(null);
                setMenuNode(child);
              }
            }
          );

          if (viewMode === 'grid') {
            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                {...gestureProps}
                className={`rounded-xl border px-3 py-2.5 flex items-center gap-2 transition-colors cursor-pointer select-none ${
                  checked
                    ? 'bg-rose-500/12 border-rose-500/40'
                    : 'bg-zinc-900/75 border-white/10 hover:border-white/20'
                }`}
              >
                {selectMode ? (
                  <span className="shrink-0 text-rose-400">
                    {checked ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4 text-zinc-500" />
                    )}
                  </span>
                ) : (
                  <Folder
                    className="w-5 h-5 shrink-0"
                    style={{
                      color: child.children.size > 0 ? accentColor : '#a1a1aa',
                      fill: child.children.size > 0 ? `${accentColor}33` : 'rgba(161,161,170,0.25)',
                    }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                  <p className="text-[10px] text-zinc-400 truncate font-mono-tabular">
                    {child.total.length}
                    {child.children.size > 0 ? ` · ${child.children.size} sub.` : ''}
                  </p>
                </div>
                {!selectMode && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleLyricoSync(child);
                      }}
                      className={`w-7 h-7 rounded-full hover:bg-emerald-500/15 flex items-center justify-center shrink-0 transition-colors ${
                        syncingFolderKey === child.path.join('/')
                          ? 'text-emerald-300 animate-spin'
                          : 'text-zinc-500 hover:text-emerald-300'
                      }`}
                      aria-label="Lyrico · Sincronizar carátulas y letras"
                      title="Lyrico · Sincronizar carátulas y letras"
                    >
                      <LyricoIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmKey(null);
                        setMenuNode(child);
                      }}
                      className="w-7 h-7 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                      aria-label={es ? `Opciones de ${displayName}` : `Options for ${displayName}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              {...gestureProps}
              className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-2.5 transition-colors cursor-pointer select-none ${
                checked
                  ? 'bg-rose-500/10 border-rose-500/40'
                  : 'bg-zinc-900/75 border-white/10 hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
                {selectMode ? (
                  <span className="shrink-0 text-rose-400">
                    {checked ? (
                      <CheckSquare className="w-5 h-5" />
                    ) : (
                      <Square className="w-5 h-5 text-zinc-500" />
                    )}
                  </span>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <Folder className="w-5 h-5 text-white fill-white/80" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                  <p className="text-xs text-zinc-400 truncate">
                    {child.total.length} {es ? 'pistas' : 'tracks'}
                    {child.children.size > 0 &&
                      ` · ${child.children.size} ${es ? 'subcarpetas' : 'subfolders'}`}
                  </p>
                </div>
              </div>

              {!selectMode && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleLyricoSync(child);
                    }}
                    className={`w-9 h-9 rounded-full hover:bg-emerald-500/15 flex items-center justify-center shrink-0 transition-colors ${
                      syncingFolderKey === child.path.join('/')
                        ? 'text-emerald-300 animate-spin'
                        : 'text-zinc-400 hover:text-emerald-300'
                    }`}
                    aria-label="Lyrico · Sincronizar carátulas y letras"
                    title="Lyrico · Sincronizar carátulas y letras"
                  >
                    <LyricoIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmKey(null);
                      setMenuNode(child);
                    }}
                    className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                    aria-label={es ? `Opciones de ${displayName}` : `Options for ${displayName}`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {current.own.length > 0 && (
        <button
          type="button"
          onClick={() =>
            onOpenCollection({
              kind: 'folder',
              title: current.name ? getDisplayName(current) : es ? 'Biblioteca' : 'Library',
              tracks: current.own,
            })
          }
          className="w-full rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {es ? 'Pistas en esta carpeta' : 'Tracks in this folder'}
            </p>
            <p className="text-xs text-zinc-400">
              {current.own.length} {es ? 'pistas' : 'tracks'}
            </p>
          </div>
        </button>
      )}

      {/* Folder Options & Characteristics Sheet */}
      {menuNode && menuChars && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => {
            setMenuNode(null);
            setConfirmKey(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 pb-2.5 border-b border-white/10">
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
                <Folder className="w-6 h-6" style={{ color: accentColor }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{getDisplayName(menuNode)}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {menuNode.path.join(' / ')}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                    {menuChars.trackCount} {es ? 'pistas' : 'tracks'}
                  </span>
                  {menuNode.children.size > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                      {menuNode.children.size} {es ? 'subcarpetas' : 'subfolders'}
                    </span>
                  )}
                  {menuChars.totalDurationLabel && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                      {menuChars.totalDurationLabel}
                    </span>
                  )}
                  {menuChars.totalSizeLabel && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-semibold text-zinc-200 font-mono-tabular">
                      {menuChars.totalSizeLabel}
                    </span>
                  )}
                  {menuChars.codecSummary.map((c) => (
                    <span
                      key={c}
                      className="px-2 py-0.5 rounded-md bg-sky-500/15 text-[10px] font-bold text-sky-300 font-mono-tabular"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuNode(null);
                  setConfirmKey(null);
                }}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {menuNode.children.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  const nextPath = menuNode.path;
                  setMenuNode(null);
                  setPath(nextPath);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
              >
                <FolderOpen className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span>{es ? 'Explorar subcarpetas' : 'Browse subfolders'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const target = menuNode;
                setMenuNode(null);
                onOpenCollection({
                  kind: 'folder',
                  title: getDisplayName(target),
                  tracks: target.total,
                });
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0 text-zinc-300" />
              <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const target = menuNode;
                setMenuNode(null);
                void handleLyricoSync(target);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-emerald-500/10 text-sm font-medium text-emerald-300 flex items-center gap-3 text-left transition-colors"
            >
              <LyricoIcon className="w-4 h-4 shrink-0 text-emerald-300" />
              <span>{es ? 'Lyrico · Sincronizar carátulas y letras' : 'Lyrico · Sync covers & lyrics'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const target = menuNode;
                setMenuNode(null);
                setRenameNode(target);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <Pencil className="w-4 h-4 shrink-0 mix-neon-icon" />
              <span>{es ? 'Cambiar nombre de carpeta' : 'Rename folder'}</span>
            </button>

            {confirmKey === menuNode.path.join('/') ? (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30">
                <span className="text-xs font-semibold text-rose-200">
                  {es
                    ? `¿Eliminar ${menuNode.total.length} pistas?`
                    : `Remove ${menuNode.total.length} tracks?`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = menuNode;
                      const key = target.path.join('/');
                      onRemoveTracks(target.total);
                      setMenuNode(null);
                      setConfirmKey(null);
                      setPath((p) => (p.join('/').startsWith(key) ? p.slice(0, target.path.length - 1) : p));
                    }}
                    className="min-h-[32px] px-3 rounded-full bg-rose-500 text-xs font-bold text-white"
                  >
                    {es ? 'Sí' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmKey(null)}
                    className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
                  >
                    {es ? 'No' : 'No'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmKey(menuNode.path.join('/'))}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{es ? 'Eliminar carpeta de biblioteca' : 'Remove folder from library'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      <RenameItemModal
        isOpen={Boolean(renameNode)}
        es={es}
        title={es ? 'Cambiar nombre de carpeta' : 'Rename folder'}
        description={
          es
            ? 'La carpeta conserva todas sus subcarpetas, pistas y ubicación original.'
            : 'The folder keeps all its subfolders, tracks, and original location.'
        }
        initialValue={renameNode ? getDisplayName(renameNode) : ''}
        placeholder={renameNode?.name}
        accentColor={accentColor}
        canRestore={Boolean(renameKey && labels[renameKey])}
        onRestore={() => {
          if (renameKey) setLabels(saveLibraryLabel(renameKey, ''));
          setRenameNode(null);
        }}
        onSave={(next) => {
          if (renameKey) setLabels(saveLibraryLabel(renameKey, next));
          setRenameNode(null);
        }}
        onClose={() => setRenameNode(null)}
      />
    </div>
  );
};
