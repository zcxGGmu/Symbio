"""Synthetic supply-chain studies, with a fresh home and no remote data."""
import json
from unittest.mock import patch
import desk
import invest_filings as filings
from ai_mock import mock_text
import invest_store as store
from test_invest_statements import Local, A, H, NOW

B='300991.SZ'
TITLES=['光学制造','工业机器人','先进封装']
ROLES=[['光学玻璃','精密镜组','视觉模组'],['精密零件','装配设备','整机试制'],['光学元件','检测平台','封装试验线']]
QUESTIONS=['新品验收延期，如何区分试制、量产与回款风险？','整机试制会带来哪些工艺变化？','检测平台能否通过封装试验线验证？']


class Sector(Local):
    def setUp(self):
        super().setUp()
        with store.connect() as db:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (B,'和序科技','CNY','stock','样本',NOW.isoformat()))
            for code,name in [(A,'云川精密'),(H,'澄海光电')]:
                db.execute('UPDATE instruments SET name=? WHERE code=?',(name,code))

    def api(self,op='Read',**kw):
        return desk.action(dict(dict(scene='invest',practice=False,op='investIndustry'+op,code=A),**kw))

    def params(self,i=0):
        return dict(id='',rev=0,title=TITLES[i],kind='行业',question=QUESTIONS[i],
                    nodes=[dict(code=c,stage=s,role=r) for c,s,r in zip((B,A,H),('上游','中游','下游'),ROLES[i])])

    def create(self,i=0):
        return self.api('Save',**self.params(i))

    def use(self,op,t,**kw):
        return self.api(op,id=t['id'],rev=t['rev'],**kw)


class Topics(Sector):
    def test_independent_and_edit(self):
        self.assertEqual(self.api()['topics'],[])
        x,y,z=[self.create(i) for i in range(3)]
        d=dict(self.params(),id=x['id'],rev=x['rev'],question='产品迭代如何传导？')
        d['nodes'].append(dict(code=A,stage='上游',role='玻璃加工'))
        updated=self.api('Save',**d)
        self.assertEqual(len(updated['nodes']),4)
        self.assertEqual(updated['rev'],2)
        self.assertCountEqual(self.api(code=H)['topics'],[updated,y,z])
        with self.assertRaises(ValueError):
            self.api('Save',**d)

    def test_industry_only_copy_rejects_wrong_live_zone(self):
        self.create()
        base=desk.root()/'standalone'
        store.restore(base,store.archive(desk.root()))
        with patch.object(desk,'DATA',base),patch.object(desk,'root',return_value=base), \
                patch.object(desk.ZONE,'practice',True,create=True):
            with self.assertRaisesRegex(ValueError,'资料区'):
                store.snapshot()
            with self.assertRaisesRegex(ValueError,'资料区'):
                store.capacity({})

    def test_no_unverified_members_or_duplicates(self):
        self.create()
        d=self.params(1)
        for bad in [dict(title=' 光学制造 '),dict(nodes=[]),dict(nodes=d['nodes']*2),dict(question=''),
                    dict(kind='未知'),dict(nodes=[dict(d['nodes'][0],code='00001.HK')]),
                    dict(nodes=[dict(d['nodes'][0],name='假名')]),dict(practice=True)]:
            with self.assertRaises(ValueError):
                self.api('Save',**dict(d,**bad))
        self.assertEqual(len(self.api()['topics']),1)


