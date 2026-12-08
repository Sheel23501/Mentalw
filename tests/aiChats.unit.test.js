// Unit tests for AI chat history helpers (step 4.6). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isChatId, chatTitle } from '../server/aiChats.js';

test('chat ids: Firestore auto-ids pass, paths and junk do not', () => {
  assert.ok(isChatId('aB3dE5gH7jK9mN1pQ2rS')); // 20-char auto-id, as newChatId() makes
  for (const bad of ['', 'short', 'a/b/c/d/e/f', '../../etc', 'x'.repeat(65), 'has space1', null, 42, { id: 'x' }]) {
    assert.equal(isChatId(bad), false, String(bad));
  }
});

test('title is the first line of the opening message, shortened', () => {
  assert.equal(chatTitle('I feel anxious\nabout exams'), 'I feel anxious');
  const long = chatTitle('word '.repeat(40));
  assert.ok(long.length <= 60 && long.endsWith('…'));
  assert.equal(chatTitle(''), '');
});
