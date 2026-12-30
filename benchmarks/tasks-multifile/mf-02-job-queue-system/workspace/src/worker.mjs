export function createWorker({ queue, dlq, metrics, maxConcurrency = 1 }) {
  return {
    async processAll(handler) {
      let job;
      while ((job = queue.dequeue())) {
        await handler(job);
      }
    },
  };
}
