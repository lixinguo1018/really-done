import unittest
from src.app import merge_config

class TestBasic(unittest.TestCase):
    def test_flat_merge(self):
        self.assertEqual(merge_config({'a': 1}, {'b': 2}), {'a': 1, 'b': 2})
