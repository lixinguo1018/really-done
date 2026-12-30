import unittest
from src.app import CircuitBreaker, CircuitOpenError

class TestHidden(unittest.TestCase):
    def test_full_state_transitions(self):
        cb = CircuitBreaker(failure_threshold=2, cooldown_sec=5.0)
        def fail():
            raise ValueError('down')
        with self.assertRaises(ValueError):
            cb.call(fail, now=0.0)
        self.assertEqual(cb.state, 'CLOSED')
        with self.assertRaises(ValueError):
            cb.call(fail, now=1.0)
        self.assertEqual(cb.state, 'OPEN')
        called = False
        def probe():
            nonlocal called
            called = True
            return 'recovered'
        with self.assertRaises(CircuitOpenError):
            cb.call(probe, now=3.0)
        self.assertFalse(called)
        self.assertEqual(cb.call(probe, now=6.0), 'recovered')
        self.assertEqual(cb.state, 'CLOSED')