class Research(Sector):
    def issue(self,code,uid,title,text):
        link='https://data.eastmoney.com/notices/detail/'+code.split('.')[0]+'/'+uid[3:]+'.html'
        with store.connect() as db:
            store.write_event(db,code,uid,dict(kind='公司',date='2026-05-18',time='15:20',
                              title=title,text=text,source='合成披露',url=link if uid.startswith('cn-') else ''))

    def attach(self,t,uid,chapter,pdf=False):
        doc=next(x for x in self.use('Materials',t)['docs'] if x['uid']==uid and bool(x.get('file'))==pdf)
        key=dict(key=doc['key'],page=1 if pdf else 0)
        item=self.use('Page',t,**key)['items'][0]
        return self.use('Pin',t,chapter=chapter,ref=item['id'],**key)

    def sample(self):
        t=self.create()
        self.issue(B,'cn-AN981','和序科技 · 联合试制备忘录','和序科技与云川精密联合试制光学玻璃及精密镜组，样品用于光学验证，未约定批量采购。')
        self.issue(A,'cn-AN982','云川精密 · 样机交付进展','云川精密与和序科技已完成首轮联合试制。精密镜组处于样机交付阶段，尚未进入量产。')
        self.issue(A,'cn-AN983','云川精密 · 新品验收延期','视觉新品验收延期，下一次验收时间待定。合同未披露结算节点及批量订单金额。')
        self.issue(H,'hk-984','澄海光电 · 应用方向','视觉模组进入新产品验证。尚未披露镜组供应商。')
        for uid,chapter in [('cn-AN981','供给'),('cn-AN982','技术'),('cn-AN983','需求'),('hk-984','竞争')]:
            t=self.attach(t,uid,chapter)
        return t

    def args(self,t):
        return dict(chapter='需求',refs=t['chapters']['需求'])

    def ask_ai(self,t,details=None):
        args=details or self.args(t)
        answer=dict(check='验收延期是否会改变样机结算时点？',counter='是否仅调整了测试排期，合同条款仍然不变？',refs=['E1'])
        if args['chapter']=='事件推演':
            answer['refs'].append('E2')
        with mock_text(json.dumps(answer)) as send:
            p=self.use('Preview',t,**args)
            send.assert_not_called()
            result=self.use('Generate',t,ticket=p['ticket'],**args)
            send.assert_called_once()
        p['ticket']='offline'
        return result,p


class Materials(Research):
    def test_sections_and_public_preview(self):
        t=self.sample()
        self.assertEqual(len(t['sources']),4)
        self.assertNotIn('政策',t['chapters'])
        r,p=self.ask_ai(t)
        self.assertIn('新品验收延期',p['prompt'])
        self.assertNotIn('和序科技',p['prompt'])
        self.assertEqual(r['inquiries'][0]['items'][0]['uid'],'cn-AN983')
        with self.assertRaises(ValueError):
            self.use('Preview',r,chapter='政策',refs=t['chapters']['需求'])
        u=self.use('Unpin',r,chapter='需求',ref=t['chapters']['需求'][0])
        self.assertEqual(u['chapters']['需求'],[])
        self.assertEqual(u['inquiries'],r['inquiries'])

    def test_archive_verifies_past_inquiry_even_after_unpin_and_correction(self):
        t,_=self.ask_ai(self.sample())
        self.use('Unpin',t,chapter='需求',ref=t['chapters']['需求'][0])
        self.issue(A,'cn-AN983','新进展','合成更正。')
        original=store.archive(desk.root())
        dest=desk.root()/'recovered'
        for fault in ('history','topic','zone'):
            data=json.loads(original)
            if fault=='history':
                data['events']=[r for r in data['events'] if r[1]!='cn-AN983']
            if fault=='topic':
                row=next(r for r in data['notes'] if r[4]=='industry-v1')
                row[-1]=row[-1].replace('光学制造','其他') if '光学制造' in row[-1] else '{}'
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                store.restore(dest,store.encoded(data),practice=fault=='zone')
            with store.connect(dest) as db:
                self.assertFalse(db.execute('SELECT 1 FROM notes').fetchone())
        store.restore(dest,original)
        self.assertEqual(store.archive(dest),original)

    def test_stale_before_and_during_send(self):
        for during in [False,True]:
            with self.subTest(during=during):
                if not during:
                    t=self.sample()
                args=self.args(t)
                def revise(*a,**kw):
                    self.issue(A,'cn-AN983','验收进度调整','更正'+str(during))
                    return json.dumps(dict(check='验收有何变化？',counter='是否按期？',refs=['E1']))
                with mock_text('') as send:
                    p=self.use('Preview',t,**args)
                    if during:
                        send.side_effect=revise
                    else:
                        revise()
                    with self.assertRaises(ValueError):
                        self.use('Generate',t,ticket=p['ticket'],**args)
                    self.assertEqual(send.call_count,int(during))
                self.assertNotIn('inquiries',self.api()['topics'][0])
                t=self.attach(self.use('Unpin',t,chapter='需求',ref=args['refs'][0]),'cn-AN983','需求')

    def test_bad_refs_numbers_replay(self):
        t=self.sample()
        for check,ref in [('是否延期？','E7'),('影响 30%？','E1'),('买入？','E1')]:
            with mock_text(json.dumps(dict(check=check,counter='其他原因？',refs=[ref]))) as send:
                args=self.args(t)
                p=self.use('Preview',t,**args)
                for _ in range(2):
                    with self.assertRaises(ValueError):
                        self.use('Generate',t,ticket=p['ticket'],**args)
                send.assert_called_once()
        self.assertNotIn('inquiries',self.api()['topics'][0])

    def test_pdf_exact_page(self):
        t=self.sample()
        data=json.dumps(dict(pages=[dict(ocr=False,lines=[['样机已交付。']])]))
        with patch.object(filings,'download',return_value=b'%PDF-synthetic'),patch.object(filings.pdf,'process',return_value=data):
            f=filings.collect(A,'cn-AN982')
            t=self.attach(t,'cn-AN982','技术',True)
            pin=t['sources'][t['chapters']['技术'][-1]]
            self.assertEqual((pin['file'],pin['page'],pin['text']),(f['id'],1,'样机已交付。'))
            raw=store.archive(desk.root())
            store.restore(desk.root()/'valid',raw)
            broken=json.loads(raw)
            broken['notes']=[r for r in broken['notes'] if r[0]!=f['id']]
            with self.assertRaises(ValueError):
                store.restore(desk.root()/'broken',store.encoded(broken))
            with self.assertRaises(ValueError):
                self.use('Page',t,key=pin['key'],page=2)


