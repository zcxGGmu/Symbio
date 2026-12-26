"""R19 immutable evidence, local judgement history and reversible reading-only backups."""
import importlib.util
import json
from pathlib import Path
import sqlite3
import unittest
from unittest.mock import patch

import desk
from ai_mock import mock_text
from books import archive as arc, library, reports
import test_books_reports as examples


def checked(state='已核对', note=''):
    return dict(state=state, note=note)


class ReportFixture(examples.Fixture):
    epub = examples.Reports.epub
    rows = examples.Reports.rows
    prepare = examples.Reports.prepare
    generate = examples.Reports.generate

    def setUp(self):
        super().setUp()
        guard = patch.object(reports, '_sessions', {})
        guard.start()
        self.addCleanup(guard.stop)
        self.spans = self.epub()
        self.address = dict(book=self.spans[0]['book'], version=self.spans[0]['version'], editionRev=1)
        self.first = [checked(), checked('存疑', '私人想法 · 不能根据干湿判断潮位。')]
        self.second = [checked(note='核过清晨与午后的原句。'), checked('已核对', '保留测量条件。')]

    def draft(self):
        with mock_text(json.dumps(examples.answer())):
            return self.generate(self.spans, self.prepare(self.spans))

    def ref(self, result):
        return dict(self.address, id=result.get('id', ''), rev=result.get('rev', 0))

    def session(self, result):
        return dict(self.ref(result), saveKey=result['saveKey'])

    def cite(self, result, i):
        point = result['report']['points'][i]
        for j, ref in enumerate(point['support'] + point['limits']):
            data = self.call('bookReportCite', **self.session(result), point=i, ref=j)
            self.assertEqual(data['ref'], ref)

    def save(self, result, reviews):
        return self.call('bookReportSave', **self.session(result), reviews=reviews)

    def create(self):
        d = self.draft()
        self.cite(d, 0)
        return self.save(d, self.first)

    def revise(self, saved):
        self.cite(saved, 1)
        return self.save(saved, self.second)


