// Unit tests for src/utils/counsellorFilters.js (step 3.4). Run: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterCounsellors, optionsFrom, activeFilterCount, EMPTY_FILTERS } from '../src/utils/counsellorFilters.js';
import { profileLanguages } from '../src/config/counsellorProfile.js';

const doctors = [
  { id: 'a', displayName: 'Dr Asha', specialisations: ['Anxiety', 'Grief and loss'], languages: ['English', 'Hindi'], gender: 'Female' },
  { id: 'b', displayName: 'Dr Bala', specialisations: ['Depression'], languages: ['Tamil', 'English'], gender: 'Male' },
  { id: 'c', displayName: 'Dr Chitra', specialization: 'Anxiety, CBT', gender: 'Female' }, // pre-3.2 profile
  { id: 'd', displayName: 'Dr Dev', specialisations: ['Addiction'], languages: ['Hindi'], gender: '' },
];
const ids = (list) => list.map((d) => d.id).join('');
const run = (filters, counts) => ids(filterCounsellors(doctors, { ...EMPTY_FILTERS, ...filters }, counts));

test('no filters: everyone', () => assert.equal(run({}), 'abcd'));

test('each filter narrows the list', () => {
  assert.equal(run({ specialisation: 'Anxiety' }), 'ac'); // includes the old free-text profile
  assert.equal(run({ language: 'Hindi' }), 'ad');
  assert.equal(run({ gender: 'Female' }), 'ac');
  assert.equal(run({ availableThisWeek: true }, { a: 3, b: 0, c: 1 }), 'ac');
});

test('filters combine (AND)', () => {
  assert.equal(run({ specialisation: 'Anxiety', language: 'Hindi' }), 'a');
  assert.equal(run({ gender: 'Female', availableThisWeek: true }, { a: 0, c: 2 }), 'c');
  assert.equal(run({ language: 'Tamil', gender: 'Female' }), '');
});

test('matching ignores case; search covers names and specialisations', () => {
  assert.equal(run({ language: 'hindi' }), 'ad');
  assert.equal(run({ search: 'grief' }), 'a');
  assert.equal(run({ search: 'dr d' }), 'd');
});

test('unknown availability matches nobody when the filter is on', () => {
  assert.equal(run({ availableThisWeek: true }, null), '');
});

test('options include custom values counsellors added', () => {
  const opts = optionsFrom(['English', 'Hindi'], [...doctors, { id: 'e', languages: ['Bhojpuri'] }], profileLanguages);
  assert.deepEqual(opts, ['Bhojpuri', 'English', 'Hindi', 'Tamil']);
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, language: 'Hindi', availableThisWeek: true }), 2);
});
