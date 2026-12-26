"""R15 — exercise the same scope, prompts and tickets as the reader."""
import json

from ai_mock import mock_text
from test_books_archive import Fixture


def ref(quote, source='s1'):
    return dict(source=source, quote=quote)


def event(n, when, text, voice='记事', against=0):
    return dict(when=when, event=text, voice=voice, against=against, ref=ref(when + text, f's{n}'))


def step(source, action, before=None, after=None, variable=''):
    return dict(ref=ref(action, source), before=ref(before, source) if before else None,
                after=ref(after, source) if after else None, variable=variable)


def echo():
    return dict(first=ref('一尾鱼撞碎了夕阳'), second=ref('水纹又合成一面镜子', 's2'),
                a='撞碎', b='合成', angle='意象', turn='由动入静')


class Genres(Fixture):
    def material(self, genre, text, fmt='txt'):
        item = self.add(text, format=fmt, title='书名未授权')
        key = dict(book=item['book'], version=item['version'], chapter='c1')
        chapter = self.call('bookOpen', **key)
        anchors = [p['anchor'] for p in chapter['paragraphs']]
        return dict(key, revision=chapter['revision'], editionRev=item['rev'], genre=genre,
                    anchors=anchors, scope=[a['block'] for a in anchors], until=anchors[-1])

    def read(self, d, items):
        with mock_text(json.dumps(dict(items=items))) as send:
            preview = self.call('bookGenrePreview', **d)
            send.assert_not_called()
            result = self.call('bookGenreGenerate', **d, ticket=preview['ticket'])
            send.assert_called_once()
            self.assertEqual(result['paragraphs'], preview['paragraphs'])
            self.assertTrue(result['demo'])
            return result['items']

    def test_people_only_visible_names_links_and_quote(self):
        d = self.material('people', '🕯林秋递信给沈白。信中写着结局。\n未读的陆伯。')
        a = dict(d['anchors'][0], start=1, end=8)
        d.update(anchors=[a], scope=['p1'], until=a)
        with mock_text(''):
            prompt = self.call('bookGenrePreview', **d)['prompt']
            for hidden in ('🕯', '结局', '陆伯', '书名未授权', d['version']):
                self.assertNotIn(hidden, prompt)
        pair = dict(left='林秋', link='递信给', right='沈白', ref=ref('林秋递信给沈白'))
        edge, = self.read(d, [pair])
        self.assertEqual(edge['ref']['anchor'], a)
        self.assertEqual(self.read(d, []), [])
        for bad in (dict(right='陆伯'), dict(link='暗杀'), dict(title='结局'),
                    dict(ref=ref('林秋递信给沈白。')), dict(ref=ref('未读的陆伯', 's2'))):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '丢弃'):
                self.read(d, [pair, dict(pair, **bad)])

    def test_ceiling_and_ticket_bind_the_ordered_spans(self):
        d = self.material('people', '林秋问沈白。\n陆伯去找林秋。')
        small = dict(d, anchors=d['anchors'][:1], scope=['p1'], until=d['anchors'][0])
        with mock_text('{"items":[]}') as send:
            for bad in (dict(until=small['until']), dict(anchors=d['anchors'][::-1], until=small['until']),
                        dict(editionRev=2), dict(question='额外要求'), dict(practice=True)):
                with self.assertRaises(ValueError):
                    self.call('bookGenrePreview', **dict(d, **bad))
            ticket = self.call('bookGenrePreview', **d)['ticket']
            with self.assertRaises(ValueError):
                self.call('bookGenreGenerate', **small, ticket=ticket)
            send.assert_not_called()

    def test_recheck_archive_after_inference(self):
        d = self.material('people', '林秋问沈白。')
        def intervene(route, prompt):
            self.call('bookArchive', book=d['book'], version=d['version'], rev=1, archived=True)
            return '{"items":[]}'
        with mock_text('') as send:
            send.side_effect = intervene
            ticket = self.call('bookGenrePreview', **d)['ticket']
            with self.assertRaises(ValueError):
                self.call('bookGenreGenerate', **d, ticket=ticket)
            send.assert_called_once()

    def test_timeline_keeps_uncertainty_and_alternative_accounts(self):
        d = self.material('history', '1952年石桥通车。\n碑载，1951年石桥通车。\n次年桥南建亭。\n年代不详。')
        items = [event(1, '1952年', '石桥通车'), event(2, '1951年', '石桥通车', '史料引述', 1),
                 event(3, '次年', '桥南建亭'), event(4, '', '年代不详', '存疑')]
        result = self.read(d, items)
        self.assertEqual([p['year'] for p in result], [1952, 1951, None, None])
        self.assertEqual(result[1]['against'], 1)
        self.assertEqual(self.read(d, []), [])
        for bad in (dict(when='1950年'), dict(against=2), dict(event='拆桥'), dict(ref=ref('石桥通车', 's5'))):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '丢弃'):
                self.read(d, [items[0], dict(items[1], **bad)])

    def test_era_is_not_silently_converted(self):
        d = self.material('history', '约1800年建造。\n公元前221年设郡。')
        with self.assertRaisesRegex(ValueError, '丢弃'):
            self.read(d, [event(1, '1800年', '建造')])
        rows = self.read(d, [event(1, '约1800年', '建造'), event(2, '公元前221年', '设郡')])
        self.assertEqual([p['year'] for p in rows], [None, -221])

    def test_technical_steps_preserve_exact_code_and_check_dependencies(self):
        d = self.material('steps', '先清零。写入 x = 1。此时 x < 2。\n令 y = x + 1。')
        one = step('s1', '写入 x = 1', '先清零', '此时 x < 2', 'x')
        two = step('s2', '令 y = x + 1')
        steps = self.read(d, [one, two])
        self.assertEqual(steps[0]['after']['quote'], '此时 x < 2')
        self.assertIsNone(steps[1]['after'])
        self.assertEqual(self.read(d, []), [])
        for bad in (dict(variable='y'), dict(after=ref('结果为 2')), dict(before=one['ref']),
                    dict(ref=ref('写入 x = 1', 's2'))):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '丢弃'):
                self.read(d, [dict(one, **bad)])
        with self.assertRaisesRegex(ValueError, '丢弃'):
            self.read(d, [two, one])

    def test_prose_requires_two_passages_and_exact_words(self):
        d = self.material('prose', '🌊一尾鱼撞碎了夕阳。\n水纹又合成一面镜子。')
        item = echo()
        pair, = self.read(d, [item])
        self.assertEqual(pair['first']['anchor']['start'], 1)
        self.assertEqual(self.read(d, []), [])
        for bad in (dict(a='跃起'), dict(angle='节奏'), dict(second=item['first']),
                    dict(first=ref('一尾鱼撞碎了夕阳', 's2'))):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, '丢弃'):
                self.read(d, [dict(item, **bad)])
        for text in ('雨落庭前。', '雨落庭前。\n雨落庭前。'):
            one = self.material('prose', text)
            with self.assertRaisesRegex(ValueError, '两处'):
                self.call('bookGenrePreview', **one)

    def test_retelling_cannot_be_quoted(self):
        d = self.material('people', '我的转述', 'retelling')
        with mock_text(''), self.assertRaises(ValueError):
            self.call('bookGenrePreview', **d)


