import unittest
from src.app import CircuitBreaker

class TestBasic(unittest.TestCase):
    def test_closed_success(self):
        cb = CircuitBreaker(failure_threshold=2, cooldown_sec=5.0)
        self.assertEqual(cb.call(lambda: 'ok', now=0.0), 'ok')
