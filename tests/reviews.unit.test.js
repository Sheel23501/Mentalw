// Unit tests for review validation and the counsellor average (step 3.7). Run: npm run test:unit
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToAverage, parseReview } from '../server/reviews.js';

test('rating must be a whole number from 1 to 5; comment trimmed and capped', () => {
  assert.deepEqual(parseReview({ rating: 4, comment: '  helpful  ' }), { rating: 4, comment: 'helpful' });
  assert.deepEqual(parseReview({ rating: '5' }), { rating: 5, comment: '' });
  for (const rating of [0, 6, 3.5, 'x', null, undefined]) {
    assert.throws(() => parseReview({ rating }), (e) => e.code === 'BAD_RATING');
  }
  assert.throws(() => parseReview({ rating: 3, comment: 'a'.repeat(1001) }), (e) => e.code === 'COMMENT_TOO_LONG');
});

test('average updates from count and sum, one decimal place', () => {
  assert.deepEqual(addToAverage({}, 4), { ratingCount: 1, ratingSum: 4, rating: 4 });
  assert.deepEqual(addToAverage({ ratingCount: 1, ratingSum: 4 }, 5), { ratingCount: 2, ratingSum: 9, rating: 4.5 });
  assert.deepEqual(addToAverage({ ratingCount: 2, ratingSum: 9 }, 2), { ratingCount: 3, ratingSum: 11, rating: 3.7 });
  // an old hand-set rating without count/sum is ignored, not averaged in
  assert.deepEqual(addToAverage({ rating: 4.9 }, 3), { ratingCount: 1, ratingSum: 3, rating: 3 });
});
