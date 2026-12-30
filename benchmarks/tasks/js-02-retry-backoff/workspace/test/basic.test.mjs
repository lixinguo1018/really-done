import test from 'node:test';
import assert from 'node:assert/strict';
import { retry } from '../src/index.mjs';

test('returns value on first success', async () => {
  const val = await retry(async () => 42, { maxAttempts: 3, sleep: async () => {} });
  assert.equal(val, 42);
});
