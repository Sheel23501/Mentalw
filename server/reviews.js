// Session ratings (step 3.7). Institutions only. Admin SDK.
//
// After a session is Completed its patient may rate it once (1–5 stars, optional comment).
// One transaction writes reviews/{appointmentId}, stamps the appointment with the rating and
// updates the counsellor's average on userProfiles/{doctorId} (rating, ratingCount, ratingSum),
// which replaces the rating field that was shown on doctor cards but never written.
// Clients can't write any of these (firestore.rules).

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { BookingError } from './appointments.js';

export const MAX_COMMENT_CHARS = 1000;

/** Validated { rating, comment } or a BookingError. */
export const parseReview = (body) => {
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BookingError('Rating must be a whole number from 1 to 5', 400, 'BAD_RATING');
  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
  if (comment.length > MAX_COMMENT_CHARS) throw new BookingError(`Comment is over ${MAX_COMMENT_CHARS} characters`, 400, 'COMMENT_TOO_LONG');
  return { rating, comment };
};

/** New average after adding one rating, to one decimal place. */
export const addToAverage = (profile, rating) => {
  const count = (Number(profile?.ratingCount) || 0) + 1;
  const sum = (Number(profile?.ratingSum) || 0) + rating;
  return { ratingCount: count, ratingSum: sum, rating: Math.round((sum / count) * 10) / 10 };
};

export const submitReview = async (user, appointmentId, body) => {
  if (user.role !== 'patient') throw new BookingError('Only patients can rate sessions', 403, 'NOT_PATIENT');
  const { rating, comment } = parseReview(body);
  const db = adminDb();
  const apptRef = db.doc(`scheduledChats/${appointmentId}`);
  const reviewRef = db.doc(`reviews/${appointmentId}`);
  return db.runTransaction(async (tx) => {
    const appt = await tx.get(apptRef);
    if (!appt.exists || appt.get('patientId') !== user.uid) throw new BookingError('Appointment not found', 404, 'NOT_FOUND');
    if (appt.get('status') !== 'Completed') throw new BookingError('You can rate a session once it is completed', 409, 'NOT_COMPLETED');
    const doctorId = appt.get('doctorId');
    const profileRef = db.doc(`userProfiles/${doctorId}`);
    const [existing, profile] = await Promise.all([tx.get(reviewRef), tx.get(profileRef)]);
    if (existing.exists) throw new BookingError('You have already rated this session', 409, 'ALREADY_REVIEWED');
    const average = addToAverage(profile.exists ? profile.data() : {}, rating);
    const now = new Date().toISOString();
    tx.create(reviewRef, { appointmentId, doctorId, patientId: user.uid, rating, comment, createdAt: FieldValue.serverTimestamp() });
    tx.update(apptRef, { review: { rating, reviewedAt: now } });
    if (profile.exists) tx.update(profileRef, { ...average, ratingUpdatedAt: now });
    return { appointmentId, rating, doctorRating: average.rating, ratingCount: average.ratingCount };
  });
};
