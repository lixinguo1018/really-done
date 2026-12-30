export function createLruCache({ capacity }) {
  const map = new Map();
  let evictions = 0;
  return {
    get(key, nowMs = Date.now()) {
      const entry = map.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt !== undefined && nowMs >= entry.expiresAt) {
        map.delete(key);
        return undefined;
      }
      map.delete(key);
      map.set(key, entry);
      return entry.val;
    },
    set(key, val, ttlMs, nowMs = Date.now()) {
      if (map.has(key)) map.delete(key);
      else if (map.size >= capacity) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
        evictions++;
      }
      const expiresAt = ttlMs !== undefined ? nowMs + ttlMs : undefined;
      map.set(key, { val, expiresAt });
    },
    delete(key) {
      return map.delete(key);
    },
    stats() {
      return { size: map.size, evictions };
    },
  };
}
