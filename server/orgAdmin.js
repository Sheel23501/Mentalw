// Institution admin view (step 5.4). For role 'org_admin', scoped to their own orgId claim. They
// invite users and manage the counsellors of their organisation, and see ANONYMISED counts only —
// never patient names, never chat or message content. Platform admins use server/admin.js instead.
import { adminDb } from './firebaseAdmin.js';
import { RoleError, setRole } from './roles.js';
import { createInviteCode } from './orgs.js';

const PROFILES = 'userProfiles';
const INACTIVE_APPOINTMENT = /cancel|reject|declin/i;

/** The caller's org, or a 400 if they have none (an org_admin must belong to one). */
const requireOrg = (user) => {
  if (!user.orgId) throw new RoleError('Your account is not linked to an organisation', 400, 'NO_ORG');
  return user.orgId;
};

/** Anonymised counts for the org admin's organisation. No names, no chat content. */
export const orgOverview = async (user) => {
  const orgId = requireOrg(user);
  const orgSnap = await adminDb().collection('orgs').doc(orgId).get();
  if (!orgSnap.exists) throw new RoleError('Organisation not found', 404, 'ORG_NOT_FOUND');
  const members = await adminDb().collection(PROFILES).where('orgId', '==', orgId).get();
  let patients = 0; let counsellors = 0; let pendingCounsellors = 0; let orgAdmins = 0;
  const memberIds = new Set();
  for (const d of members.docs) {
    memberIds.add(d.id);
    const role = d.get('role');
    if (role === 'patient') patients += 1;
    else if (role === 'doctor') { counsellors += 1; if (d.get('approvalStatus') !== 'approved') pendingCounsellors += 1; }
    else if (role === 'org_admin') orgAdmins += 1;
  }
  // Bookings and open alerts that involve a member of this org (counts only)
  const [bookings, alerts] = await Promise.all([
    adminDb().collection('scheduledChats').get(),
    adminDb().collection('alerts').where('status', '==', 'open').get(),
  ]);
  const orgBookings = bookings.docs.filter((d) => memberIds.has(d.get('patientId')) || memberIds.has(d.get('doctorId')));
  const activeBookings = orgBookings.filter((d) => !INACTIVE_APPOINTMENT.test(d.get('status') || '')).length;
  const openAlerts = alerts.docs.filter((d) => memberIds.has(d.get('patientId'))).length;
  return {
    org: { id: orgId, name: orgSnap.get('name'), type: orgSnap.get('type'), plan: orgSnap.get('plan'), seats: orgSnap.get('seats') || 0, memberCount: orgSnap.get('memberCount') || members.size },
    counts: { members: members.size, patients, counsellors, pendingCounsellors, orgAdmins, bookings: orgBookings.length, activeBookings, openAlerts },
  };
};

/** The org's counsellors (name/status only, so the admin can approve them). No patient data. */
export const orgCounsellors = async (user) => {
  const orgId = requireOrg(user);
  const snap = await adminDb().collection(PROFILES).where('orgId', '==', orgId).where('role', '==', 'doctor').get();
  const rows = await Promise.all(snap.docs.map(async (d) => {
    const v = await adminDb().doc(`counsellorVerification/${d.id}`).get();
    return {
      uid: d.id,
      displayName: d.get('displayName') || d.get('name') || null,
      email: d.get('email') || null,
      approvalStatus: d.get('approvalStatus') || 'pending',
      rating: d.get('rating') ?? null,
      ratingCount: d.get('ratingCount') ?? null,
      credentials: v.exists ? (v.get('files') || []).map((f) => ({ name: f.name, path: f.path })) : [],
    };
  }));
  return rows.sort((a, b) => `${a.displayName || a.email || ''}`.localeCompare(`${b.displayName || b.email || ''}`));
};

/** Approve (or send back to pending) a counsellor of this org only. */
export const decideOrgCounsellor = async (user, uid, approve) => {
  const orgId = requireOrg(user);
  const prof = await adminDb().doc(`${PROFILES}/${uid}`).get();
  if (!prof.exists || prof.get('role') !== 'doctor') throw new RoleError('That user is not a counsellor', 400, 'NOT_A_COUNSELLOR');
  if ((prof.get('orgId') ?? null) !== orgId) throw new RoleError('That counsellor is not in your organisation', 403, 'NOT_YOUR_ORG');
  const status = approve ? 'approved' : 'pending';
  const { previous } = await setRole(uid, 'doctor', status);
  await adminDb().doc(`counsellorVerification/${uid}`).set({ decision: status, decidedAt: new Date().toISOString(), decidedBy: user.uid }, { merge: true });
  return { uid, status, previousStatus: previous.status || null };
};

/** A new invite code for the admin's own org (step 5.1 machinery). */
export const createOrgInvite = async (user, { maxUses = 0, days = 30 } = {}) => {
  const orgId = requireOrg(user);
  return createInviteCode(orgId, { maxUses, days, createdBy: user.uid });
};

/** The org's invite codes (so the admin can share and track them). */
export const listOrgInvites = async (user) => {
  const orgId = requireOrg(user);
  const snap = await adminDb().collection(`orgs/${orgId}/inviteCodes`).get();
  return snap.docs.map((d) => ({
    code: d.get('code'), active: d.get('active'), uses: d.get('uses') || 0, maxUses: d.get('maxUses') || 0,
    expiresAt: d.get('expiresAt')?.toDate?.().toISOString() || null, createdAt: d.get('createdAt')?.toDate?.().toISOString() || null,
  }));
};