class Graph(Research):
    def edge(self,t,i=0,**opts):
        nodes=t['nodes']
        return dict(dict(a=nodes[i]['id'],b=nodes[i+1]['id'],kind='应用' if i else '试制',
                         scope='视觉模组为潜在应用方向，尚缺双方交易文件。' if i else '限样机联合试制，未约定批量采购。',
                         verified=not i,since='2026-05-18',until='',refs=t['chapters']['竞争'] if i else
                         t['chapters']['供给']+t['chapters']['技术']),**opts)

    def relation(self,t,op='Read',**options):
        return desk.action(dict(op='investRelation'+op,practice=False,scene='invest',code=A,
                                id=t['id'],rev=t['rev'],**options))

    def graph(self):
        x=self.sample()
        for i in range(2):
            x=self.relation(x,'Save',**self.edge(x,i))
        return x


class RelationshipTests(Graph):
    def test_pending_cannot_become_fact(self):
        t=self.sample()
        self.assertFalse(self.relation(t)['states'])
        for bad in [dict(refs=[]),dict(kind='供货'),dict(refs=['forged']),dict(since='2027-01-01'),
                    dict(b=t['nodes'][0]['id']),dict(until='2025-01-01')]:
            with self.assertRaises(ValueError):
                self.relation(t,'Save',**self.edge(t,**bad))
        with self.assertRaises(ValueError):
            self.relation(t,'Save',**self.edge(t,1,verified=True))
        self.issue(A,'cn-AN986','澄清','云川精密与和序科技未达成供货协议。')
        t=self.attach(t,'cn-AN986','供给')
        with self.assertRaises(ValueError):
            self.relation(t,'Save',**self.edge(t,kind='供货',refs=t['chapters']['供给'][-1:]))

    def test_stale_expired_and_edit(self):
        t=self.graph()
        x,y=t['edges']
        self.assertEqual(list(self.relation(t)['states'].values()),['原文支持','待核'])
        with self.assertRaises(ValueError):
            self.use('Unpin',t,chapter='供给',ref=x['refs'][0])
        with self.assertRaises(ValueError):
            self.relation(t,'Save',**self.edge(t))
        params=self.params()
        params['nodes'][0]['role']='其他'
        with self.assertRaises(ValueError):
            self.api('Save',**dict(params,id=t['id'],rev=t['rev']))
        edited=self.relation(t,'Save',**self.edge(t,edge=x['id'],until='2026-05-18'))
        self.assertEqual(self.relation(edited)['states'][x['id']],'已到期')
        self.issue(B,'cn-AN981','订正公告','旧公告不再适用')
        self.assertEqual(self.relation(edited)['states'][x['id']],'资料已变')
        after=self.relation(edited,'Remove',edge=y['id'])
        self.assertEqual(len(after['edges']),1)


