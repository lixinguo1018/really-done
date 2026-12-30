import unittest
from src.models import Entry
from src.ledger import Ledger
from src.exporter import export_csv
from src.cli import format_summary

class TestHiddenLedger(unittest.TestCase):
    def test_accounts_atomic_post_idempotency_asof_csv_trial_balance(self):
        l = Ledger()
        l.create_account('cash', 'asset')
        l.create_account('rev', 'income')
        l.create_account('rent', 'expense')
        with self.assertRaises(ValueError):
            l.create_account('cash', 'asset')
        with self.assertRaises(ValueError):
            l.create_account('bad', 'invalid_kind')

        # Unbalanced must fail atomically
        with self.assertRaises(ValueError):
            l.post_transaction('t0', [Entry('cash', 'debit', 100), Entry('rev', 'credit', 90)], timestamp=10)
        self.assertEqual(len(l.transactions), 0)

        # Valid post + idempotent replay + conflicting replay
        e1 = [Entry('cash', 'debit', 100), Entry('rev', 'credit', 100)]
        tx1 = l.post_transaction('t1', e1, timestamp=10, memo='Sale, "A"')
        tx1_dup = l.post_transaction('t1', e1, timestamp=10, memo='Sale, "A"')
        self.assertEqual(tx1, tx1_dup)
        self.assertEqual(len(l.transactions), 1)
        with self.assertRaises(ValueError):
            l.post_transaction('t1', [Entry('cash', 'debit', 50), Entry('rev', 'credit', 50)], timestamp=10)

        l.post_transaction('t2', [Entry('rent', 'debit', 40), Entry('cash', 'credit', 40)], timestamp=20, memo='Office')
        self.assertEqual(l.get_balance('cash', as_of=10), 100)
        self.assertEqual(l.get_balance('cash', as_of=20), 60)
        self.assertEqual(l.get_balance('rev'), 100)
        self.assertEqual(l.get_balance('rent'), 40)

        tb = l.trial_balance()
        self.assertEqual(tb['total_debits'], 140)
        self.assertEqual(tb['total_credits'], 140)
        self.assertTrue(tb['balanced'])

        csv_text = export_csv(l.transactions, bom=True)
        self.assertTrue(csv_text.startswith('\ufefftx_id,timestamp,account_id,side,amount,memo'))
        self.assertIn('"Sale, ""A"""', csv_text)

        summary = format_summary(l)
        self.assertIn('140', summary)
