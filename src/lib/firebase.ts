import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let connectionTested = false;

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function getFirebaseAppSafe(): FirebaseApp | null {
  if (cachedApp) return cachedApp;
  try {
    cachedApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
    return cachedApp;
  } catch (err) {
    console.warn('[Melodic] Firebase App initialization skipped:', err);
    return null;
  }
}

export function getFirebaseAuthSafe(): Auth | null {
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseAppSafe();
  if (!app) return null;
  try {
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch (err) {
    console.warn('[Melodic] Firebase Auth initialization skipped:', err);
    return null;
  }
}

export function getFirestoreDbSafe(): Firestore | null {
  if (cachedDb) return cachedDb;
  const app = getFirebaseAppSafe();
  if (!app) return null;
  try {
    const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
    cachedDb = dbId ? getFirestore(app, dbId) : getFirestore(app);
    return cachedDb;
  } catch (err) {
    console.warn('[Melodic] Firestore initialization skipped:', err);
    return null;
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = getFirebaseAuthSafe();
  const user = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid,
      email: user?.email,
      emailVerified: user?.emailVerified,
      isAnonymous: user?.isAnonymous,
      tenantId: user?.tenantId,
      providerInfo:
        user?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  const code = (error as { code?: string })?.code || '';
  return code === 'resource-exhausted' || /quota exceeded|resource-exhausted/i.test(msg);
}

export function getQuotaExceededMessage(es: boolean): string {
  const projectId = String((firebaseConfig as { projectId?: string }).projectId || '').trim();
  const url = projectId
    ? `https://console.firebase.google.com/project/${projectId}/usage`
    : 'https://console.firebase.google.com/';
  return es
    ? `Se alcanzó el límite gratuito diario de Firestore. Revisa tu plan en Firebase Console: ${url}`
    : `Daily Firestore free quota reached. Check your plan in Firebase Console: ${url}`;
}

export function testConnection(): void {
  if (connectionTested || typeof window === 'undefined') return;
  const db = getFirestoreDbSafe();
  if (!db) return;
  connectionTested = true;
  void getDocFromServer(doc(db, 'test', 'connection')).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    // Skip logging for permission-denied or missing doc since default-deny rules block test/connection
  });
}
