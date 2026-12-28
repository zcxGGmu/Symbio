"""Offline, fixed-time changes to prices, original inputs and report interpretations."""
from copy import deepcopy
import json
from unittest.mock import patch

import desk
import invest_store as store
import restore_backup
from test_invest_backup import members, repack
from ai_mock import mock_text
from investment import research_archive, research_changes, research_versions, valuation
from test_invest_reports import ReportFixture
from test_invest_valuation import capital, hk_inputs, quotes
from test_invest_statements import H, Local, NOW, hongkong
from investment import statements, research_reports


class ChangeFixture(ReportFixture):
    def rerun(self):
        valuation.save(self.code,[capital(4800000000)])
        self.prepare_report()
        a=self.save(self.draft())
        after=store.clock().replace(hour=19)
        later=patch.object(store,'clock',return_value=after)
        later.start()
        self.addCleanup(later.stop)
        quotes(self.code,"2026-05-19",price=13.4,stamp=after)
        self.prepare()
        parts=dict(finding='利润增加的同时，经营现金流却在下降',hypothesis='付款安排或采购支出提前也可能影响现金流。',counter='期末余额不代表实际收款节奏。',test='核对相同客户的信用条款和结算记录。')
        reply=json.dumps(dict({k:dict(text=v,refs=['E3']) for k,v in parts.items()},ask='还需哪些原始资料？'))
        with mock_text(reply):
            p=self.preview(requestId='followup-54',question='补充资料如何影响现金流解释？',task='跟踪假设',previous=self.review['id'])
            self.review=self.confirm(p)
            self.run=self.read(p['run'])
            b=self.save(self.draft())
        d=self.report('Compare',id=b['report']['id'])
        return a,b,d


class Changes(ChangeFixture):
    def test_followup_uses_new_price_but_keeps_old_version(self):
        a,b,d=self.rerun()
        self.assertEqual(self.report('Read',id=a['report']['id']),a)
        self.assertEqual(d['book']['sources']['V1']['text'],'9.93 倍')
        self.assertEqual(b['book']['sources']['V1']['text'],'11.09 倍')
        result=d['changes']['analysis']
        self.assertEqual(result['multiples'][0]['drivers'],['收盘价'])
        self.assertEqual(result['multiples'][1]['status'],'变化')
        self.assertTrue(all(x['same'] for x in d['changes']['figures']))
        self.assertEqual([x['status'] for x in result['views']],['仅措辞','解释待核','一致','一致'])
        with store.connect() as db:
            research_archive.validate_archive(db,practice=False)

    def test_both_price_versions_survive_backup(self):
        a,b,d=self.rerun()
        restored=restore_backup.restore(repack(members()),self.base/'archive',practice=False)
        with patch.object(desk,'DATA',restored):
            self.assertEqual(self.report('Read',id=a['report']['id']),a)
            self.assertEqual(self.report('Compare',id=b['report']['id']),d)

    def test_same_day_cutoff_and_unavailable_values(self):
        self.prepare_report()
        old=self.draft()
        with patch.object(store,'clock',return_value=store.clock().replace(minute=1)):
            valuation.save(self.code,[capital(2000000000)])
        self.assertEqual(self.draft(),old)
        result=research_versions.change(old['book'],old['book'])['analysis']
        self.assertTrue(all(x['status']=='缺资料' for x in result['multiples']))

    def test_immutable_supplement_and_tamper_check(self):
        valuation.save(self.code,[capital(4800000000)])
        a,b,_,d=self.update()
        self.assertEqual(d['changes']['added'],['S1'])
        self.assertEqual(a['book']['extras']['valuation'],b['book']['extras']['valuation'])
        self.assertEqual(d['changes']['analysis']['multiples'][0]['status'],'一致')
        self.assertTrue(all(x['status']=='仍缺' for x in d['changes']['analysis']['gaps']))
        snapshot=deepcopy(a['book']['extras']['valuation'])
        snapshot['lines']['pe']['value']=99
        with store.connect() as db:
            _,run,doc,_=research_versions.saved(db,dict(self.ctx,id=a['report']['id']))
            forged=research_reports.assemble(run,doc,dict(a['book']['extras'],valuation=snapshot))
            with self.assertRaises(ValueError):
                research_reports.validate(db,run,doc,forged)

    def test_revised_facts_changed_citations_and_unknowns(self):
        self.prepare_report()
        b=self.draft()['book']
        y=deepcopy(b)
        y['sources']['T7']['raw']+=1
        y['sources']['E3']['version']='new'
        y['sections'][0]['blocks'][1]['text']='不'+y['sections'][0]['blocks'][1]['text']
        y['sections'][1]['gaps']=['缺少可追溯的供应商资料。']
        d=research_versions.change(b,y)
        diff=d['analysis']
        self.assertEqual({x['field'] for x in d['figures'] if not x['same']},{'conversion','net'})
        self.assertEqual({x['status'] for x in diff['revised']},{'原值修订','版本或定位变动'})
        self.assertEqual({x['status'] for x in diff['gaps']},{'新增','仍缺','新版未列'})
        self.assertEqual(diff['views'][0]['status'],'引文变动')
        self.assertEqual(diff['views'][1]['status'],'解释待核')
        self.assertNotEqual(research_changes.wording('1.23'),research_changes.wording('123'))


class Currency(Local):
    def test_hk_disclosed_inputs_and_fx(self):
        tables=hongkong()
        for table in tables:
            for row in table:
                row.update(REPORT_DATE='2026-03-31',START_DATE='2025-04-01')
        tables[2][0]['AMOUNT']=30
        self.ingest(tables,H)
        quotes(H,'2026-05-19')
        inputs=hk_inputs()
        valuation.save(H,inputs[:-1])
        with store.connect() as db:
            version=statements.history(db,H)[0]['version']
            self.assertIsNone(research_changes.valuation_at(db,H,NOW,version))
        valuation.save(H,[inputs[-1]])
        with store.connect() as db:
            snapshot=research_changes.valuation_at(db,H,NOW,version)
            self.assertEqual(snapshot['lines']['pcf']['rate']['value'],.92)
            self.assertEqual(snapshot['lines']['pcf']['value'],460)
            self.assertNotIn('pe',snapshot['lines'])
            formula=list(research_changes.valuation_sources(snapshot))[0][-1]
            self.assertIn('汇率 0.92',formula)
            self.assertIn('30 CNY',formula)
