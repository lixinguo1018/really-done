import unittest
from src.app import paginate

class TestBasic(unittest.TestCase):
    def test_first_page(self):
        res = paginate([1, 2, 3], limit=2)
        self.assertEqual(res['items'], [1, 2])
