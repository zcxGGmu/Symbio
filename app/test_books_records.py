"""Offline explicit saves and deep, source-checked restore of co-reading records."""
import json
import sqlite3
from unittest.mock import patch

import books
from books import archive as arc, library, records
from ai_mock import mock_text
import desk
from test_books_archive import Fixture
from test_books_guide import sample_map


class Records(Fixture):
    def setUp(self):
        super().setUp()
        cache = patch.object(records, '_drafts', {})
        cache.start()
        self.addCleanup(cache.stop)
        self.practice = True
        self.key = books.SAMPLE.identity()
        self.scope = dict(self.key, scope=['p2','p3'])

    def draft(self, guide=None, anchors=None):
        if anchors is None:
            anchors = [row['anchor'] for row in books.SAMPLE.rows(self.scope['scope'])]
        with mock_text(json.dumps(guide or sample_map())) as send:
            p = self.call('bookGuidePreview', **self.scope, question='依据呢？', anchors=anchors)
            g = self.call('bookGuideGenerate', **self.scope, ticket=p['ticket'],snapshot=p['snapshot'])
            send.assert_called_once()
            self.assertNotIn('仅自己可见', p['prompt'])
            return g, p

    def test_explicit_practice_notes_and_maps_survive_without_private_request(self):
        g, preview = self.draft()
        self.assertFalse(self.data.exists())
        self.assertEqual(self.snap(), {})
        note = self.call('bookNoteSave', **self.scope, text='仅自己可见',
                         anchor=g['paragraphs'][0]['anchor'])['item']
        save = dict(self.scope, saveKey=g['saveKey'], doubts=['n2'])
        record = self.call('bookRecordSave', **save)['item']
        with self.assertRaises(ValueError):
            self.call('bookRecordSave', **save)
        members = self.snap()
        for text in [g['saveKey'],preview['ticket'],preview['snapshot'],'offline.invalid','instructions',
                     'prompt','trace','runtime','fixture']:
            self.assertNotIn(text.encode(), members[arc.INDEX])
        counts = self.restore(members)
        self.assertEqual((counts['notes'],counts['maps']), (1,1))
        with patch.object(desk,'DATA',self.out.parent/'unused'), self.assertRaises(ValueError):
            self.call('bookRecordOpen', **self.scope,id=record['id'])
        with patch.object(desk,'DATA',self.out):
            self.practice = False  # a restored practice directory stays a separate root
            with self.assertRaises(ValueError):
                self.call('bookRecordOpen', **self.scope,id=record['id'])
        with patch.object(desk,'DATA',self.root/'fresh'):
            self.practice = True
            (desk.DATA/'练习区').mkdir(parents=True)
            arc.restore(desk.DATA/'练习区', members, practice=True)
            opened = self.call('bookOpen', **self.key, history=True)
            self.assertEqual(opened['notes'], [note])
            self.assertEqual(opened['maps'], [record])
            self.assertNotIn('notes', self.call('bookOpen', **self.scope, history=True))
            with mock_text('') as send:
                data = self.call('bookRecordOpen', **self.scope, id=record['id'])
                self.assertEqual(data['guide'], g['guide'])
                self.assertEqual(data['doubts'], ['n2'])
                send.assert_not_called()
            for item in [note, record]:
                self.call('bookRecordRemove', **self.scope, id=item['id'])
            self.assertEqual(self.call('bookOpen', **self.key,history=True)['maps'], [])

    def test_partial_anchor_consent_revalidation_and_delete(self):
        self.practice = False
        item = self.add('水位上升，水位上升。')
        self.key = dict(book=item['book'],version=item['version'],chapter='c1')
        opened = self.call('bookOpen', **self.key)
        self.scope = dict(self.key,revision=opened['revision'],scope=['p1'])
        anchor = dict(opened['paragraphs'][0]['anchor'],start=5,end=9)
        guide = sample_map()
        guide.update(nodes=[dict(guide['nodes'][0], refs=[dict(source='s1',quote='水位上升')])],edges=[])
        g,_ = self.draft(guide,[anchor])
        rec = self.call('bookRecordSave', **self.scope, saveKey=g['saveKey'],doubts=[])['item']
        key = dict(self.key, rev=1)
        self.call('bookArchive', **key,archived=True)
        members = self.snap()
        self.assertEqual(self.restore(members)['maps'],1)
        with patch.object(desk,'DATA',self.out):
            self.call('bookArchive', **dict(key,rev=2),archived=False)
            data = self.call('bookRecordOpen', **self.scope,id=rec['id'])
            self.assertEqual(data['guide']['nodes'][0]['refs'][0]['anchor'], anchor)
        key.update(rev=2)
        preview = self.call('bookDeletePreview', **key)
        self.assertEqual(preview['impact']['maps'],1)
        self.call('bookDelete', **key, confirmation=preview['confirmation'])
        with sqlite3.connect(library._file(self.data)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM records').fetchone()[0],0)

    def test_reject_injection_scope_and_expired_saves(self):
        g,_ = self.draft()
        args = dict(self.scope, saveKey=g['saveKey'], doubts=[])
        for change in (dict(scope=['p2']),dict(doubts=['n3']),dict(guide={}),dict(practice=False),
                       dict(saveKey='wrong'),dict(revision='stale')):
            with self.assertRaises(ValueError):
                self.call('bookRecordSave', **dict(args, **change))
        with patch.object(records.time, 'monotonic',return_value=10**12), self.assertRaises(ValueError):
            self.call('bookRecordSave', **args)
        self.assertFalse(self.data.exists())
        self.assertEqual(self.snap(), {})

    def test_validate_even_if_archive_digests_are_rebuilt(self):
        g,_ = self.draft()
        rec = self.call('bookRecordSave', **self.scope, saveKey=g['saveKey'], doubts=[])['item']
        with self.assertRaises(ValueError):
            self.call('bookRecordOpen', **dict(self.scope,scope=['p3']),id=rec['id'])
        members = self.snap()
        for change in [lambda p:p.update(host='secret'),
                       lambda p:p['guide']['nodes'][0]['refs'][0].update(quote='伪造'),
                       lambda p:p['anchors'][0].update(end=4),lambda p:p.update(doubts=['n3'])]:
            meta = json.loads(members[arc.INDEX])
            change(meta['records'][0]['payload'])
            with self.assertRaises(ValueError):
                self.restore({arc.INDEX:arc._encode(meta)})
        self.assertFalse(list(self.out.iterdir()))
