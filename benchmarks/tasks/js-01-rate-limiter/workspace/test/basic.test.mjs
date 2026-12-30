import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/index.mjs';

test('basic allow within limit', () => {
  const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(rl.allow('u1', 100), true);
  assert.equal(rl.allow('u1', 200), true);
});
