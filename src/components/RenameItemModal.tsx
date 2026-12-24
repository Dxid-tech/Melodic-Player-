import React, { useEffect, useState } from 'react';
import { Pencil, X } from 'lucide-react';

interface RenameItemModalProps {
  isOpen: boolean;
  es: boolean;
  title: string;
  description?: string;
  initialValue: string;
  placeholder?: string;
  accentColor: string;
  canRestore?: boolean;
  onRestore?: () => void;
  onSave: (nextValue: string) => void;
  onClose: () => void;
}

export const RenameItemModal: React.FC<RenameItemModalProps> = ({
  isOpen,
  es,
  title,
  description,
  initialValue,
  placeholder,
  accentColor,
  canRestore = false,
  onRestore,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    if (isOpen) setDraft(initialValue);
  }, [isOpen, initialValue]);

  if (!isOpen) return null;

  const commit = () => {
    onSave(draft);
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-[#141417]/95 border border-white/15 p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-4 h-4 shrink-0 mix-neon-icon" />
            <h3 className="font-display text-base font-bold text-white truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
            aria-label={es ? 'Cerrar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {description && <p className="text-xs text-zinc-400 leading-relaxed">{description}</p>}

        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') onClose();
          }}
          placeholder={placeholder}
          className="w-full h-11 px-3.5 rounded-xl bg-black/60 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
          autoFocus
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {canRestore && onRestore ? (
            <button
              type="button"
              onClick={onRestore}
              className="text-xs font-semibold text-zinc-400 hover:text-white"
            >
              {es ? 'Restaurar original' : 'Restore original'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/10 text-xs font-semibold text-zinc-200 hover:bg-white/15"
            >
              {es ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={commit}
              className="min-h-[38px] px-4 rounded-xl text-xs font-bold text-black"
              style={{ backgroundColor: accentColor }}
            >
              {es ? 'Guardar' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
