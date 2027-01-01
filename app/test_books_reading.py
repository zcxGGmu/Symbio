"""R06 library migration, reading marks, resume positions and exact AI excerpts."""
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import books
import desk
from ai_mock import mock_text


class Reading(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for guard in (patch.object(desk, 'DATA', Path(temp.name) / 'data'),
                      patch.object(books, '_pending', {})):
            guard.start()
            self.addCleanup(guard.stop)
        data = dict(title='海岸', edition='合成版', format='md', synthetic=True,
                    text='# 清晨\n🌊水位上升。左页写着水位上升。没有日期。\n风向偏北。\n# 暮色\n水位上升。')
        confirmation = self.call('bookImportPreview', **data)['confirmation']
        self.item = self.call('bookImport', confirmation=confirmation, **data)['item']
        self.path = desk.DATA / '书籍' / 'library.sqlite3'
        self.address = dict(book=self.item['book'], version=self.item['version'], chapter='c1')
        b = self.call('bookOpen', **self.address)
        self.scope = dict(self.address, revision=b['revision'], scope=['p2'])
        self.base = dict(self.address, revision=b['revision'], editionRev=1, rev=0)
        self.row = b['paragraphs'][1]
        self.anchor = self.row['anchor']
        self.second = dict(self.anchor, start=10, end=14)
        self.end = b['paragraphs'][2]['anchor']

    def call(self, op, **data):
        return desk.action(dict(dict(scene='read', practice=False), **data, op=op))

    def save(self, **extra):
        return self.call('bookMarkSave', **{**self.base, 'kind':'highlight',
                                          'anchors':[self.second], **extra})['mark']

    def test_today_thoughts_are_limited_to_active_personal_notes(self):
        mark = self.save(thought='观察潮汐变化')
        hit, = self.call('bookThoughtsToday')['items']
        self.assertEqual((hit['id'], hit['snippet']), (mark['id'], '观察潮汐变化'))
        self.assertFalse({'thought', 'anchors', 'text'} & hit.keys())
        self.assertEqual(self.call('bookThoughtsToday', practice=True)['items'], [])
        self.call('bookArchive', book=hit['book'], version=hit['version'], rev=1, archived=True)
        self.assertEqual(self.call('bookThoughtsToday')['items'], [])

    def test_thought_search_keeps_editions_private_and_returns_live_targets(self):
        mark = self.save(thought='A'*150+'海潮 IDEA')
        hit, = self.call('bookThoughts', q='idea 海岸')['items']
        self.assertEqual((hit['id'], hit['rev'], hit['version'], hit['chapter']),
                         (mark['id'], mark['rev'], self.item['version'], 'c1'))
        self.assertIn('海潮', hit['snippet'])
        self.assertNotIn('thought', hit)
        self.assertNotIn('anchors', hit)
        self.assertNotIn('水位上升', str(hit))
        self.assertEqual(self.call('bookThoughts', q='海潮', practice=True)['items'], [])
        for bad in ('', '   ', 'a'*161, True):
            with self.assertRaises(ValueError):
                self.call('bookThoughts', q=bad)
        self.save(id=mark['id'], rev=1, thought='潮汐新想法')
        self.assertEqual(self.call('bookThoughts', q='潮汐')['items'][0]['rev'], 2)
        self.assertEqual(self.call('bookThoughts', q='海潮')['items'], [])
        self.call('bookArchive', book=hit['book'], version=hit['version'], rev=1, archived=True)
        self.assertEqual(self.call('bookThoughts', q='潮汐'), dict(items=[], more=False))

    def test_exact_excerpt_preview_and_absolute_citation(self):
        g = dict(schema=1, view='map', edges=[], missing=[], nodes=[
            dict(id='n1', kind='observation', text='看水位', detail='读者选取了水位变化。',
                 ask='怎么观察的？', refs=[dict(source='s1', quote='水位上升')])])
        self.save(thought='私人想法')
        with mock_text(json.dumps(g)) as send:
            def preview():
                return self.call('bookGuidePreview', **self.scope, anchors=[self.second],
                                 question='有什么变化？', thought='伪造')
            def generate(p):
                return self.call('bookGuideGenerate', **self.scope, ticket=p['ticket'], snapshot=p['snapshot'])
            p = preview()
            send.assert_not_called()
            self.assertEqual(p['paragraphs'][0]['text'], '水位上升')
            for text in ('左页', '没有日期', '私人想法', '伪造'):
                self.assertNotIn(text, p['prompt'])
            ref = generate(p)['guide']['nodes'][0]['refs'][0]
            self.assertEqual(ref['anchor'], self.second)
            self.assertEqual(self.call('bookLocate', **self.scope, anchor=ref['anchor'])['text'], ref['quote'])
            g['nodes'][0]['refs'][0]['quote'] = '左页'
            send.return_value = json.dumps(g)
            with self.assertRaises(ValueError):
                generate(preview())
        self.assertNotIn('marks', self.call('bookOpen', **self.scope))

    def test_marks_bound_to_edition_zone_and_range(self):
        anchors = [dict(self.anchor, start=10), dict(self.end, end=2)]
        mark = self.save(anchors=anchors, thought='缺日期', color='rose')
        self.assertEqual(self.call('bookOpen', **self.address)['marks'], [mark])
        with self.assertRaises(ValueError):
            self.save(anchors=anchors)
        changed = self.save(anchors=anchors, id=mark['id'], rev=1, thought='再观察')
        self.assertEqual(changed['rev'], 2)
        for args in (dict(anchors=[dict(self.second, start=True)]), dict(editionRev=2),
                     dict(anchors=[self.second, self.end]), dict(anchors=[self.anchor]*2),
                     dict(kind='bookmark'), dict(color='blue'), dict(thought='水'*1201),
                     dict(practice=True), dict(id=mark['id'], rev=2), dict(anchors=[dict(self.end, version='old')])):
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.save(**args)
        with self.assertRaises(ValueError):
            self.call('bookMarkRemove', **dict(self.base, id=mark['id'], rev=1))
        self.call('bookMarkRemove', **dict(self.base, id=mark['id'], rev=2))
        self.assertEqual(self.call('bookOpen', **self.address)['marks'], [])

    def test_progress_is_independent_of_search_open_and_bookmarks(self):
        position = self.call('bookProgressSave', **self.base, anchor=self.anchor)['progress']
        self.assertEqual(position['position'], 2)
        self.call('bookOpen', **dict(self.address, chapter='c2'))
        self.call('bookLocate', **self.scope, anchor=self.second)
        self.save(kind='bookmark', anchors=[self.anchor])
        self.save(thought='核对日期')
        with self.assertRaises(ValueError):
            self.call('bookProgressSave', **self.base, anchor=self.end)
        self.assertEqual(self.call('bookLibrary')['positions'][self.item['version']], position)
        self.assertEqual(self.call('bookLibrary', practice=True)['positions'], {})
        ref = {k:self.item[k] for k in ('book', 'version', 'rev')}
        self.call('bookArchive', **ref, archived=True)
        with self.assertRaises(ValueError):
            self.save()
        ref['rev'] += 1
        delete = self.call('bookDeletePreview', **ref)
        self.assertEqual(delete['impact'], dict(highlights=1, thoughts=1, bookmarks=1, progress=True))
        self.call('bookDelete', **ref, confirmation=delete['confirmation'])
        with sqlite3.connect(self.path) as db:
            for table in ('positions', 'marks'):
                self.assertFalse(db.execute('SELECT * FROM '+table).fetchall())

    def test_v1_read_migration_and_transactional_rollback(self):
        with sqlite3.connect(self.path) as db:
            db.execute('DROP TABLE marks')
            db.execute('DROP TABLE positions')
            db.execute('PRAGMA user_version=1')
        self.assertEqual(self.call('bookOpen', **self.address)['marks'], [])
        with self.assertRaises(ValueError):
            self.save(anchors=[])
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)
            self.assertFalse(db.execute("SELECT name FROM sqlite_master WHERE name='marks'").fetchone())
        self.save()
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 2)
        self.assertEqual(self.call('bookOpen', **self.address)['paragraphs'][1], self.row)

    def test_literal_search_across_chapters_and_repeated_occurrences(self):
        item = dict(book=self.item['book'], version=self.item['version'], editionRev=1)
        self.save(thought='想法不自动搜')
        result = self.call('bookFullSearch', term='水位上升', **item)
        self.assertEqual(result['total'], 3)
        self.assertEqual([h['anchor']['start'] for h in result['hits']], [1, 10, 0])
        self.assertEqual([h['heading'] for h in result['hits']], ['清晨', '清晨', '暮色'])
        self.assertEqual(result['hits'][1]['anchor'], self.second)
        self.assertEqual(self.call('bookFullSearch', term='想法', **item)['total'], 0)
        for change in (dict(practice=True), dict(offset=-1), dict(editionRev=2), dict(offset=True)):
            with self.assertRaises(ValueError):
                self.call('bookFullSearch', term='水位', **{**item, **change})
        data = dict(title='岸线', edition='第二版', format='txt', synthetic=True, text='海🌊'*59)
        preview = self.call('bookImportPreview', **data)
        new = self.call('bookImport', confirmation=preview['confirmation'], **data)['item']
        page = self.call('bookFullSearch', term='🌊', offset=40, editionRev=1,
                         book=new['book'], version=new['version'])
        self.assertEqual((page['total'], len(page['hits']), page['hits'][0]['anchor']['start']), (59,19,81))
        self.assertEqual(self.call('bookLibrary')['positions'], {})
