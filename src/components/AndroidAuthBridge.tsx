import React, { useCallback, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  type UserCredential,
} from 'firebase/auth';
import { getFirebaseAuthSafe } from '../lib/firebase';
import { GOOGLE_DRIVE_SCOPE, GOOGLE_GMAIL_SCOPE, GOOGLE_YOUTUBE_SCOPE } from '../lib/googleAuth';

function buildProvider(scopeMode: 'basic' | 'youtube' | 'gmail' | 'drive'): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  if (scopeMode === 'youtube') p.addScope(GOOGLE_YOUTUBE_SCOPE);
  else if (scopeMode === 'gmail') p.addScope(GOOGLE_GMAIL_SCOPE);
  else if (scopeMode === 'drive') p.addScope(GOOGLE_DRIVE_SCOPE);
  p.setCustomParameters({ prompt: 'select_account' });
  return p;
}

export const AndroidAuthBridge: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const nonce = params.get('nonce') || '';
  const wantYt = params.get('yt') === '1';
  const rawScope = params.get('scope') || '';
  const scopeMode: 'basic' | 'youtube' | 'gmail' | 'drive' = wantYt
    ? 'youtube'
    : rawScope === 'gmail'
    ? 'gmail'
    : rawScope === 'drive'
    ? 'drive'
    : 'basic';
  const es = (params.get('lang') || 'es').toLowerCase().startsWith('es');

  const [busy, setBusy] = useState(true);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finishWithResult = useCallback(
    async (result: UserCredential, hasYouTubeScope: boolean) => {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken || '';
      const idToken = credential?.idToken || '';
      if (!accessToken) {
        throw new Error(es ? 'Google no devolvió el token de acceso.' : 'Missing Google access token.');
      }
      await fetch('/google-auth-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nonce,
          ok: true,
          accessToken,
          idToken,
          email: result.user.email || '',
          name: result.user.displayName || '',
          photoUrl: result.user.photoURL || '',
          hasYouTubeScope,
        }),
      });
      setDone(true);
      setBusy(false);
      window.location.href = 'app.melodic.player://oauth-done';
    },
    [es, nonce]
  );

  useEffect(() => {
    let active = true;
    const auth = getFirebaseAuthSafe();
    if (!auth) {
      setBusy(false);
      return () => {
        active = false;
      };
    }
    getRedirectResult(auth)
      .then(async (result) => {
        if (!active) return;
        if (result?.user) {
          await finishWithResult(result, wantYt);
        } else {
          setBusy(false);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setBusy(false);
        setError(err instanceof Error ? err.message : null);
      });
    return () => {
      active = false;
    };
  }, [finishWithResult, wantYt]);

  const handleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const auth = getFirebaseAuthSafe();
      if (!auth) {
        throw new Error(
          es
            ? 'Firebase Authentication no está disponible en este entorno.'
            : 'Firebase Authentication is not available in this environment.'
        );
      }
      const primaryProvider = buildProvider(scopeMode);
      try {
        const result = await signInWithPopup(auth, primaryProvider);
        await finishWithResult(result, scopeMode === 'youtube');
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (scopeMode !== 'basic' && (code === 'auth/invalid-credential' || code === 'auth/invalid-oauth-provider')) {
          const basicProvider = buildProvider('basic');
          try {
            const basicRes = await signInWithPopup(auth, basicProvider);
            await finishWithResult(basicRes, false);
            return;
          } catch (basicErr: unknown) {
            const basicCode = (basicErr as { code?: string })?.code || '';
            if (basicCode === 'auth/popup-blocked' || basicCode === 'auth/operation-not-supported-in-this-environment') {
              await signInWithRedirect(auth, basicProvider);
              return;
            }
            throw basicErr;
          }
        }
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          await signInWithRedirect(auth, primaryProvider);
          return;
        }
        throw err;
      }
    } catch (err: unknown) {
      setBusy(false);
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(es ? 'Inicio de sesión cancelado.' : 'Sign-in cancelled.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : es
            ? 'No se pudo completar el inicio de sesión con Google.'
            : 'Could not complete Google sign-in.'
        );
      }
    }
  };

  const handleCancel = async () => {
    try {
      await fetch('/google-auth-cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce }),
      });
    } catch {
      // Ignore cancel notification failure
    }
    window.location.href = 'app.melodic.player://oauth-done';
  };

  return (
    <div className="min-h-screen bg-[#070708] text-zinc-100 flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-3xl bg-zinc-900/90 border border-white/10 p-6 space-y-5 shadow-2xl text-center">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Melodic</p>
          <h1 className="font-display text-xl font-bold text-white">
            {done
              ? es
                ? 'Sesión conectada'
                : 'Account connected'
              : scopeMode === 'youtube'
              ? es
                ? 'Conectar YouTube Music'
                : 'Connect YouTube Music'
              : scopeMode === 'gmail'
              ? es
                ? 'Conectar Gmail'
                : 'Connect Gmail'
              : scopeMode === 'drive'
              ? es
                ? 'Conectar Google Drive'
                : 'Connect Google Drive'
              : es
              ? 'Conectar cuenta Google'
              : 'Connect Google account'}
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {done
              ? es
                ? 'Vuelve a la app para continuar con la sincronización.'
                : 'Return to the app to continue syncing.'
              : es
              ? 'Inicia sesión en el navegador seguro del sistema y volverás automáticamente a Melodic.'
              : 'Sign in with your system browser and return automatically to Melodic.'}
          </p>
        </div>

        {done ? (
          <a
            href="app.melodic.player://oauth-done"
            className="w-full h-11 px-4 rounded-xl bg-amber-400 text-zinc-950 font-semibold text-sm flex items-center justify-center"
          >
            {es ? 'Volver a Melodic' : 'Return to Melodic'}
          </a>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSignIn()}
              className="w-full h-11 px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <span>
                {busy
                  ? es
                    ? 'Conectando…'
                    : 'Connecting…'
                  : es
                  ? 'Continuar con Google'
                  : 'Continue with Google'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="w-full h-10 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs"
            >
              {es ? 'Cancelar y volver' : 'Cancel & go back'}
            </button>
          </div>
        )}

        {error && <p className="text-xs text-rose-400">{error}</p>}
      </div>
    </div>
  );
};
