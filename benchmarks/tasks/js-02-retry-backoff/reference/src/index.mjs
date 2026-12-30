export async function retry(fn, opts = {}) {
  const {
    maxAttempts = 3,
    baseDelayMs = 10,
    maxDelayMs = 1000,
    shouldRetry = () => true,
    signal,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = opts;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) throw signal.reason ?? new Error('Aborted');
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !shouldRetry(err)) throw err;
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      await sleep(delay);
      if (signal?.aborted) throw signal.reason ?? new Error('Aborted');
    }
  }
  throw lastErr;
}
