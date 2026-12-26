"""R18 reports use the real source resolver and one-shot confirmation, never a live model."""
import importlib.util
import json
import unittest
from unittest.mock import patch

from ai_mock import mock_text
from test_books_archive import Fixture
from test_books_epub import b64, package, page
from test_books_r17_report import TEXT, QUESTION, inventory, scope


def ref(source, quote):
    return dict(source=source, quote=quote)


def answer():
    return dict(points=[
        dict(kind='观察', claim='石阶从有水痕变为干燥', reason='两次观察分别描述了清晨和午后。',
             support=[ref('s1', '石阶留下水痕'), ref('s3', '石阶已经干了')],
             limits=[], check='两次观察的地点一致吗？'),
        dict(kind='推断', claim='仅凭石阶干湿无法确认退潮', reason='雨后石阶也可能变干，水位需要独立测量。',
             support=[ref('s3', '石阶已经干了')], limits=[ref('s2', '昨夜下过雨')],
             check='有没有同时段的潮位记录？')], gaps=['同期潮位测量'])


def selection(anchors):
    return dict(scope(anchors), book=anchors[0]['book'], version=anchors[0]['version'],
                anchors=anchors, editionRev=1, until=anchors[-1])


class Reports(Fixture):
    def epub(self):
        raw = package({'O/b.xhtml': page('<p>'+TEXT[0]+'</p><p>'+TEXT[1]+'</p>'),
                       'O/a.xhtml': page('<p>'+TEXT[2]+'</p><p>'+TEXT[3]+'</p>')})
        return self.rows(self.add(b64(raw), format='epub', title='绝不能发送的标题'))

    def rows(self, item):
        return inventory(self.call, dict(book=item['book'], version=item['version']))

    def prepare(self, spans):
        return self.call('bookReportPreview', **selection(spans), question=QUESTION)

    def generate(self, spans, p):
        return self.call('bookReportGenerate', **selection(spans), question=QUESTION, ticket=p['ticket'])

    def test_local_coverage_messages_exact_quotes_and_unused_material(self):
        spans = self.epub()
        self.call('bookMarkSave', book=spans[0]['book'], version=spans[0]['version'], chapter='c1',
                  revision=spans[0]['revision'], editionRev=1, rev=0, anchors=spans[:1],
                  kind='highlight', thought='未授权的个人判断')
        before = self.snap()
        with mock_text(json.dumps(answer())) as send:
            partial = self.call('bookReportInspect', **selection(spans[::2]))
            self.assertEqual(partial['coverage'], dict(sections=2, chapters=2, total=4, empty=0, complete=2,
                                                       selected=23, available=49))
            self.assertNotIn(TEXT[1], str(partial))
            self.assertNotIn(TEXT[3], self.prepare(spans[::2])['prompt'])
            p = self.prepare(spans)
            self.assertEqual(p['coverage']['complete'], 4)
            for private in ('绝不能发送的标题', '未授权的个人判断', spans[0]['version'], 'data:image'):
                self.assertNotIn(private, p['prompt'])
            send.assert_not_called()
            result = self.generate(spans, p)
            send.assert_called_once()
            self.assertEqual(p['prompt'], send.call_args.args[1])
            with self.assertRaises(ValueError):
                self.generate(spans, p)
        report = result['report']
        self.assertEqual(report['uncited'], ['s4'])
        for point in report['points']:
            for r in point['support'] + point['limits']:
                a = r['anchor']
                located = self.call('bookLocate', **scope([a]), version=a['version'], book=a['book'], anchor=a)
                self.assertEqual(located['text'], r['quote'])
        self.assertEqual(before, self.snap())

    def test_partial_codepoint_and_repeated_quotes(self):
        spans = self.rows(self.add('🌊早潮。早潮。码头仍湿。后文。', format='txt'))
        spans = [dict(spans[0], start=1, end=12)]
        point = dict(answer()['points'][0], support=[ref('s1', '码头仍湿')])
        with mock_text(json.dumps(dict(points=[point], gaps=[]))):
            p = self.prepare(spans)
            self.assertNotIn('后文', p['prompt'])
            self.assertEqual(p['coverage']['complete'], 0)
            a = self.generate(spans, p)['report']['points'][0]['support'][0]['anchor']
            self.assertEqual((a['start'], a['end']), (7, 11))
        for bad in (dict(support=[]), dict(support=[ref('s1', '早潮')]), dict(support=[ref('s2', '码头仍湿')]),
                    dict(limits=[ref('s1', '仍湿')]), dict(limits=[ref('s1', '后文')]), dict(kind='事实'),
                    dict(claim='<script>'), dict(reason='file:///private'), dict(anchor=spans[0])):
            with mock_text(json.dumps(dict(points=[dict(point, **bad)], gaps=[]))):
                with self.assertRaisesRegex(ValueError, '丢弃'):
                    self.generate(spans, self.prepare(spans))

    def test_reject_tampering_and_wrong_edition_before_send(self):
        spans = self.epub()
        other = self.rows(self.add('他书相同句。'))
        retold = self.rows(self.add('只记得石阶干了。', format='retelling'))
        with mock_text('') as send:
            for change in (dict(editionRev=True), dict(editionRev=2), dict(practice=True), dict(override='无效'),
                           dict(until=spans[0]), dict(scope=['p1']), dict(scene='invest'), dict(practice=0)):
                with self.assertRaises(ValueError):
                    self.call('bookReportInspect', **dict(selection(spans), **change))
            for bad in (retold, spans[::-1], spans+other, [*spans, spans[-1]], spans*2):
                with self.assertRaises(ValueError):
                    self.prepare(bad)
            with self.assertRaises(ValueError):
                self.generate(spans[:2], self.prepare(spans))
            with self.assertRaises(ValueError):
                self.call('bookReportGenerate', **selection(spans), question='改问其他问题？',
                          ticket=self.prepare(spans)['ticket'])
            send.assert_not_called()

    def test_reject_source_and_route_changes_during_inference(self):
        spans = self.epub()

        def archive(*_):
            self.call('bookArchive', book=spans[0]['book'], version=spans[0]['version'], rev=1, archived=True)
            return json.dumps(answer())

        with mock_text(json.dumps(answer())) as send:
            p = self.prepare(spans)
            with patch('engine.status', return_value=dict(configured=True, model='其他模型')):
                with self.assertRaises(ValueError):
                    self.generate(spans, p)
            send.side_effect = archive
            with self.assertRaises(ValueError):
                self.generate(spans, self.prepare(spans))

    @unittest.skipUnless(importlib.util.find_spec('pymupdf'), 'Optional PDF component unavailable')
    def test_pdf_empty_page_not_counted_as_covered(self):
        from test_books_pdf import sample, encoded
        spans = self.rows(self.add(encoded(sample()), format='pdf'))
        with mock_text('') as send:
            data = self.call('bookReportInspect', **selection(spans[:2]))
            self.assertEqual((data['coverage']['total'], data['coverage']['complete'], data['coverage']['empty']),
                             (3, 2, 1))
            with self.assertRaises(ValueError):
                self.prepare(spans)
            send.assert_not_called()


def specimen():
    t = Reports()
    t.setUp()
    try:
        spans = t.epub()
        key = dict(book=spans[0]['book'], version=spans[0]['version'])
        books = [t.call('bookOpen', **key, chapter=c) for c in ('c1', 'c2')]
        with mock_text(json.dumps(answer())):
            p = t.prepare(spans)
            return dict(shelf=t.call('bookLibrary'), books=books, preview=p, result=t.generate(spans, p))
    finally:
        t.doCleanups()
