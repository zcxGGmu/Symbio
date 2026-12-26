"""R17 coverage and evidence experiment for small, text-only synthetic EPUBs."""
import json
from unittest.mock import patch

import desk
from ai_mock import mock_text
from test_books_archive import Fixture
from test_books_epub import b64, package, page


TEXT = ('清晨，北岸的石阶留下水痕。', '昨夜下过雨，潮尺暂时停用。',
        '午后，石阶已经干了。', '两次观察之间没有水位记录。')
QUESTION = '石阶变干能否证明退潮？'


def scope(anchors):
    first = anchors[0]
    cross = any(a['chapter'] != first['chapter'] for a in anchors)
    return dict(chapter=first['chapter'], revision=first['revision'],
                scope=[(a['chapter'] + '/' if cross else '') + a['block'] for a in anchors])


def inventory(call, key):
    """Enumerate only the structured body, never infer chapter identity from a title."""
    contents = call('bookOpen', **key, chapter='c1', scope=['p1'])['contents']
    return [row['anchor'] for c in contents
            for row in call('bookOpen', **key, chapter=c['chapter'])['paragraphs']]


def coverage(call, key, anchors):
    all_spans = inventory(call, key)
    selected = call('bookSelection', **key, **scope(anchors), question=QUESTION, anchors=anchors)
    picked = [row['anchor'] for row in selected['paragraphs']]
    return dict(chapters=len({a['chapter'] for a in picked}),
                total=len({a['chapter'] for a in all_spans}),
                complete=sum(a in picked for a in all_spans), paragraphs=len(all_spans),
                characters=selected['characters'], available=sum(a['end']-a['start'] for a in all_spans),
                label='正文全选' if picked == all_spans else '选文报告')


def reply(second, quote='石阶已经干了'):
    return dict(schema=1, view='map', nodes=[
        dict(id='n1', kind='observation', text='清晨的痕迹', detail='北岸石阶上有水痕。', ask='水从哪里来？',
             refs=[dict(source='s1', quote='石阶留下水痕')]),
        dict(id='n2', kind='inference', text='已经退潮', detail='石阶的变化证明潮水退去。', ask='还有哪些解释？',
             refs=[dict(source=second, quote=quote)])],
        edges=[{'from': 'n1', 'to': 'n2', 'kind': 'contrast'}], missing=['连续水位记录'])


class Report(Fixture):
    def setUp(self):
        super().setUp()
        for target in ('books._pending', 'books.records._drafts'):
            guard = patch(target, {})
            guard.start()
            self.addCleanup(guard.stop)
        self.key = self.make_book(TEXT)
        self.spans = inventory(self.call, self.key)

    def make_book(self, lines):
        def body(items):
            return page(''.join('<p>' + line + '</p>' for line in items))
        item = self.add(b64(package({'O/b.xhtml': body(lines[:2]), 'O/a.xhtml': body(lines[2:])})),
                        format='epub')
        return dict(book=item['book'], version=item['version'])

    def test_all_chapters_with_gaps_partial_and_duplicate(self):
        picks = self.spans[::2]
        with mock_text('') as send:
            before = self.snap()
            self.assertEqual(coverage(self.call, self.key, picks),
                             dict(chapters=2, total=2, complete=2, paragraphs=4,
                                  characters=sum(map(len, TEXT[::2])), available=sum(map(len, TEXT)),
                                  label='选文报告'))
            clipped = [dict(self.spans[0], start=1), *self.spans[1:]]
            stats = coverage(self.call, self.key, clipped)
            self.assertEqual((stats['label'], stats['complete']), ('选文报告', 3))
            with self.assertRaises(ValueError):
                coverage(self.call, self.key, [picks[0], *picks])
            preview = self.call('bookGuidePreview', **self.key, **scope(picks), anchors=picks, question=QUESTION)
            for line in TEXT[1::2]:
                self.assertNotIn(line, preview['prompt'])
            send.assert_not_called()
            self.assertEqual(self.snap(), before)

    def test_exact_quotes_do_not_certify_conclusion(self):
        selected = dict(self.key, **scope(self.spans))
        before = self.snap()
        with mock_text(json.dumps(reply('s3'))) as send:
            self.assertEqual(coverage(self.call, self.key, self.spans)['label'], '正文全选')
            p = self.call('bookGuidePreview', **selected, anchors=self.spans, question=QUESTION)
            send.assert_not_called()
            for line in TEXT:
                self.assertIn(line, p['prompt'])
            args = dict(selected, ticket=p['ticket'], snapshot=p['snapshot'])
            result = self.call('bookGuideGenerate', **args)
            with self.assertRaises(ValueError):
                self.call('bookGuideGenerate', **args)
            send.assert_called_once()
        self.assertEqual(self.snap(), before)
        # A deliberately unsupported inference still passes literal quotation checks.
        self.assertEqual(result['guide']['nodes'][1]['text'], '已经退潮')
        cited = set()
        for node in result['guide']['nodes']:
            for ref in node['refs']:
                a = ref['anchor']
                hit = self.call('bookLocate', **self.key, **scope([a]), anchor=a)
                self.assertEqual(hit['text'], ref['quote'])
                cited.add((a['chapter'], a['block']))
        self.assertEqual(cited, {('c1', 'p1'), ('c2', 'p1')})
        saved = self.call('bookRecordSave', **selected, saveKey=result['saveKey'], doubts=['n2'])['item']
        snap = self.snap()
        self.call('bookRecordRemove', **selected, id=saved['id'])
        with self.assertRaises(ValueError):
            self.call('bookRecordOpen', **selected, id=saved['id'])
        self.restore(self.zipread(snap))
        with patch.object(desk, 'DATA', self.out):
            read = self.call('bookRecordOpen', **selected, id=saved['id'])
            self.assertEqual(read['doubts'], ['n2'])
            self.assertEqual(read['guide'], result['guide'])

    def test_wrong_quote_and_missing_chapter_rejected(self):
        selected = dict(self.key, **scope(self.spans))
        for raw in (reply('s3', '潮水退了'), reply('s2', '潮尺暂时停用')):
            with mock_text(json.dumps(raw)) as send:
                p = self.call('bookGuidePreview', **selected, anchors=self.spans, question=QUESTION)
                with self.assertRaises(ValueError):
                    self.call('bookGuideGenerate', **selected, ticket=p['ticket'], snapshot=p['snapshot'])
                send.assert_called_once()

    def test_no_automatic_batching(self):
        with mock_text('') as send:
            for lines in (TEXT + TEXT[:3], ('潮'*1010,)*4):
                key = self.make_book(lines)
                spans = inventory(self.call, key)
                self.assertEqual(len(spans), len(lines))
                with self.assertRaisesRegex(ValueError, '6 段|4,000'):
                    self.call('bookGuidePreview', **key, **scope(spans), anchors=spans, question=QUESTION)
            send.assert_not_called()
