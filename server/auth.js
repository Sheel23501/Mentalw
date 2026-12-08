// Server-side user verification (step 1.5).
// Verifies Firebase ID tokens with the Admin SDK and exposes:
//   requireAuth  - Express middleware: 401 unless a valid "Authorization: Bearer <idToken>" is present
//   socketAuth   - Socket.IO middleware: rejects the handshake unless auth.token is a valid ID token
// Credentials: FIREBASE_SERVICE_ACCOUNT_PATH (a service-account JSON file) when available.
// Without it the SDK is initialised with the project id only, which is enough to verify
// ID tokens against Google's public keys (no Firestore/Auth admin calls are made here).
// Tokens are never logged.

import fs from 'fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const DEFAULT_PROJECT_ID = 'trucare-76365'; // not a secret; same fallback as src/config/firebase.js

const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '';

let credentialSource = 'project id only';
if (getApps().length === 0) {
  let credential;
  if (serviceAccountPath) {
    try {
      credential = cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8')));
      credentialSource = 'service account file';
    } catch (err) {
      console.warn(`⚠️  Could not load FIREBASE_SERVICE_ACCOUNT_PATH (${err.code || err.message}); verifying tokens with project id only`);
    }
  }
  initializeApp(credential ? { credential, projectId } : { projectId });
}

export const describeAuth = () => `Firebase Admin: project ${projectId} (${credentialSource})`;

export const verifyIdToken = (token) => getAuth().verifyIdToken(token);

const extractBearer = (header) => {
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.trim().split(/\s+/);
  return scheme && scheme.toLowerCase() === 'bearer' && token ? token : null;
};

const userFromDecoded = (decoded) => ({
  uid: decoded.uid,
  email: decoded.email || null,
  name: decoded.name || null,
});

const authFailure = (err) => {
  const code = err?.code || '';
  if (code === 'auth/id-token-expired') return { code: 'TOKEN_EXPIRED', error: 'Session expired, please sign in again' };
  return { code: 'TOKEN_INVALID', error: 'Invalid sign-in token' };
};

/** Express middleware factory; `verify` is injectable for tests. */
export const createRequireAuth = (verify = verifyIdToken) => async (req, res, next) => {
  const token = extractBearer(req.headers.authorization);
  if (!token) return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Sign in required' });
  try {
    req.user = userFromDecoded(await verify(token));
    return next();
  } catch (err) {
    return res.status(401).json({ success: false, ...authFailure(err) });
  }
};

/** Socket.IO middleware factory; token comes from the handshake `auth.token` field. */
export const createSocketAuth = (verify = verifyIdToken) => async (socket, next) => {
  const token = socket.handshake?.auth?.token || extractBearer(socket.handshake?.headers?.authorization);
  if (!token) return next(new Error('Sign in required'));
  try {
    socket.data.user = userFromDecoded(await verify(token));
    return next();
  } catch (err) {
    return next(new Error(authFailure(err).error));
  }
};

export const requireAuth = createRequireAuth();
export const socketAuth = createSocketAuth();
