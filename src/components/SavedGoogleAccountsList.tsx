import React, { useEffect, useState } from 'react';
import { Check, UserPlus, X } from 'lucide-react';
import {
  loadSavedGoogleAccounts,
  removeSavedGoogleAccount,
  SAVED_GOOGLE_ACCOUNTS_EVENT,
  type SavedGoogleAccount,
} from '../lib/googleAuth';

interface SavedGoogleAccountsListProps {
  es: boolean;
  activeEmail?: string | null;
  busy?: boolean;
  accentColor?: string;
  onSelectAccount: (email: string) => void;
  onAddAccount: () => void;
  showAddWhenEmpty?: boolean;
}

export const SavedGoogleAccountsList: React.FC<SavedGoogleAccountsListProps> = ({
  es,
  activeEmail,
  busy = false,
  accentColor = '#f59e0b',
  onSelectAccount,
  onAddAccount,
  showAddWhenEmpty = true,
}) => {
  const [accounts, setAccounts] = useState<SavedGoogleAccount[]>(() => loadSavedGoogleAccounts());

  useEffect(() => {
    const sync = () => setAccounts(loadSavedGoogleAccounts());
    sync();
    window.addEventListener(SAVED_GOOGLE_ACCOUNTS_EVENT, sync);
    return () => window.removeEventListener(SAVED_GOOGLE_ACCOUNTS_EVENT, sync);
  }, []);

  const activeNorm = String(activeEmail || '').trim().toLowerCase();
  const visibleAccounts = accounts;

  if (!visibleAccounts.length && !showAddWhenEmpty) return null;

  return (
    <div className="rounded-xl bg-zinc-950/60 border border-white/10 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {es ? 'Cuentas guardadas' : 'Saved accounts'}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={onAddAccount}
          className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white transition-colors disabled:opacity-50"
        >
          <UserPlus className="w-3 h-3 shrink-0" />
          <span>{es ? 'Añadir cuenta' : 'Add account'}</span>
        </button>
      </div>

      {visibleAccounts.length > 0 && (
        <div className="space-y-1.5">
          {visibleAccounts.map((acc) => {
            const isActive = Boolean(activeNorm && acc.email.toLowerCase() === activeNorm);
            const initial = (acc.name || acc.email || 'G').trim().charAt(0).toUpperCase() || 'G';
            return (
              <div
                key={acc.email}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 border transition-colors ${
                  isActive
                    ? 'bg-emerald-500/10 border-emerald-400/25'
                    : 'bg-zinc-900/70 border-white/5 hover:border-white/15'
                }`}
              >
                <button
                  type="button"
                  disabled={busy || isActive}
                  onClick={() => onSelectAccount(acc.email)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left disabled:cursor-default"
                >
                  {acc.photoUrl ? (
                    <img
                      src={acc.photoUrl}
                      alt={acc.name || acc.email}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-zinc-950 shrink-0"
                      style={{ backgroundColor: isActive ? '#34d399' : accentColor }}
                    >
                      {initial}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">
                      {acc.name || acc.email.split('@')[0]}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">{acc.email}</p>
                  </div>
                </button>
                {isActive ? (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 shrink-0 pr-1"
                    title={es ? 'Cuenta activa' : 'Active account'}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{es ? 'Activa' : 'Active'}</span>
                  </span>
                ) : (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectAccount(acc.email)}
                      className="px-2 h-6 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-semibold text-white disabled:opacity-50"
                    >
                      {es ? 'Usar' : 'Switch'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removeSavedGoogleAccount(acc.email)}
                      aria-label={es ? `Quitar ${acc.email}` : `Remove ${acc.email}`}
                      className="w-6 h-6 rounded-md hover:bg-white/10 flex items-center justify-center text-zinc-500 hover:text-rose-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
