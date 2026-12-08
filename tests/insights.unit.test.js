// Unit tests for PHQ-9 / GAD-7 scoring and the Insights data (step 4.5). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreScreener, severityFor, SCREENERS } from '../src/config/screeners.js';
import { weeklyActivity, screenerPoints, latestOf, entriesInLastDays, toMillis } from '../src/utils/insights.js';

const today = new Date(2026, 11, 8); // 8 Dec 2026, local time

test('PHQ-9 and GAD-7 have the published number of items and maxima', () => {
  assert.equal(SCREENERS['PHQ-9'].items.length, 9);
  assert.equal(SCREENERS['GAD-7'].items.length, 7);
  assert.equal(SCREENERS['PHQ-9'].max, 27);
  assert.equal(SCREENERS['GAD-7'].max, 21);
});

test('severity bands at their cut-offs', () => {
  const phq = [[0, 'Minimal'], [4, 'Minimal'], [5, 'Mild'], [9, 'Mild'], [10, 'Moderate'], [14, 'Moderate'], [15, 'Moderately severe'], [19, 'Moderately severe'], [20, 'Severe'], [27, 'Severe']];
  for (const [score, label] of phq) assert.equal(severityFor('PHQ-9', score), label, `PHQ-9 ${score}`);
  const gad = [[0, 'Minimal'], [4, 'Minimal'], [5, 'Mild'], [9, 'Mild'], [10, 'Moderate'], [14, 'Moderate'], [15, 'Severe'], [21, 'Severe']];
  for (const [score, label] of gad) assert.equal(severityFor('GAD-7', score), label, `GAD-7 ${score}`);
});

test('scores sum the answers; PHQ-9 item 9 flags self-harm whatever the total', () => {
  assert.deepEqual(scoreScreener('PHQ-9', [0, 0, 0, 0, 0, 0, 0, 0, 1]), { score: 1, severity: 'Minimal', selfHarm: true });
  assert.deepEqual(scoreScreener('PHQ-9', [3, 3, 3, 3, 3, 3, 3, 3, 0]), { score: 24, severity: 'Severe', selfHarm: false });
  assert.deepEqual(scoreScreener('GAD-7', [1, 2, 1, 2, 1, 2, 1]), { score: 10, severity: 'Moderate', selfHarm: false });
  assert.equal(scoreScreener('GAD-7', [0, 0, 0, 0, 0, 0, 3]).selfHarm, false); // only PHQ-9 has item 9
});

test('incomplete or invalid answers are rejected', () => {
  assert.throws(() => scoreScreener('PHQ-9', [1, 1, 1]));
  assert.throws(() => scoreScreener('GAD-7', [0, 0, 0, 0, 0, 0, null]));
  assert.throws(() => scoreScreener('GAD-7', [0, 0, 0, 0, 0, 0, 4]));
  assert.throws(() => scoreScreener('BDI', []));
});

test('weekly activity: 12 weeks ending today, mood average and journal count per week', () => {
  const moods = { '2026-12-08': 'Happy', '2026-12-02': 'Sad', '2026-12-01': 'Okay', '2026-11-25': 'Angry' };
  const journal = ['2026-12-08', '2026-12-07', '2026-12-02', '2026-12-01', '2026-09-01'];
  const w = weeklyActivity(moods, journal, today, 12);
  assert.equal(w.length, 12);
  assert.deepEqual(w[11], { label: '2/12', start: '2026-12-02', end: '2026-12-08', mood: 3.5, moodDays: 2, entries: 3 });
  assert.deepEqual(w[10], { label: '25/11', start: '2026-11-25', end: '2026-12-01', mood: 2.5, moodDays: 2, entries: 1 });
  assert.equal(w[0].start, '2026-09-16');
  assert.equal(w[0].mood, null);
  assert.equal(w.reduce((a, x) => a + x.entries, 0), 4); // 1 Sep is outside the 12 weeks
});

test('screener points: oldest first, one key per test, any timestamp shape', () => {
  const pts = screenerPoints([
    { testType: 'GAD-7', score: 8, timestamp: { seconds: Date.UTC(2026, 11, 5) / 1000 } },
    { testType: 'PHQ-9', score: 12, timestamp: { toMillis: () => Date.UTC(2026, 10, 20) } },
    { testType: 'PHQ-9', score: 9, timestamp: '2026-12-06T10:00:00Z' },
    { testType: 'PHQ-9', score: 7, timestamp: null }, // still pending, skipped
  ]);
  assert.equal(pts.length, 3);
  assert.equal(pts[0]['PHQ-9'], 12);
  assert.equal(pts[0]['GAD-7'], undefined);
  assert.equal(pts[1]['GAD-7'], 8);
  assert.equal(pts[2]['PHQ-9'], 9);
});

test('latest result and change since the previous one', () => {
  const rs = [
    { testType: 'PHQ-9', score: 14, severity: 'Moderate', timestamp: 1000 },
    { testType: 'PHQ-9', score: 9, severity: 'Mild', timestamp: 3000 },
    { testType: 'GAD-7', score: 6, severity: 'Mild', timestamp: 2000 },
  ];
  const phq = latestOf(rs, 'PHQ-9');
  assert.equal(phq.latest.score, 9);
  assert.equal(phq.previous.score, 14);
  assert.equal(phq.change, -5);
  assert.equal(phq.count, 2);
  assert.equal(latestOf(rs, 'GAD-7').change, null);
  assert.equal(latestOf([], 'PHQ-9'), null);
  assert.equal(toMillis(undefined), null);
});

test('journal entries in the last 30 days', () => {
  assert.equal(entriesInLastDays(['2026-12-08', '2026-11-09', '2026-11-08', '2026-12-09'], today, 30), 2);
});
