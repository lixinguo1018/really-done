# Plan
- [ ] Validate `capacity > 0` and `refill_per_sec > 0` (raise `ValueError`)
- [ ] Implement `consume(tokens, now)` returning `True` if enough tokens are available, else `False` without deducting
- [ ] Refill tokens smoothly by `(now - last_ts) * refill_per_sec` capped at `capacity`
- [ ] Reject `tokens <= 0` in `consume` by raising `ValueError`
