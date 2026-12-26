"""End-to-end local review: synthetic positions, real event revisions, immutable mock PDFs."""
from datetime import timedelta
import json
from unittest.mock import patch

import desk
import invest_filings as filings
import invest_store as store
import restore_backup
from ai_mock import mock_text
from investment import statements as st
from test_invest_ledger import CODE, PASSWORD, trade
from test_invest_relevance import event
from test_invest_statements import mainland
from test_invest_store import NOW
from test_invest_theses import IdeaCase


def model(refs=('E1.F1','E1.F2','E1.F3')):
    return json.dumps([dict(ref='E1',topic='营业收入',refs=list(refs),focus='E1.F2',challenge='E1.F3',
                            question='营业收入增长能否持续？',counter='是否有一次性交付导致的增长？')])


class ReviewCase(IdeaCase):
    def setUp(self):
        super().setUp()
        self.position=self.post(trade('opening'))
        self.origin=dict(kind='trade',account=self.position['id'],id=self.position['entries'][0]['id'])
        for guard in (patch.object(store,'fetch',side_effect=AssertionError('unexpected network')),
                      patch.object(filings,'download',side_effect=AssertionError('unexpected PDF'))):
            guard.start()
            self.addCleanup(guard.stop)
        self.addCleanup(filings.extract.cache_clear)

    def thesis(self,**kw):
        fields=dict(topic='营业收入',logic='渠道扩张可带来可持续增长',measure='年度营业收入增幅',
                    failure='增速低于私人底线',trigger='仅人工判断',support='增速双阈值',
                    weakBelow='5',strongAt='10',due='2026-07-01')
        with patch.object(store,'clock',return_value=NOW-timedelta(days=9)):
            return self.record(self.origin,**dict(fields,**kw))

    def pdf(self,uid,title,day,lines,ocr=False):
        event(title=title,day=day,uid=uid)
        data=json.dumps(dict(pages=[dict(ocr=ocr,lines=[[s] for s in p]) for p in lines]))
        raw=b'%PDF-'+data.encode()
        with patch.object(filings,'download',return_value=raw),patch.object(filings.pdf,'process',return_value=data):
            return filings.collect(CODE,uid,refresh=True)

    def reports(self,sales=1100,base=1000,ocr=False,earlier=False,cash=False):
        tables=mainland()
        for table in tables:
            for row in table:
                row['SECUCODE']=CODE
                if row['REPORT_DATE']=='2025-12-31':
                    row['NOTICE_DATE']='2026-05-18'
        tables[0][0]['OPERATE_INCOME']=sales
        self.pdf('cn-AN100','示例公司2024年年度报告','2025-04-02',[
            ['公司2025年经营目标为营业收入同比增长不低于15%。'],
            ['单位：元 币种：人民币','2024年 2023年','营业收入 1000 900']+
            (['经营活动产生的现金流量净额 145 120'] if cash else [])])
        file=self.pdf('cn-AN200','示例公司2025年年度报告','2026-05-09' if earlier else '2026-05-18',[
            ['合并利润表','单位：元 币种：人民币','2025年 2024年',f'营业收入 {sales} {base}']+
            (['经营活动产生的现金流量净额 82 145'] if cash else [])],ocr)
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(CODE)
        return file

    def decide(self,plan,**kw):
        args=dict(snapshot=plan['snapshot'],check=plan['checks'][0]['id'],decision='维持',due='2026-06-23',
                  reason='本人仍需核对回款结构',confirm=True)
        out=self.call('ReviewDecision',**dict(args,**kw))
        self.request.update(rev=out['rev'])
        return out['chains'][out['idea']][-1]

    def preview(self):
        plan=self.call('Focus')
        r=self.call('DailyPreview',snapshot=plan['snapshot'])
        return r,dict(ticket=r['ticket'],snapshot=plan['snapshot'])


