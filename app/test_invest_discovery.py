"""Offline discovery uses only material visible in the current investment zone."""
from datetime import timedelta
import json
from unittest.mock import patch

import desk
from investment import discovery, wire
from test_invest_evidence import AnnualFixture, UID, store
from test_invest_store import NOW, tx


class Discoveries(AnnualFixture):
    def feed(self, **kw):
        return desk.action(dict(dict(self.ctx,op='investDiscover'),**kw))['items']

    def notices(self):
        return [r for r in self.feed() if r['kind'] in ('公司公告','更正披露')]

    def test_reprint_identity_correction_and_previous(self):
        self.annual()
        original, = self.notices()
        with store.connect() as db:
            for i in range(2):
                store.write_event(db,self.code,'cn-AN20'+str(i),dict(self.event,
                    title='转载：'+self.event['title'],url='https://example.org/'+str(i)))
        item, = self.notices()
        self.assertEqual((item['id'],len(item['copies']),len(item['sources'])),(original['id'],2,1))
        with store.connect() as db:
            store.write_event(db,self.code,'cn-AN220',dict(self.event,date='2026-04-29',
                title=self.event['title']+'（更正版）',url='https://example.org/correction'))
        revised, = self.notices()
        self.assertNotEqual(item['id'],revised['id'])
        self.assertEqual(revised['kind'],'更正披露')
        self.assertEqual(revised['previous'],item['sources'])
        self.assertEqual(len(revised['copies']),2)
        self.assertEqual(revised,self.notices()[0])

    def test_revision_visible_at_ingestion_and_no_private_material(self):
        self.annual()
        original = self.notices()[0]
        with patch.object(store,'clock',return_value=NOW+timedelta(days=11)),store.connect() as db:
            store.write_event(db,self.code,UID,dict(self.event,text='改动一处'))
            store.write_event(db,self.code,'manual-123',dict(self.event,text='私人内容'))
        self.assertEqual(self.notices()[0]['sources'],original['sources'])
        with patch.object(store,'clock',return_value=NOW+timedelta(days=11)):
            self.assertEqual(self.notices()[0]['previous'],original['sources'])
            self.assertNotIn('私人内容',str(self.feed()))

    def test_hk_announcement_before_annual_report_and_market_isolation(self):
        self.annual()
        with patch.object(store,'fetch',return_value=tx('hk00700')):
            store.refresh('00700.HK')
        with store.connect() as db:
            store.write_event(db,'00700.HK','hk-11',dict(self.event,title='年度業績公告',url='https://example.org/a'))
            store.write_event(db,'00700.HK','hk-12',dict(self.event,date='2026-05-19',time='19:00'))
        hk = [x for x in self.notices() if x['market']=='港股']
        self.assertEqual([x['title'] for x in hk],['年度業績公告'])
        self.assertNotIn('page',str(hk))
        with patch.object(store,'clock',return_value=NOW+timedelta(hours=1)):
            self.assertEqual(len(self.notices()),3)
            self.assertEqual(len(set(x['id'] for x in self.notices())),3)
        self.assertFalse(self.feed(practice=True))
        for kv in [dict(practice=1),dict(scene='read')]:
            with self.assertRaises(ValueError):
                self.feed(**kv)

    def test_wire_association_and_local_price(self):
        self.annual()
        with store.connect() as db:
            doc=next(wire.company(db,self.code,NOW))
        events=[dict(doc,uid='wire-test-'+str(i),title='行业事件'+str(i),channel='行业',text=code,
                     url='https://example.org/'+str(i)) for i,code in enumerate([self.code,'其他市场'])]
        with patch.object(wire,'market',return_value=events):
            rows=self.feed()
            self.assertEqual([x['title'] for x in rows if x['kind']=='关联事件'],['行业事件0'])
            self.assertTrue(any(x['kind']=='量价变化' and x['refs'] for x in rows))
            self.assertFalse(any(x.get('brief') for x in rows))

    def test_changed_evidence_without_republishing_notes(self):
        self.annual()
        stock=store.snapshot()['stocks'][0]
        stock['research'].update(changed=True,history=[dict(id='old',created=NOW.isoformat(),items=[],question='旧假设原文')])
        item, = discovery.followups(stock,None)
        self.assertEqual(item['kind'],'待复核')
        self.assertNotIn('旧假设原文',str(item))

    def mark(self,item,change,**kw):
        return desk.action(dict(dict(self.ctx,op='investDiscoveryFeedback',id=item['id'],
                                    change=change,revision=item['revision']),**kw))

    def test_independent_calculations_boundaries_and_missing_data(self):
        self.annual()
        rows=self.feed()
        top=rows[0]
        self.assertEqual(top['kind'],'财务变化')
        self.assertEqual(top['priority'],3)
        m=top['metrics']
        self.assertEqual(m['unit'],'亿 CNY')
        self.assertEqual([i['pct'] for i in m['rows']],['+7.96%','+33.48%','+34.88%','-40.02%'])
        self.assertIn('尚不能确定',top['reason'])
        self.assertEqual([x['name'] for x in m['rows'][1:3]],['合并净利润','归母净利润'])
        self.assertEqual((m['rows'][1]['previous'],m['rows'][1]['current']),(46.26,61.75))
        self.assertEqual((len(top['sources']),len(top['refs'])),(4,2))
        balance=next(x for x in rows if x['kind']=='科目变动')
        self.assertEqual(balance['metrics']['rows'][0]['pct'],'+43.65%')
        self.assertFalse(balance['refs'])
        s=store.snapshot()['stocks'][0]
        periods=[x for x in s['events'] if x.get('start')]
        periods[-1]['unit']='USD'
        one=discovery.financial(s,periods)
        self.assertFalse(one['divergent'])
        self.assertTrue(all(r['pct'] is None for r in one['metrics']['rows']))
        self.assertEqual([r['id'] for r in one['refs']],['E2'])
        self.assertIsNone(discovery.metrics(periods,[('净利润',50,-5)])['rows'][0]['pct'])
        with store.connect() as db:
            docs=discovery.statements.history(db,self.code)
            for x in docs:
                x['dates']=[None,None,None]
            self.assertIsNone(discovery.balance_change(docs,s,NOW)['published'])
            docs[0]['values']['cfo']+=2000
            periods[-1]['unit']='CNY'
            self.assertNotIn('note',discovery.financial(s,periods,docs)['metrics'])

    def test_feedback_persists_conflict_and_revised_notice(self):
        self.annual()
        old, = self.notices()
        with patch.object(store,'LIMIT',1),self.assertRaisesRegex(ValueError,'容量'):
            self.mark(old,'follow')
        self.mark(old,'follow')
        with self.assertRaisesRegex(ValueError,'已更新'):
            self.mark(old,'done')
        item, = self.notices()
        self.assertTrue(item['followed'])
        for change,status in [('read','已读'),('later','稍后'),('ignore','忽略重复'),
                              ('falsePositive','误报'),('reset','未读'),('done','已处理')]:
            self.mark(item,change)
            item, = self.notices()
            self.assertEqual((item['status'],item['followed']),(status,True))
        for change in [None,{},'override']:
            with self.assertRaises(ValueError):
                self.mark(item,change)
        with self.assertRaises(ValueError):
            self.mark(item,'reset',practice=True)
        with store.connect() as db:
            store.write_event(db,self.code,'cn-AN800',dict(self.event,title='转载：'+self.event['title']))
        mirror, = self.notices()
        self.assertEqual(mirror['status'],'已处理')
        with store.connect() as db:
            store.write_event(db,self.code,UID,dict(self.event,text='正式修订'))
        revised, = self.notices()
        self.assertEqual((revised['status'],revised['priority']),('未读',4))
        with self.assertRaises(ValueError):
            self.mark(mirror,'unfollow')

    def test_isolated_state_round_trip_and_tamper_rejection(self):
        self.mark(self.feed()[0],'later')
        raw=store.archive(desk.DATA)
        store.restore(self.base/'copy',raw,practice=False)
        self.assertEqual(store.archive(self.base/'copy'),raw)
        with self.assertRaisesRegex(ValueError,'资料区'):
            store.restore(self.base/'other',raw,practice=True)
        bad=json.loads(raw)
        row=next(x for x in bad['notes'] if x[4]==discovery.STATE)
        self.assertNotIn('收盘',row[5])
        data=json.loads(row[5])
        data['item']['status']='已处理'
        row[5]=json.dumps(data)
        with self.assertRaisesRegex(ValueError,'资料区'):
            store.restore(self.base/'bad',json.dumps(bad))
        with store.connect(self.base/'bad') as db:
            self.assertFalse(db.execute('SELECT * FROM notes').fetchall())

    def test_last_success_and_stale_price_demotion_without_writing_alerts(self):
        with store.connect() as db:
            store.log(db,None,NOW.isoformat(),'资讯/hkex',1,'')
            store.log(db,None,(NOW+timedelta(hours=2)).isoformat(),'资讯/hkex',0,'失败')
        with patch.object(store,'clock',return_value=NOW+timedelta(days=5)):
            data=desk.action(dict(self.ctx,op='investDiscover'))
            hk=next(x for x in data['feeds'] if x['name']=='香港交易所')
            self.assertEqual((hk['good'],hk['stale']),(NOW.isoformat(),True))
            self.assertEqual(data['items'][0]['priority'],1)
            self.assertIn('2026-05-19',data['items'][0]['freshness'])
        with patch.object(store,'clock',return_value=NOW+timedelta(days=10)):
            self.assertFalse(self.feed())
        with store.connect() as db:
            self.assertFalse(db.execute("SELECT * FROM notes WHERE kind IN ('tracker','signal')").fetchall())
