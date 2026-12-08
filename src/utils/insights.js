// Data shaping for the Wellness insights tab (step 4.5). Pure functions, unit-tested.
import { MOOD_SCALE, ymd } from './moods.js';

const round1 = (x) => Math.round(x * 10) / 10;
const shortDate = (d) => `${d.getDate()}/${d.getMonth() + 1}`;

/** Firestore Timestamp, {seconds}, ms number or ISO string -> ms (or null). */
export const toMillis = (ts) => {
  if (ts == null) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number') return ts;
  const t = Date.parse(ts);
  return Number.isNaN(t) ? null : t;
};

/**
 * One row per 7-day week, oldest first, the last week ending today.
 * @param {Record<string,string>} moodsByDate { 'YYYY-MM-DD': 'Happy', ... }
 * @param {string[]} journalDates entry dates as YYYY-MM-DD
 * @returns {{ label: string, start: string, end: string, mood: number|null, moodDays: number, entries: number }[]}
 */
export const weeklyActivity = (moodsByDate, journalDates, today = new Date(), weeks = 12) => {
  const out = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const days = [];
    for (let i = 6; i >= 0; i -= 1) days.push(new Date(today.getFullYear(), today.getMonth(), today.getDate() - w * 7 - i));
    const start = ymd(days[0]);
    const end = ymd(days[6]);
    const vals = days.map((d) => MOOD_SCALE[moodsByDate[ymd(d)]]).filter((v) => typeof v === 'number');
    out.push({
      label: shortDate(days[0]),
      start,
      end,
      mood: vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
      moodDays: vals.length,
      entries: journalDates.filter((d) => d >= start && d <= end).length,
    });
  }
  return out;
};

/**
 * PHQ-9 / GAD-7 results as chart points, oldest first. Each result is its own point with only its
 * own test's key set, so the chart draws one line per test (connectNulls).
 */
export const screenerPoints = (results) => results
  .map((r) => ({ ...r, t: toMillis(r.timestamp) }))
  .filter((r) => r.t != null && typeof r.score === 'number')
  .sort((a, b) => a.t - b.t)
  .map((r) => {
    const d = new Date(r.t);
    return { t: r.t, label: `${shortDate(d)}/${String(d.getFullYear()).slice(2)}`, [r.testType]: r.score };
  });

/** Latest and previous result of one test type, plus the change in score. */
export const latestOf = (results, testType) => {
  const rs = results
    .filter((r) => r.testType === testType && typeof r.score === 'number')
    .map((r) => ({ ...r, t: toMillis(r.timestamp) ?? 0 }))
    .sort((a, b) => b.t - a.t);
  if (!rs.length) return null;
  const [latest, previous] = rs;
  return { latest, previous: previous || null, change: previous ? latest.score - previous.score : null, count: rs.length };
};

/** Number of journal entries dated within the last `days` days (including today). */
export const entriesInLastDays = (journalDates, today = new Date(), days = 30) => {
  const from = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1)));
  const to = ymd(today);
  return journalDates.filter((d) => d >= from && d <= to).length;
};
