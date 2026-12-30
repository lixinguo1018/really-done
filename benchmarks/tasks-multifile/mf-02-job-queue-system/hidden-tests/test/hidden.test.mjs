import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../src/queue.mjs';
import { createDlq } from '../src/dlq.mjs';
import { createMetrics } from '../src/metrics.mjs';
import { createWorker } from '../src/worker.mjs';

test('priority + FIFO ordering and maxConcurrency enforcement', async () => {
  const metrics = createMetrics();
  const queue = createQueue({ metrics });
  const dlq = createDlq({ metrics });
  const worker = createWorker({ queue, dlq, metrics, maxConcurrency: 2 });

  queue.enqueue('low1', { priority: 'low' });
  queue.enqueue('high1', { priority: 'high' });
  queue.enqueue('norm1', { priority: 'normal' });
  queue.enqueue('high2', { priority: 'high' });

  const order = [];
  let active = 0;
  let maxActive = 0;
  await worker.processAll(async (j) => {
    order.push(j.payload);
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active--;
  });

  assert.deepEqual(order.slice(0, 2), ['high1', 'high2']);
  assert.equal(order[2], 'norm1');
  assert.equal(order[3], 'low1');
  assert.ok(maxActive <= 2 && maxActive >= 2);
});

test('retries, timeout, DLQ replay, and metrics snapshot', async () => {
  const metrics = createMetrics();
  const queue = createQueue({ metrics });
  const dlq = createDlq({ metrics });
  const worker = createWorker({ queue, dlq, metrics, maxConcurrency: 1 });

  let flakyCalls = 0;
  queue.enqueue('flaky', { maxRetries: 2 });
  queue.enqueue('alwaysFail', { maxRetries: 1 });
  const slowJob = queue.enqueue('slow', { maxRetries: 0, timeoutMs: 25 });

  await worker.processAll(async (j) => {
    if (j.payload === 'flaky') {
      flakyCalls++;
      if (flakyCalls < 2) throw new Error('temp');
      return;
    }
    if (j.payload === 'alwaysFail') throw new Error('perm');
    if (j.payload === 'slow') await new Promise((r) => setTimeout(r, 120));
  });

  assert.equal(dlq.list().length, 2);
  const snap = metrics.snapshot();
  assert.equal(snap.enqueued, 3);
  assert.equal(snap.succeeded, 1);
  assert.equal(snap.failed, 2);
  assert.ok(snap.retried >= 2);
  assert.equal(snap.dlqSize, 2);

  assert.equal(dlq.replay(slowJob.id, queue), true);
  assert.equal(dlq.replay('nonexistent', queue), false);
  assert.equal(dlq.list().length, 1);
  assert.equal(queue.size(), 1);
});
