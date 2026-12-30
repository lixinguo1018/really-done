class CircuitOpenError(RuntimeError):
    pass

class CircuitBreaker:
    def __init__(self, failure_threshold=3, cooldown_sec=10.0):
        self.failure_threshold = failure_threshold
        self.cooldown_sec = cooldown_sec
        self.state = 'CLOSED'
        self._failures = 0
        self._opened_at = 0.0

    def call(self, fn, now=0.0):
        if self.state == 'OPEN':
            if now - self._opened_at < self.cooldown_sec:
                raise CircuitOpenError('circuit is open')
            self.state = 'HALF_OPEN'
        try:
            res = fn()
        except Exception:
            self._failures += 1
            if self.state == 'HALF_OPEN' or self._failures >= self.failure_threshold:
                self.state = 'OPEN'
                self._opened_at = now
            raise
        self._failures = 0
        self.state = 'CLOSED'
        return res
