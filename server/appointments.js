// Slot booking, cancel and reschedule (step 3.5). Institutions only. Admin SDK.
//
// A booking claims slotLocks/{doctorId}_{startMs} inside a Firestore transaction together with
// the appointment, so two people booking the same slot at once get one success and one
// SLOT_TAKEN. Patients may cancel or reschedule up to 12 hours before the session.
// Appointments keep the old fields (date, time in IST; status) so existing screens work.

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { freeSlots, bookingWindow, appointmentInterval, isActiveAppointment } from './booking.js';
import { profileSpecialisations } from '../src/config/counsellorProfile.js';
import { sameOrg } from './orgs.js';

export const CHANGE_CUTOFF_HOURS = 12;
const MAX_REASON_CHARS = 500;

export class BookingError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'BookingError';
    this.status = status;
    this.code = code;
  }
}

const lockId = (doctorId, start) => `${doctorId}_${new Date(start).getTime()}`;

/** Only patients book; email+password accounts must have verified their email (step 3.1). */
export const assertCanBook = (user) => {
  if (user.role !== 'patient') throw new BookingError('Only patients can book sessions', 403, 'NOT_PATIENT');
  if (user.signInProvider === 'password' && !user.emailVerified) {
    throw new BookingError('Please verify your email before booking', 403, 'EMAIL_NOT_VERIFIED');
  }
};

const loadCounsellor = async (doctorId, user = null) => {
  const snap = await adminDb().doc(`userProfiles/${doctorId}`).get();
  // Step 3.8: a counsellor waiting for approval can't be seen or booked
  if (!snap.exists || snap.get('role') !== 'doctor' || snap.get('approvalStatus') !== 'approved') {
    throw new BookingError('Counsellor not found', 404, 'DOCTOR_NOT_FOUND');
  }
  // Step 5.2: a counsellor from another organisation does not exist for this user
  if (user && !sameOrg(snap.get('orgId'), user.orgId)) throw new BookingError('Counsellor not found', 404, 'DOCTOR_NOT_FOUND');
  return snap.data();
};

/** Check `start` is one of the counsellor's free slots right now; returns that slot. */
const findFreeSlot = async (doctorId, start) => {
  const wanted = new Date(start);
  if (Number.isNaN(wanted.getTime())) throw new BookingError('Invalid start time', 400, 'INVALID_REQUEST');
  const { from, to } = bookingWindow();
  const { availability, slots } = await freeSlots(doctorId, from, to);
  const slot = slots.find((s) => new Date(s.start).getTime() === wanted.getTime());
  if (!slot) throw new BookingError('That time is no longer available. Please pick another slot.', 409, 'SLOT_UNAVAILABLE');
  return { slot, availability };
};

/** Free slots of a counsellor for the booking window (default: next 14 days). `user` limits it to their org (5.2). */
export const listSlots = async (doctorId, days = 14, user = null) => {
  await loadCounsellor(doctorId, user);
  const { from } = bookingWindow();
  const to = new Date(Date.now() + Math.min(Math.max(days, 1), 30) * 86400000);
  const { availability, slots } = await freeSlots(doctorId, from, to);
  return { slots, sessionLength: availability?.sessionLength ?? null, hasAvailability: Boolean(availability) };
};

/** Book a slot. Returns the new appointment. */
export const bookSlot = async (user, { doctorId, start, reason = '' }) => {
  assertCanBook(user);
  const [doctor, patientSnap] = await Promise.all([loadCounsellor(doctorId, user), adminDb().doc(`userProfiles/${user.uid}`).get()]);
  const { slot, availability } = await findFreeSlot(doctorId, start);
  const patient = patientSnap.exists ? patientSnap.data() : {};
  const db = adminDb();
  const apptRef = db.collection('scheduledChats').doc();
  const lockRef = db.doc(`slotLocks/${lockId(doctorId, slot.start)}`);
  const appointment = {
    doctorId,
    doctorName: doctor.displayName || doctor.name || doctor.email || 'Counsellor',
    doctorPhoto: doctor.photoURL || doctor.image || '',
    doctorSpecialization: profileSpecialisations(doctor).join(', '),
    patientId: user.uid,
    patientName: patient.displayName || user.name || user.email || 'Patient',
    patientEmail: user.email || patient.email || '',
    patientImage: patient.photoURL || '',
    patientPhotoURL: patient.photoURL || '',
    date: slot.date,           // IST, as before
    time: slot.time,           // IST, as before
    start: slot.start,         // exact instants (ISO, UTC)
    end: slot.end,
    sessionLength: availability.sessionLength,
    timezone: availability.timezone || 'Asia/Kolkata',
    reason: String(reason || '').slice(0, MAX_REASON_CHARS),
    status: 'Scheduled',
    createdAt: new Date().toISOString(),
    slotLockId: lockRef.id,
  };
  await db.runTransaction(async (tx) => {
    const lock = await tx.get(lockRef);
    if (lock.exists) throw new BookingError('Sorry, someone else just booked this time. Please pick another slot.', 409, 'SLOT_TAKEN');
    tx.create(lockRef, { doctorId, start: slot.start, end: slot.end, appointmentId: apptRef.id, patientId: user.uid, createdAt: FieldValue.serverTimestamp() });
    tx.create(apptRef, appointment);
  });
  return { id: apptRef.id, ...appointment };
};

