// Session reminders (step 3.6): a node-cron job in server.js calls runReminders() every 15 min.
// 24 h and 1 h before a session the patient and the counsellor each get an in-app notification
// (notifications/{id}, read by the client, written only here) and an email.
// Email goes through SMTP (nodemailer) when SMTP_HOST is set; otherwise reminders are in-app only
// and the server logs that it skipped the email. Logs never contain addresses or message text.
// Institutions only.

import nodemailer from 'nodemailer';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './firebaseAdmin.js';
import { appointmentInterval } from './booking.js';
import { REMINDERS, dueReminder } from './reminderSchedule.js';
import { istDateParts } from '../src/utils/availability.js';

export const REMINDER_CRON = process.env.REMINDER_CRON || '*/15 * * * *';
export const remindersEnabled = () => REMINDER_CRON.toLowerCase() !== 'off';

let transport; // undefined = not built yet, null = SMTP not configured
const mailer = () => {
  if (transport !== undefined) return transport;
  const host = process.env.SMTP_HOST;
  if (!host) return (transport = null);
  const port = Number(process.env.SMTP_PORT) || 587;
  transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
  });
  return transport;
};
export const emailConfigured = () => Boolean(process.env.SMTP_HOST);
export const describeEmail = () =>
  emailConfigured() ? `email via SMTP ${process.env.SMTP_HOST}` : 'email not configured (SMTP_HOST unset): in-app only';

const fmtWhen = (start) => {
  const { ymd } = istDateParts(start);
  const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(start);
  const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(start);
  return { ymd, time, day, text: `${time} IST, ${day}` };
};

const lead = (key) => (key === '1h' ? 'in about 1 hour' : 'in 24 hours');

/** Text for one recipient. No session reason or notes: reminders may be read on a lock screen. */
export const reminderMessage = (reminder, appt, start, forDoctor) => {
  const when = fmtWhen(start);
  const other = forDoctor ? (appt.patientName || 'your client') : (appt.doctorName ? `${appt.doctorName}` : 'your counsellor');
  const title = reminder.title;
  const body = `Your session with ${other} starts ${lead(reminder.key)}, at ${when.text}.`;
  const extra = forDoctor
    ? 'Open your TruCare dashboard to see your appointments.'
    : 'Open your TruCare dashboard to join. If you need to change the time, message your counsellor.';
  return { title, body, email: { subject: `TruCare: ${title.toLowerCase()} (${when.time} IST)`, text: `${body}\n\n${extra}\n\nTruCare` } };
};

const emailFor = async (uid, fallback) => {
  if (fallback) return fallback;
  try {
    return (await adminAuth().getUser(uid)).email || null;
  } catch {
    return null;
  }
};

/** Claim the reminder in a transaction so two server instances never send it twice. */
const claim = async (ref, now) => {
  const db = adminDb();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const appt = snap.data();
    const interval = appointmentInterval(appt);
    const due = dueReminder(appt, interval, now);
    if (!due) return null;
    const update = {};
    for (const key of due.markKeys) {
      update[`reminders.${key}`] = due.reminder && key === due.reminder.key ? now.toISOString() : 'skipped';
    }
    tx.update(ref, update);
    return due.reminder ? { appt, start: interval.start, reminder: due.reminder } : null;
  });
};

const deliver = async (id, { appt, start, reminder }) => {
  const db = adminDb();
  const batch = db.batch();
  const recipients = [
    { uid: appt.patientId, forDoctor: false, email: appt.patientEmail },
    { uid: appt.doctorId, forDoctor: true, email: null },
  ].filter((r) => typeof r.uid === 'string' && r.uid);
  const messages = recipients.map((r) => ({ ...r, msg: reminderMessage(reminder, appt, start, r.forDoctor) }));
  for (const { uid, msg } of messages) {
    batch.set(db.collection('notifications').doc(), {
      userId: uid,
      type: 'session_reminder',
      reminder: reminder.key,
      appointmentId: id,
      title: msg.title,
      body: msg.body,
      sessionStart: start.toISOString(),
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();

  const t = mailer();
  let emailed = 0;
  for (const { uid, email, msg } of t ? messages : []) {
    const to = await emailFor(uid, email);
    if (!to) continue;
    try {
      await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject: msg.email.subject, text: msg.email.text });
      emailed += 1;
    } catch (err) {
      console.error(`[reminders] email for appointment ${id} failed: ${err.code || err.message}`);
    }
  }
  return { notified: messages.length, emailed };
};

/**
 * One run: every active session in the next 24 h whose reminder is due.
 * Sessions are looked up by IST date (old appointments have only date + time), today and the
 * next two days, which covers now + 24 h.
 */
export const runReminders = async (now = new Date()) => {
  const dates = [0, 1, 2].map((d) => istDateParts(new Date(now.getTime() + d * 86400000)).ymd);
  const snap = await adminDb().collection('scheduledChats').where('date', 'in', dates).get();
  const sent = [];
  for (const doc of snap.docs) {
    const appt = doc.data();
    if (!dueReminder(appt, appointmentInterval(appt), now)) continue;
    try {
      const claimed = await claim(doc.ref, now);
      if (!claimed) continue;
      const result = await deliver(doc.id, claimed);
      sent.push({ appointmentId: doc.id, reminder: claimed.reminder.key, ...result });
    } catch (err) {
      console.error(`[reminders] appointment ${doc.id}: ${err.message}`);
    }
  }
  if (sent.length) {
    const mail = emailConfigured() ? '' : ' (email skipped: SMTP_HOST unset)';
    console.log(`[reminders] sent ${sent.map((s) => `${s.reminder} for ${s.appointmentId}`).join(', ')}${mail}`);
  }
  return { checked: snap.size, sent };
};

export { REMINDERS };
