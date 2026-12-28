"""Synthetic, isolated two-year cash-flow observations and encrypted follow-up decisions."""
from test_invest_thesis_review import ReviewCase, CODE, mainland, mock_text, patch, st, json
from investment import theses
import invest_store as store


class FollowCase(ReviewCase):
    def sample(self,cash=3221,net=6175,support='仅人工判断',ocr=False):
        self.initial=self.thesis(topic='经营现金流',trigger=theses.CONVERSION,support=support,
             logic='随着交付完成，回款会逐步改善。',measure='净现比、客户账龄与信用期',
             failure='同群客户的账龄持续拉长。',alternative='采购支付节奏也可能影响现金流。')
        tables=mainland()
        for table in tables:
            for row in table:
                row['SECUCODE']=CODE
                if row['REPORT_DATE']=='2025-12-31':
                    row['NOTICE_DATE']='2026-05-18'
        for i,(year,a,b,x,y) in enumerate([(2025,cash,net,5370,4626),(2024,5370,4626,4400,4120)]):
            tables[0][i]['NETPROFIT']=b*1000000
            tables[2][i]['NETCASH_OPERATE']=a*1000000
            head=['单位：人民币亿元',f'{year}年 {year-1}年']
            self.pdf('cn-AN'+str(year),'云川精密'+str(year)+'年年度报告','2026-05-18' if not i else '2025-04-02',
                     [head+[f'净利润 {b/100:.2f} {y/100:.2f}'],head+[f'经营活动产生的现金流量净额 {a/100:.2f} {x/100:.2f}']],ocr)
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(CODE)
        return self.call('Focus')

    def ai(self):
        reply=json.dumps([dict(ref='E1',topic='经营现金流',refs=['E1.F1','E1.F2','E1.F3'],
                focus='E1.F1',challenge='E1.F3',question='经营现金流是否主要受结算节奏影响？',
                counter='采购付款提前是否也会造成现金流回落？')])
        with mock_text(reply) as send:
            preview,args=self.preview()
            send.assert_not_called()
            result=self.call('DailyGenerate',**args)
            send.assert_called_once()
            self.assertNotIn('80%',preview['prompt'])
            self.assertNotIn(self.initial['logic'],str(send.call_args))
        return result


class Follow(FollowCase):
    def test_repeated_scan_cancel_then_keep(self):
        plan=self.sample()
        self.assertEqual(plan,self.call('Focus'))
        self.assertEqual(len(plan['checks']),1)
        row=plan['checks'][0]
        self.assertEqual(row['state'],'削弱')
        self.assertEqual(len(row['facts']),1)
        fact=row['facts'][0]
        self.assertEqual([x['value'] for x in fact['conversion']],['116.08','52.16'])
        self.assertEqual([x['page'] for x in fact['refs']],[2,1,2,1])
        with self.assertRaises(ValueError):
            self.decide(plan,confirm=False)
        self.assertEqual(self.call('Ideas')['chains'][self.initial['id']],[self.initial])
        plan=self.ai()
        self.assertEqual(len(plan['checks'][0]['facts'][0]['selection'][1]['sources']),4)
        saved=self.decide(plan)
        self.assertEqual(saved['logic'],self.initial['logic'])
        self.assertFalse(self.call('Focus')['checks'])
        with self.assertRaises(ValueError):
            self.decide(plan)

    def test_defer(self):
        plan=self.sample()
        saved=self.decide(plan,decision='暂缓')
        self.assertEqual(saved['decision'],'暂缓')
        self.assertEqual(saved['previous'],self.initial['digest'])
        self.assertFalse(self.call('Focus')['checks'])
        with patch.object(store,'clock',return_value=store.clock().replace(month=6,day=23)):
            self.assertTrue(self.call('Focus')['checks'][0]['due'])

    def test_revise_conflict(self):
        plan=self.sample(6000,10000,'同比增长')
        self.assertEqual(plan['checks'][0]['state'],'分歧')
        revised=self.decide(plan,decision='修订',logic='需核对经营现金流相对利润的持续改善。')
        self.assertEqual(revised['version'],2)

    def test_exact_threshold(self):
        self.assertFalse(self.sample(4000,5000)['checks'])

    def test_independent_support(self):
        self.assertEqual(self.sample(6000,7000,'同比增长')['checks'][0]['state'],'支持')

    def test_ocr_unknown(self):
        self.assertEqual(self.sample(ocr=True)['checks'][0]['state'],'未知')
