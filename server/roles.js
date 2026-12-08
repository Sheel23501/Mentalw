// Server-set roles (step 1.6).
// The role lives in the user's Firebase Auth custom claims, which only the server
// (Admin SDK) can write. userProfiles/{uid}.role is kept in step as a copy so the
// existing doctor/patient list queries keep working, but it is never trusted for access.
//
// Claims:   { role: 'patient' }
//           { role: 'doctor', status: 'pending' | 'approved' }
//           { role: 'admin' }                      (only via scripts/make-admin.js)
//           { role: 'org_admin' }                  (step 5.4: institution admin for their orgId)
//           + orgId (step 5.1, server/orgs.js): the user's organisation, by invite code or email domain
// Profile:  role, and for doctors approvalStatus (same value as the status claim)

import { adminAuth, adminDb, adminApisAvailable } from './firebaseAdmin.js';

export const SELF_SERVICE_ROLES = ['patient', 'doctor'];
export const ALL_ROLES = ['patient', 'doctor', 'admin', 'org_admin']; // org_admin: institution admin (step 5.4)
const PROFILES = 'userProfiles';

export class RoleError extends Error {
  constructor(message, status, code, extra = {}) {
    super(message);
    this.name = 'RoleError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// Admin API calls fail like this when neither a service account nor the emulators are set up
export const isCredentialError = (err) => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code.startsWith('app/') || /credential|metadata|access token|ENOTFOUND|EAI_AGAIN/i.test(msg);
};

const SERVICE_UNAVAILABLE = () => new RoleError('Role service is not configured on the server', 503, 'ROLE_SERVICE_UNAVAILABLE');

const assertAdminApis = () => {
  if (!adminApisAvailable()) throw SERVICE_UNAVAILABLE();
};

const wrapAdminError = (err) => {
  if (err instanceof RoleError) return err;
  if (isCredentialError(err)) return SERVICE_UNAVAILABLE();
  return err;
};

/**
 * Write the role to the user's claims (keeping any other claims) and copy it to the profile.
 * Used by the register route and by the scripts. Claims are written first: they are the source of truth.
 */
export const setRole = async (uid, role, status = null) => {
  if (!ALL_ROLES.includes(role)) throw new RoleError(`unknown role ${role}`, 400, 'ROLE_INVALID');
  assertAdminApis();
  const user = await adminAuth().getUser(uid);
  const { role: _oldRole, status: _oldStatus, ...otherClaims } = user.customClaims || {};
  const claims = { ...otherClaims, role, ...(role === 'doctor' ? { status: status || 'pending' } : {}) };
  await adminAuth().setCustomUserClaims(uid, claims);

  const profile = { role, roleUpdatedAt: new Date().toISOString() };
  if (role === 'doctor') profile.approvalStatus = claims.status;
  await adminDb().collection(PROFILES).doc(uid).set(profile, { merge: true });
  return { role, status: claims.status || null, previous: { role: _oldRole || null, status: _oldStatus || null } };
};

/**
 * POST /api/auth/register logic.
 * - Claim already set: return it. A different requested role is a 409 (roles are never changed here).
 * - No claim, profile has patient/doctor (account from before step 1.6): migrate that role.
 *   A legacy doctor migrated this way gets status 'pending'; scripts/backfill-claims.js
 *   is the reviewed path that marks existing doctors 'approved'.
 * - No claim, no profile role: grant the requested role (patient, or doctor + pending).
 * - Nothing requested and nothing to migrate: { role: null } and no change (sign-up still in progress).
 * Step 5.1: afterwards the user is placed in an organisation (invite code, else email domain)
 * when they are not in one yet; the response carries orgId. An invalid code is a 400 INVITE_INVALID
 * and nothing is changed.
 * @param {string} uid verified uid from requireAuth
 * @param {string|null} requestedRole
 * @param {string|null} inviteCode
 */
export const registerRole = async (uid, requestedRole = null, inviteCode = null) => {
  const { resolveOrgOnRegister, findOrgByInvite } = await import('./orgs.js');
  if (inviteCode) await findOrgByInvite(inviteCode); // fail early, before any role is written
  const result = await registerRoleOnly(uid, requestedRole);
  if (!result.role) return { ...result, orgId: null };
  try {
    const user = await adminAuth().getUser(uid);
    const org = await resolveOrgOnRegister(uid, user.customClaims?.orgId || null, user.email, inviteCode);
    // Step 5.2: the rules compare profile.orgId with the reader's org, so the field must exist (null = no org)
    const profileRef = adminDb().collection(PROFILES).doc(uid);
    const profile = await profileRef.get();
    if (!profile.exists || profile.get('orgId') === undefined) await profileRef.set({ orgId: org.orgId || null }, { merge: true });
    return { ...result, orgId: org.orgId, changed: result.changed || org.changed, ...(org.via ? { orgVia: org.via } : {}), ...(org.orgWarning ? { orgWarning: org.orgWarning } : {}) };
  } catch (err) {
    throw wrapAdminError(err);
  }
};

const registerRoleOnly = async (uid, requestedRole = null) => {
  if (requestedRole !== null && !SELF_SERVICE_ROLES.includes(requestedRole)) {
    throw new RoleError('role must be patient or doctor', 400, 'ROLE_INVALID');
  }
  assertAdminApis();
  try {
    const user = await adminAuth().getUser(uid);
    const claims = user.customClaims || {};
    if (claims.role) {
      if (requestedRole && requestedRole !== claims.role) {
        throw new RoleError('This account is already registered with a different role', 409, 'ROLE_CONFLICT', { role: claims.role });
      }
      return { role: claims.role, status: claims.status || null, changed: false };
    }

    const snap = await adminDb().collection(PROFILES).doc(uid).get();
    const legacyRole = snap.exists ? snap.get('role') : undefined;

    let role;
    let source;
    if (SELF_SERVICE_ROLES.includes(legacyRole)) {
      if (requestedRole && requestedRole !== legacyRole) {
        throw new RoleError('This account is already registered with a different role', 409, 'ROLE_CONFLICT', { role: legacyRole });
      }
      role = legacyRole;
      source = 'profile';
    } else if (requestedRole) {
      // Same email already registered under another account with a different role
      // (moved here from the browser in step 1.7: the rules no longer let clients search profiles)
      if (user.email) {
        const sameEmail = await adminDb().collection(PROFILES).where('email', '==', user.email).get();
        const other = sameEmail.docs.find((d) => d.id !== uid && d.get('role') && d.get('role') !== requestedRole);
        if (other) {
          throw new RoleError('This email is already registered with a different role', 409, 'ROLE_CONFLICT', { role: other.get('role') });
        }
      }
      role = requestedRole;
      source = 'request';
    } else {
      return { role: null, status: null, changed: false };
    }

    const result = await setRole(uid, role, role === 'doctor' ? 'pending' : null);
    return { role: result.role, status: result.status, changed: true, source };
  } catch (err) {
    throw wrapAdminError(err);
  }
};