def scene(genre, text, items):
    """Disposable, authenticated display data for the renderer tests."""
    t = Genres()
    t.setUp()
    try:
        d = t.material(genre, text)
        book = t.call('bookOpen', book=d['book'], version=d['version'], chapter='c1')
        with mock_text(json.dumps(dict(items=items))):
            preview = t.call('bookGenrePreview', **d)
            result = t.call('bookGenreGenerate', **d, ticket=preview['ticket'])
        return dict(shelf=t.call('bookLibrary'), book=book, preview=preview, result=result)
    finally:
        t.doCleanups()


def specimens():
    return {
        'history': scene('history', '1952年石桥通车。\n碑载，1951年石桥通车。\n次年桥南建亭。',
                         [event(1, '1952年', '石桥通车'), event(2, '1951年', '石桥通车', '史料引述', 1),
                          event(3, '次年', '桥南建亭')]),
        'steps': scene('steps', '先清零。写入 x = 1。此时 x < 2。\n令 y = x + 1。',
                       [step('s1', '写入 x = 1', '先清零', '此时 x < 2', 'x'),
                        step('s2', '令 y = x + 1')]),
        'prose': scene('prose', '🌊一尾鱼撞碎了夕阳。\n水纹又合成一面镜子。', [echo()]),
        'people': scene('people', '林秋向沈白借了把伞。\n沈白在渡口遇见陆伯。',
                        [dict(left='林秋', link='向', right='沈白', ref=ref('林秋向沈白借了把伞')),
                         dict(left='沈白', link='遇见', right='陆伯', ref=ref('沈白在渡口遇见陆伯', 's2'))]),
    }
