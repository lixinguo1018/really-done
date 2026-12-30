import unittest
from src.app import merge_config

class TestHidden(unittest.TestCase):
    def test_deep_merge_immutability_lists_and_env(self):
        base = {'db': {'host': 'localhost', 'port': 5432}, 'tags': ['a']}
        override = {'db': {'port': 5433, 'url': 'pg://${DB_HOST:-127.0.0.1}/${DB_NAME}'}, 'tags': ['b']}
        out = merge_config(base, override, list_strategy='append', env={'DB_NAME': 'app'})
        self.assertEqual(out['db']['host'], 'localhost')
        self.assertEqual(out['db']['port'], 5433)
        self.assertEqual(out['db']['url'], 'pg://127.0.0.1/app')
        self.assertEqual(out['tags'], ['a', 'b'])
        self.assertEqual(base['tags'], ['a'])
        with self.assertRaises(KeyError):
            merge_config({}, {'k': '${MISSING_VAR}'}, env={})
