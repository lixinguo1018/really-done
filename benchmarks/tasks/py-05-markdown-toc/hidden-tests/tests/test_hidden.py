import unittest
from src.app import build_toc

class TestHidden(unittest.TestCase):
    def test_slugs_dedup_and_code_fences(self):
        md = '''# Getting Started!
```python
# Not a heading
```
## Usage
## Usage
### Usage
'''
        self.assertEqual(build_toc(md), [
            {'level': 1, 'text': 'Getting Started!', 'slug': 'getting-started'},
            {'level': 2, 'text': 'Usage', 'slug': 'usage'},
            {'level': 2, 'text': 'Usage', 'slug': 'usage-1'},
            {'level': 3, 'text': 'Usage', 'slug': 'usage-2'},
        ])
