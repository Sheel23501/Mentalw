// Data export and deletion (step 5.6). A signed-in user can download their own data as JSON
// and delete their own account (Auth user + their Firestore data). Owner-only: every route
// uses req.user.uid, so one user can never export or delete another's data. Admin SDK only.
// Institutions only.
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb, adminAuth } from './firebaseAdmin.js';

// Firestore Timestamps / Dates -> ISO strings, recursively, so the export is plain JSON.
const serialise = (value) => {
  if (value === null || value === undefined) return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serialise);
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') { try { return value.toDate().toISOString(); } catch { /* fall through */ } }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialise(v)]));
  }
  return value;
};

const docsOf = async (ref) => (await ref.get()).docs.map((d) => ({ id: d.id, ...serialise(d.data()) }));

/**
 * Everything we hold about one user, as a plain object ready to be sent as JSON.
 * Profile, moods, tests (standard check-ins + the custom test), journal, plus the user's
 * own safety plan, emotion scores, AI conversations and appointments.
 */
export const exportUserData = async (uid) => {
  const db = adminDb();
  const profileRef = db.collection('userProfiles').doc(uid);
  const [profileSnap, moods, journal, emotionScores, safetySnap, typedTests, customTests, appointments, chatDocs] = await Promise.all([
    profileRef.get(),
    docsOf(profileRef.collection('moods')),
    docsOf(profileRef.collection('journal')),
    docsOf(profileRef.collection('emotionScores')),
    profileRef.collection('safetyPlan').doc('current').get(),
    docsOf(db.collection('users').doc(uid).collection('testResults')),
    docsOf(db.collection('mental_health_test_results').where('userId', '==', uid)),
    docsOf(db.collection('scheduledChats').where('patientId', '==', uid)),
    db.collection('userProfiles').doc(uid).collection('aiChats').get(),
  ]);

  // AI chats: each chat plus its messages
  const aiChats = await Promise.all(chatDocs.docs.map(async (c) => ({
    id: c.id,
    ...serialise(c.data()),
    messages: await docsOf(c.ref.collection('messages')),
  })));

  return {
    exportedAt: new Date().toISOString(),
    uid,
    profile: profileSnap.exists ? serialise(profileSnap.data()) : null,
    moods,
    tests: { standardCheckins: typedTests, mentalHealthTest: customTests },
    journal,
    safetyPlan: safetySnap.exists ? serialise(safetySnap.data()) : null,
    emotionScores,
    aiChats,
    appointments,
  };
};

const deleteByField = async (coll, field, value) => {
  const db = adminDb();
  const snap = await db.collection(coll).where(field, '==', value).get();
  await Promise.all(snap.docs.map((d) => db.recursiveDelete(d.ref)));
  return snap.size;
};

/**
 * Delete the user's Firestore data, then the Auth user itself. Idempotent: a missing doc or a
 * missing Auth user is not an error, so a half-finished delete can be retried safely.
 * Returns a small summary of what was removed.
 */
export const deleteUserAccount = async (uid) => {
  const db = adminDb();
  const summary = {};

  // Doc trees that own everything under them (profile + moods/journal/emotionScores/safetyPlan/aiChats,
  // and users/{uid}/testResults). recursiveDelete also removes every subcollection.
  await db.recursiveDelete(db.collection('userProfiles').doc(uid));
  await db.recursiveDelete(db.collection('users').doc(uid));

  // Top-level collections that reference the user by a field.
  summary.scheduledChats = await deleteByField('scheduledChats', 'patientId', uid);
  summary.alerts = await deleteByField('alerts', 'patientId', uid);
  summary.notifications = await deleteByField('notifications', 'userId', uid);
  summary.mentalHealthTests = await deleteByField('mental_health_test_results', 'userId', uid);
  summary.reviews = await deleteByField('reviews', 'patientId', uid);
  summary.chatReports = await deleteByField('chat_reports', 'patientId', uid);

  // One-to-one chats and client records, keyed {doctorId}_{patientId} (no patient field to query).
  const chats = await db.collection('chats').where('participants', 'array-contains', uid).get();
  await Promise.all(chats.docs.map((d) => db.recursiveDelete(d.ref)));
  summary.chats = chats.size;

  const records = await db.collection('clientRecords').get();
  const mine = records.docs.filter((d) => d.id.endsWith(`_${uid}`));
  await Promise.all(mine.map((d) => db.recursiveDelete(d.ref)));
  summary.clientRecords = mine.length;

  // Counsellor credential files list (if the user was a counsellor). Storage objects under
  // credentials/{uid}/ are left to a storage lifecycle / admin cleanup; the pointer doc goes.
  await db.collection('counsellorVerification').doc(uid).delete().catch(() => {});

  // Finally remove the Auth user so they can no longer sign in.
  try {
    await adminAuth().deleteUser(uid);
    summary.authUser = 'deleted';
  } catch (err) {
    if (err?.code === 'auth/user-not-found') summary.authUser = 'already-gone';
    else throw err;
  }

  return summary;
};
