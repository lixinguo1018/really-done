export function createRateLimiter({ limit, windowMs }) {
  return {
    allow(_key, _nowMs = Date.now()) { return true; },
    remaining(_key, _nowMs = Date.now()) { return limit; },
  };
}
