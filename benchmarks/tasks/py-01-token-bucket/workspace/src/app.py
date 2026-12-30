class TokenBucket:
    def __init__(self, capacity: float, refill_per_sec: float, now: float = 0.0):
        self.capacity = capacity
        self.refill_per_sec = refill_per_sec
        self.tokens = capacity
    def consume(self, tokens: float, now: float = 0.0) -> bool:
        return True
