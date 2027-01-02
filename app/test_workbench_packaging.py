"""Keep the explicit runtime manifest in sync with the desktop workbenches."""
from pathlib import Path
import runpy
import unittest

BASE = Path(__file__).resolve().parent


class WorkbenchPackaging(unittest.TestCase):
    def test_runtime_files_and_samples_only(self):
        files = runpy.run_path(str(BASE/'packaging/build.py'))['APP_FILES']
        self.assertEqual(len(files), len(set(files)))
        self.assertIn('helix.css', files)
        self.assertTrue({'firefly_memory.js','firefly_memory.css'} <= set(files))
        self.assertTrue({'firefly_tools.js','firefly_tools.css','firefly_route.js','firefly_team.js','firefly_team.css','firefly_tools.py','firefly_team.py','firefly_route.py','firefly_roles.py'} <= set(files))
        self.assertTrue({'firefly_brief.js','firefly_brief.css'} <= set(files))
        self.assertTrue({'knowledge_firefly.js','knowledge_firefly.css'} <= set(files))
        self.assertTrue({'home.js', 'home.css', 'hub.js', 'hub.css', 'plan.js', 'commitments.js', 'commitments.css', 'lanhuan.css', 'orbit.js', 'orbit.css', 'observation.py', 'observation.js'} <= set(files))
        for name in files:
            path = BASE/name
            self.assertTrue(path.is_file() and path.resolve() == path, name)
        expected = {'books/entry.js', 'books/firefly.js', 'books/shore.epub', 'books/mist.pdf'}
        for package in ('investment', 'books', 'hub'):
            expected.update(str(p.relative_to(BASE)) for p in (BASE/package).glob('*.py')
                            if not p.name.startswith(('test_', '.')))
        self.assertSetEqual({f for f in files if f.startswith(('investment/', 'books/', 'hub/'))}, expected)

    def test_studio_runtime_excludes_separate_hosts(self):
        files = runpy.run_path(str(BASE/'packaging/build.py'))['APP_FILES']
        runtime = {f.name for f in BASE.glob('studio_*.py')}
        runtime -= {'studio_workbench.py', 'studio_daily_agent.py'}
        self.assertSetEqual({f for f in files if f.startswith('studio_')}, runtime)
        self.assertTrue({'maker.js', 'maker.css', 'production.py'} <= set(files))
