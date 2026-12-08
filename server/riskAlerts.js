// Rolling risk and counsellor alerts (step 2.5). Institutions only.
// Written with the Admin SDK only; firestore.rules let clients read alerts (the counsellor
// it's for, admins) and mark them contacted, never create or delete them.

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';

export const ROLLING_WINDOW = 5;   // last 5 scores per user
export const SUSTAINED_COUNT = 3;  // 3 of the last 5 at medium -> rolling medium
const DEDUPE_MINUTES = Number(process.env.ALERT_DEDUPE_MINUTES) > 0 ? Number(process.env.ALERT_DEDUPE_MINUTES) : 30;

/**
 * Rolling risk over the newest-first list of the last scores' risk levels:
 * high if any of the last 5 is high, medium if at least 3 of them are medium, else low.
 */
export const rollingRisk = (risks) => {
  const window = risks.slice(0, ROLLING_WINDOW);
  if (window.includes('high')) return 'high';
  if (window.filter((r) => r === 'medium').length >= SUSTAINED_COUNT) return 'medium';
  return 'low';
};

const INACTIVE_APPOINTMENT = /cancel|reject|declin/i;

/** The patient's counsellor: the doctor of their most recently booked, not cancelled appointment. */
export const findCounsellor = async (patientId) => {
  const snap = await adminDb().collection('scheduledChats').where('patientId', '==', patientId).get();
  const appointments = snap.docs
    .map((d) => d.data())
    .filter((a) => a.doctorId && !INACTIVE_APPOINTMENT.test(a.status || ''))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return appointments[0]?.doctorId || null;
};

/** The other participant of a counsellor chat. */
export const chatCounsellor = (chat, patientId) =>
  (chat.participants || []).find((p) => p !== patientId) || chat.id.split('_').find((p) => p && p !== patientId) || null;

/**
 * Create alerts/{id} for a high-risk message, or add to the patient's open alert for the same
 * counsellor if it was raised in the last 30 minutes (ALERT_DEDUPE_MINUTES), so a crisis
 * conversation is one alert, not one per message. doctorId null = no counsellor (admins only).
 * @returns {Promise<{ id: string, created: boolean, doctorId: string|null }>}
 */
export const raiseAlert = async ({ patientId, doctorId, source, fields, rolling, recent, scoreId, chatId = null, messageId = null }) => {
  const db = adminDb();
  const now = FieldValue.serverTimestamp();
  const latest = {
    lastAt: now, updatedAt: now, lastSource: source, lastScoreId: scoreId,
    emotion: fields.emotion, emotionScore: fields.emotionScore, riskReason: fields.riskReason,
    rolling, recentRisks: recent,
  };

  const open = await db.collection('alerts').where('patientId', '==', patientId).where('status', '==', 'open').get();
  const cutoff = Date.now() - DEDUPE_MINUTES * 60 * 1000;
  const existing = open.docs.find((d) => (d.get('doctorId') ?? null) === doctorId && (d.get('lastAt')?.toMillis?.() ?? 0) >= cutoff);
  if (existing) {
    const update = { ...latest, count: FieldValue.increment(1) };
    if (fields.keywords_hit.length) update.keywords_hit = FieldValue.arrayUnion(...fields.keywords_hit);
    await existing.ref.update(update);
    return { id: existing.id, created: false, doctorId };
  }

  const profile = await db.collection('userProfiles').doc(patientId).get();
  const patientName = profile.get('displayName') || profile.get('name') || profile.get('email') || 'Patient';
  const ref = await db.collection('alerts').add({
    patientId, patientName, doctorId, level: 'high', status: 'open', source, chatId, messageId,
    keywords_hit: fields.keywords_hit, count: 1, createdAt: now, ...latest,
  });
  return { id: ref.id, created: true, doctorId };
};
