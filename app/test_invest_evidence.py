"""Synthesize immutable public documents and statement versions in a private temp root."""
from copy import deepcopy
from decimal import Decimal
import json
from unittest.mock import patch

import invest_filings as filings
import invest_store as store
import test_invest_ai as legacy
from investment import research_evidence as evidence, statements
from test_invest_filings import LINK, PDF, UID
from test_invest_runs import ResearchFixture
from test_invest_store import NOW


class AnnualFixture(ResearchFixture):
    def research(self):
        return store.snapshot()['stocks'][0]['research']

    def annual(self):
        tables=legacy.ResearchSession.accounts(self,self.code)
        with patch.object(statements.feed,'reports',side_effect=tables):
            statements.sync(self.code)
        self.event=dict(kind='公司',title='合成2025年年度报告',date='2026-04-28',time='19:36',
                        text='公告标题',url=LINK,source='合成披露')
        with store.connect() as db:
            store.write_event(db,self.code,UID,self.event)
        pages=[dict(ocr=False,lines=[['测试']]) for _ in range(90)]
        for num,line in [(82,'应收账款  88.20  61.40'),(86,'净利润  61.75  46.26'),
                         (90,'经营活动产生的现金流量净额  32.21  53.70')]:
            pages[num-1]['lines']=[['单位：人民币亿元'],['2025 年    2024 年'],[line]]
        fake=patch.object(filings.pdf,'process',return_value=json.dumps(dict(pages=pages)))
        fake.start()
        self.addCleanup(fake.stop)
        with patch.object(filings,'download',return_value=PDF):
            self.doc=filings.collect(self.code,UID)
        self.prepare()

    def lookup(self,r,key,calc=False,**kw):
        index=r['references']['calculations' if calc else 'records']
        return self.call('CalculationRead' if calc else 'EvidenceRead',r,id=index[key],
                         planVersion=r['planVersion'],**kw)


class Evidence(AnnualFixture):
    def test_independent_ratio_and_exact_pages(self):
        self.annual()
        r=self.start()
        for k,page in [('net',86),('cfo',90),('receivable',82)]:
            row=self.lookup(r,'2025-12-31:'+k)['record']
            self.assertEqual(row['locator']['page'],page)
            self.assertEqual(row['locator']['file'],self.doc['id'])
            self.assertEqual(row['locator']['scale'],10**8)
            self.assertEqual(row['unit'],'CNY')
        key='2025-12-31:conversion'
        value=self.lookup(r,key,True)
        self.assertEqual([i['value'] for i in value['inputs']],[3221000000,6175000000])
        self.assertEqual([i['locator']['page'] for i in value['inputs']],[90,86])
        results=[Decimal(self.lookup(r,str(y)+'-12-31:conversion',True)['record']['value'])
                 for y in (2023,2024,2025)]
        self.assertEqual([str(round(i,2)) for i in results],['106.80','116.08','52.16'])
        self.assertEqual(round(results[2]-results[1],2),Decimal('-63.92'))
        for date in ['2026-04-27T19:40:00+08:00','2026-04-28T19:38:00+08:00','2026-05-19',
                     '2026-05-20T10:00:00+08:00']:
            with self.assertRaises(ValueError):
                self.lookup(r,key,True,asOf=date)
        with self.assertRaisesRegex(ValueError,'版本'):
            self.lookup(dict(r,planVersion='wrong'),key,True)
        with self.assertRaises(ValueError):
            self.lookup(r,key,True,code='00700.HK')
        with self.assertRaisesRegex(ValueError,'原件位置'):
            self.lookup(r,'2025-12-31:net',page=82)
        with self.assertRaisesRegex(ValueError,'未引用'):
            self.call('EvidenceRead',r,id='E1',planVersion=r['planVersion'])
        with store.connect() as db:
            store.write_event(db,self.code,UID,dict(self.event,title='合成2025年年度报告（更正版）'))
        self.assertEqual(self.lookup(r,key,True),value)
        filings.path(self.base,self.doc['digest']).write_bytes(PDF+b' changed')
        with self.assertRaisesRegex(ValueError,'指纹'):
            self.lookup(r,key,True)

    def test_tampered_chain_and_invalid_inputs(self):
        self.annual()
        r=self.start()
        with store.connect() as db:
            record=evidence.runs.load(db,dict(self.ctx,run=r['id']))
        proof=record['proof']
        for key in ['records','calculations']:
            x=deepcopy(proof)
            next(iter(x[key].values()))['value']=0
            with self.assertRaises(ValueError):
                evidence.validate(x,r['plan'])
        a,b=self.lookup(r,'2025-12-31:conversion',True)['inputs']
        for bad in (dict(field='parent'),dict(term='2024-12-31'),dict(unit='HKD'),
                    dict(version='changed'),dict(scale=1000),dict(code='00700.HK')):
            with self.assertRaises(ValueError):
                evidence.formula('conversion',a,dict(b,**bad))
        for n in (None,0,-1):
            blocked=evidence.formula('conversion',a,dict(b,value=n))
            self.assertIsNone(blocked['value'])
            self.assertTrue(blocked['reason'])
        for bad in (dict(page=82),dict(page=91),dict(line=1),dict(quote='净利润 999')):
            with self.assertRaises(ValueError):
                evidence.verify_file(self.code,dict(b['locator'],**bad))

    def test_price_and_unknown_precision(self):
        with store.connect() as db:
            store.write_event(db,self.code,'cn-AN987',dict(kind='公司',date='2026-05-19',
                time='18:00',source='合成',title='未知时点',text='公告摘要'),'unknown')
        self.prepare()
        r=self.start()
        self.assertEqual(self.lookup(r,'E2')['record']['publications'][0]['precision'],'unknown')
        with self.assertRaisesRegex(ValueError,'时点不明'):
            self.lookup(r,'E2',asOf=NOW.isoformat())
        price=self.lookup(r,'E1:growth',True)
        self.assertEqual([i['value'] for i in price['inputs']],[12,11])
        self.assertEqual(round(Decimal(price['record']['value']),2),Decimal('9.09'))
