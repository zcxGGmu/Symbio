"""Controlled public-report fixtures for the connected research panels."""
import copy
from datetime import datetime
import invest_filings as filings
import json
from unittest.mock import patch

from ai_mock import mock_text
from investment import commitments, financial_review, statements
from test_invest_joint import Reports, pages
from test_invest_statements import A, H, NOW, Local, call, mainland
import invest_store as store

S='300991.SZ'


def archive(doc):
    rows=pages(doc)
    if doc['id']=='2024':
        text='公司2025年经营目标为营业收入不低于500亿元。公司计划2025年完成产能扩建。随着交付改善，回款将逐步改善。'
    else:
        text='营业收入变化主要系客户验收节奏调整所致。扩建产能项目延期交付。'
    return [dict(page=28,ocr=False,text=text)]+rows


class Lens(Reports):
    def setUp(self):
        super().setUp()
        for i,x in enumerate(self.packet['periods'][:2]):
            x['pdf'].update(date=['2026-04-28','2025-04-02'][i],created=x['seen'])
        for stub in (patch.object(statements,'snapshot',side_effect=lambda code:copy.deepcopy(self.packet)),
                     patch.object(financial_review.filings,'verified_pages',side_effect=archive)):
            stub.start()
            self.addCleanup(stub.stop)

    def track(self):
        packet=call()
        r=next(r for r in packet['comparisons'] if r['key']=='sales')
        args=dict(snapshot=packet['snapshot'],focus=r['id'])
        entry=commitments.compose(dict(code=A,practice=False,**args))[2][0]
        answer=dict(focus=r['id'],refs=[e['id'] for e in entry['evidence']],
                    question='营业收入是否受到验收节奏影响？',counter='客户结构变化能否解释差异？')
        with mock_text(json.dumps(answer)) as send:
            preview=call('investCommitmentPreview',**args)
            self.assertNotIn('产能扩建',preview['prompt'])
            send.assert_not_called()
            answer=call('investCommitmentGenerate',ticket=preview['ticket'],**args)
            send.assert_called_once()
            preview['ticket']='offline'
        return packet,preview,answer


class Management(Lens):
    def test_selected_target(self):
        packet,_,answer=self.track()
        rows={a['key']:a for a in packet['comparisons']}
        self.assertEqual((rows['sales']['stage'],rows['sales']['delta']),('未达标',-16.07))
        self.assertEqual(rows['plantPlan']['stage'],'调整待核')
        self.assertEqual(rows['plantPlan']['delays'][0]['page'],28)
        self.assertEqual(rows['receipts']['kind'],'经营展望')
        self.assertEqual(rows['receipts']['stage'],'未验证')
        self.assertNotIn('actual',rows['receipts'])
        self.assertEqual(answer['model'],'fixture')

    def test_numbered_forecast_not_a_pledge(self):
        def forecast(doc):
            group=archive(doc)
            if doc['id']=='2024':
                group[0]['text']='预计2025年营业收入为500亿元。'
            return group
        with patch.object(financial_review.filings,'verified_pages',side_effect=forecast):
            r=call()['comparisons'][0]
            self.assertEqual((r['kind'],r['stage']),('经营展望','未验证'))

    def test_unavailable_or_wrong_issuer(self):
        a,b,_=self.packet['periods']
        a['issuer']='other'
        b['issuer']='one'
        for r in call()['comparisons']:
            self.assertFalse(r['updates'])
            self.assertNotIn('actual',r)
        del a['issuer']
        a['pdf']=None
        self.assertTrue(all(not r['delays'] for r in call()['comparisons']))

    def test_invalidated_focus(self):
        packet=call()
        args=dict(snapshot=packet['snapshot'],focus='invented')
        with mock_text('{}') as send:
            with self.assertRaises(ValueError):
                call('investCommitmentPreview',**args)
            args['focus']=packet['comparisons'][0]['id']
            preview=call('investCommitmentPreview',**args)
            self.packet['periods'][0]['pdf']['digest']='2'*64
            with self.assertRaises(ValueError):
                call('investCommitmentGenerate',ticket=preview['ticket'],**args)
            send.assert_not_called()


