// Unit tests for the mood chart data (step 4.1). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastNDays, averageMood, MOOD_SCALE, MOOD_LABELS } from '../src/utils/moods.js';

const today = new Date(2026, 11, 8); // 8 Dec 2026, local time

test('30 points ending today, oldest first, gaps where no mood', () => {
  const pts = lastNDays({ '2026-12-08': 'Happy', '2026-12-01': 'Sad', '2026-11-08': 'Okay', '2026-11-09': 'Angry' }, today);
  assert.equal(pts.length, 30);
  assert.equal(pts[0].date, '2026-11-09');
  assert.equal(pts[29].date, '2026-12-08');
  assert.equal(pts[29].value, 5);
  assert.equal(pts[0].value, 1); // 9 Nov is inside the window, 8 Nov is not
  assert.equal(pts.find((p) => p.date === '2026-12-01').value, 2);
  assert.equal(pts.find((p) => p.date === '2026-12-02').value, null);
  assert.equal(pts[29].label, '8/12');
});

test('crosses month and year boundaries', () => {
  const pts = lastNDays({}, new Date(2027, 0, 3), 5);
  assert.deepEqual(pts.map((p) => p.date), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
});

test('average and labels', () => {
  assert.equal(averageMood(lastNDays({ '2026-12-08': 'Happy', '2026-12-07': 'Sad' }, today)), 3.5);
  assert.equal(averageMood(lastNDays({}, today)), null);
  for (const [label, v] of Object.entries(MOOD_SCALE)) assert.equal(MOOD_LABELS[v], label);
});
