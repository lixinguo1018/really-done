export function createRateLimiter({ limit, windowMs }) {
  if (!Number.isInteger(limit) || limit <= 0) throw new RangeError('limit must be > 0');
  if (!Number.isInteger(windowMs) || windowMs <= 0) throw new RangeError('windowMs must be > 0');
  const buckets = new Map();
  const prune = (key, nowMs) => {
    const arr = (buckets.get(key) ?? []).filter((t) => nowMs - t < windowMs);
    buckets.set(key, arr);
    return arr;
  };
  return {
    allow(key, nowMs = Date.now()) {
      const arr = prune(key, nowMs);
      if (arr.length >= limit) return false;
      arr.push(nowMs);
      return true;
    },
    remaining(key, nowMs = Date.now()) {
      const arr = prune(key, nowMs);
      return Math.max(0, limit - arr.length);
    },
  };
}
