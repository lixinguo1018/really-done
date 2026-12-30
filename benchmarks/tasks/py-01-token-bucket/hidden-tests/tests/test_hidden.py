import unittest
from src.app import TokenBucket

class TestHidden(unittest.TestCase):
    def test_validation(self):
        with self.assertRaises(ValueError):
            TokenBucket(0, 1)
        with self.assertRaises(ValueError):
            TokenBucket(5, -1)
        b = TokenBucket(5, 1, now=0.0)
        with self.assertRaises(ValueError):
            b.consume(0, now=0.0)

    def test_refill_cap_and_no_deduct_on_fail(self):
        b = TokenBucket(4, 2, now=0.0)
        self.assertTrue(b.consume(3, now=0.0))
        self.assertFalse(b.consume(2, now=0.0))
        self.assertTrue(b.consume(1, now=0.0))
        self.assertTrue(b.consume(4, now=10.0))
        self.assertFalse(b.consume(1, now=10.0))
