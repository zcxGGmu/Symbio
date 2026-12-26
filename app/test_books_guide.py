"""R03: genuine engine tickets, synthetic reading material and transport only."""
import json
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import books
import desk
import engine
from ai_mock import mock_text


def sample_map():
    return dict(schema=1, view='map', nodes=[
        dict(id='n1', kind='observation', text='钱箱更空', detail='钱箱与上月对比。',
             ask='比较了哪两个月？', refs=[dict(source='s1', quote='钱箱')]),
        dict(id='n2', kind='inference', text='可能还没收款', detail='纸上的记录可能与赊账有关。',
             ask='记账能代表收到现金吗？', refs=[dict(source='s2', quote='记在纸上')]),
        dict(id='n3', kind='question', text='能判断利润吗？', detail='还缺成本。',
             ask='还需查哪笔账？', refs=[])],
        edges=[{'from':'n1', 'to':'n2', 'kind':'possible_explanation'},
               {'from':'n2', 'to':'n3', 'kind':'raises'}],
        missing=['成本记录'])


class BookGuide(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for override in (patch.object(desk, 'DATA', Path(temp.name)/'data'),
                         patch.object(books, '_pending', {})):
            override.start()
            self.addCleanup(override.stop)
        self.base = dict(scene='read', practice=True, book='shop-diary', version='v1', chapter='credit')
        opened = desk.action(dict(self.base, op='bookOpen'))
        self.rows = opened['paragraphs'][1:]
        self.base.update(revision=opened['revision'], scope=['p2', 'p3'])
        self.question = '老客来得更勤，能判断利润吗？'
        self.selection = dict(question=self.question, anchors=[r['anchor'] for r in self.rows])

    def preview(self, **fields):
        return desk.action(dict({**self.base, **self.selection, **fields}, op='bookGuidePreview'))

    def generate(self, p, **changes):
        d = dict(self.base, op='bookGuideGenerate', ticket=p['ticket'], snapshot=p['snapshot'])
        return desk.action({**d, **changes})

    def test_confirm_exactly_once_and_resolve_original_locations(self):
        with mock_text(json.dumps(sample_map())) as send:
            p = self.preview(privateNotes='不要附到请求', prompt='不要相信客户端正文')
            send.assert_not_called()
            self.assertEqual(p['runtime'], engine.status())
            self.assertTrue(p['instructions'])
            self.assertNotIn('不要', p['prompt'])
            self.assertNotIn('生意比上个月', p['prompt'])
            self.assertIn(self.question, p['prompt'])
            self.assertEqual(p['paragraphs'], self.rows)
            g = self.generate(p)
            self.assertEqual(send.call_args.args[1], p['prompt'])
            self.assertEqual(g['runtime']['provider'], 'mock')
            for i, node in enumerate(g['guide']['nodes'][:2]):
                ref = node['refs'][0]
                self.assertEqual(ref['ordinal'], i+2)
                original = desk.action(dict(self.base, op='bookLocate', anchor=ref['anchor']))
                self.assertEqual(original['text'], ref['quote'])
            with self.assertRaises(ValueError):
                self.generate(p)
            send.assert_called_once()
            self.assertFalse(desk.DATA.exists())

    def test_reject_crossed_tickets_scope_material_overrides_and_stale_preview(self):
        with mock_text('unused') as send:
            a, b = self.preview(), self.preview()
            for fields in [dict(ticket=b['ticket']), dict(snapshot=b['snapshot']),
                           dict(scene='review'), dict(practice=False), dict(version='v2'),
                           dict(scope=['p2']), dict(revision='stale'), dict(question='新问题'),
                           dict(prompt='伪造'), dict(model='new'), dict(anchors=[])]:
                with self.subTest(fields=fields), self.assertRaises(ValueError):
                    self.generate(a, **fields)
            with patch.object(books.time, 'monotonic', return_value=10**12):
                with self.assertRaises(ValueError):
                    self.generate(a)
            with patch.object(books, 'SAMPLE', replace(books.SAMPLE, blocks=(('p2','新正文'),))):
                with self.assertRaises(ValueError):
                    self.generate(b)
            send.assert_not_called()

    def test_unconfigured_busy_timeout_and_model_change(self):
        with mock_text('unused') as send:
            with patch.object(engine.model_selection, 'resolve', side_effect=ValueError('未配置')):
                p = self.preview()
                self.assertFalse(p['runtime']['configured'])
                self.assertNotIn('ticket', p)
                self.assertNotIn('snapshot', p)
                self.assertFalse(books._pending)
            a = self.preview()
            with engine.mutex, self.assertRaisesRegex(ValueError, '正在处理'):
                self.generate(a)
            b = self.preview()
            with patch.object(engine.model_selection, 'resolve', return_value=dict(
                    info=dict(configured=True, provider='mock', model='other'), patch=[])):
                with self.assertRaisesRegex(ValueError, '重新预览'):
                    self.generate(b)
            send.assert_not_called()
            send.side_effect = ValueError('模拟超时')
            c = self.preview()
            for reason in ('超时', '重新预览'):
                with self.assertRaisesRegex(ValueError, reason):
                    self.generate(c)
            send.assert_called_once()

    def test_material_or_route_changed_during_generation(self):
        with mock_text(json.dumps(sample_map())) as send:
            p = self.preview()
            with patch.object(engine, 'status', return_value=dict(configured=True, model='other')):
                with self.assertRaisesRegex(ValueError, '模型已变化'):
                    self.generate(p)
            def change(*args, **kwargs):
                self.assertFalse(books._guard.locked())
                books.SAMPLE = replace(books.SAMPLE, blocks=(('p2','更改了'),))
                return json.dumps(sample_map())
            send.side_effect = change
            with patch.object(books, 'SAMPLE', books.SAMPLE), self.assertRaisesRegex(ValueError, '正文已经变化'):
                self.generate(self.preview())
            self.assertFalse(desk.DATA.exists())

    def test_bad_map_never_becomes_a_draft(self):
        with mock_text('unused') as send:
            for change in (
                    lambda g: g.update(schema=True),
                    lambda g: g.update(next=['run']),
                    lambda g: g.update(view='html'),
                    lambda g: g.update(missing=['<script>']),
                    lambda g: g.update(nodes=[]),
                    lambda g: g['nodes'][0].update(refs=[]),
                    lambda g: g['nodes'][0].update(text='“伪造引文”'),
                    lambda g: g['nodes'][0].update(detail='file:///tmp/a'),
                    lambda g: g['nodes'][0].update(ask='读'*61),
                    lambda g: g['nodes'][0].update(kind='other'),
                    lambda g: g['nodes'][1].update(id='n1'),
                    lambda g: g['nodes'][0]['refs'][0].update(source='s2'),
                    lambda g: g['nodes'][0]['refs'][0].update(source='s3'),
                    lambda g: g['nodes'][0]['refs'][0].update(quote='不存在的原文'),
                    lambda g: g['edges'][1].update(to='n4'),
                    lambda g: g['edges'][0].update(to='n1'),
                    lambda g: g['edges'][0].update(kind='execute')):
                g = sample_map()
                change(g)
                send.return_value = json.dumps(g)
                with self.assertRaises(ValueError):
                    self.generate(self.preview())
            for raw in ('x'*16001, '[['*5000, '{"a":1,"a":2}', '普通回答', 'null'):
                send.return_value = raw
                with self.assertRaises(ValueError):
                    self.generate(self.preview())
            self.assertFalse(desk.DATA.exists())

    def test_unknown_answer_without_fake_citation_and_duplicate_quote(self):
        g = sample_map()
        g.update(nodes=[dict(g['nodes'][2], id='n1')], edges=[])
        with mock_text(json.dumps(g)):
            self.assertEqual(self.generate(self.preview())['guide'], g)
        duplicate = dict(s1=dict(text='钱箱和钱箱', ordinal=2))
        with self.assertRaisesRegex(ValueError, '不唯一'):
            books._citation(dict(source='s1', quote='钱箱'), duplicate)
