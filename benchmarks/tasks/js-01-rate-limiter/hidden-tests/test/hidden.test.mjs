import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/index.mjs';

test('validates positive integer config', () => {
  assert.throws(() => createRateLimiter({ limit: 0, windowMs: 1000 }), RangeError);
  assert.throws(() => createRateLimiter({ limit: 2, windowMs: -5 }), RangeError);
});
test('enforces sliding window, remaining, and key isolation', () => {
  const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(rl.allow('a', 100), true);
  assert.equal(rl.allow('a', 600), true);
  assert.equal(rl.allow('a', 700), false);
  assert.equal(rl.remaining('a', 700), 0);
  assert.equal(rl.allow('b', 700), true);
  assert.equal(rl.remaining('a', 1100), 1);
  assert.equal(rl.allow('a', 1100), true);
});