class History(ReportFixture):
    def test_proof_required_single_use_untrusted_client_and_lazy_storage(self):
        before = self.snap()
        d = self.draft()
        self.assertEqual(self.call('bookReports', **self.address)['items'], [])
        for bad in (self.first, [checked('待核')]*2, [checked('存疑', 'x'*1201)]*2,
                    [checked('存疑', 'a\0')]*2, [checked('确凿')]*2, []):
            with self.assertRaises(ValueError):
                self.save(d, bad)
        with self.assertRaises(ValueError):
            self.call('bookReportSave', **self.session(d), report=d['report'], reviews=self.first)
        self.cite(d, 0)
        self.call('bookReportCite', **self.session(d), point=1, ref=0)
        with self.assertRaises(ValueError):  # Did not check the limiting quote.
            self.save(d, self.second)
        self.assertEqual(self.snap(), before)
        with sqlite3.connect(library._file(self.data)) as db:
            self.assertEqual(db.execute('pragma user_version').fetchone()[0], 2)
        d['report']['points'][0]['claim'] = '伪造的结论'
        saved = self.save(d, self.first)
        self.assertNotIn('伪造', str(saved))
        with self.assertRaises(ValueError):
            self.save(d, self.first)
        raw = self.snap()[arc.INDEX].decode()
        for key in ('saveKey', 'ticket', 'offline.invalid', 'instructions', 'runtime'):
            self.assertNotIn(key, raw)

    def test_offline_reopen_concurrent_edit_and_restore_without_overwrite(self):
        saved = self.create()
        with mock_text('') as send:
            summary, = self.call('bookReports', **self.address)['items']
            self.assertEqual((summary['rev'], summary['checked'], summary['doubts']), (1, 1, 1))
            self.assertNotIn('私人想法', str(summary))
            old = self.call('bookReportOpen', **self.ref(saved))
            self.assertEqual(old['paragraphs'], saved['paragraphs'])
            newer = self.revise(saved)
            self.assertEqual(newer['history'][0]['reviews'], self.first)
            self.assertEqual(newer['history'][1]['reviews'], self.second)
            with self.assertRaises(ValueError):
                self.save(old, self.first)
            with self.assertRaises(ValueError):
                self.save(newer, self.second)
            with self.assertRaises(ValueError):
                self.call('bookReportRemove', **self.ref(old))
            restored = self.call('bookReportRestore', **self.ref(newer), fromRev=1)
            self.assertEqual(restored['rev'], 3)
            self.assertEqual([h['fromRev'] for h in restored['history']], [0, 0, 1])
            self.assertEqual([h['reviews'] for h in restored['history']], [self.first, self.second, self.first])
            self.assertEqual(restored['report'], saved['report'])
            self.assertNotIn('私人想法', str(self.prepare(self.spans)))
            send.assert_not_called()

    def test_unresolved_by_point_no_notes_or_passages_and_live_after_restore(self):
        draft = self.draft()
        saved = self.save(draft, [checked('待核', '未完成私人批注'), self.first[1]])

        def queue():
            item, = self.call('bookReports', **self.address)['items']
            self.assertNotIn('私人', str(item))
            for p in item['pending']:
                self.assertEqual(set(p), {'point', 'state', 'claim', 'check'})
            return [(p['point'], p['state']) for p in item['pending']]

        self.assertEqual(queue(), [(0, '待核'), (1, '存疑')])
        self.cite(saved, 0)
        revised = self.revise(saved)
        self.assertEqual(queue(), [])
        self.call('bookReportRestore', **self.ref(revised), fromRev=1)
        self.assertEqual(queue(), [(0, '待核'), (1, '存疑')])

    def test_report_questions_and_details_respect_cutoff_to_last_character(self):
        saved = self.create()
        end = self.spans[-1]
        for cutoff in (self.spans[0], dict(end, end=end['end']-1)):
            self.assertEqual(self.call('bookReports', **self.address, until=cutoff)['items'], [])
            with self.assertRaises(ValueError):
                self.call('bookReportOpen', **self.ref(saved), until=cutoff)
        with self.assertRaises(ValueError):
            self.call('bookReports', **self.address, until=dict(end, version='wrong'))
        self.assertEqual(self.call('bookReports', **self.address, until=end)['items'][0]['until'], end)
        self.assertEqual(self.call('bookReportOpen', **self.ref(saved), until=end)['report'], saved['report'])

    def test_wrong_zone_edition_expired_key_archive_and_cascade(self):
        saved = self.create()
        other = self.add('其他版', title='绝不能发送的标题', book=self.address['book'], edition='其他版')
        for change in (dict(practice=True), dict(editionRev=3), dict(rev=True), dict(version=other['version'])):
            with self.assertRaises(ValueError):
                self.call('bookReportOpen', **dict(self.ref(saved), **change))
        with patch('books.reports.time.monotonic', return_value=10**20):
            with self.assertRaises(ValueError):
                self.cite(saved, 1)
        key = dict(book=self.address['book'], version=self.address['version'])
        self.call('bookArchive', **key, rev=1, archived=True)
        with self.assertRaises(ValueError):
            self.call('bookReportOpen', **self.ref(saved))
        self.call('bookArchive', **key, rev=2, archived=False)
        self.address['editionRev'] = 3
        with self.assertRaises(ValueError):
            self.cite(saved, 1)
        reopened = self.call('bookReportOpen', **self.ref(saved))
        self.assertEqual(reopened['editionRev'], 3)
        self.call('bookArchive', **key, rev=3, archived=True)
        pre = self.call('bookDeletePreview', **key, rev=4)
        self.assertEqual((pre['impact']['reports'], pre['impact']['reportRevisions']), (1, 1))
        self.call('bookDelete', **key, rev=4, confirmation=pre['confirmation'])
        self.assertNotIn('reports', json.loads(self.snap()[arc.INDEX]))

    def test_corrupt_quote_history_or_anchor_rejected_before_restore(self):
        saved = self.revise(self.create())
        self.call('bookReportRestore', **self.ref(saved), fromRev=1)
        snap = self.snap()
        for mutate in (
            lambda p: p['report']['points'][1]['limits'][0].update(quote='不存在的雨'),
            lambda p: p['report']['points'][0]['support'][0]['anchor'].update(start=0),
            lambda p: p['anchors'][1].update(chapter='c2'),
            lambda p: p['report'].update(uncited=[]),
            lambda p: p['history'][0].update(at=False),
            lambda p: p['history'][1]['reviews'][0].update(state='认证通过'),
            lambda p: p['history'][2].update(fromRev=2),
            lambda p: p['history'][2]['reviews'][1].update(note='假恢复'),
            lambda p: p.update(ticket='secret'),
        ):
            meta = json.loads(snap[arc.INDEX])
            mutate(meta['reports'][0]['payload'])
            with self.assertRaises(ValueError):
                self.restore(dict(snap, **{arc.INDEX: arc._encode(meta)}))
            self.assertFalse(library._file(self.out).exists())

    def test_zip_restore_copy_after_removal_and_schema_compatibility(self):
        prev = self.snap()
        saved = self.revise(self.create())
        zipfile = self.call('bookBackup')
        self.assertEqual((zipfile['counts']['reports'], zipfile['counts']['reportRevisions']), (1, 2))
        self.call('bookReportRemove', **self.ref(saved))
        self.assertEqual(self.snap(), prev)
        preview = self.call('bookRestorePreview', name=zipfile['created'])
        copy = self.call('bookRestore', name=preview['name'], target='copy',
                         confirmation=preview['confirmations']['copy'])
        self.assertEqual(self.call('bookReports', **self.address)['items'], [])
        with patch.object(desk, 'DATA', Path(copy['directory']).parent), mock_text('') as send:
            read = self.call('bookReportOpen', **self.ref(saved))
            self.assertEqual(read['report'], saved['report'])
            self.assertEqual(read['history'], saved['history'])
            send.assert_not_called()

    @unittest.skipUnless(importlib.util.find_spec('pymupdf'), 'Optional PDF component unavailable')
    def test_pdf_partial_quote_anchors_with_blank_page(self):
        from test_books_pdf import encoded, sample
        item = self.add(encoded(sample()), format='pdf')
        self.address = dict(book=item['book'], version=item['version'], editionRev=1)
        spans = self.rows(item)[:2]
        spans[0] = dict(spans[0], start=6)
        point = dict(examples.answer()['points'][0], support=[examples.ref('s1','Second line')],
                     limits=[examples.ref('s2','Evidence moves')])
        with mock_text(json.dumps(dict(points=[point], gaps=[]))):
            draft = self.generate(spans, self.prepare(spans))
            self.cite(draft, 0)
            saved = self.save(draft, [checked()])
        prior = dict(spans[0], start=0, end=10)
        with self.assertRaises(ValueError):
            self.call('bookReportEvidence', **self.ref(saved), point=0, role='支持',
                      anchor=dict(prior, page=2), quote='First line')
        saved = self.call('bookReportEvidence', **self.ref(saved), point=0, role='支持',
                          anchor=prior, quote='First line')
        self.restore(self.zipread(self.snap()))
        with patch.object(desk, 'DATA', self.out):
            data = self.call('bookReportOpen', **self.ref(saved))
            self.assertEqual(data['history'][-1]['evidence'][0]['anchor'], prior)
            self.assertEqual(data['history'][-1]['reviews'][0]['state'], '待核')
            self.assertEqual(data['coverage']['empty'], 1)
            self.assertEqual(data['report']['points'][0]['support'][0]['anchor']['start'], 11)
            self.assertEqual(data['report']['points'][0]['limits'][0]['anchor']['page'], 2)


def specimen():
    t = History()
    t.setUp()
    try:
        key = dict(book=t.address['book'], version=t.address['version'])
        books = [t.call('bookOpen', **key, chapter=c) for c in ('c1', 'c2')]
        with mock_text(json.dumps(examples.answer())):
            preview = t.prepare(t.spans)
            result = t.generate(t.spans, preview)
        t.cite(result, 0)
        data = t.save(result, t.first)
        revised = t.revise(data)
        restored = t.call('bookReportRestore', **t.ref(revised), fromRev=1)
        return dict(shelf=t.call('bookLibrary'), books=books, preview=preview, result=result,
                    saved=data, revised=revised, restored=restored, index=t.call('bookReports', **t.address),
                    found=t.call('bookFullSearch', **t.address, term='水位'))
    finally:
        t.doCleanups()
