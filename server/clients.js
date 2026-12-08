// Client record (step 3.9). Institutions only. Admin SDK.
//
// One page per client for their counsellor: test scores, mood trend, sessions (for notes),
// goals, a safety plan shared with the client, and risk alerts. Moods are private to the
// patient in Firestore rules, so the record is put together here, and only for a counsellor
// who actually works with the client: an active or completed appointment between them, or a
// chat (chats/{doctorId}_{patientId}). Goals and the safety plan live in
// clientRecords/{doctorId}_{patientId}; the client can read theirs, only the server writes.

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { BookingError } from './appointments.js';
import { isActiveAppointment } from './booking.js';
import { MOOD_SCALE } from '../src/utils/moods.js';

export { MOOD_SCALE }; // shared with the patient's mood chart (src/utils/moods.js)
export const SAFETY_PLAN_FIELDS = ['warningSigns', 'copingStrategies', 'reasonsToLive', 'peopleToContact', 'professionalContacts', 'safeEnvironment'];
const MAX_GOALS = 20;
const MAX_GOAL_CHARS = 300;
const MAX_PLAN_CHARS = 2000;
const GOAL_STATUSES = ['active', 'achieved', 'paused'];

export const recordId = (doctorId, patientId) => `${doctorId}_${patientId}`;

