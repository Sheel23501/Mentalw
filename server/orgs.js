// Organisations (step 5.1). Institutions only.
//   orgs/{orgId}                  { name, type, emailDomains: [], seats, plan, active, memberCount, createdAt }
//   orgs/{orgId}/inviteCodes/{codeKey}  { code, codeKey, active, maxUses, uses, expiresAt, createdAt, createdBy }
// A user's organisation is the `orgId` custom claim (server-written, like `role`); the profile
// keeps a copy in `orgId` for queries. On register, an invite code wins, else the email domain.
// Users with no match get no orgId (independent users are still allowed; team decision pending).
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './firebaseAdmin.js';
import { RoleError } from './roles.js';

export const ORG_TYPES = ['college', 'school', 'company', 'hospital', 'ngo', 'other'];
export const ORG_PLANS = ['trial', 'basic', 'standard', 'enterprise'];
export const ORG_ID_RE = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const PROFILES = 'userProfiles';

/** Two org values match (null, undefined and '' all mean "no org"). */
export const sameOrg = (a, b) => (a || null) === (b || null);

export const normaliseDomain = (d) => String(d || '').trim().toLowerCase().replace(/^@/, '');
export const normaliseCode = (c) => String(c || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
export const emailDomain = (email) => (typeof email === 'string' && email.includes('@') ? normaliseDomain(email.split('@').pop()) : null);

/** A random invite code like TRU-7KQ2-M9XD. */
export const newInviteCode = (random = Math.random) => {
  const pick = () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  const block = () => Array.from({ length: 4 }, pick).join('');
  return `TRU-${block()}-${block()}`;
};

/** Create an organisation. orgId is derived from the name unless given. */
export const createOrg = async ({ id, name, type = 'other', emailDomains = [], seats = 0, plan = 'trial' }) => {
  const orgId = id || String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!ORG_ID_RE.test(orgId)) throw new RoleError(`invalid org id "${orgId}"`, 400, 'ORG_INVALID');
  if (!name || typeof name !== 'string') throw new RoleError('name is required', 400, 'ORG_INVALID');
  if (!ORG_TYPES.includes(type)) throw new RoleError(`type must be one of ${ORG_TYPES.join(', ')}`, 400, 'ORG_INVALID');
  if (!ORG_PLANS.includes(plan)) throw new RoleError(`plan must be one of ${ORG_PLANS.join(', ')}`, 400, 'ORG_INVALID');
  const domains = [...new Set(emailDomains.map(normaliseDomain).filter(Boolean))];
  const ref = adminDb().collection('orgs').doc(orgId);
  if ((await ref.get()).exists) throw new RoleError(`org ${orgId} already exists`, 409, 'ORG_EXISTS');
  for (const d of domains) {
    const taken = await adminDb().collection('orgs').where('emailDomains', 'array-contains', d).limit(1).get();
    if (!taken.empty) throw new RoleError(`domain ${d} already belongs to org ${taken.docs[0].id}`, 409, 'DOMAIN_TAKEN');
  }
  await ref.set({
    name: name.trim(), type, emailDomains: domains, seats: Math.max(0, Number(seats) || 0), plan,
    active: true, memberCount: 0, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return { orgId, name: name.trim(), type, emailDomains: domains, seats: Math.max(0, Number(seats) || 0), plan };
};

/** Create an invite code for an org. maxUses 0 = unlimited; days 0 = never expires. */
export const createInviteCode = async (orgId, { maxUses = 0, days = 30, createdBy = 'script' } = {}) => {
  const org = await adminDb().collection('orgs').doc(orgId).get();
  if (!org.exists) throw new RoleError(`org ${orgId} not found`, 404, 'ORG_NOT_FOUND');
  const code = newInviteCode();
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86400000) : null;
  await org.ref.collection('inviteCodes').doc(normaliseCode(code)).set({
    code, codeKey: normaliseCode(code), active: true, maxUses: Math.max(0, Number(maxUses) || 0), uses: 0, expiresAt, createdBy, createdAt: FieldValue.serverTimestamp(),
  });
  return { code, orgId, expiresAt, maxUses: Math.max(0, Number(maxUses) || 0) };
};

/** The org whose invite code this is, or a RoleError (INVITE_INVALID) when it is unusable. */
export const findOrgByInvite = async (rawCode) => {
  const code = normaliseCode(rawCode);
  if (!code) throw new RoleError('Invite code is required', 400, 'INVITE_INVALID');
  // collection-group query: needs the inviteCodes.codeKey index in firestore.indexes.json
  const snap = await adminDb().collectionGroup('inviteCodes').where('codeKey', '==', code).limit(1).get();
  const doc = snap.docs[0];
  const bad = () => new RoleError('That invite code is not valid', 400, 'INVITE_INVALID');
  if (!doc || !doc.get('active')) throw bad();
  const expires = doc.get('expiresAt');
  if (expires && (expires.toMillis?.() ?? new Date(expires).getTime()) < Date.now()) throw bad();
  const max = doc.get('maxUses') || 0;
  if (max > 0 && (doc.get('uses') || 0) >= max) throw bad();
  const org = await doc.ref.parent.parent.get();
  if (!org.exists || org.get('active') === false) throw bad();
  if ((org.get('seats') || 0) > 0 && (org.get('memberCount') || 0) >= org.get('seats')) {
    throw new RoleError('This organisation has no seats left. Please contact your institution.', 409, 'ORG_FULL');
  }
  return { orgId: org.id, inviteRef: doc.ref };
};

/** The org owning this email's domain, or null. */
export const findOrgByDomain = async (email) => {
  const domain = emailDomain(email);
  if (!domain) return null;
  const snap = await adminDb().collection('orgs').where('emailDomains', 'array-contains', domain).limit(1).get();
  return snap.empty ? null : snap.docs[0].id;
};

/**
 * Put a user in an org: takes a seat (409 ORG_FULL when none is left), counts the invite use,
 * writes the orgId claim (keeping role and the rest) and copies it to the profile.
 */
export const joinOrg = async (uid, orgId, inviteRef = null) => {
  const db = adminDb();
  const orgRef = db.collection('orgs').doc(orgId);
  const org = await db.runTransaction(async (tx) => {
    const snap = await tx.get(orgRef);
    if (!snap.exists || snap.get('active') === false) throw new RoleError('Organisation not found', 404, 'ORG_NOT_FOUND');
    const seats = snap.get('seats') || 0;
    if (seats > 0 && (snap.get('memberCount') || 0) >= seats) {
      throw new RoleError('This organisation has no seats left. Please contact your institution.', 409, 'ORG_FULL');
    }
    tx.update(orgRef, { memberCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    if (inviteRef) tx.update(inviteRef, { uses: FieldValue.increment(1), lastUsedAt: FieldValue.serverTimestamp() });
    return { name: snap.get('name') };
  });
  const user = await adminAuth().getUser(uid);
  await adminAuth().setCustomUserClaims(uid, { ...(user.customClaims || {}), orgId });
  await db.collection(PROFILES).doc(uid).set({ orgId, orgJoinedAt: new Date().toISOString() }, { merge: true });
  return { orgId, orgName: org.name };
};

/**
 * Register-time org resolution. Returns { orgId, changed } and never throws for "no org":
 * - already in an org: keep it (a different, valid invite code is a 409 ORG_CONFLICT)
 * - invite code given: must be valid, joins that org
 * - else email domain match: joins that org (if it has no seat left: no org, orgWarning ORG_FULL)
 * - else: no org
 */
export const resolveOrgOnRegister = async (uid, currentOrgId, email, inviteCode = null) => {
  if (currentOrgId) {
    if (inviteCode) {
      const { orgId } = await findOrgByInvite(inviteCode);
      if (orgId !== currentOrgId) throw new RoleError('This account already belongs to another organisation', 409, 'ORG_CONFLICT', { orgId: currentOrgId });
    }
    return { orgId: currentOrgId, changed: false };
  }
  if (inviteCode) {
    const { orgId, inviteRef } = await findOrgByInvite(inviteCode);
    await joinOrg(uid, orgId, inviteRef);
    return { orgId, changed: true, via: 'invite' };
  }
  const byDomain = await findOrgByDomain(email);
  if (byDomain) {
    try {
      await joinOrg(uid, byDomain);
      return { orgId: byDomain, changed: true, via: 'domain' };
    } catch (err) {
      // A full institution must not lock its people out: they sign in without an org, and
      // the response says why so the admin panel (5.3) can show it.
      if (err?.code === 'ORG_FULL') { console.warn(`Org ${byDomain} is full: ${uid} signed up without an org`); return { orgId: null, changed: false, orgWarning: 'ORG_FULL' }; }
      throw err;
    }
  }
  return { orgId: null, changed: false };
};