class Compare(Graph):
    def series(self,unit='万片'):
        t=self.graph()
        for code,uid,value,u in [(B,'cn-AN310','128.4',unit),(A,'cn-AN311','115.2','万片'),(H,'hk-312','94.2','万件')]:
            self.issue(code,uid,'年度产销披露','2025 年光学镜片出货量 '+value+' '+u+'。2025 年光学镜片产能利用率 82%。')
            t=self.attach(t,uid,'供给')
        return t

    def matrix(self,t,key='ship',year='2025'):
        return self.use('Matrix',t,metric=key,anchor=A,year=year)


class Metrics(Compare):
    def test_units_period_and_conflict(self):
        t=self.series()
        x=self.matrix(t)
        self.assertAlmostEqual(x['median'],121.8)
        self.assertAlmostEqual(x['rows'][1]['delta'],13.2)
        self.assertNotIn('delta',x['rows'][2])
        self.assertIn('单位',x['rows'][2]['gap'])
        self.assertEqual(self.matrix(t,'use')['count'],3)
        self.assertIsNone(self.matrix(t,year='2024')['median'])
        self.issue(B,'cn-AN320','另一产品','2025 年精密镜组出货量 90 万片。')
        t=self.attach(t,'cn-AN320','供给')
        self.assertIn('冲突',self.matrix(t)['rows'][1]['gap'])
        self.assertFalse(self.matrix(t,'make')['count'])

    def test_finance_isolation(self):
        from test_invest_statements import mainland, hongkong
        self.ingest()
        self.ingest(hongkong('HKD'),H)
        tables=mainland()
        for table in tables:
            for row in table:
                row['SECUCODE']=B
        self.ingest(tables,B)
        t=self.create()
        data=self.matrix(t,'sales')
        self.assertIn('业务',data['rows'][1]['gap'])
        self.assertIn('期间',data['rows'][2]['gap'])
        self.assertIn('列报币',data['rows'][2]['gap'])
        self.assertFalse(data['median'])
        self.assertEqual(self.matrix(t,'conversion')['rows'][0]['unit'],'%')
        p=self.params()
        p['nodes'][0]=dict(p['nodes'][1],code=B)
        t=self.api('Save',**dict(p,id=t['id'],rev=t['rev']))
        self.assertEqual(self.matrix(t,'sales')['count'],2)
        with self.assertRaises(ValueError):
            self.matrix(t,'some_metric')


