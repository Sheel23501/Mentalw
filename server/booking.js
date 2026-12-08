// Free slots from counsellor availability minus booked appointments (steps 3.4, 3.5).
// Admin SDK: patients can't read other patients' appointments, so slots are computed here
// and only free times (or counts) go back to the browser. Institutions only.

import { adminDb } from './firebaseAdmin.js';
import { generateSlots, istInstant, toMinutes } from '../src/utils/availability.js';

const notice = Number(process.env.BOOKING_MIN_NOTICE_HOURS);
export const MIN_NOTICE_HOURS = process.env.BOOKING_MIN_NOTICE_HOURS && notice >= 0 ? notice : 2; // earliest booking: now + 2 h
export const BOOKING_WINDOW_DAYS = 30;
const INACTIVE = /cancel|reject|declin/i;

/** Busy interval of an appointment: new ones carry start/end (3.5); older ones only date + time (IST). */
export const appointmentInterval = (a, defaultLength = 50) => {
  if (a.start && a.end) return { start: new Date(a.start), end: new Date(a.end) };
  const minutes = toMinutes(a.time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date || '') || Number.isNaN(minutes)) return null;
  const start = istInstant(a.date, minutes);
  return { start, end: new Date(start.getTime() + (Number(a.sessionLength) || defaultLength) * 60000) };
};

export const isActiveAppointment = (a) => !INACTIVE.test(a.status || '');

export const loadAvailability = async (doctorId) => {
  const snap = await adminDb().doc(`counsellors/${doctorId}/availability/weekly`).get();
  return snap.exists ? snap.data() : null;
};

/** Busy intervals of a counsellor from their active appointments. */
export const busyIntervals = async (doctorId, defaultLength) => {
  const snap = await adminDb().collection('scheduledChats').where('doctorId', '==', doctorId).get();
  return snap.docs
    .map((d) => d.data())
    .filter(isActiveAppointment)
    .map((a) => appointmentInterval(a, defaultLength))
    .filter(Boolean);
};

/** Earliest bookable start: now + minimum notice. */
export const bookingWindow = (now = new Date(), days = BOOKING_WINDOW_DAYS) => ({
  from: new Date(now.getTime() + MIN_NOTICE_HOURS * 3600000),
  to: new Date(now.getTime() + days * 86400000),
});

/** Free slots of one counsellor in [from, to]. Empty when they have no saved availability. */
export const freeSlots = async (doctorId, from, to) => {
  const availability = await loadAvailability(doctorId);
  if (!availability) return { availability: null, slots: [] };
  const busy = await busyIntervals(doctorId, availability.sessionLength);
  return { availability, slots: generateSlots(availability, from, to, busy) };
};

/** Approved counsellors' ids in one org (step 3.8: pending left out; step 5.2: own org only, null = independent). */
export const listCounsellorIds = async (orgId = null) => {
  const snap = await adminDb().collection('userProfiles').where('role', '==', 'doctor').where('approvalStatus', '==', 'approved').where('orgId', '==', orgId || null).get();
  return snap.docs.map((d) => d.id);
};

/** Free-slot counts for every counsellor of the user's org over the next `days` days (step 3.4 filter). */
export const freeSlotCounts = async (days = 7, now = new Date(), orgId = null) => {
  const { from } = bookingWindow(now);
  const to = new Date(now.getTime() + days * 86400000);
  const ids = await listCounsellorIds(orgId);
  const counts = {};
  await Promise.all(ids.map(async (id) => {
    const { slots } = await freeSlots(id, from, to);
    counts[id] = slots.length;
  }));
  return { from: from.toISOString(), to: to.toISOString(), counts };
};
