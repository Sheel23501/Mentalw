// Which session reminder is due (step 3.6). Pure: no Firebase, so it is unit-tested directly.
// Institutions only.

export const REMINDERS = [
  { key: '1h', ms: 60 * 60 * 1000, title: 'Session in 1 hour' },
  { key: '24h', ms: 24 * 60 * 60 * 1000, title: 'Session tomorrow' },
]; // smallest window first

// Not reminded: cancelled, rejected, declined or already completed sessions
const NO_REMINDER = /cancel|reject|declin|complet|no.?show/i;

const toMs = (v) => {
  if (v == null) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * The reminder to send now for one appointment, or null.
 * @param {object} appt     appointment data (status, createdAt, reminders: { '1h': ..., '24h': ... })
 * @param {{start: Date}} interval  session start (from appointmentInterval)
 * @param {Date} now
 * @returns {{ reminder, markKeys: string[] } | null}  markKeys: this window and any larger
 *   ones not sent yet, so a session booked 70 minutes ahead gets the 1-hour reminder only once
 *   and never a late "tomorrow" one.
 *
 * A window counts only if the session was booked before it opened (booking 50 minutes ahead
 * gets no "in 1 hour" reminder: the booking confirmation is enough).
 */
export const dueReminder = (appt, interval, now = new Date()) => {
  if (!appt || !interval?.start || NO_REMINDER.test(appt.status || '')) return null;
  const startMs = interval.start.getTime();
  const remaining = startMs - now.getTime();
  if (!(remaining > 0)) return null;
  const sent = appt.reminders || {};
  const createdMs = toMs(appt.createdAt);
  const open = REMINDERS.filter((r) => remaining <= r.ms && !sent[r.key]);
  const reminder = open.find((r) => createdMs == null || createdMs <= startMs - r.ms);
  if (!reminder) {
    // A window opened before the session was booked: mark it so it is never sent late
    const stale = open.filter((r) => createdMs != null && createdMs > startMs - r.ms).map((r) => r.key);
    return stale.length ? { reminder: null, markKeys: stale } : null;
  }
  return { reminder, markKeys: open.filter((r) => r.ms >= reminder.ms).map((r) => r.key) };
};
