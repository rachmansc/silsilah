import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import bundledFirebaseConfig from '../../firebase-applet-config.json';

const readEnv = (value: string | undefined): string =>
  typeof value === 'string' ? value.trim() : '';

const isValidApiKey = (v: string) => /^AIza[0-9A-Za-z_-]{20,}$/.test(v);
const isValidDomain = (v: string) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(v);
const isValidSenderId = (v: string) => /^\d{6,}$/.test(v);
const isValidAppId = (v: string) => /^\d+:\d+:web:[0-9a-f]+$/i.test(v);

const envProjectId = readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envApiKey = readEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const envAuthDomain = readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
const envStorageBucket = readEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const envMessagingSenderId = readEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const envAppId = readEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const envDatabaseId = readEnv(import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID);

const useCustomProjectEnv =
  Boolean(envProjectId) &&
  envProjectId !== bundledFirebaseConfig.projectId &&
  isValidApiKey(envApiKey) &&
  isValidDomain(envAuthDomain) &&
  isValidAppId(envAppId);

const firebaseConfig = useCustomProjectEnv
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      storageBucket: isValidDomain(envStorageBucket)
        ? envStorageBucket
        : `${envProjectId}.firebasestorage.app`,
      messagingSenderId: isValidSenderId(envMessagingSenderId) ? envMessagingSenderId : '',
      appId: envAppId,
    }
  : {
      apiKey: isValidApiKey(envApiKey) ? envApiKey : bundledFirebaseConfig.apiKey,
      authDomain: isValidDomain(envAuthDomain) ? envAuthDomain : bundledFirebaseConfig.authDomain,
      projectId: bundledFirebaseConfig.projectId,
      storageBucket: isValidDomain(envStorageBucket)
        ? envStorageBucket
        : bundledFirebaseConfig.storageBucket,
      messagingSenderId: isValidSenderId(envMessagingSenderId)
        ? envMessagingSenderId
        : bundledFirebaseConfig.messagingSenderId,
      appId: isValidAppId(envAppId) ? envAppId : bundledFirebaseConfig.appId,
    };

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback to default persistence if browser blocks local persistence
});

const firestoreDatabaseId = useCustomProjectEnv
  ? envDatabaseId && envDatabaseId !== envProjectId
    ? envDatabaseId
    : undefined
  : envDatabaseId && envDatabaseId !== firebaseConfig.projectId
    ? envDatabaseId
    : bundledFirebaseConfig.firestoreDatabaseId;

function createFirestoreInstance() {
  if (typeof window !== 'undefined') {
    try {
      return firestoreDatabaseId
        ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, firestoreDatabaseId)
        : initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
    } catch {
      // Fall back to existing Firestore instance on hot reload / duplicate init
    }
  }
  return firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
}

export const db = createFirestoreInstance();

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Retry once after long-polling auto-detection / network wake-up finishes
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}
testConnection();

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('openid');
googleAuthProvider.addScope('email');
googleAuthProvider.addScope('profile');
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

export const firebaseProjectId = firebaseConfig.projectId;

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithGoogleRedirect = () => signInWithRedirect(auth, googleAuthProvider);
export const completeGoogleRedirectSignIn = () => getRedirectResult(auth);
export const logOut = () => signOut(auth);

export interface ParsedAuthError {
  code: string;
  message: string;
  canUseRedirect: boolean;
  unauthorizedDomain?: string;
}

export function parseGoogleAuthError(error: unknown): ParsedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      code,
      unauthorizedDomain: host,
      canUseRedirect: false,
      message: `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan domain ini pada menu Authorized Domains di Firebase Console (project: ${firebaseProjectId}).`,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return {
      code,
      canUseRedirect: true,
      message:
        'Popup masuk Google diblokir oleh browser Anda. Gunakan tombol "Masuk Tanpa Popup" di bawah agar langsung diarahkan ke halaman Google.',
    };
  }

  if (code === 'auth/popup-closed-by-user') {
    return {
      code,
      canUseRedirect: true,
      message: 'Jendela masuk Google ditutup sebelum selesai. Silakan klik tombol masuk lagi.',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      canUseRedirect: false,
      message: 'Koneksi internet terganggu saat menghubungi layanan Google. Periksa jaringan Anda lalu coba lagi.',
    };
  }

  return {
    code,
    canUseRedirect: true,
    message:
      error instanceof Error
        ? error.message
        : 'Gagal masuk dengan akun Google. Silakan coba lagi.',
  };
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
