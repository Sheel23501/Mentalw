import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
// import { getAnalytics } from "firebase/analytics"; // Analytics import from previous config

// Config is read from Vite env vars (see .env.example). The web apiKey is not a
// secret, but it must be HTTP-referrer restricted in the Google Cloud console.
// Fallbacks keep the non-secret project identifiers for project trucare-76365.
const env = import.meta.env;

// Local Firebase emulators (step 1.6): `npm run emulators`, then VITE_USE_FIREBASE_EMULATORS=true
// and VITE_FIREBASE_PROJECT_ID=demo-trucare in .env.local. Never touches production.
const useEmulators = env.VITE_USE_FIREBASE_EMULATORS === 'true';

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || (useEmulators ? 'demo-api-key' : ''),
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'trucare-76365.firebaseapp.com',
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'https://trucare-76365-default-rtdb.firebaseio.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'trucare-76365',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'trucare-76365.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '900286609052',
  appId: env.VITE_FIREBASE_APP_ID || '1:900286609052:web:0e8f8820c7c5645c309f59',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-ZMC4N9PLZC',
};

if (!firebaseConfig.apiKey) {
  console.warn('[TruCare] VITE_FIREBASE_API_KEY is not set. Sign-in will fail. Copy .env.example to .env and fill it in.');
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  console.info('[TruCare] Using local Firebase emulators (auth :9099, firestore :8080, storage :9199)');
}
// const analytics = getAnalytics(app); // Analytics initialization from previous config

export default app; 
