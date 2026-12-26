"""Exercise the read dispatch with synthetic editions and no model or real data."""
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import books
import desk


class BookSources(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        data = patch.object(desk, 'DATA', Path(temp.name) / 'data')
        data.start()
        self.addCleanup(data.stop)
        self.base = dict(scene='read', practice=True, book='shop-diary', version='v1', chapter='credit')
        self.book = self.call('bookOpen')
        self.base.update(revision=self.book['revision'], scope=['p1', 'p2', 'p3'])
        self.rows = self.book['paragraphs']

    def call(self, op, **kw):
        return desk.action(dict(self.base, op=op, **kw))

    def test_duplicate_text_and_codepoint_offsets(self):
        text = '🌾老客e\u0301，老客。'
        chapter = replace(books.SAMPLE, blocks=(('one', text), ('two', text)))
        with patch.object(books, 'SAMPLE', chapter):
            book = self.call('bookOpen', scope=['one', 'two'])
            scope = dict(revision=book['revision'], scope=['one', 'two'])
            rows = book['paragraphs']
            self.assertEqual(rows[0]['text'], rows[1]['text'])
            self.assertNotEqual(rows[0]['anchor'], rows[1]['anchor'])
            hit = self.call('bookSearch', question='老客', **scope)['hits'][1]
            self.assertEqual((hit['anchor']['start'], hit['anchor']['end']), (1, 3))
            anchor = dict(hit['anchor'], start=6, end=8)
            found = self.call('bookLocate', anchor=anchor, **scope)
            self.assertEqual((found['ordinal'], found['text']), (2, '老客'))
            self.assertEqual(found['anchor']['block'], 'two')
            combined = self.call('bookLocate', anchor=dict(anchor, start=3, end=5), **scope)
            self.assertEqual(combined['text'], 'e\u0301')

    def test_rejects_changed_source_and_wrong_coordinates(self):
        a = self.rows[1]['anchor']
        for field, value in [('version','v2'), ('book','other'), ('chapter','new'),
                             ('block','p0'), ('revision','stale'), ('start',-1),
                             ('start',True), ('end',1.5), ('end',0), ('end',200)]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.call('bookLocate', anchor=dict(a, **{field:value}))
        with patch.object(books, 'SAMPLE', replace(books.SAMPLE, blocks=(('p2','有变化'),))):
            with self.assertRaises(ValueError):
                self.call('bookSearch', question='钱箱', scope=['p2'])
            fresh = self.call('bookOpen', scope=['p2'])
            with self.assertRaises(ValueError):
                self.call('bookLocate', scope=['p2'], revision=fresh['revision'], anchor=a)

    def test_search_match_and_order(self):
        result = self.call('bookSearch', question='为什么钱箱更空了？')
        self.assertEqual(result['searched'], 3)
        self.assertEqual(result['hits'][0]['ordinal'], 2)
        self.assertEqual(result['hits'][0]['word'], '钱箱')
        mixed = self.call('bookSearch', question='生意变好，钱箱为什么还空？')
        self.assertEqual([h['word'] for h in mixed['hits']], ['生意', '钱箱'])
        for q in ('米和油', '欠款有多少？', '赊账'):
            hit = self.call('bookSearch', question=q)['hits'][0]
            self.assertEqual(hit['ordinal'], 3)
            located = self.call('bookLocate', anchor=hit['anchor'])
            self.assertEqual(located['text'], hit['word'])
        self.assertEqual(self.call('bookSearch', question='明天的天气')['hits'], [])
        self.assertEqual(self.call('bookSearch', question='客')['hits'][0]['ordinal'], 2)

    def test_scope_before_matching(self):
        self.assertEqual(self.call('bookOpen', scope=['p2'])['paragraphs'], [self.rows[1]])
        result = self.call('bookSearch', question='欠款有多少？', scope=['p2'])
        self.assertEqual((result['searched'],result['hits']), (1, []))
        with self.assertRaises(ValueError):
            self.call('bookLocate', scope=['p2'], anchor=self.rows[2]['anchor'])
        for scope in ([], '[p2]', ['p0'], ['p2','p2'], [[]], None, ['p2', True]):
            with self.assertRaises(ValueError):
                self.call('bookSearch', question='老客', scope=scope)
        for query in ('', '  ', [], True, '\x00', '字'*161):
            with self.assertRaises(ValueError):
                self.call('bookSearch', question=query)

    def test_pick_reloads_text_and_limits_scope(self):
        a, b, c = (row['anchor'] for row in self.rows)
        def pick(items, **kw):
            return self.call('bookSelection', question='   钱箱   ', anchors=items, **kw)
        result = pick([c,a], text='伪造正文')
        self.assertEqual(result['question'], '钱箱')
        self.assertEqual(result['paragraphs'], [self.rows[0],self.rows[2]])
        self.assertEqual(result['characters'], sum(len(self.rows[i]['text']) for i in (0,2)))
        for values in ([], [b,b], [a,c], [dict(b,end=1)], [None], [b]*7):
            with self.assertRaises(ValueError):
                pick(values, scope=['p2'])
        self.assertFalse(desk.DATA.exists())

    def test_search_limits_and_selection_budget(self):
        source = replace(books.SAMPLE, blocks=tuple(
            (str(i), '原文' * 500) for i in range(7)))
        with patch.object(books, 'SAMPLE', source):
            scope = dict(revision=source.revision, scope=[k for k, _ in source.blocks])
            hits = self.call('bookSearch', question='原文', **scope)
            self.assertEqual((hits['total'], len(hits['hits'])), (7, 6))
            anchors = [row['anchor'] for row in self.call('bookOpen', **scope)['paragraphs']]
            with self.assertRaises(ValueError):
                self.call('bookSelection', question='原文', anchors=anchors[:5], **scope)

    def test_practice_is_required_and_zone_restored(self):
        original = desk.root()
        for op in ('bookOpen','bookSearch','bookLocate','bookSelection'):
            for kw in (dict(practice=False),dict(practice=1),dict(scene='review'),
                       dict(version='v2'),dict(book='../other'),dict(chapter=None)):
                with self.subTest(op=op,kw=kw), self.assertRaises(ValueError):
                    self.call(op, question='钱箱', anchor=self.rows[1]['anchor'],
                              anchors=[self.rows[1]['anchor']], **kw)
                self.assertEqual(desk.root(), original)
        self.assertFalse(desk.DATA.exists())
