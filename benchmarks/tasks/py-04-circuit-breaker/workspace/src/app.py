class CircuitOpenError(RuntimeError):
    pass

class CircuitBreaker:
    def __init__(self, failure_threshold=3, cooldown_sec=10.0):
        self.state = 'CLOSED'
    def call(self, fn, now=0.0):
        return fn()
