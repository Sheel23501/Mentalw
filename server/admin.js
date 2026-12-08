// Platform admin panel backend (step 5.3). Every function is for role 'admin' only; the routes
// in server.js guard with requireRole('admin'). Institutions only. Admins act across all orgs.
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './firebaseAdmin.js';
import { setRole, RoleError, ALL_ROLES } from './roles.js';

const PROFILES = 'userProfiles';
const INACTIVE_APPOINTMENT = /cancel|reject|declin/i;

const profileCard = (doc, authUser = null) => ({
  uid: doc.id,
  email: doc.get('email') || authUser?.email || null,
  displayName: doc.get('displayName') || doc.get('name') || null,
  role: doc.get('role') || null,
  approvalStatus: doc.get('approvalStatus') || null,
  orgId: doc.get('orgId') ?? null,
  disabled: authUser?.disabled ?? null,
  rating: doc.get('rating') ?? null,
  ratingCount: doc.get('ratingCount') ?? null,
});

/** Pending counsellors with their uploaded credential files (paths; the UI resolves URLs). */
export const listPendingCounsellors = async () => {
  const snap = await adminDb().collection(PROFILES).where('role', '==', 'doctor').get();
  const pending = snap.docs.filter((d) => d.get('approvalStatus') !== 'approved');
  return Promise.all(pending.map(async (d) => {
    const v = await adminDb().doc(`counsellorVerification/${d.id}`).get();
    return {
      ...profileCard(d),
      submittedAt: v.exists ? v.get('submittedAt') || null : null,
      credentials: v.exists ? (v.get('files') || []).map((f) => ({ name: f.name, path: f.path, contentType: f.contentType, size: f.size, uploadedAt: f.uploadedAt })) : [],
    };
  }));
};

/** Approve (or send back to pending) a counsellor and record the decision. */
export const decideCounsellor = async (adminUser, uid, approve) => {
  const user = await adminAuth().getUser(uid).catch(() => null);
  if (!user) throw new RoleError('User not found', 404, 'USER_NOT_FOUND');
  if ((user.customClaims?.role || null) !== 'doctor') throw new RoleError('That user is not a counsellor', 400, 'NOT_A_COUNSELLOR');
  const status = approve ? 'approved' : 'pending';
  const { previous } = await setRole(uid, 'doctor', status);
  await adminDb().doc(`counsellorVerification/${uid}`).set(
    { decision: status, decidedAt: new Date().toISOString(), decidedBy: adminUser.uid }, { merge: true },
  );
  return { uid, status, previousStatus: previous.status || null };
};

/** Users, newest first, optionally filtered by role/org/search; capped. Merges Auth disabled flag. */
export const listUsers = async ({ role = null, orgId = undefined, search = null, limit = 100 } = {}) => {
  let q = adminDb().collection(PROFILES);
  if (role && ALL_ROLES.includes(role)) q = q.where('role', '==', role);
  if (orgId !== undefined) q = q.where('orgId', '==', orgId || null);
  const snap = await q.limit(Math.min(Math.max(Number(limit) || 100, 1), 500)).get();
  const term = search ? String(search).toLowerCase() : null;
  const rows = await Promise.all(snap.docs.map(async (d) => {
    const authUser = await adminAuth().getUser(d.id).catch(() => null);
    return profileCard(d, authUser);
  }));
  const filtered = term ? rows.filter((r) => `${r.email || ''} ${r.displayName || ''}`.toLowerCase().includes(term)) : rows;
  return filtered.sort((a, b) => `${a.displayName || a.email || ''}`.localeCompare(`${b.displayName || b.email || ''}`));
};

/** Change a user's role (claims + profile). Admins cannot change their own role (lock-out guard). */
export const changeUserRole = async (adminUser, uid, role) => {
  if (!ALL_ROLES.includes(role)) throw new RoleError(`role must be one of ${ALL_ROLES.join(', ')}`, 400, 'ROLE_INVALID');
  if (uid === adminUser.uid) throw new RoleError('You cannot change your own role', 400, 'SELF_ROLE_CHANGE');
  const user = await adminAuth().getUser(uid).catch(() => null);
  if (!user) throw new RoleError('User not found', 404, 'USER_NOT_FOUND');
  const { role: newRole, status, previous } = await setRole(uid, role, role === 'doctor' ? 'approved' : null);
  return { uid, role: newRole, status, previousRole: previous.role || null };
};

/** Disable or re-enable an Auth user. Admins cannot disable themselves. */
export const setUserDisabled = async (adminUser, uid, disabled) => {
  if (uid === adminUser.uid) throw new RoleError('You cannot disable your own account', 400, 'SELF_DISABLE');
  const user = await adminAuth().getUser(uid).catch(() => null);
  if (!user) throw new RoleError('User not found', 404, 'USER_NOT_FOUND');
  await adminAuth().updateUser(uid, { disabled: Boolean(disabled) });
  await adminDb().doc(`${PROFILES}/${uid}`).set({ disabled: Boolean(disabled), disabledAt: disabled ? new Date().toISOString() : null }, { merge: true });
  return { uid, disabled: Boolean(disabled) };
};

