"""Synthetic issuer, isolated store and an offline model transport."""
import json
from unittest.mock import patch

from ai_mock import mock_text
from investment import statements as st, financial_review as review
from test_invest_statements import Local, mainland, A, call


def sample():
    tables = mainland()
    for table in tables:
        for row in table:
            for key in list(row):
                if key not in ('SECUCODE','ORG_TYPE','CURRENCY','REPORT_TYPE','REPORT_DATE','NOTICE_DATE'):
                    del row[key]
            if row['REPORT_DATE'].startswith('2025'):
                row['NOTICE_DATE']='2026-04-28'
    for i, (net,cash) in enumerate([(61.75,32.21),(46.26,53.70),(41.20,44)]):
        tables[0][i]['NETPROFIT']=round(net*1e8)
        tables[2][i]['NETCASH_OPERATE']=round(cash*1e8)
    for i,(sales,ar) in enumerate([(483.93,88.20),(448.26,61.40)]):
        tables[0][i]['OPERATE_INCOME']=round(sales*1e8)
        tables[1][i]['ACCOUNTS_RECE']=round(ar*1e8)
    for i,(received,inc,out) in enumerate([(419.50,450.58,418.37),(415.30,437.70,384.00)]):
        tables[2][i].update(SALES_SERVICES=round(received*1e8),TOTAL_OPERATE_INFLOW=round(inc*1e8),
                            TOTAL_OPERATE_OUTFLOW=round(out*1e8))
    return tables


def pages(doc):
    year=int(doc['id'])
    result=[]
    def put(n,title,text):
        result.append(dict(page=n,ocr=False,text=f'{title}　单位：人民币亿元\n{year}年　{year-1}年\n{text}'))
    if year==2025:
        put(82,'合并资产负债表','应收账款　88.20　61.40')
        put(86,'合并利润表','营业收入　483.93　448.26\n净利润　61.75　46.26')
        put(90,'合并现金流量表','销售商品、提供劳务收到的现金　419.50　415.30\n经营活动现金流入小计　450.58　437.70\n'
             '经营活动现金流出小计　418.37　384.00\n经营活动产生的现金流量净额　32.21　53.70')
    elif year==2024:
        put(78,'合并资产负债表','应收账款　61.40　—')
        put(84,'合并利润表','净利润　46.26　41.20')
        put(88,'合并现金流量表','销售商品、提供劳务收到的现金　415.30　—\n经营活动现金流入小计　437.70　—\n'
             '经营活动现金流出小计　384.00　—\n经营活动产生的现金流量净额　53.70　44.00')
        result.extend([dict(page=115,text='附注　应收账',ocr=False),
                       dict(page=116,text='款账龄分析（续表）',ocr=True)])
    return result


class Reports(Local):
    def setUp(self):
        super().setUp()
        self.ingest(sample())
        self.packet=st.snapshot(A)
        self.versions=[x['version'] for x in self.packet['periods']]
        for x in self.packet['periods'][:2]:
            year=x['term'][:4]
            x['pdf']=dict(code=A,id=year,digest=review.fingerprint(year),pages=150,
                          uid='fixture-'+year,title='云川精密 · '+year+' 年年度报告')
        for stub in (patch.object(st,'snapshot',side_effect=lambda code:dict(self.packet)),
                     patch.object(review.filings,'verified_pages',side_effect=pages)):
            stub.start()
            self.addCleanup(stub.stop)
        self.args=dict(versions=self.versions,query='应收账款')

    def select(self):
        data=call('investReportSearch',**self.args)
        return data,dict(self.args,snapshot=data['snapshot'],picks=[x['id'] for x in data['hits'][:2]])


