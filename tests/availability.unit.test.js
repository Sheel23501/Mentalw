// Unit tests for src/utils/availability.js (steps 3.3–3.5). Run: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultAvailability, validateAvailability, daySlotStarts, summarizeAvailability,
  generateSlots, istDateParts, istInstant, toHHMM,
} from '../src/utils/availability.js';

const day = (start, end, breaks = []) => ({ enabled: true, start, end, breaks });

test('sessions run back to back with the gap, skipping breaks and the end of the day', () => {
  const starts = daySlotStarts(day('09:00', '17:00', [{ start: '13:00', end: '14:00' }]), 50, 10).map(toHHMM);
  assert.deepEqual(starts, ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00']);
  assert.deepEqual(daySlotStarts(day('09:00', '10:30'), 60, 0).map(toHHMM), ['09:00']);
  assert.deepEqual(daySlotStarts({ ...day('09:00', '17:00'), enabled: false }, 50), []);
});

test('a session never overlaps a break', () => {
  // 12:30 would run into the 13:00 break, so the next start is 14:00
  const starts = daySlotStarts(day('11:30', '16:00', [{ start: '13:00', end: '14:00' }]), 60, 0).map(toHHMM);
  assert.deepEqual(starts, ['11:30', '14:00', '15:00']);
});

test('validation catches bad hours, breaks and lengths', () => {
  assert.deepEqual(validateAvailability(defaultAvailability()), []);
  const bad = defaultAvailability();
  bad.days.mon = day('17:00', '09:00');
  bad.days.tue = day('09:00', '17:00', [{ start: '08:00', end: '10:00' }]);
  bad.days.wed = day('09:00', '17:00', [{ start: '12:00', end: '13:00' }, { start: '12:30', end: '14:00' }]);
  bad.days.thu = day('09:00', '09:30');
  bad.sessionLength = 50;
  const errors = validateAvailability(bad);
  assert.ok(errors.some((e) => e.startsWith('Mon: end time')));
  assert.ok(errors.some((e) => e.startsWith('Tue: breaks must be inside')));
  assert.ok(errors.some((e) => e.startsWith('Wed: breaks overlap')));
  assert.ok(errors.some((e) => e.startsWith('Thu: no 50-minute session')));
  assert.ok(validateAvailability({ ...defaultAvailability(), sessionLength: 5 }).length > 0);
});

test('summary groups consecutive days with the same hours', () => {
  const av = defaultAvailability();
  av.days.sat = day('10:00', '14:00');
  assert.equal(summarizeAvailability(av), 'Mon–Fri 09:00–17:00 · Sat 10:00–14:00');
  av.days.wed.enabled = false;
  assert.equal(summarizeAvailability(av), 'Mon–Tue 09:00–17:00 · Thu–Fri 09:00–17:00 · Sat 10:00–14:00');
});

test('IST dates: 20:00 UTC on Monday is Tuesday 01:30 in India', () => {
  assert.deepEqual(istDateParts(new Date('2026-12-07T20:00:00Z')), { ymd: '2026-12-08', day: 'tue' });
  assert.equal(istInstant('2026-12-08', 9 * 60).toISOString(), '2026-12-08T03:30:00.000Z');
});

test('free slots = availability minus bookings, inside the window', () => {
  const av = defaultAvailability(50); // Mon–Fri 09–17, lunch 13–14, 10-min gap
  const from = new Date('2026-12-07T00:00:00+05:30'); // Monday 7 Dec 2026, IST
  const to = new Date('2026-12-07T23:59:00+05:30');
  const all = generateSlots(av, from, to);
  assert.equal(all.length, 7);
  assert.equal(all[0].date, '2026-12-07');
  assert.equal(all[0].time, '09:00');
  assert.equal(all[0].start, '2026-12-07T03:30:00.000Z');
  const booked = [{ start: '2026-12-07T04:30:00.000Z', end: '2026-12-07T05:20:00.000Z' }]; // 10:00 IST
  const free = generateSlots(av, from, to, booked);
  assert.equal(free.length, 6);
  assert.ok(!free.some((s) => s.time === '10:00'));
  // Window start after 11:30 IST drops earlier slots; weekends have none
  assert.equal(generateSlots(av, new Date('2026-12-07T11:30:00+05:30'), to).length, 4);
  assert.equal(generateSlots(av, new Date('2026-12-12T00:00:00+05:30'), new Date('2026-12-13T23:59:00+05:30')).length, 0);
});
