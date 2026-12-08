// Shared Firebase Admin SDK setup (steps 1.5-1.6). Import after dotenv has loaded.
// Credentials: FIREBASE_SERVICE_ACCOUNT_PATH (service-account JSON) when available.
// Without it the app is initialised with the project id only: enough to verify ID
// tokens, but Admin API calls (custom claims, Firestore) then need the emulators
// (FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST) or real credentials.

import fs from 'fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const DEFAULT_PROJECT_ID = 'trucare-76365'; // not a secret; same fallback as src/config/firebase.js

export const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '';

let credentialSource = 'project id only';
if (getApps().length === 0) {
  let credential;
  if (serviceAccountPath) {
    try {
      credential = cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8')));
      credentialSource = 'service account file';
    } catch (err) {
      console.warn(`⚠️  Could not load FIREBASE_SERVICE_ACCOUNT_PATH (${err.code || err.message}); using project id only`);
    }
  }
  initializeApp(credential ? { credential, projectId } : { projectId });
}

/**
 * Whether Admin API calls (custom claims, Firestore) can work at all. Checked before such
 * calls because the Firestore client throws an un-awaited rejection when it finds no
 * credentials. True with a service-account file, both emulators, GOOGLE_APPLICATION_CREDENTIALS,
 * or FIREBASE_ADMIN_USE_ADC=true (hosting on Google Cloud, where the metadata server provides credentials).
 */
export const adminApisAvailable = () =>
  credentialSource === 'service account file' ||
  Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST) ||
  Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
  process.env.FIREBASE_ADMIN_USE_ADC === 'true';

export const usingEmulators = () => Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST);

export const describeAdmin = () => {
  const emu = [];
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) emu.push(`auth@${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
  if (process.env.FIRESTORE_EMULATOR_HOST) emu.push(`firestore@${process.env.FIRESTORE_EMULATOR_HOST}`);
  const admin = adminApisAvailable() ? 'admin APIs available' : 'admin APIs unavailable: role sign-up returns 503';
  return `Firebase Admin: project ${projectId} (${credentialSource}${emu.length ? `; emulators: ${emu.join(', ')}` : ''}; ${admin})`;
};

export const adminAuth = () => getAuth();
export const adminDb = () => getFirestore();
