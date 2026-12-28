"""Offline, isolated private research and replay fixtures."""
from unittest.mock import patch

import invest_store as store
from test_invest_ledger import VaultCase, entry, trade
from test_invest_industry import A, B, H, NOW


class Mix(VaultCase):
    def seed(self,fx=True):
        days=[4,5,6,7,8,11,12,13,14,15,18,19]
        prices=[[40,41,39,40,42,43,42,40,41,42,41,42],
                [29,30,29,30,31,32,31,30,31,33,32,32],
                [18,17,18,18,17,18,19,18,17,16,17,18]]
        with store.connect() as db:
            for (code,name),path in zip([(A,'云川精密'),(H,'澄海光电'),(B,'和序科技')],prices):
                db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                           (code,name,'HKD' if code==H else 'CNY','stock','合成资料',NOW.isoformat()))
                for i,v in zip(days,path):
                    day=f'2026-05-{i:02}'
                    store.write_prices(db,code,[(day,v,v,v,v,1000)],'合成收盘',day+'T17:00:00+08:00')
        self.post(entry('initial',amount='10000'),trade('opening','1000','40','0',1,A),
                  trade('opening','1000','18','0',1,B))
        self.account('合成港元','HKD')
        self.post(trade('opening','1000','29','0',1,H))
        if fx:
            for day,v in [(1,'0.92'),(8,'0.93'),(15,'0.9375')]:
                self.change('Rate',at=f'2026-05-{day:02} 09:30:00',value=v)

    def links(self):
        from test_invest_industry import Graph
        g=Graph()
        t=g.graph()
        g.issue(A,'cn-AN991','联合研发进度','云川精密与澄海光电已签订技术合作协议。联合研发限于光学样机。')
        t=g.attach(t,'cn-AN991','技术')
        g.relation(t,'Save',**g.edge(t,1,kind='技术合作',verified=True,
            scope='仅限光学样机研发，不能推定供货及收入占比。',refs=t['chapters']['技术'][-1:]))

    def risk(self,**kw):
        return self.call('Value',view='risk',**kw)


class Risk(Mix):
    def test_multi_currency(self):
        self.seed()
        d=self.risk()
        self.assertEqual(d['nav'],'100000.00')
        self.assertEqual([x['weight'] for x in d['rows']],[.42,.30,.18,.10])
        self.assertAlmostEqual(d['top'],.9)
        self.assertAlmostEqual(sum(x['contribution'] for x in d['rows']),d['risk']['vol'])
        self.assertLess(d['risk']['draw'],0)
        self.assertEqual(len(d['risk']['points']),12)
        self.assertEqual(d['risk']['points'][0]['rate']['value'],'0.92')
        self.assertAlmostEqual(d['risk']['points'][1]['nav'],1+.42/40+.30/29-.18/18)
        self.call('Lock')
        with self.assertRaises(ValueError):
            self.risk()

    def test_no_partial_denominator(self):
        self.seed(False)
        d=self.risk()
        self.assertIn('汇率',d['gap'])
        self.assertIsNone(d['top'])
        self.assertIsNone(d['nav'])
        self.assertTrue(all(x['weight'] is None for x in d['rows']))
        self.assertEqual(next(x for x in d['rows'] if x['code']==H)['local'],'32000.00')
        with store.connect() as db:
            db.execute('DELETE FROM prices WHERE code=?',(H,))
        self.assertIn('缺价格',self.risk()['gap'])

    def test_merge_and_short_window(self):
        self.seed()
        self.account('第二户')
        self.post(trade('opening','100','40','0',2,A))
        with store.connect() as db:
            db.execute("DELETE FROM prices WHERE day<'2026-05-14'")
        d=self.risk()
        self.assertEqual(len(d['rows'][0]['sources']),2)
        self.assertEqual(d['rows'][0]['base'],'46200.00')
        self.assertIn('不足',d['risk']['reason'])

    def test_relationships_require_current_support(self):
        self.seed()
        self.links()
        edges=self.risk(relations=True)['relations']['links']
        self.assertEqual(len(edges),3)
        self.assertAlmostEqual(next(x['weight'] for x in edges if x['kind']=='技术合作'),.72)
        self.assertIsNone(next(x for x in edges if x['kind']=='应用')['weight'])
        self.assertNotIn('relations',self.risk())
        with store.connect() as db:
            db.execute('DELETE FROM events WHERE code=?',(A,))
        r=self.risk(relations=True)['relations']
        self.assertTrue(all(x['weight'] is None for x in r['links']))
        self.assertEqual(len(r['unknown']),3)

    def test_replay_and_actual_are_separate(self):
        self.seed()
        self.assertIn('还没有',self.risk(history='2026-05-18')['reason'])
        actual=self.risk(history='2026-05-19')
        self.assertEqual(actual['nav'],'100000.00')
        self.assertNotIn('risk',actual)
        self.assertEqual(self.risk()['risk']['points'][0]['day'],'2026-05-04')
        with self.assertRaises(ValueError):
            self.risk(history='2026-05-20')
