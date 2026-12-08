// Client side of server-set roles (step 1.6).
// The role comes from the user's ID-token custom claims, which only the server can
// write (POST /api/auth/register). userProfiles/{uid}.role is never trusted for access.
// No Firebase config import here, so this module also runs in Node tests.
import { apiUrl, authHeaders } from './api.js';

export class RoleRequestError extends Error {
  constructor(message, { status = 0, code = 'ROLE_FAILED', role = null } = {}) {
    super(message);
    this.name = 'RoleRequestError';
    this.status = status;
    this.code = code;
    this.role = role;
  }
}

/**
 * Ask the server for a role. With no role it only migrates a pre-1.6 profile role.
 * Refreshes the ID token when the claims changed, so getIdTokenResult() sees them.
 * @param {import('firebase/auth').User} user
 * @param {'patient'|'doctor'|null} role
 * @param {string|null} inviteCode organisation invite code (step 5.1), optional
 * @returns {Promise<{role: string|null, status: string|null, orgId: string|null, changed: boolean}>}
 */
export const requestRole = async (user, role = null, inviteCode = null) => {
  let res;
  try {
    res = await fetch(apiUrl('/api/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders(user)) },
      body: JSON.stringify({ ...(role ? { role } : {}), ...(inviteCode ? { inviteCode } : {}) }),
    });
  } catch {
    throw new RoleRequestError('Could not reach the TruCare server. Please try again.', { code: 'NETWORK' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new RoleRequestError(data.error || `Sign-up failed (${res.status})`, { status: res.status, code: data.code, role: data.role || null });
  }
  if (data.changed) await user.getIdToken(true);
  return { role: data.role || null, status: data.status || null, orgId: data.orgId || null, changed: Boolean(data.changed) };
};

/**
 * The signed-in user's role from their token claims. If there is no claim yet (an account
 * from before step 1.6), asks the server to migrate it once. Returns role null when the
 * user has no role yet (sign-up in progress) or the server can't be reached.
 */
export const resolveUserRole = async (user) => {
  const { claims } = await user.getIdTokenResult();
  if (claims.role) return { role: claims.role, status: claims.status || null, orgId: claims.orgId || null };
  try {
    const result = await requestRole(user, null);
    // The claim already existed on the server (e.g. set by the backfill) but this cached
    // token predates it: refresh so Firestore rules see the role (step 1.7)
    if (result.role && !result.changed) await user.getIdToken(true);
    return { role: result.role, status: result.status, orgId: result.orgId };
  } catch (err) {
    console.error('Could not resolve role:', err.code || err.message);
    return { role: null, status: null, orgId: null };
  }
};
