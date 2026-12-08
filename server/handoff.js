// Talk-to-a-human handoff (step 4.7), behind POST /api/handoff. From the AI chat, a patient asks to
// talk to a person (or the chat opens this after a high-risk message): we find their counsellor
// (server/riskAlerts.js findCounsellor), that counsellor's earliest free slot (server/appointments.js)
// and raise an alert for them, or for the admins when the patient has no counsellor yet.
// Helplines are shown by the client from src/config/helplines.js. Institutions only.
import { adminDb } from './firebaseAdmin.js';
import { findCounsellor, raiseHandoffAlert } from './riskAlerts.js';
import { listSlots } from './appointments.js';

export const HANDOFF_REASONS = ['button', 'crisis'];
const SLOT_DAYS = 14;

/**
 * @param {{ uid: string }} user the signed-in patient
 * @param {{ reason: 'button'|'crisis', chatId?: string|null }} request
 * @returns {Promise<{ counsellor: {id, name}|null, earliestSlot: {start, end, date, time}|null,
 *   hasAvailability: boolean, alert: { id, created }, notified: 'counsellor'|'team' }>}
 */
export const startHandoff = async (user, { reason, chatId = null }) => {
  const doctorId = await findCounsellor(user.uid);
  let counsellor = null;
  let earliestSlot = null;
  let hasAvailability = false;
  if (doctorId) {
    const profile = await adminDb().doc(`userProfiles/${doctorId}`).get();
    if (profile.exists && profile.get('approvalStatus') === 'approved') {
      counsellor = { id: doctorId, name: profile.get('displayName') || profile.get('name') || 'Your counsellor' };
      try {
        const result = await listSlots(doctorId, SLOT_DAYS);
        hasAvailability = result.hasAvailability;
        earliestSlot = result.slots[0] || null;
      } catch (err) {
        console.warn('Handoff: could not load slots:', err?.message || err);
      }
    }
  }
  // Alert the counsellor we show, else the admins (doctorId null)
  const alert = await raiseHandoffAlert({ patientId: user.uid, doctorId: counsellor?.id ?? null, reason, chatId });
  return {
    counsellor,
    earliestSlot,
    hasAvailability,
    alert: { id: alert.id, created: alert.created },
    notified: counsellor ? 'counsellor' : 'team',
  };
};