/** Recent bookings across the platform, newest first (by createdAt), capped. */
export const listBookings = async ({ limit = 100 } = {}) => {
  const snap = await adminDb().collection('scheduledChats').get();
  const rows = snap.docs.map((d) => {
    const a = d.data();
    return { id: d.id, doctorId: a.doctorId || null, doctorName: a.doctorName || null, patientId: a.patientId || null, patientName: a.patientName || null, status: a.status || null, date: a.date || null, time: a.time || null, start: a.start || null, createdAt: a.createdAt || null };
  });
  rows.sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  return rows.slice(0, Math.min(Math.max(Number(limit) || 100, 1), 500));
};

/** All reviews, newest first (for moderation). */
export const listReviews = async ({ limit = 100 } = {}) => {
  const snap = await adminDb().collection('reviews').get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  rows.sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  return rows.slice(0, Math.min(Math.max(Number(limit) || 100, 1), 500));
};

/**
 * Hide a review (moderation): mark it hidden and subtract it from the counsellor's average, so
 * an abusive comment stops showing and stops counting. Keeps the doc for the audit trail.
 */
export const hideReview = async (adminUser, reviewId) => {
  const db = adminDb();
  const ref = db.doc(`reviews/${reviewId}`);
  return db.runTransaction(async (tx) => {
    // Firestore requires all reads before any write.
    const snap = await tx.get(ref);
    if (!snap.exists) throw new RoleError('Review not found', 404, 'REVIEW_NOT_FOUND');
    if (snap.get('hidden')) return { id: reviewId, hidden: true };
    const doctorId = snap.get('doctorId');
    const rating = snap.get('rating') || 0;
    const docRef = doctorId ? db.doc(`${PROFILES}/${doctorId}`) : null;
    const prof = docRef ? await tx.get(docRef) : null;
    tx.update(ref, { hidden: true, hiddenAt: FieldValue.serverTimestamp(), hiddenBy: adminUser.uid });
    if (prof && prof.exists) {
      const count = Math.max((prof.get('ratingCount') || 0) - 1, 0);
      const sum = Math.max((prof.get('ratingSum') || 0) - rating, 0);
      tx.update(docRef, { ratingCount: count, ratingSum: sum, rating: count ? Math.round((sum / count) * 10) / 10 : 0, ratingUpdatedAt: FieldValue.serverTimestamp() });
    }
    return { id: reviewId, hidden: true };
  });
};

const WEEK_MS = 7 * 86400000;
const toMillis = (ts) => {
  if (ts == null) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  const t = Date.parse(ts);
  return Number.isNaN(t) ? null : t;
};

/** Count createdAt timestamps into `weeks` buckets ending at `now` (oldest first). */
const weeklyBuckets = (times, now, weeks) => {
  const out = Array.from({ length: weeks }, (_, i) => {
    const end = now - (weeks - 1 - i) * WEEK_MS;
    return { weekStart: new Date(end - WEEK_MS + 1).toISOString().slice(0, 10), count: 0 };
  });
  const first = now - (weeks * WEEK_MS) + 1;
  for (const t of times) {
    if (t == null || t < first) continue;
    const idx = weeks - 1 - Math.floor((now - t) / WEEK_MS);
    if (idx >= 0 && idx < weeks) out[idx].count += 1;
  }
  return out;
};

/** Platform analytics: totals and weekly new-user / booking counts (admins see all orgs). */
export const analytics = async ({ weeks = 8, now = Date.now() } = {}) => {
  const [profiles, bookings, orgs, reviews, alerts] = await Promise.all([
    adminDb().collection(PROFILES).get(),
    adminDb().collection('scheduledChats').get(),
    adminDb().collection('orgs').get(),
    adminDb().collection('reviews').get(),
    adminDb().collection('alerts').where('status', '==', 'open').get(),
  ]);
  const byRole = { patient: 0, doctor: 0, admin: 0, none: 0 };
  const joinTimes = [];
  for (const d of profiles.docs) {
    byRole[d.get('role') || 'none'] = (byRole[d.get('role') || 'none'] || 0) + 1;
    joinTimes.push(toMillis(d.get('roleUpdatedAt') || d.get('orgJoinedAt')));
  }
  const pendingCounsellors = profiles.docs.filter((d) => d.get('role') === 'doctor' && d.get('approvalStatus') !== 'approved').length;
  const bookingTimes = bookings.docs.map((d) => toMillis(d.get('createdAt')));
  const activeBookings = bookings.docs.filter((d) => !INACTIVE_APPOINTMENT.test(d.get('status') || '')).length;
  return {
    totals: {
      users: profiles.size,
      patients: byRole.patient || 0,
      counsellors: byRole.doctor || 0,
      admins: byRole.admin || 0,
      pendingCounsellors,
      organisations: orgs.size,
      bookings: bookings.size,
      activeBookings,
      reviews: reviews.size,
      openAlerts: alerts.size,
    },
    newUsersByWeek: weeklyBuckets(joinTimes, now, weeks),
    bookingsByWeek: weeklyBuckets(bookingTimes, now, weeks),
  };
};