class Joint(Reports):
    def test_pages(self):
        data,_=self.select()
        self.assertEqual([r['count'] for r in data['coverage']],[1,2,0])
        self.assertIn('未收录',data['coverage'][-1]['reason'])
        self.assertEqual([[p['page'] for p in h['parts']] for h in data['hits']],[[82],[78],[115,116]])
        self.assertTrue(data['hits'][-1]['ocr'])
        self.assertEqual(call()['periods'][0]['pins']['receivable']['page'],82)
        with patch.object(review.filings,'verified_pages',side_effect=OSError):
            self.assertFalse(self.select()[0]['hits'])

    def test_once(self):
        _,body=self.select()
        row=dict(fact='应收账款',why='仍需核实账龄',question='如何核对计提范围？',refs=['J1','J2'])
        with mock_text(json.dumps(dict(findings=[row]))) as send:
            p=call('investJointPreview',**body)
            self.assertNotIn('续表',p['prompt'])
            self.assertIn('61.40',p['prompt'])
            send.assert_not_called()
            result=call('investJointGenerate',ticket=p['ticket'],**body)
            self.assertEqual(result['findings'],[row])
            with self.assertRaises(ValueError):
                call('investJointGenerate',ticket=p['ticket'],**body)
            send.assert_called_once()

    def test_scope_and_revisions(self):
        _,body=self.select()
        for extra in [dict(versions=[]),dict(versions=['unknown']),dict(versions=self.versions*2),
                      dict(query=' '),dict(picks=[]),dict(picks=body['picks']*2),dict(practice=True)]:
            with self.assertRaises(ValueError):
                call('investJointPreview',**dict(body,**extra))
        with mock_text('{}') as send:
            p=call('investJointPreview',**body)
            with self.assertRaises(ValueError):
                call('investJointGenerate',ticket=p['ticket'],**dict(body,picks=body['picks'][:1]))
            self.packet['periods'][0]['pdf']['digest']='b'*64
            with self.assertRaises(ValueError):
                call('investJointGenerate',ticket=p['ticket'],**body)
            send.assert_not_called()
        self.packet['periods'][0]['pdf']['code']='00700.HK'
        with self.assertRaises(ValueError):
            self.select()

    def test_forged_citation(self):
        _,body=self.select()
        with mock_text('{"findings":[{"refs":["J3"]}]}'):
            p=call('investJointPreview',**body)
            with self.assertRaises(ValueError):
                call('investJointGenerate',ticket=p['ticket'],**body)


class Periods(Reports):
    def test_three_years(self):
        a,b,c=call()['periods']
        self.assertEqual([round(x['metrics']['conversion']['value'],2) for x in (a,b,c)],[52.16,116.08,106.80])
        self.assertEqual(round(a['metrics']['conversion']['yoy'],2),-63.92)
        self.assertEqual(a['metrics']['conversion']['refs'],[['2025-12-31','cfo'],['2025-12-31','net']])
        self.assertIsNone(c['metrics']['sales']['value'])
        self.assertIsNone(b['metrics']['sales']['yoy'])
        self.assertIsNone(a['quarter']['cfo']['value'])
        self.assertIn('2025-09-30',a['quarter']['conversion']['reason'])
        self.assertEqual(a['quarter']['receivable']['value'],88.2e8)

    def test_sequential_flow_non_calendar_year(self):
        a,b,c=self.packet['periods']
        for x in (a,b,c):
            x.update(start='2024-04-01',fiscal='03-31',pdf=None)
        a.update(term='2025-03-31',values=dict(net=30,cfo=24,receivable=7))
        b.update(term='2024-12-31',values=dict(net=20,cfo=21,receivable=5),report='三季报')
        c.update(term='2024-06-30',values=dict(net=5,cfo=2),report='一季报')
        call()
        self.assertEqual(a['quarter']['conversion']['value'],30)
        self.assertEqual(len(a['quarter']['conversion']['refs']),4)
        self.assertEqual(a['quarter']['receivable']['value'],7)
        self.assertEqual(c['quarter']['conversion']['value'],40)
        self.assertIsNone(b['quarter']['conversion']['value'])
        for edit in [dict(unit='HKD'),dict(standard='changed'),dict(revision=2),dict(start='2024-07-01')]:
            original=dict(b)
            b.update(edit)
            self.assertIsNone(call()['periods'][0]['quarter']['net']['value'])
            b.update(original)

    def test_first_quarter_yoy(self):
        for x in self.packet['periods']:
            x.update(term=x['term'][:4]+'-03-31',report='一季报',pdf=None)
        a,b,c=self.packet['periods']
        a['values'].update(net=4,cfo=-5)
        b['values'].update(net=2,cfo=0)
        call()
        self.assertEqual(a['quarter']['net']['yoy'],100)
        self.assertEqual(a['quarter']['conversion']['yoy'],-125)
        self.assertIsNone(a['quarter']['cfo']['yoy'])
        for base in (0,-2):
            b['values']['net']=base
            call()
            self.assertIsNone(b['quarter']['conversion']['value'])
            self.assertIsNone(a['quarter']['net']['yoy'])


