"""R14 exercises the actual public task journal and transitions in an empty zone."""
import json
from unittest.mock import patch

import desk
from ai_mock import mock_text
from test_books_archive import Fixture


class Dispatch(Fixture):
    def setUp(self):
        super().setUp()
        self.book = self.add('客流多了三成。\n账本还有其他私人材料。', title='隐去的书名', format='txt')
        self.pick = self.side(self.book)
        self.saved = self.call('bookOutcomeSave', **self.pick, question='客流能证明盈利吗？',
                               judgment='不能断定盈利。', pending='不公开的待查', due='', mapId='')
        self.ref = dict(kind='outcome',id=self.saved['id'],rev=1,entry=1)
        self.selection = self.select(self.ref,'judgment')
        self.draft = dict(self.selection,summary='区分客流和利润。',pending='还需核对成本。',
                          purpose='回传一个实验',until=self.mail()['until'],named=False)

    def side(self,b):
        key = dict(book=b['book'],version=b['version'])
        rows = self.call('bookOpen',**key,chapter='c1')['paragraphs']
        return dict(key,editionRev=1,anchors=[rows[0]['anchor']])

    def select(self,ref,part):
        source = self.call('bookDispatchOpen',**ref)
        return dict(ref,stamp=source['stamp'],part=part,index=0,to='review')

    def mail(self):
        return self.call('bookDispatches')

    def preview(self,**kw):
        args = dict(self.draft,**kw)
        p = self.call('bookLetterPreview',**args)
        return dict(args,confirmation=p['confirmation'])

    def send(self,**kw):
        return self.call('bookLetterSend',**self.preview(**kw))

    def edit(self):
        key = dict(self.pick)
        del key['anchors']
        self.call('bookOutcomeEdit',**key,id=self.ref['id'],rev=1,judgment='现版',pending='',due='')
        return dict(key,id=self.ref['id'],rev=2)

    def test_preview_no_writes_replay_and_tamper(self):
        args = self.preview()
        for kw in (dict(summary='另一个摘要'),dict(part='pending'),dict(to='invest'),dict(index=True),
                   dict(until='2000-01-01'),dict(named=True),dict(confirmation=''),
                   dict(practice=True),dict(extra='注入'),dict(to='read'),dict(scene='review')):
            with self.subTest(kw=kw),self.assertRaises(ValueError):
                self.call('bookLetterSend',**dict(args,**kw))
        self.assertFalse((self.data/'任务').exists())
        self.assertFalse((self.data/'经验').exists())
        result = self.call('bookLetterSend',**args)
        with self.assertRaises(ValueError):
            self.call('bookLetterSend',**args)
        self.assertEqual(self.send(),result)
        self.assertEqual(len(desk.records('任务')),2)
        self.assertFalse(self.call('bookDispatches',practice=True)['letters'])
        self.assertEqual(len(self.mail()['letters']),1)

    def test_minimal_summary_to_real_acceptance_and_receipt(self):
        pre = self.call('bookLetterPreview',**self.draft)
        result = self.send()
        child = desk.read('任务',result['id'])
        self.assertEqual(child['handoff']['summary'],pre['summary'])
        self.assertIn('非逐字引文',pre['summary'])
        self.assertNotIn('隐去的书名',pre['summary'])
        self.assertEqual(self.mail()['letters'][0]['effective'],'待接收')
        accepted = desk.action(dict(op='transition',actor='review',move='accept',**result))
        packet = desk.pack(accepted,desk.journal())['prompt']
        for text in ('不能断定盈利','不公开的待查','三成','隐去的书名','其他私人材料'):
            self.assertNotIn(text,packet+json.dumps(desk.records('任务'),ensure_ascii=False))
        self.assertIn('区分客流和利润',packet)
        with self.assertRaises(ValueError):
            desk.action(dict(op='transition',actor='review',move='reply',id=result['id'],rev=2,receipt='抢先回执'))
        verified = desk.action(dict(accepted,op='save',state='已验收',checks=[0,1,2],
                                    text='不公开的复盘任务',proof='已逐项核对'))
        desk.action(dict(op='transition',actor='review',move='reply',id=result['id'],
                         rev=verified['rev'],receipt='补看两周的进货记录。'))
        h = self.mail()['letters'][0]
        self.assertEqual((h['effective'],h['receiptRev'],h['receipt']),('已回执',verified['rev'],'补看两周的进货记录。'))
        self.assertNotIn('不公开的复盘任务',str(h))
        self.assertEqual(desk.records('经验'),[])
        with self.assertRaises(ValueError):
            self.call('bookLetterWithdraw',id=h['id'],rev=1,reason='过期请求')
        self.call('bookLetterWithdraw',id=h['id'],rev=h['rev'],reason='原理解有误')
        current = self.mail()['letters'][0]
        self.assertEqual((current['effective'],current['receipt']),('已撤回',''))
        self.assertTrue(desk.journal().problem(desk.read('任务',h['id'])))

    def test_trace_history_stale_source_deletion_and_return(self):
        sent = self.send(to='video',named=True)
        pointer = dict(id=sent['id'],rev=1)
        self.assertIn('隐去的书名',self.mail()['letters'][0]['summary'])
        trace = self.call('bookLetterTrace',**pointer)
        self.assertEqual(trace['row']['text'],'客流多了三成。')
        pre = self.preview()
        key = self.edit()
        with self.assertRaises(ValueError):
            self.call('bookLetterSend',**pre)
        trace = self.call('bookLetterTrace',**pointer)
        self.assertEqual(trace['sourceState'],'来源有新版')
        self.assertEqual(trace['part']['text'],'不能断定盈利。')
        self.call('bookOutcomeRemove',**key)
        self.assertIn('移除',self.mail()['letters'][0]['sourceState'])
        with self.assertRaises(ValueError):
            self.call('bookLetterTrace',**pointer)
        desk.action(dict(op='transition',move='return',actor='video',reason='请补依据',**pointer))
        self.assertEqual(self.mail()['letters'][0]['effective'],'已退回')

    def test_ai_only_selected_text_and_optional_proof(self):
        data = dict(summary='判断尚缺依据。',pending='还缺哪些记录？',purpose='核对实际成本。',
                    note='客流不能直接推出利润。',quote='')
        with mock_text(json.dumps(data)) as send:
            args = dict(self.selection,include=False)
            p = self.call('bookDispatchPreview',**args)
            send.assert_not_called()
            self.assertIn('不能断定盈利',p['prompt'])
            for text in ('三成','隐去的书名','不公开的待查','客流能证明盈利吗','其他私人材料'):
                self.assertNotIn(text,p['prompt'])
            with self.assertRaises(ValueError):
                self.call('bookDispatchGenerate',**dict(args,to='video'),ticket=p['ticket'])
            for quote in ('','编造的话','多了三成'):
                args['include'] = bool(quote)
                p = self.call('bookDispatchPreview',**args)
                send.return_value = json.dumps(dict(data,quote=quote))
                if quote=='编造的话':
                    with self.assertRaises(ValueError):
                        self.call('bookDispatchGenerate',**args,ticket=p['ticket'])
                    continue
                r = self.call('bookDispatchGenerate',**args,ticket=p['ticket'])
                self.assertEqual(r['ref']['quote'] if r['ref'] else '',quote)
            def late(*_):
                self.edit()
                return json.dumps(dict(data,quote='多了三成'))
            send.side_effect = late
            p = self.call('bookDispatchPreview',**args)
            with self.assertRaises(ValueError):
                self.call('bookDispatchGenerate',**args,ticket=p['ticket'])
        self.assertFalse(self.mail()['letters'])

    def test_pair_table_and_retelling(self):
        b = self.add('本月成本增长。')
        picks = [self.pick,self.side(b)]
        base = dict(id='',rev=0,question='成本呢？')
        pair = self.call('bookPairSave',**base,sides=picks,reviewKey='',stance='综合两方',
                         view='还不能判断',reason='口径差异',pending='分母未知',
                         positions=[dict(chapter='c1',ordinal=1,fraction=0,image=False)]*2)
        table = self.call('bookTableSave',**base,picks=picks,panel='经营',roundKey='',
                          decisions=dict(facts='',limits='',needs=''),
                          draft=dict(facts='成本上涨',limits='不推测幅度',needs='核查日期'))
        other = self.add('好像涨了。',format='retelling',page='忘记了')
        note = self.call('bookOutcomeSave', **self.side(other),question='何时？',
                         judgment='下次核对',pending='',mapId='',due='')
        for src,kind,part in [(pair,'pair','reason'),(table,'table','needs'),(note,'outcome','question')]:
            ref = dict(kind=kind,id=src['id'],rev=1,entry=1)
            args = self.select(ref,part)
            if src is note:
                with self.assertRaises(ValueError):
                    self.call('bookDispatchPreview',**args,include=True)
                self.assertIn('读者转述',self.call('bookLetterPreview',**dict(self.draft,**args))['summary'])
            result = self.send(**args)
            trace = self.call('bookLetterTrace',id=result['id'],rev=1)
            self.assertEqual(trace['part']['key'],part)
        self.assertEqual(len(self.mail()['items']),4)
        self.assertEqual(len(self.mail()['letters']),3)

    def test_retry_after_interrupted_delivery_and_upstream_change(self):
        with patch.object(desk,'deliver',side_effect=ValueError('磁盘故障')),self.assertRaises(ValueError):
            self.send(to='invest')
        self.assertEqual(len(desk.records('任务')),1)
        self.send(to='invest')
        self.assertEqual(len(desk.records('任务')),2)
        letter = self.mail()['letters'][0]
        parent = desk.read('任务',letter['sender'])
        desk.action(dict(parent,op='save',text='修正说明'))
        self.assertIn('上游已变更',self.mail()['letters'][0]['effective'])
