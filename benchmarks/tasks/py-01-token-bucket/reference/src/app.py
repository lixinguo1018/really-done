class TokenBucket:
    def __init__(self, capacity: float, refill_per_sec: float, now: float = 0.0):
        if capacity <= 0 or refill_per_sec <= 0:
            raise ValueError('capacity and refill_per_sec must be > 0')
        self.capacity = float(capacity)
        self.refill_per_sec = float(refill_per_sec)
        self.tokens = float(capacity)
        self.last_ts = float(now)

    def consume(self, tokens: float, now: float = 0.0) -> bool:
        if tokens <= 0:
            raise ValueError('tokens must be > 0')
        elapsed = max(0.0, float(now) - self.last_ts)
        self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_per_sec)
        self.last_ts = float(now)
        if self.tokens < tokens:
            return False
        self.tokens -= tokens
        return True