class Group(Lens):
    def setUp(self):
        super().setUp()
        with store.connect() as db:
            db.execute('UPDATE instruments SET name=? WHERE code=?',('云川精密',A))
            db.execute('UPDATE instruments SET name=? WHERE code=?',('澄海光电',H))
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',(S,'和序科技','CNY','stock','样本',NOW.isoformat()))
        self.packets={A:self.packet}
        for code,ratios in [(S,[78.20,73.98,80]),(H,[102.60,97,91])]:
            packet=copy.deepcopy(self.packet)
            packet.update(code=code,fields=statements.schema(code))
            self.packets[code]=packet
            for i,x in enumerate(packet['periods']):
                net=(50-i*5) if code==H else (20-i*2)
                x.update(code=code,values=dict(net=net*10**8,cfo=round(net*ratios[i]*1e6),sales=(240-i*6)*10**8,
                         receivable=(28-i)*10**8),version=financial_review.fingerprint([code,x['term']]),pdf=None)
                if code==H:
                    x.update(standard='国际财务报告准则',sector='004')
        stub=patch.object(statements,'snapshot',side_effect=lambda code:copy.deepcopy(self.packets[code]))
        stub.start()
        self.addCleanup(stub.stop)
        self.scope=dict(version=self.versions[0],peers=[H,S])

    def matrix(self,**kw):
        return call('investPeerMatrix',**dict(self.scope,**kw))

    def study(self):
        p=self.matrix()
        args=dict(self.scope,snapshot=p['snapshot'],metric='conversion')
        raw=dict(refs=['P1','P2','P3'],question='净现比差异与结算周期是否相关？',limit='不同会计准则下现金流分类是否一致？')
        with mock_text(json.dumps(raw)) as send:
            preview=call('investPeerPreview',**args)
            send.assert_not_called()
            answer=call('investPeerGenerate',ticket=preview['ticket'],**args)
            send.assert_called_once()
            preview['ticket']='offline'
        return p,preview,answer


class Peers(Group):
    def test_ratios_and_real_rows(self):
        p,preview,answer=self.study()
        self.assertEqual([round(r['cells'][2]['metrics']['conversion']['value'],2) for r in p['rows']],
                         [52.16,102.60,78.20])
        self.assertEqual(p['rows'][0]['cells'][2]['evidence']['net']['pin']['page'],86)
        self.assertEqual(answer['citations'][1]['code'],H)
        self.assertNotIn('回款将逐步改善',preview['prompt'])
        self.assertEqual(p['rows'][1]['currency'],'HKD')
        self.assertEqual(p['rows'][1]['cells'][2]['unit'],'CNY')

    def test_currency_and_dates(self):
        hk=self.packets[H]['periods'][0]
        hk.update(unit='USD')
        p=self.matrix()
        with self.assertRaises(ValueError):
            call('investPeerPreview',metric='net',snapshot=p['snapshot'],**self.scope)
        hk.update(term='2025-03-31',start='2024-04-01',fiscal='03-31')
        self.assertIn('不一致',self.matrix()['rows'][1]['cells'][2]['gap'])
        hk.update(start='2025-01-01')
        self.assertIn('非完整',self.matrix()['rows'][1]['cells'][2]['gap'])
        self.assertIsNone(self.matrix()['rows'][0]['cells'][0]['metrics']['receivable']['value'])

    def test_scope_mismatches_and_missing_references(self):
        for peers in [[A],[H,H],['002001.SZ'],[H,S,A,H]]:
            with self.assertRaises(ValueError):
                self.matrix(peers=peers)
        args=dict(self.scope,snapshot=self.matrix()['snapshot'],metric='conversion')
        with mock_text('{"refs":["P1"]}') as send:
            p=call('investPeerPreview',**args)
            with self.assertRaises(ValueError):
                call('investPeerGenerate',ticket=p['ticket'],**args)
            self.packets[H]['periods'][0]['values']['net']+=1
            with self.assertRaises(ValueError):
                call('investPeerPreview',**args)
            send.assert_called_once()


