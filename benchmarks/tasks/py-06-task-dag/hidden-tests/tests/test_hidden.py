import unittest
from src.app import topo_sort

class TestHidden(unittest.TestCase):
    def test_deterministic_isolated_and_cycle(self):
        order = topo_sort(['c', 'a', 'b', 'z'], [('b', 'c'), ('a', 'c')])
        self.assertEqual(order, ['a', 'b', 'c', 'z'])
        with self.assertRaises(ValueError):
            topo_sort(['a', 'b'], [('a', 'b'), ('b', 'a')])
