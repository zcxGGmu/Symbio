"""Disposable multi-book routes, using the real ticket and archive contracts."""
import json
from unittest.mock import patch

import desk
from books import archive as arc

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

    def test_selection_reasons_ignore_joining_particles_and_keep_original_case(self):
        self.q = '今天的潮水真的比昨天更晚吗？'
        item = self.add('今天的天气晴朗。\n今天的潮水比昨天晚。')
        clues = self.clues(item)
        self.assertEqual((clues['matched'],clues['rows'][0]['matches']),(1,['潮水']))
        self.q = 'How do TIDE gauges work?'
        latin = self.clues(self.add('Tide rises.\nNo riptide today.'))
        self.assertEqual((latin['matched'],latin['rows'][0]['matches']),(1,['Tide']))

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

    def state(self):
        return dict(order=['s1','s2'],cursor='s2',done=['s1'],notes={'s1':'这个条件不够','s2':''},summary='有待比较')

    def save(self):
        return self.call('bookRouteSave',picks=self.picks,draftKey=self.generate()['draftKey'],**self.state())

    def test_saved_plan_order_progress_restore_and_conflict(self):
        first = self.save()
        key = dict(id=first['id'],rev=first['rev'])
        self.assertEqual(self.call('bookRouteOpen',**key),first)
        self.assertEqual(self.call('bookRoutes')['items'][0]['position'],2)
        self.assertEqual(self.call('bookRoutes',practice=True)['items'],[])
        state = dict(self.state(),done=['s1','s2'],summary='重新核对时间',order=['s2','s1'])
        with mock_text('') as send:
            changed = self.call('bookRouteUpdate',**key,**state)
            for op in ('bookRouteUpdate','bookRouteRemove'):
                with self.assertRaises(ValueError):
                    self.call(op,**key,**(state if op=='bookRouteUpdate' else {}))
            key['rev'] = 2
            self.assertEqual(changed['summary'],'重新核对时间')
            self.assertEqual(self.call('bookRoutes')['items'][0]['position'],1)
            backed = self.snap()
            self.assertEqual(json.loads(backed[arc.INDEX])['schema'],5)
            counts = self.restore(self.zipread(backed))
            self.assertEqual(counts['routes'],1)
            with patch.object(desk,'DATA',self.out):
                self.assertEqual(self.call('bookRouteOpen',**key),changed)
            self.call('bookRouteRemove',**key)
            self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'],1)
            send.assert_not_called()

    def test_draft_binding_and_snapshot_revalidation(self):
        draft = self.generate()['draftKey']
        for change in (dict(picks=self.picks[:2]),dict(practice=True),dict(cursor='s3'),
                       dict(done=['s1']*2),dict(order=['s2']*2),dict(notes={}),dict(summary='x'*1201)):
            with self.assertRaises(ValueError):
                self.call('bookRouteSave',**dict(dict(self.state(),picks=self.picks,draftKey=draft),**change))
        self.assertEqual(self.call('bookRoutes')['items'],[])
        self.save()
        members = self.snap()
        for mutate in (lambda r:r.update(second=None),lambda r:r['payload'].update(order=['s1']),
                       lambda r:r['payload']['stops'][0].update(quote='伪造的原文'),
                       lambda r:r['payload']['stops'][0]['anchor'].update(start=99),
                       lambda r:r['payload']['pairs'][0].update(right='s3'),
                       lambda r:r['payload'].update(ticket='secret')):
            meta = json.loads(members[arc.INDEX])
            mutate(meta['routes'][0])
            with self.assertRaises(ValueError):
                self.restore(dict(members,**{arc.INDEX:arc._encode(meta)}))

    def test_archived_versions_and_cascading_delete_only_for_stops(self):
        first = self.save()
        for item,expected in ((self.c,0),(self.a,1)):
            key = dict(book=item['book'],version=item['version'])
            self.call('bookArchive',**key,archived=True,rev=1)
            if expected:
                with self.assertRaises(ValueError):
                    self.call('bookRouteOpen',id=first['id'],rev=1)
                self.snap()
            preview = self.call('bookDeletePreview',**key,rev=2)
            self.assertEqual(preview['impact'].get('routes',0),expected)
            self.call('bookDelete',**key,rev=2,confirmation=preview['confirmation'])
            self.assertEqual(len(self.call('bookRoutes')['items']),1-expected)