class CounterVersions(Local):
    def test_local_cutoff_and_revision(self):
        self.ingest()
        args=dict(term='2025-12-31',claim='collection')
        p=call('investCounterStudy',until='2026-05-19T17:59:59+08:00',**args)
        self.assertFalse(p['sources'] or p['evidence'])
        p=call('investCounterStudy',until=NOW.isoformat(),**args)
        self.assertEqual([x['side'] for x in p['evidence']],['背景','支持'])
        self.assertEqual(len(p['sources']),2)
        self.assertFalse(any(r['file'] for r in p['sources'].values()))
        tables=mainland()
        tables[1][0]['ACCOUNTS_RECE']=35
        with patch.object(store,'clock',return_value=NOW.replace(hour=19)):
            self.ingest(tables)
            self.assertEqual(call('investCounterStudy',until=NOW.isoformat(),**args),p)
            self.assertFalse(call('investCounterStudy',until='current',**args)['evidence'])

    def test_unknown_minute_waits_until_day_end(self):
        tables=mainland()
        tables[0][0]['NOTICE_DATE']='2026-05-19'
        self.ingest(tables)
        p=call('investCounterStudy',term='2025-12-31',claim='collection')
        self.assertTrue(all(x['side']=='背景' for x in p['evidence']))
        self.assertNotIn('2025-12-31',[r['term'] for r in p['sources'].values()])


class Timeline(Group):
    def setUp(self):
        super().setUp()
        self.docs=[]
        with store.connect() as db:
            for x in self.packet['periods'][:2]:
                doc=x['pdf']
                year=x['term'][:4]
                acquired=doc['date']+'T19:40:00+08:00'
                x['seen']=acquired
                event=dict(title='云川精密'+year+'年年度报告',time='19:36',kind='公司',text='合成披露',
                           source='发行人',date=doc['date'],
                           url='https://data.eastmoney.com/notices/detail/600519/AN'+year+'.html')
                with patch.object(store,'clock',return_value=datetime.fromisoformat(acquired)):
                    record=store.write_event(db,A,'cn-AN'+year,event)
                doc.update(next(filings.listings(dict(code=A,events=[record]))),created=acquired)
                self.docs.append(doc)
                if year=='2025':
                    self.event=event
                    for i in range(2):
                        store.write_event(db,A,'cn-AN55'+str(i),dict(event,date='2026-04-29',title='转载：'+event['title'],
                                                                  url='https://example.org/'+str(i)))
        self.packet['periods'][2]['seen']='2024-04-03T13:00:00+08:00'
        def history(db,code,cutoff=None):
            return [copy.deepcopy(r) for r in self.packets[code]['periods']
                    if cutoff is None or datetime.fromisoformat(r['seen'])<=cutoff]
        for stub in (patch.object(statements,'history',side_effect=history),
                     patch.object(filings,'catalogue',side_effect=lambda db,code:self.docs if code==A else [])):
            stub.start()
            self.addCleanup(stub.stop)
        self.replay=dict(term='2025-12-31',claim='collection',until='current')

    def board(self,**kw):
        return call('investCounterStudy',**dict(self.replay,**kw))

    def evaluate(self):
        data=self.board()
        args=dict(self.replay,snapshot=data['snapshot'])
        raw=dict(reviews=[dict(choice=1,refs=['R2','R3'],question='客户验收与信用期是否同步变化？'),
                          dict(choice=2,refs=['R1','R4'],question='提前备货是否改变了采购结算节奏？')])
        with mock_text(json.dumps(raw)) as send:
            p=call('investCounterPreview',**args)
            send.assert_not_called()
            answer=call('investCounterGenerate',ticket=p['ticket'],**args)
            send.assert_called_once()
            p['ticket']='offline'
        return data,p,answer


