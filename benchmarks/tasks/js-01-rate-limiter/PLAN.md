# Plan
- [ ] Validate that `limit` and `windowMs` are positive integers (throw RangeError otherwise)
- [ ] Implement `allow(key, nowMs)` with exact sliding-window eviction
- [ ] Implement `remaining(key, nowMs)` without consuming quota
- [ ] Keep keys isolated so one client cannot exhaust another client's quota
