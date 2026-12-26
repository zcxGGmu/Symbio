import json
from unittest.mock import patch

from ai_mock import mock_text
from investment import financial_review as review
from test_invest_statements import Local, call, mainland, hongkong, H


def questions(**kw):
    return json.dumps(dict(dict(focus='conversion',refs=['E1-1','E1-2','E1-3','E1-4'],
                                hypothesis='经营性应收是否推迟了现金回笼？',counter='税费支付时点能否解释现金变化？',
                                test='应收账龄附注能否支持上述假设？'),**kw),ensure_ascii=False)


class FinancialReview(Local):
    def test_scans_own_inputs_and_formulas(self):
        self.ingest()
        p = call()['periods'][0]
        r = p['metrics']
        self.assertAlmostEqual(r['conversion']['value'],82/180*100)
        self.assertAlmostEqual(r['turnover']['value'],1100/180)
        self.assertAlmostEqual(r['stockTurn']['value'],600/165)
        self.assertEqual(r['turnover']['refs'][-1],['2024-12-31','receivable'])
        self.assertTrue(r['debt']['instant'])
        self.assertFalse(r['roe']['instant'])
        self.assertEqual(r['free']['value'],-33)
        self.assertEqual(r['exception']['value'],40)
        self.assertEqual([x['key'] for x in p['alerts']],['conversion','receivable','stock','free','exception'])
        self.assertEqual(len(p['alerts'][0]['refs']),4)
        self.assertFalse(any(x['ready'] for x in p['alerts']))

    def test_gaps_negative_base_and_margin_drop(self):
        data = mainland()
        data[0][1]['NETPROFIT']=-1
        data[0][0]['OPERATE_COST']=850
        data[1][1].pop('INVENTORY')
        self.ingest(data)
        x = call()['periods'][0]
        self.assertIn('基数',x['metrics']['net']['why'])
        self.assertIsNone(x['metrics']['stockTurn']['value'])
        self.assertIn('期初',x['metrics']['stockTurn']['reason'])
        self.assertIn('grossRate',[a['key'] for a in x['alerts']])
        self.assertNotIn('stock',[a['key'] for a in x['alerts']])
        self.assertNotIn('利润增长',x['alerts'][0]['title'])

    def test_hk_unmapped_note_and_signed_capex(self):
        data = hongkong()
        base = data[2][0]
        data[2].extend([dict(base,STD_ITEM_NAME='购建固定资产',AMOUNT=-8),
                        dict(base,STD_ITEM_NAME='购建无形资产及其他资产',AMOUNT=-3)])
        self.ingest(data,H)
        m = call(code=H)['periods'][0]['metrics']
        self.assertEqual(m['free']['value'],-41)
        self.assertIsNone(m['exception']['value'])
        self.assertIn('港股',m['exception']['reason'])

    def test_sector_and_revision_do_not_trigger(self):
        data = mainland()
        for rows in data:
            for row in rows:
                row['ORG_TYPE']='银行'
        self.ingest(data)
        x = call()['periods'][0]
        self.assertFalse(x['alerts'])
        self.assertIsNone(x['metrics']['margin']['value'])
        self.ingest()
        x = call()['periods'][0]
        self.assertFalse(x['alerts'])
        self.assertIsNone(x['metrics']['conversion']['value'])

    def test_page_number_unit_sign_header_and_ocr(self):
        self.ingest()
        x = call()['periods'][0]
        x['pdf'] = dict(id='abc',digest='123')
        body = '单位：元 币种：人民币\n2025年 2024年\n2023年\n营业收入 1,100 1,000 990\n经营活动产生的现金流量\n净额 82 145 100'
        page = dict(page=5,ocr=False,text=body)
        with patch.object(review.filings,'read',return_value=x['pdf']), \
                patch.object(review.filings,'original') as original, \
                patch.object(review.filings,'extract',return_value=[page]):
            result = review.pins(x)
            self.assertEqual(result['sales']['page'],5)
            self.assertIn('经营活动',result['cfo']['quote'])
            for before,after in [('人民币','美元'),('单位：元','单位：千元'),('2025年 2024年','2024年 2025年'),
                                 ('1,100 1,000','1,000 1,100'),('1,100','(1,100)'),('营业收入','营业总收入')]:
                page['text'] = body.replace(before,after)
                self.assertNotIn('sales',review.pins(x))
            page['text']='二零二五年 二零二四年\n人民幣百萬元\n收入 1,100 900'
            x['values']['sales']=1100000000
            self.assertEqual(review.pins(x)['sales']['scale'],1000000)
            page['ocr']=True
            self.assertFalse(review.pins(x))
            page['ocr']=False
            original.side_effect=ValueError()
            self.assertFalse(review.pins(x))

    def grounded(self):
        self.ingest()
        def pins(x):
            x['pdf']=dict(title=x['term']+'年报')
            return {k:dict(quote='来自原件的行 '+str(n),scale=1,digest='a'*64,page=4)
                    for k,n in x['values'].items()}
        patcher = patch.object(review,'pins',side_effect=pins)
        patcher.start()
        self.addCleanup(patcher.stop)
        packet = call()
        return dict(version=packet['periods'][0]['version'],snapshot=packet['snapshot'])

    def test_no_unverified_input(self):
        self.ingest()
        data = call()
        with mock_text('{}') as send,self.assertRaisesRegex(ValueError,'原文定位'):
            call('investFinancialPreview',snapshot=data['snapshot'],version=data['periods'][0]['version'])
        send.assert_not_called()

    def test_model_requires_all_grounded_refs_and_ticket(self):
        args = self.grounded()
        with mock_text(questions()) as send:
            p = call('investFinancialPreview',**args,holding='隐私仓位')
            send.assert_not_called()
            self.assertNotIn('隐私仓位',p['prompt'])
            self.assertIn('来自原件的行',p['prompt'])
            self.assertIn('同口径对照',p['prompt'])
            result = call('investFinancialGenerate',ticket=p['ticket'],**args)
            self.assertEqual(result['focus'],'conversion')
            with self.assertRaises(ValueError):
                call('investFinancialGenerate',ticket=p['ticket'],**args)
            send.assert_called_once()
        for invalid in [questions(refs=['E1-1']),questions(focus='invented'),questions(test='公司应当买入吗？'),
                        questions(hypothesis='回款下降99%吗？'),questions(extra='编造'),'{']:
            with mock_text(invalid),self.assertRaises(ValueError):
                p = call('investFinancialPreview',**args)
                call('investFinancialGenerate',ticket=p['ticket'],**args)

    def test_candidate_beyond_threshold_and_stale_after_send(self):
        args = self.grounded()
        groups = call()['periods'][0]
        n = len(groups['alerts'])+1
        raw = questions(focus=groups['topics'][0]['key'],refs=[f'E{n}-{i}' for i in range(1,5)],
                        hypothesis='收入确认时点是否影响了本期利润？')
        with mock_text(raw) as send:
            p = call('investFinancialPreview',**args)
            answer = call('investFinancialGenerate',ticket=p['ticket'],**args)
            self.assertEqual(answer['focus'],groups['topics'][0]['key'])
            def change(*a,**kw):
                data=mainland()
                data[0][1]['NETPROFIT']=200
                self.ingest(data)
                return raw
            send.side_effect=change
            p = call('investFinancialPreview',**args)
            with self.assertRaisesRegex(ValueError,'已变更'):
                call('investFinancialGenerate',ticket=p['ticket'],**args)
            with self.assertRaises(ValueError):
                call('investFinancialPreview',**args)
