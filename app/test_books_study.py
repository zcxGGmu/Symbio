"""Reader-authored practice records. Never read or write the live library."""
import json
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import books
import desk


class BookStudy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'library'
        data = patch.object(desk, 'DATA', self.base)
        data.start()
        self.addCleanup(data.stop)
        self.request = dict(scene='read', practice=True, book='shop-diary', version='v1',
                            chapter='credit', scope=['p2', 'p3'], revision=books.SAMPLE.revision)
        rows = desk.action(dict(self.request, op='bookOpen'))['paragraphs']
        self.anchors = [row['anchor'] for row in rows]
        self.form = dict(question='钱箱变空，能判断利润吗？', rev=0, initial='可能赚得少了。',
                         conclusion='只凭现金还无法判断。', missing='成本记录',
                         anchors=self.anchors, rate=60)

    def save(self, **fields):
        return desk.action({**self.request, **self.form, **fields, 'op':'bookStudySave'})['item']

    def read(self, **fields):
        return desk.action({**self.request, **fields, 'op':'bookStudies'})['items']

    def test_reopen_revise_and_exclude_transient_inputs(self):
        self.assertEqual(self.read(), [])
        self.assertFalse(self.base.exists())
        first = self.save(ticket='secret', prompt='private', guide='fake', text='伪造原文')
        path, = (self.base / '练习区' / '书籍').rglob('*.json')
        self.assertEqual(json.loads(path.read_text()), first)
        self.assertTrue({'guide','ticket','prompt','text'}.isdisjoint(first))
        with patch.object(desk, 'DATA', self.base.parent / 'other'):
            self.assertEqual(self.read(), [])
        self.assertEqual(self.read(), [first])
        second = self.save(id=first['id'], rev=1, rate=100, conclusion='不能直接推断利润。')
        self.assertEqual(self.read(), [second])
        self.assertEqual(second['rev'], 2)
        self.assertEqual(json.loads(path.read_text()), first)
        self.assertEqual(second['initial'], first['initial'])
        self.assertEqual(second['anchors'], self.anchors)
        for change in [dict(rev=1), dict(rev=2, initial='更改'), dict(rev=2, question='更改')]:
            with self.assertRaises(ValueError):
                self.save(id=first['id'], **change)
        self.assertEqual(self.read(), [second])
        self.assertEqual(desk.root(), self.base)

    def test_scope_and_edition(self):
        old = self.save(anchors=self.anchors[:1], rate=0, initial='')
        self.assertEqual(self.read(scope=['p2']), [])
        self.assertEqual(self.read(scope=['p1','p2','p3']), [old])
        with self.assertRaises(ValueError):
            self.save(id=old['id'], rev=1, scope=['p2'], anchors=self.anchors[:1])
        for params in (dict(practice=False), dict(practice=1), dict(scene='review'),
                       dict(revision='old'), dict(book='../other'), dict(scope=[])):
            for op in (self.read, self.save):
                with self.assertRaises(ValueError):
                    op(**params)
        with patch.object(books, 'SAMPLE', replace(books.SAMPLE, blocks=(('p2','改版'),))):
            self.assertEqual(self.read(scope=['p2'], revision=books.SAMPLE.revision), [])
        self.assertFalse((self.base / '书籍').exists())

    def test_invalid_edits_never_write(self):
        for change in (dict(rev=True), dict(id='../escape', rev=1), dict(id='a'*16, rev=1),
                       dict(rate=101), dict(rate=-1), dict(rate=False), dict(rate=0.5),
                       dict(conclusion=' '), dict(initial='字'*601), dict(missing='字'*401),
                       dict(anchors=[]), dict(anchors=self.anchors[:1]*2),
                       dict(anchors=[dict(self.anchors[0], end=2)]),
                       dict(anchors=[dict(self.anchors[0], revision='stale')]),
                       dict(scope=['p2']), dict(anchors='p2')):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.save(**change)
        self.assertFalse(self.base.exists())

    def test_failed_write_and_corruption_never_overwrite(self):
        first = self.save()
        with patch.object(books.os, 'replace', side_effect=OSError('模拟磁盘故障')):
            with self.assertRaises(OSError):
                self.save(id=first['id'], rev=1)
        self.assertEqual(self.read(), [first])
        self.assertFalse(list(self.base.rglob('*.tmp')))
        path, = self.base.rglob('*.json')
        path.write_text('{', encoding='utf-8')
        with self.assertRaises(ValueError):
            self.save(id=first['id'], rev=1)
        self.assertEqual(path.read_text(), '{')

    def test_reject_link_outside_practice(self):
        root = self.base / '练习区'
        root.mkdir(parents=True)
        (root / '书籍').symlink_to(self.base)
        with self.assertRaises(ValueError):
            self.save()
        self.assertFalse((self.base / '练习研读').exists())
