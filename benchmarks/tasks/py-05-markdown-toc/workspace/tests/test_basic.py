import unittest
from src.app import build_toc

class TestBasic(unittest.TestCase):
    def test_single_heading(self):
        self.assertEqual(build_toc('# Hello'), [{'level': 1, 'text': 'Hello', 'slug': 'hello'}])
