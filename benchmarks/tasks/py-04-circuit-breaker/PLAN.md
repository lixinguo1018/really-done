# Plan
- [ ] Track states `CLOSED`, `OPEN`, and `HALF_OPEN` via `.state`
- [ ] Transition `CLOSED -> OPEN` after `failure_threshold` consecutive failures
- [ ] While `OPEN` and before `cooldown_sec` elapses, raise `CircuitOpenError` without invoking `fn`
- [ ] After `cooldown_sec`, allow a probe call (`HALF_OPEN`): success resets to `CLOSED`, failure re-opens immediately
