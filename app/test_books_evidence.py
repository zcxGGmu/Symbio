"""Synthetic follow-up reading, using the real library and archive handlers."""
import json
from unittest.mock import patch

import desk
from ai_mock import mock_text
from books import archive as arc
import test_books_report_history as history
import test_books_reports as examples


class Evidence(history.ReportFixture):
    def supplement(self, saved, **changes):
        params = dict(self.ref(saved), point=1, role='限制', quote=examples.TEXT[3], anchor=self.spans[3])
        return self.call('bookReportEvidence', **dict(params, **changes))

    def test_evidence_validation_optimistic_lock_and_review_proof(self):
        saved = self.create()
        before = self.snap()
        for bad in (dict(role='已证实'), dict(point=True), dict(point=-1), dict(quote='伪造'),
                    dict(anchor=dict(self.spans[3], version='other')), dict(until=self.spans[2]),
                    dict(anchor=self.spans[1], quote=examples.TEXT[1]), dict(note='无法夹带')):
            with self.assertRaises(ValueError):
                self.supplement(saved, **bad)
        self.assertEqual(before, self.snap())
        added = self.supplement(saved)
        self.assertEqual(added['report'], saved['report'])
        self.assertEqual(added['history'][1]['reviews'], self.first)
        self.assertEqual(added['added'], 1)
        for old in (saved, added):
            with self.assertRaises(ValueError):
                self.supplement(old)
        self.cite(added, 1)
        with self.assertRaises(ValueError):
            self.save(added, self.second)
        result = self.call('bookReportCite', **self.session(added), point=1, ref=2)
        self.assertEqual(result['ref']['quote'], examples.TEXT[3])
        checked = self.save(added, self.second)
        another = self.supplement(checked, role='反例', anchor=self.spans[0], quote=examples.TEXT[0])
        self.assertEqual(another['history'][-1]['reviews'][1], history.checked('待核', self.second[1]['note']))

    def test_new_chapter_ceiling_including_restored_history_and_tampered_copy(self):
        raw = examples.package({'O/b.xhtml': examples.page(''.join('<p>'+s+'</p>' for s in examples.TEXT[:3])),
                                'O/a.xhtml': examples.page('<p>'+examples.TEXT[3]+'</p>')})
        self.spans = self.rows(self.add(examples.b64(raw), format='epub'))
        self.address.update(book=self.spans[0]['book'], version=self.spans[0]['version'])
        extra = self.spans.pop()
        saved = self.create()
        self.spans.append(extra)
        self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'], 8)
        added = self.supplement(saved)
        reset = self.call('bookReportRestore', **self.ref(added), fromRev=1)
        self.assertEqual(reset['added'], 0)
        self.assertFalse(self.call('bookReports', **self.address, until=self.spans[2])['items'])
        with self.assertRaises(ValueError):
            self.call('bookReportOpen', **self.ref(reset), until=dict(extra, end=extra['end']-1))
        result = self.call('bookReportRestore', **self.ref(reset), fromRev=2)
        self.assertEqual(result['added'], 1)
        snap = self.snap()
        self.assertEqual(json.loads(snap[arc.INDEX])['schema'], 9)
        for tamper in (dict(anchor=self.spans[1]), dict(role='invent'), dict(quote='伪造'), dict(ordinal=True)):
            meta = json.loads(snap[arc.INDEX])
            meta['reports'][0]['payload']['history'][1]['evidence'][0].update(tamper)
            with self.assertRaises(ValueError):
                self.restore(dict(snap, **{arc.INDEX:arc._encode(meta)}))
        self.restore(self.zipread(snap))
        with patch.object(desk, 'DATA', self.out), mock_text('') as send:
            restored = self.call('bookReportOpen', **self.ref(result))
            self.assertEqual(restored['history'], result['history'])
            send.assert_not_called()


def specimen():
    t = Evidence()
    t.setUp()
    try:
        saved = t.create()
        data = dict(books=[t.call('bookOpen', book=saved['paragraphs'][0]['anchor']['book'],
                                  version=saved['version'], chapter=c) for c in ('c1','c2')],
                    shelf=t.call('bookLibrary'), saved=saved, index=t.call('bookReports', **t.address),
                    found=t.call('bookFullSearch', **t.address, term='水位'))
        data['added'] = t.supplement(saved)
        data['restored'] = t.call('bookReportRestore', **t.ref(data['added']), fromRev=1)
        return data
    finally:
        t.doCleanups()
