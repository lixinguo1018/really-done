import unittest
from src.app import TokenBucket

class TestBasic(unittest.TestCase):
    def test_initial_consume(self):
        b = TokenBucket(5, 1, now=0.0)
        self.assertTrue(b.consume(2, now=0.0))
