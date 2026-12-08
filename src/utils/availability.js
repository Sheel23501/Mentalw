// Counsellor weekly availability (step 3.3) and slot generation (3.4, 3.5).
// Pure functions, used by the browser and the server (server.js imports this file).
//
// Stored at counsellors/{doctorId}/availability/weekly:
//   { timezone: 'Asia/Kolkata', sessionLength: 50, bufferMinutes: 10,
//     days: { mon: { enabled, start: '09:00', end: '17:00', breaks: [{ start, end }] }, ... },
//     updatedAt }
// Times are wall-clock times in India (IST, UTC+05:30, no daylight saving).

export const TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MIN = 330;
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
export const BUFFER_OPTIONS = [0, 5, 10, 15, 30];
export const MAX_BREAKS = 4;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const toMinutes = (hhmm) => {
  const m = TIME_RE.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
export const toHHMM = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const defaultAvailability = (sessionLength = 50) => ({
  timezone: TIMEZONE,
  sessionLength,
  bufferMinutes: 10,
  days: Object.fromEntries(DAYS.map((d) => [d, {
    enabled: !['sat', 'sun'].includes(d),
    start: '09:00',
    end: '17:00',
    breaks: [{ start: '13:00', end: '14:00' }],
  }])),
});

/** Problems with an availability object, as readable messages (empty = valid). */
export const validateAvailability = (av) => {
  const errors = [];
  const len = Number(av?.sessionLength);
  if (!Number.isInteger(len) || len < 15 || len > 180) errors.push('Session length must be 15–180 minutes.');
  const buffer = Number(av?.bufferMinutes ?? 0);
  if (!Number.isInteger(buffer) || buffer < 0 || buffer > 60) errors.push('Gap between sessions must be 0–60 minutes.');
  for (const d of DAYS) {
    const day = av?.days?.[d];
    if (!day?.enabled) continue;
    const name = DAY_LABELS[d];
    const start = toMinutes(day.start);
    const end = toMinutes(day.end);
    if (Number.isNaN(start) || Number.isNaN(end)) { errors.push(`${name}: enter start and end times.`); continue; }
    if (end <= start) { errors.push(`${name}: end time must be after the start time.`); continue; }
    const breaks = Array.isArray(day.breaks) ? day.breaks : [];
    if (breaks.length > MAX_BREAKS) errors.push(`${name}: at most ${MAX_BREAKS} breaks.`);
    const sorted = breaks.map((b) => [toMinutes(b.start), toMinutes(b.end)]).sort((a, b) => a[0] - b[0]);
    sorted.forEach(([bs, be], i) => {
      if (Number.isNaN(bs) || Number.isNaN(be) || be <= bs) errors.push(`${name}: each break needs a start before its end.`);
      else if (bs < start || be > end) errors.push(`${name}: breaks must be inside working hours.`);
      else if (i > 0 && bs < sorted[i - 1][1]) errors.push(`${name}: breaks overlap.`);
    });
    if (Number.isInteger(len) && daySlotStarts(day, len, buffer).length === 0) errors.push(`${name}: no ${len}-minute session fits in these hours.`);
  }
  return [...new Set(errors)];
};

/** Session start times (minutes after midnight) for one day: back to back from the start,
 *  with the gap between sessions, skipping any that would overlap a break or run past the end. */
export const daySlotStarts = (day, sessionLength, bufferMinutes = 0) => {
  if (!day?.enabled) return [];
  const start = toMinutes(day.start);
  const end = toMinutes(day.end);
  if (Number.isNaN(start) || Number.isNaN(end) || !(sessionLength > 0)) return [];
  const breaks = (day.breaks || []).map((b) => [toMinutes(b.start), toMinutes(b.end)]).filter(([s, e]) => e > s);
  const starts = [];
  let t = start;
  while (t + sessionLength <= end) {
    const clash = breaks.find(([bs, be]) => t < be && t + sessionLength > bs);
    if (clash) { t = clash[1]; continue; }
    starts.push(t);
    t += sessionLength + bufferMinutes;
  }
  return starts;
};

/** Short text for cards, e.g. "Mon–Fri 09:00–17:00 · Sat 10:00–14:00". */
export const summarizeAvailability = (av) => {
  if (!av?.days) return '';
  const groups = [];
  for (const d of DAYS) {
    const day = av.days[d];
    const hours = day?.enabled ? `${day.start}–${day.end}` : null;
    const last = groups[groups.length - 1];
    if (hours && last && last.hours === hours && DAYS.indexOf(last.to) === DAYS.indexOf(d) - 1) last.to = d;
    else if (hours) groups.push({ from: d, to: d, hours });
  }
  return groups.map((g) => `${DAY_LABELS[g.from]}${g.to !== g.from ? `–${DAY_LABELS[g.to]}` : ''} ${g.hours}`).join(' · ');
};

export const availableDays = (av) => DAYS.filter((d) => av?.days?.[d]?.enabled);

// ---------- dates in IST ----------

/** The IST calendar date (YYYY-MM-DD) and weekday key of an instant. */
export const istDateParts = (date) => {
  const ist = new Date(date.getTime() + IST_OFFSET_MIN * 60000);
  const ymd = ist.toISOString().slice(0, 10);
  const day = DAYS[(ist.getUTCDay() + 6) % 7]; // getUTCDay: 0 = Sunday
  return { ymd, day };
};

/** The instant of an IST wall-clock time on an IST date. */
export const istInstant = (ymd, minutes) => new Date(Date.parse(`${ymd}T00:00:00Z`) + (minutes - IST_OFFSET_MIN) * 60000);

/**
 * Free slots between two instants: availability minus booked appointments.
 * @param {object} av availability
 * @param {Date} from earliest start (e.g. now + minimum notice)
 * @param {Date} to latest start
 * @param {Array<{start: string|Date, end: string|Date}>} booked busy intervals
 * @returns {Array<{start: string, end: string, date: string, time: string}>} ISO instants, IST date/time
 */
export const generateSlots = (av, from, to, booked = []) => {
  const len = Number(av?.sessionLength);
  if (!av?.days || !(len > 0)) return [];
  const buffer = Number(av.bufferMinutes) || 0;
  const busy = booked.map((b) => [new Date(b.start).getTime(), new Date(b.end).getTime()]);
  const slots = [];
  const first = istDateParts(from).ymd;
  for (let i = 0; i < 400; i++) {
    const ymd = new Date(Date.parse(`${first}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
    if (istInstant(ymd, 0) > to) break;
    const { day } = istDateParts(istInstant(ymd, 12 * 60));
    for (const m of daySlotStarts(av.days[day], len, buffer)) {
      const start = istInstant(ymd, m);
      const end = new Date(start.getTime() + len * 60000);
      if (start < from || start > to) continue;
      if (busy.some(([bs, be]) => start.getTime() < be && end.getTime() > bs)) continue;
      slots.push({ start: start.toISOString(), end: end.toISOString(), date: ymd, time: toHHMM(m) });
    }
  }
  return slots;
};
