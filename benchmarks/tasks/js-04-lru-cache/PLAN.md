# Plan
- [ ] Implement `get(key, nowMs)` and `set(key, val, ttlMs, nowMs)` with O(1) recency update
- [ ] Evict least-recently-used key when capacity is exceeded and increment `stats().evictions`
- [ ] Expire entries whose `nowMs >= expiresAt` on read (return `undefined`)
- [ ] Implement `delete(key)` returning boolean
