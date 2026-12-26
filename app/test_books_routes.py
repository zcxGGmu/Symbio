"""Disposable multi-book routes, using the real ticket and archive contracts."""
import json

from ai_mock import mock_text
from test_books_archive import Fixture


def stop(key, quote):
    return dict(source=key, title='校准时间', quote=quote, view='需要再次测量', condition='只有一晚',
                why='先核对时间是否一致', ask='记录使用哪只钟？')


def pair(a,b):
    return dict(left=a, right=b, relation='互补', reason='时间与水位是两种观察', ask='两次测量相隔多久？')


class Routes(Fixture):
    def setUp(self):
        super().setUp()
        self.a = self.add('无关段落。\n🌙午夜的潮水涨了两格。\n私人段落。',title='甲书名')
        self.b = self.add('水位计的潮水读数来自旧钟。', title='乙书名')
        self.c = self.add('山地风向记录。', title='丙书名')
        self.q = '潮水的观测可靠吗？'
        self.picks = [self.pick(i) for i in (self.a,self.b,self.c)]
        self.args = dict(question=self.q, picks=self.picks)
        self.plan = dict(stops=[stop('s2','来自旧钟'),stop('s1','潮水涨了两格')],pairs=[pair('s2','s1')])

    def clues(self,item,offset=0):
        return self.call('bookRouteClues', book=item['book'], version=item['version'],
                         editionRev=item['rev'],question=self.q,offset=offset)

    def pick(self,item):
        clue = self.clues(item)['rows'][0]
        return dict(book=item['book'],version=item['version'],editionRev=item['rev'],anchors=[clue['anchor']])

    def generate(self,plan=None):
        with mock_text(json.dumps(self.plan if plan is None else plan)):
            preview = self.call('bookRoutePreview',**self.args)
            return self.call('bookRouteGenerate',**self.args,ticket=preview['ticket'])

    def test_local_reasons_page_and_highlight(self):
        self.assertEqual(self.clues(self.c)['matched'],0)
        p = self.picks[0]['anchors'][0]
        self.call('bookMarkSave', book=p['book'], version=p['version'], chapter=p['chapter'],
                  editionRev=1,revision=p['revision'],rev=0,kind='highlight',color='jade',
                  anchors=[dict(p,start=4,end=10)],thought='我的想法')
        with mock_text('') as send:
            first = self.clues(self.a)['rows'][0]
            self.assertTrue(first['highlight'])
            self.assertEqual(first['matches'],['潮水'])
            self.assertEqual(first['text'],'潮水涨了两格')
            self.assertNotIn('我的想法',json.dumps(first,ensure_ascii=False))
            self.assertEqual(self.clues(self.add('\n'.join(f'第{i}行' for i in range(10))),8)['rows'][0]['text'],'第8行')
            send.assert_not_called()

    def test_confirm_only_selections_no_unrelated_book_in_stops(self):
        with mock_text(json.dumps(self.plan)) as send:
            preview = self.call('bookRoutePreview',**self.args)
            send.assert_not_called()
            for s in ('私人段落','甲书名','乙书名',self.a['version'],'无关段落'):
                self.assertNotIn(s,preview['prompt'])
            args = dict(self.args,ticket=preview['ticket'])
            res = self.call('bookRouteGenerate',**args)
            send.assert_called_once()
            self.assertTrue(res['demo'])
            self.assertEqual([s['anchor']['book'] for s in res['stops']],[self.b['book'],self.a['book']])
            self.assertEqual(res['stops'][1]['citation']['start'],4)
            self.assertEqual(res['pairs'],self.plan['pairs'])
            with self.assertRaises(ValueError):
                self.call('bookRouteGenerate',**args)

    def test_removal_invalidates_ticket_and_does_not_resend(self):
        with mock_text(json.dumps(self.plan)) as send:
            preview = self.call('bookRoutePreview',**self.args)
            reduced = dict(self.args,picks=self.picks[:2])
            with self.assertRaises(ValueError):
                self.call('bookRouteGenerate',**reduced,ticket=preview['ticket'])
            send.assert_not_called()
            preview = self.call('bookRoutePreview',**reduced)
            self.assertNotIn('山地风向',preview['prompt'])
            self.call('bookRouteGenerate',**reduced,ticket=preview['ticket'])
            self.assertNotIn('山地风向',send.call_args.args[1])

    def test_reject_invalid_inputs_and_stale_arrival(self):
        a = self.picks[0]
        for picks in ([],[a,a],self.picks+[a],[dict(a,editionRev=True)],[dict(a,anchors=[{}])],
                      [dict(a,anchors=self.picks[1]['anchors'])],[dict(a,anchors=[dict(a['anchors'][0],end=900)])]):
            with self.assertRaises(ValueError):
                self.call('bookRoutePreview',picks=picks,question=self.q)
        with self.assertRaises(ValueError):
            self.call('bookRoutePreview',**self.args,practice=True)
        with self.assertRaises(ValueError):
            self.pick(self.add('别人的转述',format='retelling'))
        def change(*args):
            self.call('bookArchive',book=a['book'],version=a['version'],rev=1,archived=True)
            return json.dumps(self.plan)
        with mock_text('') as send:
            send.side_effect=change
            ticket=self.call('bookRoutePreview',**self.args)['ticket']
            with self.assertRaises(ValueError):
                self.call('bookRouteGenerate',**self.args,ticket=ticket)

    def test_reject_fabrication_missing_pair_and_repeated_sources(self):
        for bad in (dict(stops=[],pairs=[]),dict(self.plan,pairs=[]),
                    dict(self.plan,pairs=[pair('s1','s3')]),dict(self.plan,pairs=[pair('s2','s2')]),
                    dict(self.plan,stops=[stop('s1','旧钟')]),dict(self.plan,stops=[stop('s4','潮水')]),
                    dict(self.plan,stops=[stop('s1','潮水')]*2),dict(self.plan,notes='额外字段')):
            with self.assertRaises(ValueError):
                self.generate(bad)
        one = self.generate(dict(stops=[stop('s2','旧钟')],pairs=[]))
        self.assertEqual((len(one['stops']),one['pairs']),(1,[]))
        three = self.generate(dict(stops=self.plan['stops']+[stop('s3','风向')],
                                   pairs=self.plan['pairs']+[pair('s3','s1'),pair('s2','s3')]))
        self.assertEqual(len(three['pairs']),3)