class Diagnostics(Reports):
    def test_balance_and_counterevidence(self):
        x=call()['periods'][0]
        q=x['diagnostics']
        self.assertFalse(q['gap'] or q['receiptGap'])
        self.assertEqual(q['changes'],dict(net=1549000000,cfo=-2149000000,cashIn=1288000000,
                                           cashOut=3437000000,salesCash=420000000,receivable=2680000000))
        self.assertEqual([r['key'] for r in q['rules'] if r['hit']],['conversion','receivable'])
        self.assertEqual(sum(bool(r['why']) for r in q['rules']),4)
        self.assertTrue(all(x['pins'][k]['page']==90 for k in ('salesCash','cashIn','cashOut','cfo')))
        self.assertFalse(any('salesCash' in a['key'] for a in x['topics']))  # no verified prior column
        self.assertTrue(call()['periods'][2]['diagnostics']['gap'])

    def test_mismatched_subtotals_and_receipts(self):
        a,b,_=self.packet['periods']
        b['values']['cashOut']+=1
        q=call()['periods'][0]['diagnostics']
        self.assertIn('不符',q['gap'])
        self.assertNotIn('cashOut',q['changes'])
        self.assertIn('cfo',q['changes'])
        a['values']['salesCash']=a['values']['cashIn']+1
        del b['values']['cashIn']
        q=call()['periods'][0]['diagnostics']
        self.assertIn('缺',q['gap'])
        self.assertNotIn('salesCash',q['changes'])
        self.assertIn('待核',q['receiptGap'])
        b['unit']='HKD'
        q=call()['periods'][0]['diagnostics']
        self.assertFalse(q['changes'])
        # Current-period coverage remains valid without a comparable prior period.
        self.assertEqual([r['key'] for r in q['rules'] if r['hit']],['conversion'])
        self.assertEqual(len(call()['periods'][0]['alerts'][0]['refs']),2)

    def test_debt_and_signed_loss(self):
        a,b,_=self.packet['periods']
        a['values'].update(assets=100,liabilities=55,impairment=-100)
        b['values'].update(assets=100,liabilities=50,impairment=-50)
        def flags():
            return {r['key'] for r in call()['periods'][0]['diagnostics']['rules'] if r['hit']}
        self.assertTrue({'debt','impairment'} <= flags())
        a['values']['liabilities']=58
        b['values']['liabilities']=53
        self.assertIn('debt',flags())
        a['values'].update(liabilities=54,impairment=-49)
        self.assertFalse(flags() & {'debt','impairment'})
        b['values']['impairment']=0
        self.assertIn('impairment',flags())
        a['revision']=2
        self.assertFalse(flags())

    def test_only_matching_originals_are_offered_to_ai(self):
        from test_invest_financial_review import questions
        def full(doc):
            return [dict(p,text=p['text'].replace('　—','　1.00')) for p in pages(doc)]
        with patch.object(review.filings,'verified_pages',side_effect=full):
            data=call()
            x=data['periods'][0]
            self.assertIn('cashIn-cashOut',[r['key'] for r in x['topics']])
            key='receivable-salesCash'
            index=[r['key'] for r in x['alerts']+x['topics'] if r['ready']].index(key)+1
            args=dict(version=x['version'],snapshot=data['snapshot'])
            with mock_text(questions(focus=key,refs=[f'E{index}-{i}' for i in range(1,5)])) as send:
                preview=call('investFinancialPreview',**args)
                self.assertIn('销售商品、提供劳务收到的现金',preview['prompt'])
                send.assert_not_called()
                result=call('investFinancialGenerate',**args,ticket=preview['ticket'])
                self.assertEqual(result['focus'],key)
                self.assertEqual(result['model'],'fixture')

    def test_new_fields_without_a_restatement(self):
        a=self.packet['periods'][0]
        old=dict(a,values={k:v for k,v in a['values'].items() if k not in ('cashIn','cashOut','salesCash')})
        self.assertFalse(st.revised(dict(a,revision=2,earlier=[old])))
        old['values']['cfo']+=1
        self.assertTrue(st.revised(dict(a,revision=2,earlier=[old])))
