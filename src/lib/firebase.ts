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
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import bundledFirebaseConfig from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || bundledFirebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || bundledFirebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || bundledFirebaseConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || bundledFirebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || bundledFirebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || bundledFirebaseConfig.appId,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback to default persistence if browser blocks local persistence
});

const firestoreDatabaseId =
  import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
  (firebaseConfig.projectId === bundledFirebaseConfig.projectId
    ? bundledFirebaseConfig.firestoreDatabaseId
    : undefined);

export const db = firestoreDatabaseId
  ? getFirestore(app, firestoreDatabaseId)
  : getFirestore(app);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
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
