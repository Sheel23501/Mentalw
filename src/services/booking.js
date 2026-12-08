// Client for the booking API in server.js (steps 3.4, 3.5). Institutions only.
import { auth } from '../config/firebase';
import { apiUrl, authHeaders } from './api.js';

const call = async (method, path, body) => {
  const res = await fetch(apiUrl(path), {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders(auth.currentUser)) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
};

/** Free-slot counts for the next 7 days: { [doctorId]: number } (step 3.4). */
export const getFreeThisWeek = async () => (await call('GET', '/api/counsellors/free-this-week')).counts;

// ---------- slot booking (step 3.5) ----------

/** Free slots of a counsellor: { slots: [{ start, end, date, time }], sessionLength, hasAvailability }. */
export const getSlots = (doctorId, days = 14) => call('GET', `/api/counsellors/${encodeURIComponent(doctorId)}/slots?days=${days}`);

/** Book a free slot. Errors carry .code: SLOT_TAKEN, SLOT_UNAVAILABLE, EMAIL_NOT_VERIFIED, ... */
export const bookAppointment = async (doctorId, start, reason) => (await call('POST', '/api/appointments', { doctorId, start, reason })).appointment;

/** Cancel (patient, more than 12 h before). Errors: TOO_LATE, NOT_CHANGEABLE. */
export const cancelAppointment = async (id) => (await call('POST', `/api/appointments/${encodeURIComponent(id)}/cancel`)).appointment;

/** Move to another free slot of the same counsellor (more than 12 h before). */
export const rescheduleAppointment = async (id, start) => (await call('POST', `/api/appointments/${encodeURIComponent(id)}/reschedule`, { start })).appointment;

export const CHANGE_CUTOFF_HOURS = 12;

/** Shared request helper for other server APIs (client record, step 3.9). */
export const apiRequest = call;

// ---------- ratings (step 3.7) ----------

/** Rate a Completed session once: 1-5 stars, optional comment. -> { rating, doctorRating, ratingCount } */
export const submitReview = async (appointmentId, rating, comment) =>
  (await call('POST', `/api/appointments/${encodeURIComponent(appointmentId)}/review`, { rating, comment })).review;