class Counter(Timeline):
    def test_history_gate(self):
        for when in ['2026-04-27T23:59:00+08:00','2026-04-28T19:38:00+08:00']:
            p=self.board(until=when)
            self.assertEqual([x['side'] for x in p['evidence']],['背景'])
            self.assertIn('116.08%',p['evidence'][0]['detail'])
            self.assertNotIn('88.20',str(p))
            self.assertFalse(any(x['term'].startswith('2025') for x in p['sources'].values()))
        timely=self.board(until='2026-04-28T19:40:00+08:00')
        self.assertEqual(len(timely['sources']),2)
        self.assertFalse(any(r['copies'] for r in timely['sources'].values()))
        with self.assertRaises(ValueError):
            self.board(until='2028-01-01T00:00:00+08:00')
        with self.assertRaises(ValueError):
            self.board(until='2026-04-28T20:00')

    def test_reprints_and_roles(self):
        p,preview,answer=self.evaluate()
        self.assertEqual([x['side'] for x in p['evidence']],['背景','支持','反向','背景'])
        self.assertEqual(len(p['sources']),2)
        self.assertEqual(sum(x['copies'] for x in p['sources'].values()),2)
        self.assertEqual(len(answer['reviews']),2)
        self.assertNotIn('转载',preview['prompt'])
        self.assertIn('企业会计准则',preview['prompt'])
        with store.connect() as db:
            store.write_event(db,A,'cn-AN111',dict(self.event,title=self.event['title']+'（更正版）',
                    url='https://example.org/correction',date='2026-04-30'))
        self.assertFalse(any(x['side']=='支持' for x in self.board()['evidence']))

    def test_nonissuer_copy_never_binds_or_counts_as_source(self):
        with store.connect() as db:
            for uid in ('news-copy','manual-0123456789abcdef'):
                store.write_event(db,A,uid,dict(self.event,title='转载：'+self.event['title'],
                                                url='https://example.org/'+uid))
        p=self.board()
        self.assertEqual(len(p['sources']),2)
        self.assertEqual(sum(x['copies'] for x in p['sources'].values()),3)
        self.assertTrue(all(r['file'] for r in p['sources'].values()))

    def test_claim_switch(self):
        goal=next(r for r in call()['comparisons'] if r['key']=='sales')
        q=self.board(claim='goal',track=goal['id'])
        self.assertEqual(q['evidence'][-1]['side'],'反向')
        self.assertIn('483.93',q['evidence'][-1]['detail'])
        p=self.board(claim='shared',peers=[H,S])
        self.assertEqual([r['side'] for r in p['evidence']],['背景','反向','反向'])
        self.assertEqual([r['side'] for r in self.board(claim='trend')['evidence']],['支持','反向'])
        self.assertEqual(self.board(claim='payment')['evidence'][-1]['side'],'支持')

    def test_peer_scope_matches_matrix(self):
        for x in self.packets[H]['periods']:
            x['start']=x['start'][:4]+'-03-01'
        self.assertTrue(self.matrix()['rows'][1]['cells'][2]['gap'])
        p=self.board(claim='shared',peers=[H])
        self.assertTrue(all(x['side']=='背景' for x in p['evidence']))
        self.assertIn('缺可比同期原值',p['missing'][0])

    def test_scope_and_late_model(self):
        args=dict(self.replay,snapshot=self.board()['snapshot'])
        with mock_text('{"reviews":[]}') as send:
            with self.assertRaises(ValueError):
                call('investCounterPreview',**dict(args,claim='payment'))
            p=call('investCounterPreview',**args)
            def change(*args,**kw):
                self.packet['periods'][0]['values']['net']+=100
                self.packet['periods'][0]['version']='changed'
                return '{}'
            send.side_effect=change
            with self.assertRaisesRegex(ValueError,'变化'):
                call('investCounterGenerate',ticket=p['ticket'],**args)

    def test_no_invented_counter(self):
        args=dict(self.replay,snapshot=self.board()['snapshot'])
        for refs in [['R2'],['R2','R3','R9']]:
            bad=dict(reviews=[dict(choice=1,refs=refs,question='应收是否集中于主要客户？'),
                              dict(choice=2,refs=['R1'],question='提前付款能否解释差异？')])
            with mock_text(json.dumps(bad)):
                p=call('investCounterPreview',**args)
                with self.assertRaises(ValueError):
                    call('investCounterGenerate',ticket=p['ticket'],**args)
