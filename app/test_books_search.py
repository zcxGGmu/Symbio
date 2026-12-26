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
            self.assertEqual(first['counts'], [2]*53)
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

    def test_expansion_keeps_raw_spelling_and_longest_literal_alias(self):
        key = self.edition('# 记录\n🌊Tide tides tideless Tide.\n潮水、小潮、潮、小潮。\n'
                           'study studies studied studying Restudy.\nRUN ran Running run runners.\n[.*] <i>')
        queries = [
            ('tide', ['潮', '小潮', '潮水'], ['Tide','tides','Tide','潮水','小潮','潮','小潮']),
            ('study', [], ['study','studies','studied','studying']),
            ('run', [], ['RUN','ran','Running','run']),
            ('不存在', ['[.*]', '<i>'], ['[.*]', '<i>']),
        ]
        original = self.call('bookOpen', book=key['book'], version=key['version'], chapter='c1')
        for indexed in (False, True):
            if indexed:
                self.call('bookIndexBuild', **key)
            for term, aliases, words in queries:
                result = self.call('bookFullSearch', **key, term=term, mode='expand', aliases=aliases)
                self.assertEqual([h['word'] for h in result['hits']], words)
                for h in result['hits']:
                    a = h['anchor']
                    p = original['paragraphs'][h['ordinal'] - 1]
                    self.assertEqual(p['text'][a['start']:a['end']], h['word'])
                    kind = 'alias' if h['word'] in aliases else 'exact' if h['word'] == term else 'form'
                    self.assertEqual(h['kind'], kind)
        self.assertEqual(self.call('bookFullSearch', **key, term='Tide')['total'], 2)
        for options in (dict(mode='other'), dict(mode='exact', aliases=['潮']), dict(aliases=['潮']*6),
                        dict(aliases=['x\n']), dict(aliases=['x'*41]), dict(aliases=[False]), dict(aliases='x')):
            with self.assertRaises(ValueError):
                self.call('bookFullSearch', **key, term='潮', **dict({'mode':'expand'}, **options))

    def test_cutoff_precedes_counts_context_headings_pages_and_model_selection(self):
        import books
        import json
        key = self.edition('# 序曲\n海潮。\n# 灯塔\n🌊潮起。夜航者看见灯塔。后文机密，潮起。\n# 结局秘密\n潮起。')
        at = self.call('bookOpen', book=key['book'], version=key['version'], chapter='c2')
        row = at['paragraphs'][1]
        limit = dict(row['anchor'], end=row['text'].index('后文'))
        query = dict(key, term='海潮', aliases=['灯塔'], mode='expand', until=limit)
        for indexed in (False, True):
            if indexed:
                self.call('bookIndexBuild', **key)
            r = self.call('bookFullSearch', **query)
            self.assertEqual((r['total'], [h['kind'] for h in r['hits']]), (3, ['exact','alias','alias']))
            self.assertEqual(self.call('bookFullSearch', **dict(query, offset=3))['hits'], [])
            self.assertEqual(r['counts'], [1, 2])
            self.assertNotIn('后文', str(r))
            self.assertNotIn('结局', str(r))
            single = self.call('bookFullSearch', **key, term='潮起', until=dict(limit, end=2))
            self.assertEqual(single['total'], 0)
            for bad in (None, {}, dict(limit, chapter='c99'), dict(limit, version='abc'),
                        dict(limit, end=9999), dict(limit, start=False), dict(limit, revision='stale')):
                with self.assertRaises(ValueError):
                    self.call('bookFullSearch', **dict(query, until=bad, term='没有命中'))
        h = r['hits'][-1]
        quote = h['excerpt']
        self.assertEqual(quote['text'], '夜航者看见灯塔。')
        material = dict(row['anchor'], start=quote['start'], end=quote['end'])
        args = dict(book=key['book'], version=key['version'], chapter='c2', revision=at['revision'], scope=['p2'])
        guide = dict(schema=1, view='map', edges=[], missing=[], nodes=[
            dict(id='n1', kind='observation', text='航标', detail='有人看见灯塔。',
                 ask='谁看见了？', refs=[dict(source='s1', quote='看见灯塔')])])
        with patch.object(books, '_pending', {}), mock_text(json.dumps(guide)) as send:
            preview = self.call('bookGuidePreview', **args, question='看到了什么？', anchors=[material])
            send.assert_not_called()
            self.assertEqual(json.loads(preview['prompt'].splitlines()[-1])['passages'],
                             [dict(source='s1', text=quote['text'])])
            answer = self.call('bookGuideGenerate', **args, ticket=preview['ticket'], snapshot=preview['snapshot'])
            send.assert_called_once()
            ref = answer['guide']['nodes'][0]['refs'][0]
            self.assertEqual(self.call('bookLocate', **args, anchor=ref['anchor'])['text'], '看见灯塔')

    def test_pdf_page_ceiling_and_exact_coordinates(self):
        import importlib.util
        if not importlib.util.find_spec('pymupdf'):
            self.skipTest('Optional PDF component unavailable')
        from test_books_pdf import encoded, sample
        key = self.edition(encoded(sample()), format='pdf')
        self.call('bookIndexBuild', **key)
        with patch.object(library.pdf, 'parse', side_effect=AssertionError):
            result = self.call('bookFullSearch', **key, term='line', mode='expand', aliases=['Evidence'])
            self.assertEqual(result['hits'][-1]['anchor']['page'], 2)
            until = result['hits'][1]['anchor']
            first = self.call('bookFullSearch', **key, until=until, term='line')
            self.assertEqual(first['counts'], [2])
            self.assertEqual(first['total'], 2)
            self.assertEqual(first['hits'][1]['excerpt']['text'], 'Second line')
            self.assertNotIn('Third', str(first))
            with self.assertRaises(ValueError):
                self.call('bookFullSearch', **key, term='line', until=dict(until, page=2))
