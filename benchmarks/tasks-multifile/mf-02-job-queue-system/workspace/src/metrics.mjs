export function createMetrics() {
  return {
    inc() {},
    snapshot() { return { enqueued: 0, succeeded: 0, failed: 0, retried: 0, dlqSize: 0 }; },
  };
}
