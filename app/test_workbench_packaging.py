"""Keep the explicit runtime manifest in sync with the two workbenches."""
from pathlib import Path
import runpy
import unittest

BASE = Path(__file__).resolve().parent


class WorkbenchPackaging(unittest.TestCase):
    def test_runtime_files_and_samples_only(self):
        files = runpy.run_path(str(BASE/'packaging/build.py'))['APP_FILES']
        self.assertEqual(len(files), len(set(files)))
        for name in files:
            path = BASE/name
            self.assertTrue(path.is_file() and path.resolve() == path, name)
        expected = {'books/entry.js', 'books/shore.epub', 'books/mist.pdf'}
        for package in ('investment', 'books'):
            expected.update(str(p.relative_to(BASE)) for p in (BASE/package).glob('*.py')
                            if not p.name.startswith(('test_', '.')))
        self.assertSetEqual({f for f in files if f.startswith(('investment/', 'books/'))}, expected)
