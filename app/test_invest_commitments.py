import copy
import json
from unittest.mock import patch

import invest_filings as filings
from ai_mock import mock_text
from investment import commitments as mg, financial_review as review, statements as st
from test_invest_statements import A,Local,call,mainland


def fixture():
    pages = {}
    for year,sales,base in [(2024,1000,900),(2025,1100,1000)]:
        term = f'{year}-12-31'
        plan = ('公司2025年经营目标为营业收入同比增长不低于15%。公司计划2025年完成产能扩建。'
                if year==2024 else '营业收入的变化主要系市场需求放缓所致。产能项目延期交付。')
        pages[term] = [dict(page=10,ocr=False,text=plan),
                       dict(page=63,ocr=False,text=f'单位：元 币种：人民币\n{year}年 {year-1}年\n营业收入 {sales} {base}')]
    return pages


def with_docs(snapshot,pages):
    data = copy.deepcopy(snapshot)
    for x in data['periods']:
        t=x['term']
        if t in pages:
            x['pdf']=dict(id=t,digest=str(t[3])*64,title=t[:4]+' 年度报告',pages=100,date=f"{int(t[:4])+1}-03-20")
    with patch.object(filings,'verified_pages',side_effect=lambda doc:pages[doc['id']]):
        return review.enrich(data)


class Comparison(Local):
    def setUp(self):
        super().setUp()
        self.ingest(mainland())
        self.docs = st.snapshot(A)
        self.pages = fixture()

    def compare(self):
        return with_docs(self.docs,self.pages)['comparisons']

    def test_target_explanation_and_project_delay(self):
        rows = self.compare()
        a = next(r for r in rows if r['key']=='sales')
        self.assertEqual((a['status'],a['actual'],a['delta']),('低于下限',10,-5))
        self.assertEqual(a['explanation']['kind'],'管理层解释线索')
        self.assertEqual(a['plan']['page'],10)
        self.assertEqual(a['result']['page'],63)
        self.assertEqual(a['result']['columns'],['2025','2024'])
        self.assertEqual(a['baseline']['value'],1000)
        self.assertNotEqual(a['baseline']['digest'],a['result']['digest'])
        self.assertEqual(next(r for r in rows if r['key']=='plantPlan')['status'],'有调整线索')

    def test_soft_bounds_range_and_units(self):
        src = self.pages['2024-12-31'][0]
        for val,status in [('增长12%左右','参考差异'),('增长8%至12%','区间内'),('不超过900元','高于上限'),
                           ('为0.11万元','达到目标'),('增长12%至14%','低于下限')]:
            src['text']='公司2025年目标营业收入'+val+'。'
            self.assertEqual(self.compare()[0]['status'],status)
        for val in ['增长10个百分点','较去年下降8%','增长20%至1亿元','为50万美元','增长-9%']:
            src['text']='公司2025年目标营业收入'+val+'。'
            self.assertIsNone(self.compare()[0]['target'])

    def test_wrong_column_unit_ocr_or_restatement_no_verdict(self):
        page = self.pages['2025-12-31'][1]
        for before,after in [('2025年 2024年','2024年 2025年'),('人民币','港元'),('1000','998')]:
            page['text']=fixture()['2025-12-31'][1]['text'].replace(before,after)
            self.assertNotIn('actual',next(r for r in self.compare() if r['key']=='sales'))
        page['ocr']=True
        result=with_docs(self.docs,self.pages)
        self.assertEqual(result['periods'][0]['coverage']['ocr'],[63])
        self.assertFalse(any('actual' in row for row in result['comparisons']))

    def test_ambiguous_date_missing_future_and_other_issuer(self):
        src=self.pages['2024-12-31'][0]
        for goal in ['子公司2025年营业收入目标增长20%。','公司2025年上半年营业收入目标增长10%。']:
            src['text']=goal
            self.assertNotIn('actual',self.compare()[0])
        src['text']='2028年经营目标是营业收入增长10%。'
        self.assertEqual(self.compare()[0]['status'],'尚未到期')
        src['text']='公司计划2025年营业收入增长15%。'
        del self.pages['2025-12-31']
        self.assertNotIn('actual',self.compare()[0])
        self.assertFalse(with_docs(st.snapshot('00700.HK'),self.pages)['comparisons'])

    def test_traditional_and_hkd_units(self):
        year,target = mg.goal(mg.normal('二零二五年本集團目標營業收入增長10%。'),'sales',2024)
        self.assertEqual((year,target['unit']),(2025,'%'))
        self.assertEqual(review.scales('百萬港元','HKD'),{1000000})
        self.assertFalse(review.scales('人民幣百萬元百萬港元','HKD'))

    def test_ai_requires_matching_evidence_and_current_snapshot(self):
        snapshot=with_docs(self.docs,self.pages)
        def supplied(*args):
            return copy.deepcopy(snapshot)
        args=dict(snapshot=snapshot['snapshot'])
        with patch.object(review,'enrich',side_effect=supplied):
            items=mg.compose(dict(code=A,practice=False,**args))[2]
            item=next(r for r in items if r['topic']=='营业收入')
            result=dict(focus=item['id'],refs=[r['id'] for r in item['evidence']],
                        question='营业收入增速是否受到需求放缓影响？',counter='产品结构能否解释这项变化？')
            for invalid in [dict(refs=result['refs'][:1]),dict(focus='x'),dict(question='可以断定公司违约吗？'),
                            dict(counter='是否已达12%？'),None]:
                with mock_text(json.dumps(dict(result,**(invalid or {})))) as send:
                    p=call('investCommitmentPreview',private='个人笔记',**args)
                    self.assertNotIn('个人笔记',p['prompt'])
                    send.assert_not_called()
                    if invalid:
                        with self.assertRaises(ValueError):
                            call('investCommitmentGenerate',ticket=p['ticket'],**args)
                    else:
                        self.assertEqual(call('investCommitmentGenerate',ticket=p['ticket'],**args),result)
                    send.assert_called_once()
            with mock_text('{"empty":true}') as send:
                p=call('investCommitmentPreview',**args)
                snapshot['snapshot']='changed'
                with self.assertRaises(ValueError):
                    call('investCommitmentGenerate',ticket=p['ticket'],**args)
                send.assert_not_called()