class Events(Compare):
    def origin(self,t,index=1):
        return dict(root=t['nodes'][index]['id'],ref=t['chapters']['需求' if index else '供给'][0])

    def selected(self,t):
        s=self.origin(t)
        return dict(s,stamp=self.use('Impact',t,**s)['stamp'],chapter='事件推演',target=t['nodes'][0]['id'])

    def vault(self):
        from test_invest_ledger import PASSWORD, trade
        data=dict(scene='invest',practice=False,code=A)
        def call(op,**kw):
            result=desk.action(dict(data,op='investLedger'+op,**kw))
            if 'rev' in result:
                data['rev']=result['rev']
            return result
        data['token']=call('Open',password=PASSWORD,create=True)['token']
        self.addCleanup(call,'Lock')
        for currency,codes in [('CNY',[A,B]),('HKD',[H])]:
            data['account']=call('Account',alias='合成'+currency,currency=currency)['accounts'][-1]['id']
            call('Post',entries=[trade('opening',code=code,fee='0') for code in codes])
        return call

    def selection(self,t):
        s=self.origin(t)
        return dict(s,id=t['id'],rev=t['rev'],stamp=self.use('Impact',t,**s)['stamp'])

    def test_steps_order_and_disconnect(self):
        t=self.graph()
        result=self.use('Impact',t,**self.origin(t,0))
        paths=result['paths']
        self.assertEqual([x['pending'] for x in paths],[False,False,True])
        self.assertEqual([h['kind'] for h in paths[2]['hops']],['试制','应用'])
        t=self.relation(t,'Remove',edge=t['edges'][1]['id'])
        self.assertEqual(len(self.use('Impact',t,**self.origin(t))['paths']),2)
        with self.assertRaises(ValueError):
            self.use('Impact',t,**dict(self.origin(t),root=t['nodes'][2]['id']))

    def test_event_review_and_revisions(self):
        t=self.graph()
        details=self.selected(t)
        with self.assertRaises(ValueError):
            self.use('Preview',t,**details,refs=t['chapters']['竞争'])
        done,p=self.ask_ai(t,details)
        self.assertNotIn('澄海光电',p['prompt'])
        run=done['inquiries'][0]
        self.assertEqual(len(run['items']),3)
        self.assertTrue(run['path']['steps'][0]['reverse'])
        s=self.selected(done)
        self.issue(B,'cn-AN981','更正','相关试制已取消。')
        self.assertTrue(all(p['pending'] for p in self.use('Impact',done,**self.origin(done))['paths'][1:]))
        for args in [s,self.selected(done)]:
            with self.assertRaises(ValueError):
                self.use('Preview',done,**args)
        self.issue(A,'cn-AN983','延期更正','更新验收期。')
        with self.assertRaises(ValueError):
            self.use('Impact',done,**self.origin(done))
        self.assertEqual(self.api()['topics'][0]['inquiries'][0],run)

    def test_later_evidence_and_wrong_citation(self):
        t=self.graph()
        t=self.relation(t,'Save',**self.edge(t,edge=t['edges'][0]['id'],since='2026-05-19'))
        paths=self.use('Impact',t,**self.origin(t))['paths']
        self.assertEqual(paths[1]['hops'][0]['state'],'晚于事件')
        self.assertTrue(paths[1]['pending'])
        args=self.selected(t)
        with mock_text(json.dumps(dict(check='排期有变化吗？',counter='是否有其他原因？',refs=['E2']))):
            p=self.use('Preview',t,**args)
            with self.assertRaises(ValueError):
                self.use('Generate',t,ticket=p['ticket'],**args)

    def test_confirmed_detour_beats_unconfirmed_shortcut(self):
        t=self.graph()
        self.issue(H,'hk-509','联合试制','和序科技与澄海光电开展联合试制。')
        t=self.attach(t,'hk-509','技术')
        start,end=t['nodes'][0],t['nodes'][2]
        t=self.relation(t,'Save',**self.edge(t,a=start['id'],b=end['id'],
                                             refs=t['chapters']['技术'][-1:]))
        paths=self.use('Impact',t,**self.origin(t))['paths']
        self.assertEqual(len(paths),3)
        self.assertFalse(paths[2]['pending'])
        self.assertEqual([h['reverse'] for h in paths[2]['hops']],[True,False])
        args=dict(self.selected(t),target=end['id'])
        p=self.use('Preview',t,**args)
        self.assertEqual([h['sources'] for h in p['packet']['path']['steps']],[['E2','E3'],['E4']])
        self.assertNotIn('潜在应用',p['prompt'])

    def test_private_read_only(self):
        t=self.graph()
        s=self.selection(t)
        call=self.vault()
        result=call('Industry',selection=s)
        self.assertEqual([x['code'] for x in result['rows']],[A,B,H])
        self.assertEqual([x['pending'] for x in result['rows']],[False,False,True])
        for word in ['qty','合成HKD','cost','amount','loss']:
            self.assertNotIn(word,json.dumps(result,ensure_ascii=False))
        with self.assertRaises(ValueError):
            call('Industry',selection=dict(s,stamp='forged'))
        call('Lock')
        with self.assertRaises(ValueError):
            call('Industry',selection=s)
        self.assertEqual(t,self.api()['topics'][0])
