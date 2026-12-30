# Plan
- [ ] Retry `fn(attempt)` up to `maxAttempts` times with exponential delay `baseDelayMs * 2^(attempt-1)` capped at `maxDelayMs`
- [ ] Support custom `shouldRetry(err)` predicate (rethrow immediately when false)
- [ ] Support `signal` (AbortSignal) to abort before or during backoff wait
- [ ] Accept custom `sleep` function for deterministic testing
