export function createQueue() {
  const items = [];
  let seq = 1;
  return {
    enqueue(payload, opts = {}) {
      const job = { id: String(seq++), payload, priority: opts.priority ?? 'normal', attempts: 0, maxRetries: opts.maxRetries ?? 0, timeoutMs: opts.timeoutMs };
      items.push(job);
      return job;
    },
    dequeue() { return items.shift(); },
    size() { return items.length; },
  };
}
