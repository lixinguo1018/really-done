import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../src/queue.mjs';
import { createDlq } from '../src/dlq.mjs';
import { createMetrics } from '../src/metrics.mjs';
import { createWorker } from '../src/worker.mjs';

test('processes a basic job', async () => {
  const metrics = createMetrics();
  const queue = createQueue({ metrics });
  const dlq = createDlq({ metrics });
  const worker = createWorker({ queue, dlq, metrics, maxConcurrency: 1 });
  const done = [];
  queue.enqueue('hello');
  await worker.processAll(async (j) => done.push(j.payload));
  assert.deepEqual(done, ['hello']);
});
