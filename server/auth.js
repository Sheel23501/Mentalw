// Server-side user verification (step 1.5).
// Verifies Firebase ID tokens with the Admin SDK and exposes:
//   requireAuth  - Express middleware: 401 unless a valid "Authorization: Bearer <idToken>" is present
//   socketAuth   - Socket.IO middleware: rejects the handshake unless auth.token is a valid ID token
// Admin SDK setup lives in server/firebaseAdmin.js. Tokens are never logged.

import { adminAuth, describeAdmin } from './firebaseAdmin.js';

export const describeAuth = describeAdmin;

export const verifyIdToken = (token) => adminAuth().verifyIdToken(token);

const extractBearer = (header) => {
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.trim().split(/\s+/);
  return scheme && scheme.toLowerCase() === 'bearer' && token ? token : null;
};

const userFromDecoded = (decoded) => ({
  uid: decoded.uid,
  email: decoded.email || null,
  name: decoded.name || null,
  // Step 3.5: booking checks the role claim and, for password accounts, a verified email
  role: decoded.role || null,
  emailVerified: decoded.email_verified === true,
  signInProvider: decoded.firebase?.sign_in_provider || null,
  // Step 3.8: counsellors are pending until an admin approves them
  status: decoded.status || null,
  // Step 5.1: the user's organisation (null for independent users)
  orgId: decoded.orgId || null,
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
