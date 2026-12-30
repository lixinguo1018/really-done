import test from 'node:test';
import assert from 'node:assert/strict';
import { retry } from '../src/index.mjs';

test('exponential backoff capped at maxDelayMs', async () => {
  const delays = [];
  let calls = 0;
  const out = await retry(
    async () => {
      calls++;
      if (calls < 4) throw new Error('boom');
      return 'ok';
    },
    { maxAttempts: 4, baseDelayMs: 10, maxDelayMs: 25, sleep: async (ms) => delays.push(ms) },
  );
  assert.equal(out, 'ok');
  assert.deepEqual(delays, [10, 20, 25]);
});
test('respects shouldRetry predicate and AbortSignal', async () => {
  let calls = 0;
  await assert.rejects(
    () => retry(async () => { calls++; throw new Error('fatal'); }, { maxAttempts: 3, shouldRetry: () => false, sleep: async () => {} }),
    /fatal/,
  );
  assert.equal(calls, 1);

  const ac = new AbortController();
  ac.abort(new Error('cancelled'));
  await assert.rejects(() => retry(async () => 'x', { signal: ac.signal }), /cancelled/);
});