const iso = (v) => {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** True if this counsellor works with this client (appointment that wasn't cancelled/rejected, or a chat). */
export const isOwnClient = async (doctorId, patientId) => {
  const db = adminDb();
  const [appts, chat] = await Promise.all([
    db.collection('scheduledChats').where('doctorId', '==', doctorId).where('patientId', '==', patientId).get(),
    db.doc(`chats/${recordId(doctorId, patientId)}`).get(),
  ]);
  return appts.docs.some((d) => isActiveAppointment(d.data())) || chat.exists;
};

const assertOwnClient = async (user, patientId) => {
  if (user.role !== 'doctor') throw new BookingError('Only counsellors can open client records', 403, 'NOT_DOCTOR');
  if (user.status && user.status !== 'approved') throw new BookingError('Your account is waiting for approval', 403, 'NOT_APPROVED');
  if (!(await isOwnClient(user.uid, patientId))) {
    throw new BookingError("This client's record is only available to their counsellor", 403, 'NOT_YOUR_CLIENT');
  }
};

/** Validated { goals?, safetyPlan? } from a request body. */
export const parseRecordUpdate = (body) => {
  const out = {};
  if (body?.goals !== undefined) {
    if (!Array.isArray(body.goals) || body.goals.length > MAX_GOALS) throw new BookingError(`goals must be a list of up to ${MAX_GOALS}`, 400, 'BAD_GOALS');
    out.goals = body.goals.map((g, i) => {
      const text = typeof g?.text === 'string' ? g.text.trim() : '';
      if (!text || text.length > MAX_GOAL_CHARS) throw new BookingError(`Goal ${i + 1} needs text (up to ${MAX_GOAL_CHARS} characters)`, 400, 'BAD_GOALS');
      const status = GOAL_STATUSES.includes(g.status) ? g.status : 'active';
      const id = typeof g.id === 'string' && /^[\w-]{1,40}$/.test(g.id) ? g.id : `g${Date.now().toString(36)}${i}`;
      return { id, text, status, ...(typeof g.createdAt === 'string' ? { createdAt: g.createdAt } : { createdAt: new Date().toISOString() }) };
    });
  }
  if (body?.safetyPlan !== undefined) {
    if (!body.safetyPlan || typeof body.safetyPlan !== 'object') throw new BookingError('safetyPlan must be an object', 400, 'BAD_PLAN');
    out.safetyPlan = {};
    for (const key of SAFETY_PLAN_FIELDS) {
      const v = body.safetyPlan[key];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'string' || v.length > MAX_PLAN_CHARS) throw new BookingError(`${key} must be text up to ${MAX_PLAN_CHARS} characters`, 400, 'BAD_PLAN');
      out.safetyPlan[key] = v.trim();
    }
  }
  if (!out.goals && !out.safetyPlan) throw new BookingError('Nothing to save', 400, 'INVALID_REQUEST');
  return out;
};

export const getClientRecord = async (user, patientId) => {
  await assertOwnClient(user, patientId);
  const db = adminDb();
  const doctorId = user.uid;
  const [profile, tests, moods, alerts, appts, record, journal, ownPlan] = await Promise.all([
    db.doc(`userProfiles/${patientId}`).get(),
    db.collection('mental_health_test_results').where('userId', '==', patientId).get(),
    db.collection(`userProfiles/${patientId}/moods`).get(),
    db.collection('alerts').where('patientId', '==', patientId).where('doctorId', '==', doctorId).get(),
    db.collection('scheduledChats').where('doctorId', '==', doctorId).where('patientId', '==', patientId).get(),
    db.doc(`clientRecords/${recordId(doctorId, patientId)}`).get(),
    // Step 4.2: journal entries the client chose to share with this counsellor
    db.collection(`userProfiles/${patientId}/journal`).where('sharedWith', '==', doctorId).get(),
    // Step 4.4: the client's own safety plan, if they shared it with this counsellor
    db.doc(`userProfiles/${patientId}/safetyPlan/current`).get(),
  ]);
  const p = profile.exists ? profile.data() : {};
  return {
    patient: { id: patientId, displayName: p.displayName || p.name || 'Client', email: p.email || null, photoURL: p.photoURL || p.image || null },
    tests: tests.docs.map((d) => {
      const t = d.data();
      return {
        id: d.id, createdAt: iso(t.createdAt),
        emotional: t.emotional_symptoms_score ?? null, functionImpact: t.function_impact_score ?? null, selfInsight: t.self_insight_score ?? null,
        score: t.score ?? t.totalScore ?? null, alert: t.alert || t.riskLevel || null,
      };
    }).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')),
    moods: moods.docs.map((d) => ({ date: d.id, mood: d.get('mood') || null, value: MOOD_SCALE[d.get('mood')] ?? null }))
      .filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date)).sort((a, b) => a.date.localeCompare(b.date)).slice(-90),
    alerts: alerts.docs.map((d) => {
      const a = d.data();
      return {
        id: d.id, level: a.level || null, status: a.status || 'open', count: a.count || 1, riskReason: a.riskReason || null,
        createdAt: iso(a.createdAt), lastAt: iso(a.lastAt), contactedAt: iso(a.contactedAt),
        urgent: (a.status || 'open') === 'open' && a.level === 'high',
      };
    }).sort((a, b) => (b.lastAt || b.createdAt || '').localeCompare(a.lastAt || a.createdAt || '')),
    sessions: appts.docs.map((d) => {
      const a = d.data();
      return { id: d.id, date: a.date || null, time: a.time || null, start: a.start || null, status: a.status || 'Scheduled', reason: a.reason || '' };
    }).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)),
    goals: record.exists ? record.get('goals') || [] : [],
    safetyPlan: record.exists ? record.get('safetyPlan') || {} : {},
    recordUpdatedAt: record.exists ? iso(record.get('updatedAt')) : null,
    clientSafetyPlan: ownPlan.exists && ownPlan.get('sharedWith') === doctorId
      ? { ...Object.fromEntries(SAFETY_PLAN_FIELDS.map((k) => [k, ownPlan.get(k) || ''])), updatedAt: ownPlan.get('updatedAt') || null }
      : null,
    journal: journal.docs.map((d) => ({ id: d.id, date: d.get('date') || null, mood: d.get('mood') || null, text: d.get('text') || '', sharedAt: d.get('sharedAt') || null }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
  };
};

export const saveClientRecord = async (user, patientId, body) => {
  const update = parseRecordUpdate(body);
  await assertOwnClient(user, patientId);
  const db = adminDb();
  const ref = db.doc(`clientRecords/${recordId(user.uid, patientId)}`);
  const doctor = await db.doc(`userProfiles/${user.uid}`).get();
  const doctorName = doctor.get('displayName') || doctor.get('name') || user.name || 'Your counsellor';
  await ref.set({
    doctorId: user.uid, doctorName, patientId, ...update,
    ...(update.safetyPlan ? { safetyPlanUpdatedAt: new Date().toISOString() } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return update;
};
