import unittest
from src.ledger import Ledger
class TestBasic(unittest.TestCase):
    def test_create_account(self):
        l = Ledger()
        l.create_account('cash', 'asset')
        self.assertIn('cash', l.accounts)
