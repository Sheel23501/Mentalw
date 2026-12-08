// Unit tests for organisation helpers (step 5.1). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newInviteCode, normaliseCode, normaliseDomain, emailDomain, ORG_ID_RE } from '../server/orgs.js';

test('invite codes: TRU-XXXX-XXXX from an unambiguous alphabet, and a stable key', () => {
  for (let i = 0; i < 50; i += 1) {
    const c = newInviteCode();
    assert.match(c, /^TRU-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(normaliseCode(c), c.replace(/-/g, ''));
  }
  assert.equal(normaliseCode(' tru-7kq2-m9xd '), 'TRU7KQ2M9XD');
  assert.equal(normaliseCode(''), '');
});

test('domains are lower-cased and stripped of @', () => {
  assert.equal(normaliseDomain(' @DU.ac.IN '), 'du.ac.in');
  assert.equal(emailDomain('Student@Students.DU.ac.in'), 'students.du.ac.in');
  assert.equal(emailDomain('not-an-email'), null);
  assert.equal(emailDomain(null), null);
});

test('org ids: lower-case slugs only', () => {
  for (const ok of ['du', 'iit-delhi', 'acme2026']) assert.ok(ORG_ID_RE.test(ok), ok);
  for (const bad of ['DU', 'a', '-du', 'du/x', 'x'.repeat(41)]) assert.equal(ORG_ID_RE.test(bad), false, bad);
});