/** Load the caller's own active appointment and check the 12-hour cutoff. */
const loadOwnChangeable = async (tx, apptRef, user) => {
  const snap = await tx.get(apptRef);
  if (!snap.exists || snap.get('patientId') !== user.uid) throw new BookingError('Appointment not found', 404, 'NOT_FOUND');
  const appt = snap.data();
  if (!isActiveAppointment(appt) || appt.status === 'Completed') {
    throw new BookingError('This appointment can no longer be changed', 409, 'NOT_CHANGEABLE');
  }
  const interval = appointmentInterval(appt, appt.sessionLength);
  if (!interval || interval.start.getTime() - Date.now() < CHANGE_CUTOFF_HOURS * 3600000) {
    throw new BookingError(`Appointments can only be changed more than ${CHANGE_CUTOFF_HOURS} hours before the session. Please message your counsellor.`, 409, 'TOO_LATE');
  }
  return appt;
};

/** Cancel the caller's appointment (patient, more than 12 h ahead). Frees the slot. */
export const cancelAppointment = async (user, appointmentId) => {
  const db = adminDb();
  const apptRef = db.collection('scheduledChats').doc(appointmentId);
  await db.runTransaction(async (tx) => {
    const appt = await loadOwnChangeable(tx, apptRef, user);
    const lockRef = appt.slotLockId ? db.doc(`slotLocks/${appt.slotLockId}`) : null;
    tx.update(apptRef, { status: 'Cancelled', cancelledAt: new Date().toISOString(), cancelledBy: 'patient', updatedAt: new Date().toISOString() });
    if (lockRef) tx.delete(lockRef);
  });
  return { id: appointmentId, status: 'Cancelled' };
};

/** Move the caller's appointment to another free slot of the same counsellor. */
export const rescheduleAppointment = async (user, appointmentId, start) => {
  assertCanBook(user);
  const db = adminDb();
  const apptRef = db.collection('scheduledChats').doc(appointmentId);
  const current = await apptRef.get();
  if (!current.exists || current.get('patientId') !== user.uid) throw new BookingError('Appointment not found', 404, 'NOT_FOUND');
  const doctorId = current.get('doctorId');
  const { slot, availability } = await findFreeSlot(doctorId, start);
  const newLockRef = db.doc(`slotLocks/${lockId(doctorId, slot.start)}`);
  let updated;
  await db.runTransaction(async (tx) => {
    const appt = await loadOwnChangeable(tx, apptRef, user);
    const newLock = await tx.get(newLockRef);
    if (newLock.exists) throw new BookingError('Sorry, someone else just booked this time. Please pick another slot.', 409, 'SLOT_TAKEN');
    if (appt.slotLockId) tx.delete(db.doc(`slotLocks/${appt.slotLockId}`));
    tx.create(newLockRef, { doctorId, start: slot.start, end: slot.end, appointmentId, patientId: user.uid, createdAt: FieldValue.serverTimestamp() });
    const previous = { date: appt.date || null, time: appt.time || null, start: appt.start || null };
    updated = {
      date: slot.date, time: slot.time, start: slot.start, end: slot.end,
      sessionLength: availability.sessionLength, status: 'Scheduled', slotLockId: newLockRef.id,
      rescheduledAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      rescheduleHistory: FieldValue.arrayUnion(previous),
      reminders: FieldValue.delete(), // step 3.6: the new time gets its own reminders
    };
    tx.update(apptRef, updated);
  });
  return { id: appointmentId, date: updated.date, time: updated.time, start: updated.start, end: updated.end, status: 'Scheduled' };
};
