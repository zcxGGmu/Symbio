"""R16. All sources, indexes and backups live under temporary data roots."""
import sqlite3
from unittest.mock import patch

from ai_mock import mock_text
from books import library, search
from test_books_archive import Fixture
from test_books_epub import b64, package


class Search(Fixture):
    def edition(self, text=None, **kwargs):
        if text is None:
            text = '\n'.join(f'# 岸线 {i}\n🌊潮声。第{i}站。潮声。' for i in range(1, 54))
        item = self.add(text, **kwargs)
        return dict(book=item['book'], version=item['version'], editionRev=item['rev'])

    def test_resume_without_rebuilding_verified_prefix_and_exact_fallback(self):
        key = self.edition()
        with mock_text('') as send:
            def read():
                return self.call('bookFullSearch', **key, term='潮声', offset=100)
            first = read()
            self.assertEqual(first.pop('index')['state'], 'empty')
            self.assertEqual((first['total'], len(first['hits'])), (106, 6))
            self.assertEqual(self.call('bookIndexBuild', **key)['done'], 48)
            self.assertEqual(self.call('bookIndexStatus', **key)['state'], 'partial')
            self.assertEqual(read()['hits'], first['hits'])
            with patch.object(search, '_pack', wraps=search._pack) as pack:
                status = self.call('bookIndexBuild', **key)
                self.assertEqual((status['state'], pack.call_count), ('ready', 5))
            with patch.object(library, '_sections', side_effect=AssertionError):
                indexed = read()
                self.assertEqual(indexed.pop('index'), status)
                self.assertEqual(indexed, first)
                self.assertEqual(self.call('bookFullSearch', **key, term='🌊')['total'], 53)
                self.assertEqual(self.call('bookFullSearch', **key, term='风车')['total'], 0)
                self.assertEqual(self.call('bookIndexBuild', **key), status)
            self.assertEqual(self.call('bookIndexClear', **key)['state'], 'empty')
            self.assertEqual(read()['hits'], first['hits'])
            send.assert_not_called()

    def test_corrupt_section_rejected_and_rebuilt_from_original(self):
        key = self.edition('# 小岛\n水痕\n# 回声\n海风\n# 离开\n船')
        self.call('bookIndexBuild', **key)
        with sqlite3.connect(library._file(self.data)) as db:
            db.execute("UPDATE search_sections SET body=? WHERE seq=2", (b'not a chapter',))
        result = self.call('bookFullSearch', **key, term='海风')
        self.assertEqual(result['total'], 1)
        self.assertEqual((result['index']['state'], result['index']['done']), ('repair', 1))
        self.assertEqual(self.call('bookIndexBuild', **key)['state'], 'ready')
        with sqlite3.connect(library._file(self.data)) as db:
            db.execute("UPDATE sources SET original=?", (b'unrelated',))
        for op in ('bookFullSearch', 'bookIndexBuild', 'bookIndexStatus'):
            with self.assertRaises(ValueError):
                self.call(op, **key, **({'term':'海风'} if op == 'bookFullSearch' else {}))

    def test_revision_zone_archive_delete_and_interrupted_commit(self):
        key = self.edition('初版记录')
        other = self.edition('再版内容', book=key['book'], edition='二')
        self.call('bookIndexBuild', **key)
        self.assertEqual(self.call('bookFullSearch', **other, term='初版')['total'], 0)
        for changes in (dict(practice=True), dict(editionRev=True), dict(editionRev=2),
                        dict(extra='no'), dict(version='bad')):
            for op in ('bookIndexBuild', 'bookIndexStatus', 'bookIndexClear'):
                with self.assertRaises(ValueError):
                    self.call(op, **dict(key, **changes))
        target = dict(book=key['book'], version=key['version'])
        self.call('bookArchive', **target, rev=1, archived=True)
        with self.assertRaises(ValueError):
            self.call('bookFullSearch', **key, term='初版')
        self.call('bookArchive', **target, rev=2, archived=False)
        self.assertEqual(self.call('bookIndexStatus', **dict(key, editionRev=3))['state'], 'empty')
        original = search._pack

        def change(*args):
            self.call('bookArchive', **target, rev=3, archived=True)
            return original(*args)
        with patch.object(search, '_pack', side_effect=change), self.assertRaises(ValueError):
            self.call('bookIndexBuild', **dict(key, editionRev=3))
        preview = self.call('bookDeletePreview', **target, rev=4)
        self.call('bookDelete', **target, rev=4, confirmation=preview['confirmation'])
        with self.assertRaises(ValueError):
            self.call('bookIndexStatus', **key)
        with sqlite3.connect(library._file(self.data)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM search_sections').fetchone()[0], 0)

    def test_epub_derived_text_excluded_from_backup_and_restorable(self):
        key = self.edition(b64(package()), format='epub')
        before = self.snap()
        self.call('bookIndexBuild', **key)
        with patch.object(library.epub, 'parse', side_effect=AssertionError):
            hits = self.call('bookFullSearch', **key, term='石阶')['hits']
        self.assertEqual(hits[-1]['anchor']['chapter'], 'c2')
        self.assertEqual(self.snap(), before)
        self.restore(self.zipread(before))
        with patch('desk.DATA', self.out):
            self.assertEqual(self.call('bookIndexStatus', **key)['state'], 'empty')
            self.assertEqual(self.call('bookFullSearch', **key, term='石阶')['hits'], hits)
            self.assertEqual(self.call('bookIndexBuild', **key)['state'], 'ready')
