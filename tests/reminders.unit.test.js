// Unit tests for which session reminder is due (step 3.6). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueReminder } from '../server/reminderSchedule.js';

const MIN = 60000;
const now = new Date('2026-12-08T06:00:00.000Z');
const at = (minutesFromNow) => ({ start: new Date(now.getTime() + minutesFromNow * MIN) });
const bookedAgo = (minutes) => new Date(now.getTime() - minutes * MIN).toISOString();

test('a session booked 70 minutes ahead gets the 1-hour reminder once it is within the hour', () => {
  const appt = { status: 'Scheduled', createdAt: bookedAgo(15) }; // booked 70 min ahead, now 55 min to go
  const due = dueReminder(appt, at(55), now);
  assert.equal(due.reminder.key, '1h');
  assert.deepEqual(due.markKeys, ['1h', '24h']);
});

test('at the first run after booking 70 minutes ahead the late 24-hour reminder is skipped, not sent', () => {
  const due = dueReminder({ status: 'Scheduled', createdAt: bookedAgo(5) }, at(65), now);
  assert.equal(due.reminder, null);
  assert.deepEqual(due.markKeys, ['24h']);
  const later = dueReminder({ status: 'Scheduled', createdAt: bookedAgo(20), reminders: { '24h': 'skipped' } }, at(50), now);
  assert.equal(later.reminder.key, '1h');
  assert.deepEqual(later.markKeys, ['1h']);
});

test('24-hour reminder for a session booked days ahead, then the 1-hour one', () => {
  const appt = { status: 'Confirmed', createdAt: bookedAgo(3 * 24 * 60) };
  assert.equal(dueReminder(appt, at(24 * 60 - 10), now).reminder.key, '24h');
  assert.equal(dueReminder(appt, at(24 * 60 + 10), now), null);
  assert.equal(dueReminder({ ...appt, reminders: { '24h': 'x' } }, at(23 * 60), now), null);
  assert.equal(dueReminder({ ...appt, reminders: { '24h': 'x' } }, at(45), now).reminder.key, '1h');
  assert.equal(dueReminder({ ...appt, reminders: { '24h': 'x', '1h': 'x' } }, at(45), now), null);
});

test('no reminders for past, cancelled or completed sessions, or for a booking made under an hour ahead', () => {
  const appt = { status: 'Scheduled', createdAt: bookedAgo(3 * 24 * 60) };
  assert.equal(dueReminder(appt, at(-5), now), null);
  assert.equal(dueReminder({ ...appt, status: 'Cancelled' }, at(30), now), null);
  assert.equal(dueReminder({ ...appt, status: 'Completed' }, at(30), now), null);
  assert.equal(dueReminder({ ...appt, status: 'rejected' }, at(30), now), null);
  const late = dueReminder({ status: 'Scheduled', createdAt: bookedAgo(5) }, at(45), now); // booked 50 min ahead
  assert.equal(late.reminder, null);
  assert.deepEqual(late.markKeys.sort(), ['1h', '24h']);
});

test('old appointments without createdAt still get reminders', () => {
  assert.equal(dueReminder({ status: 'Scheduled' }, at(40), now).reminder.key, '1h');
  assert.equal(dueReminder({ status: 'Scheduled', createdAt: { toMillis: () => now.getTime() - 2 * 86400000 } }, at(600), now).reminder.key, '24h');
});
