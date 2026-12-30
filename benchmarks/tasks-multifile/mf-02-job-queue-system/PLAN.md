# Plan: Async Job Queue + Worker + DLQ + Metrics
- [ ] In `src/queue.mjs`: implement priority ordering (`high` > `normal` > `low`) with FIFO order within the same priority
- [ ] In `src/worker.mjs`: enforce `maxConcurrency` limit when draining jobs in `processAll(handler)`
- [ ] In `src/worker.mjs` and `src/dlq.mjs`: retry failing jobs up to `maxRetries` times before moving them to DLQ with `lastError`
- [ ] In `src/dlq.mjs`: implement `replay(jobId, queue)` that removes the job from DLQ and re-enqueues it into `queue` with `attempts: 0` (returns boolean)
- [ ] In `src/worker.mjs`: enforce per-job `timeoutMs` (if handler does not settle in time, treat as failure and retry/DLQ)
- [ ] In `src/metrics.mjs` and wired into queue/worker/dlq: `snapshot()` returns `{ enqueued, succeeded, failed, retried, dlqSize }`
