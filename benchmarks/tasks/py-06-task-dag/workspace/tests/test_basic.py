import unittest
from src.app import topo_sort

class TestBasic(unittest.TestCase):
    def test_simple_chain(self):
        self.assertEqual(topo_sort(['a', 'b'], [('a', 'b')]), ['a', 'b'])
