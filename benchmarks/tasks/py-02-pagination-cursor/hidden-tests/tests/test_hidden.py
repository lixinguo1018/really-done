import unittest
from src.app import paginate

class TestHidden(unittest.TestCase):
    def test_full_iteration_and_errors(self):
        data = list(range(7))
        seen = []
        cursor = None
        while True:
            page = paginate(data, limit=3, cursor=cursor)
            seen.extend(page['items'])
            if not page['has_more']:
                self.assertIsNone(page['next_cursor'])
                break
            self.assertIsNotNone(page['next_cursor'])
            cursor = page['next_cursor']
        self.assertEqual(seen, data)
        with self.assertRaises(ValueError):
            paginate(data, limit=0)
        with self.assertRaises(ValueError):
            paginate(data, limit=2, cursor='not-valid-base64!!!')
