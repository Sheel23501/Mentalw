// Unit tests for client-record input validation (step 3.9). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRecordUpdate, MOOD_SCALE } from '../server/clients.js';

test('goals: trimmed, status defaults to active, ids kept or made', () => {
  const { goals } = parseRecordUpdate({ goals: [{ id: 'g1', text: '  Sleep by 11  ', status: 'achieved' }, { text: 'Walk', status: 'bogus' }] });
  assert.equal(goals[0].id, 'g1');
  assert.equal(goals[0].text, 'Sleep by 11');
  assert.equal(goals[0].status, 'achieved');
  assert.equal(goals[1].status, 'active');
  assert.match(goals[1].id, /^[\w-]+$/);
});

test('bad goals and plans are refused', () => {
  assert.throws(() => parseRecordUpdate({ goals: 'x' }), (e) => e.code === 'BAD_GOALS');
  assert.throws(() => parseRecordUpdate({ goals: [{ text: '' }] }), (e) => e.code === 'BAD_GOALS');
  assert.throws(() => parseRecordUpdate({ goals: Array.from({ length: 21 }, () => ({ text: 'a' })) }), (e) => e.code === 'BAD_GOALS');
  assert.throws(() => parseRecordUpdate({ safetyPlan: { warningSigns: 'a'.repeat(2001) } }), (e) => e.code === 'BAD_PLAN');
  assert.throws(() => parseRecordUpdate({}), (e) => e.code === 'INVALID_REQUEST');
});

test('safety plan keeps only known sections', () => {
  const { safetyPlan } = parseRecordUpdate({ safetyPlan: { warningSigns: ' Not sleeping ', hacker: 'x', peopleToContact: '' } });
  assert.deepEqual(safetyPlan, { warningSigns: 'Not sleeping', peopleToContact: '' });
});

test('mood scale covers the MoodTracker labels', () => {
  assert.deepEqual(Object.keys(MOOD_SCALE).sort(), ['Angry', 'Happy', 'Neutral', 'Okay', 'Sad']);
});