class ThesisReview(ReviewCase):
    def test_growth_and_counterexample_with_original_pages(self):
        original=self.thesis()
        file=self.reports()
        plan=self.call('Focus')
        row=plan['checks'][0]
        self.assertEqual((row['state'],row['held'],row['due']),('支持',True,False))
        self.assertEqual(row['idea']['digest'],original['digest'])
        self.assertIn(self.origin['id'],row['holdings'][0]['refs'])
        fact=row['facts'][0]
        self.assertEqual([r['page'] for r in fact['refs']],[1,2,1])
        self.assertEqual(fact['refs'][0]['digest'],file['digest'])
        self.assertIn('10.000%',fact['reason'])
        self.assertIn('-5.00 个百分点',fact['counter'])
        self.assertEqual(plan,self.call('Focus'))
        for data in [dict(confirm=False),dict(reason=''),dict(due='2026-05-19'),dict(check='forged'),
                     dict(decision='修订',logic=original['logic'])]:
            with self.assertRaises(ValueError):
                self.decide(plan,**data)
        revised=self.decide(plan,decision='修订',logic='增长需由稳定回款共同验证')
        self.assertEqual(revised['version'],2)
        self.assertEqual(revised['previous'],original['digest'])
        self.assertEqual(revised['review']['facts'],row['facts'])
        self.assertFalse(self.call('Focus')['checks'])
        self.assertEqual(self.call('Ideas')['chains'][original['id']][0],original)
        self.assertFalse(desk.records('任务'))
        self.assertFalse(desk.records('经验'))
        raw=store.archive(desk.root())
        for private in ('本人仍需核对回款结构','增速低于私人底线','增长需由稳定回款共同验证'):
            self.assertNotIn(private.encode(),raw)
        self.call('Lock')
        dest=restore_backup.restore(desk.backup()['path'],desk.DATA/'restored')
        with patch.object(desk,'DATA',dest):
            self.start()
            self.assertEqual(self.call('Ideas')['chains'][original['id']][1],revised)
            self.assertFalse(self.call('Focus')['checks'])
            self.call('Lock')

    def test_weak_unknown_support_and_manual_are_independent(self):
        for strong,weak in [('11','10.001'),('11','10'),('10','5')]:
            self.thesis(strongAt=strong,weakBelow=weak)
        self.thesis(support='仅人工判断',trigger='同比下降')
        self.reports()
        result=self.call('Focus')
        self.assertEqual([r['state'] for r in result['checks']],['削弱','支持','未知','未知'])
        self.assertEqual(len(result['batch']),1)
        with self.assertRaises(ValueError):
            self.thesis(strongAt='2',weakBelow='4')
        with self.assertRaises(ValueError):
            self.thesis(topic='分红')

    def test_no_evidence_due_confirmation_and_stop(self):
        self.thesis(due='2026-05-19')
        plan=self.call('Focus')
        row=plan['checks'][0]
        self.assertTrue(row['due'])
        self.assertEqual((row['state'],row['facts']),('未知',[]))
        saved=self.decide(plan,decision='结束跟踪')
        self.assertEqual(saved['due'],'')
        self.assertEqual(self.call('Focus')['tracking'],0)

    def test_ocr_or_restatement_cannot_supply_direction(self):
        self.thesis()
        self.reports(ocr=True)
        self.assertEqual(self.call('Focus')['checks'][0]['state'],'未知')
        self.reports(base=999)
        fact=self.call('Focus')['checks'][0]['facts'][0]
        self.assertEqual(fact['state'],'未知')
        self.assertIn('重述',fact['reason'])
        self.assertFalse(fact['observations'])

    def test_announcement_index_then_negation_then_replacement(self):
        self.thesis(topic='回购',support='公告落实与终止')
        args=('cn-AN300','股份回购公告','2026-05-18')
        event(title=args[1],day=args[2],uid=args[0])
        self.assertEqual(self.call('Focus')['checks'][0]['state'],'未知')
        self.pdf(*args,[['公司尚未完成股份回购。']])
        self.assertEqual(self.call('Focus')['checks'][0]['state'],'未知')
        self.pdf(*args,[['公司已完成股份回购。']])
        plan=self.call('Focus')
        self.assertEqual(plan['checks'][0]['state'],'支持')
        with patch.object(store,'clock',return_value=NOW+timedelta(minutes=2)):
            self.pdf(*args,[['公司已终止股份回购方案。']])
            with self.assertRaises(ValueError):
                self.decide(plan)
            plan=self.call('Focus')
            self.assertEqual(plan['checks'][0]['state'],'削弱')
            self.assertEqual(plan['checks'][0]['facts'][0]['refs'][0]['text'],'公司已终止股份回购方案。')
            self.decide(plan)
            self.assertFalse(self.call('Focus')['checks'])

    def test_before_recording_future_and_unheld(self):
        self.thesis()
        self.reports(earlier=True)
        event(title='营业收入变动',uid='cn-AN987',day='2026-05-25')
        self.assertFalse(self.call('Focus')['checks'])
        self.post(trade('sell',day=18))
        event(title='营业收入变动',uid='cn-AN988',day='2026-05-18')
        self.assertFalse(self.call('Focus')['checks'][0]['held'])

    def test_ai_scope_citations_and_private_history(self):
        self.thesis()
        self.reports()
        with mock_text(model()) as send:
            preview,args=self.preview()
            send.assert_not_called()
            self.assertIn('低于管理层下限',preview['prompt'])
            plan=self.call('DailyGenerate',**args)
            self.assertEqual(plan['used'],1)
            self.assertEqual(plan['checks'][0]['facts'][0]['ai']['refs'],['E1.F1','E1.F2','E1.F3'])
            self.assertEqual(plan['checks'][0]['facts'][0]['selection'][1]['sources'],['原证 1','原证 2','原证 3'])
            for secret in [CODE,PASSWORD,self.request['token'],self.request['account'],'合成账本','1100',
                           '渠道扩张','私人','审核理由','支持线','2025','示例公司','600123','原始持仓']:
                self.assertNotIn(secret,str(send.call_args))
            self.assertFalse(self.call('Focus')['batch'])
            saved=self.decide(plan)
            self.assertIn('一次性交付',saved['review']['facts'][0]['ai']['counter'])
            self.assertNotIn('一次性交付'.encode(),store.archive(desk.root()))
            send.assert_called_once()

    def test_forged_reference_and_locked_decision(self):
        self.thesis()
        self.reports()
        with mock_text(model(['E2.F1'])):
            _,args=self.preview()
            plan=self.call('DailyGenerate',**args)
            self.assertNotIn('ai',plan['checks'][0]['facts'][0])
            self.assertEqual(plan['blocked'],1)
        with self.assertRaises(ValueError):
            self.call('ReviewDecision',practice=True)
        self.call('Lock')
        with self.assertRaises(ValueError):
            self.decide(plan)

    def test_conflicting_conditions_and_cash_counterproof(self):
        self.thesis()
        self.thesis(topic='经营现金流',trigger='同比下降',support='本期为正')
        self.reports(cash=True)
        checks=self.call('Focus')['checks']
        flow=next(r for r in checks if r['idea']['topic']=='经营现金流')
        self.assertEqual(flow['state'],'分歧')
        top=next(r for r in checks if r['idea']['topic']=='营业收入')
        self.assertIn('经营现金流由 145 降至 82',top['facts'][0]['counter'])
        self.assertEqual(len(top['facts'][0]['refs']),5)

    def test_explicit_project_and_upgrade_after_title_ack(self):
        with self.assertRaises(ValueError):
            self.thesis(topic='项目投产',support='公告落实与终止')
        self.thesis(topic='项目投产',support='公告落实与终止',subject='甲产线')
        event(title='项目进度报告',day='2026-05-18')
        p=self.call('Focus')
        self.assertEqual(p['checks'][0]['state'],'未知')
        self.decide(p)
        self.assertFalse(self.call('Focus')['checks'])
        with patch.object(store,'clock',return_value=NOW+timedelta(minutes=1)):
            self.pdf('cn-AN123','项目进度报告','2026-05-18',[['公司乙产线项目正式投产。公司甲产线项目延期。']])
            upgraded=self.call('Focus')
            self.assertEqual(upgraded['checks'][0]['state'],'削弱')
            self.assertNotIn('甲产线',str(upgraded['checks'][0]['facts'][0]['observations']))
            self.decide(upgraded)
            self.assertFalse(self.call('Focus')['checks'])

    def test_interim_relative_caption_rejects_wrong_columns_and_period(self):
        from investment import financial_review
        doc=dict(term='2025-06-30',start='2025-01-01',report='中报',unit='CNY',revision=1,
                 pdf=dict(id='d',digest='f'*64),values=dict(parent=150))
        header='公司2025年半年度报告\n单位：元 币种：人民币\n主要会计数据 本报告期\n（1－6月） 上年同期\n本报告期比上年同期增减(%)'
        for caption in [header,header.replace('1－6','1－3'),header.replace('2025','2024'),
                        header.replace('本报告期\n（1－6月） 上年同期','上年同期 本报告期（1－6月）')]:
            pages=[dict(page=5,ocr=False,text=caption+'\n归属于上市公司股东的净利润 150 120 25.00')]
            with patch.object(filings,'verified_pages',return_value=pages):
                pins=financial_review.pins(doc)
                self.assertEqual('parent' in pins,caption==header)

    def test_ledger_lock_before_model_returns_discards_questions(self):
        self.thesis()
        self.reports()
        with mock_text(model()) as send:
            _,args=self.preview()
            def lock(*args,**kwargs):
                self.call('Lock')
                return model()
            send.side_effect=lock
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',**args)
        self.start()
        plan=self.call('Focus')
        self.assertFalse(plan['batch'])
        self.assertNotIn('ai',plan['checks'][0]['facts'][0])
        self.assertNotIn('一次性交付',str(self.call('DailyHistory',id=plan['history'][0]['id'])))

    def test_changed_pdf_and_stale_review_cannot_reuse_authorization(self):
        self.thesis()
        self.reports()
        with mock_text(model()) as send:
            _,args=self.preview()
            self.reports(base=999)
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',**args)
            send.assert_not_called()
        self.assertEqual(self.call('Focus')['used'],0)

    def test_two_positive_signals_are_not_counterevidence(self):
        self.thesis()
        self.reports()
        forged=json.loads(model())
        forged[0]['challenge']='E1.F1'
        with mock_text(json.dumps(forged)):
            _,args=self.preview()
            p=self.call('DailyGenerate',**args)
        self.assertEqual(p['blocked'],1)
        self.assertNotIn('ai',p['checks'][0]['facts'][0])

    def test_hk_traditional_statement_and_zone_isolation(self):
        code='00700.HK'
        self.account('测试港股','HKD')
        a=self.post(trade('opening',code=code))
        with patch.object(store,'clock',return_value=NOW-timedelta(days=7)):
            self.record(dict(kind='trade',account=a['id'],id=a['entries'][0]['id']),code=code,
                        due='2026-07-01',topic='回购',trigger='仅人工判断',support='公告落实与终止')
        event(code=code,title='股份回購公告')
        text=json.dumps(dict(pages=[dict(ocr=False,lines=[['公司已完成股份回購。']])]))
        with patch.object(filings,'download',return_value=b'%PDF-test'),patch.object(filings.pdf,'process',return_value=text):
            filings.collect(code,'hk-100')
        row=self.call('Focus')['checks'][0]
        self.assertEqual((row['code'],row['state'],row['held']),(code,'支持',True))
        with self.assertRaises(ValueError):
            self.call('Focus',practice=True)
        with self.assertRaises(ValueError):
            self.call('ReviewDecision',scene='read')
        result=self.call('DailyPrefs',prefs=dict(limit=0,sources=['report'],topics=[]))
        self.assertFalse(result['checks'])

    def test_identical_pdf_in_two_listings_does_not_double_count(self):
        self.thesis(topic='回购',support='公告落实与终止')
        for uid in ('cn-AN333','cn-AN444'):
            self.pdf(uid,'公司回购公告','2026-05-18',[['公司已完成回购。']])
        p=self.call('Focus')
        self.assertEqual(len(p['checks'][0]['facts']),1)
        self.assertEqual(len(p['batch']),1)
        self.decide(p)
        self.assertFalse(self.call('Focus')['checks'])
