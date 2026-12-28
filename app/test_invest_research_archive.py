"""Offline ZIP and logical archive tests for staged research, originals and locked ideas."""
import json
from unittest.mock import patch

import desk
import invest_filings as filings
import invest_store as store
import restore_backup
from ai_mock import mock_text
from investment import fingerprint, research_runs as runs, research_archive as reports
from test_invest_ai import answer
from test_invest_backup import members, repack
from test_invest_ledger import PASSWORD
from test_invest_relevance import task
from test_invest_steps import StepFixture
from test_invest_theses import values
from test_invest_store import tx


class ResearchBackup(StepFixture):
    def versions(self):
        self.annual()
        with mock_text(answer('E2')) as send:
            p=self.preview()
            first=self.confirm(p)
            r=self.read(p['run'])
            v1=self.call('ReportSave',r)
            self.assertEqual(v1,self.call('ReportSave',r))
            with self.assertRaises(ValueError):
                self.call('ReportSave',r,private='forbidden')
            q=self.preview(requestId='followup-2',question='再次检查',task='跟踪假设',previous=first['id'])
            self.confirm(q)
            v2=self.call('ReportSave',self.read(q['run']))
            self.assertEqual(send.call_count,2)
        self.assertEqual(v2['report']['previous'],v1['report']['id'])
        self.assertEqual(v2['report']['number'],2)
        return [v2,v1]

    def reader(self,op,**kw):
        return desk.action(dict(self.ctx,op='investReport'+op,**kw))

    def ledger(self,op,**kw):
        return desk.action(dict(scene='invest',practice=False,op='investLedger'+op,**kw))

    def private(self):
        auth=self.ledger('Open',password=PASSWORD,create=True)
        key={k:auth[k] for k in ('token','rev')}
        try:
            ref=dict(kind='task',id=task(self.code)['id'],rev=1)
            draft=self.ledger('IdeaDraft',ref=ref,**key)
            saved=self.ledger('IdeaSave',ref=ref,stamp=draft['stamp'],values=values(code=self.code),**key)
            return saved['chains'],key
        finally:
            self.ledger('Lock',**key)

    def test_two_versions_original_and_encrypted_judgment_round_trip(self):
        ideas,key=self.private()
        pair=self.versions()
        files=members()
        for raw in files.values():
            for value in ('私人原始判断',key['token'],PASSWORD):
                self.assertNotIn(value.encode(),raw)
        info=store.capacity({})
        self.assertEqual((info['runs'],info['reports'],info['files']),(2,2,1))
        self.assertEqual(info['size'],len(files[store.ARCHIVE]))
        self.assertTrue(0<info['researchBytes']<info['size'])
        restored=restore_backup.restore(repack(files),self.base/'copies',practice=False)
        with patch.object(desk,'DATA',restored):
            self.assertEqual(self.reader('List')['items'],[x['report'] for x in pair])
            for x in pair:
                item=self.reader('Read',id=x['report']['id'])
                self.assertEqual(x,item)
                r=self.read(dict(id=x['report']['run'],revision=0))
                calc=self.lookup(r,'2025-12-31:conversion',True)
                self.assertEqual([i['locator']['page'] for i in calc['inputs']],[90,86])
                self.assertEqual(self.lookup(r,'2025-12-31:receivable')['record']['locator']['page'],82)
                with self.assertRaises(ValueError):
                    self.reader('Read',id=x['report']['id'],code='00700.HK')
            with self.assertRaisesRegex(ValueError,'锁定'):
                self.ledger('Ideas',**key)
            auth=self.ledger('Open',password=PASSWORD)
            try:
                self.assertEqual(self.ledger('Ideas',token=auth['token'],rev=auth['rev'])['chains'],ideas)
            finally:
                self.ledger('Lock',token=auth['token'])
            self.assertEqual(store.archive(restored),files[store.ARCHIVE])

    def test_missing_original_names_both_reports_and_discards_failed_copy(self):
        pair=self.versions()
        files=members()
        files.pop('投资/原件/'+self.doc['digest']+'.pdf')
        output=self.base/'incomplete'
        with self.assertRaisesRegex(ValueError,'2 次研究、2 版报告') as err:
            restore_backup.restore(repack(files),output)
        for x in pair:
            self.assertIn(x['report']['id'],str(err.exception))
            self.assertNotIn(x['report']['question'],str(err.exception))
        self.assertFalse(list(output.glob('已恢复-*')))
        self.assertEqual(store.archive(self.base),files[store.ARCHIVE])
        filings.path(self.base,self.doc['digest']).write_bytes(b'%PDF-damaged')
        with self.assertRaisesRegex(ValueError,'2 版报告'):
            desk.backup()

    def test_broken_links_unsupported_versions_and_capacity_are_atomic(self):
        self.versions()
        original=store.archive(self.base)
        out=self.base/'failed'
        for fault in ('zone','missingParent','digest','future','review','filing','statement','unknown','state'):
            with self.subTest(fault=fault):
                raw=json.loads(original)
                rows=raw['notes']
                def get(kind):
                    return next(x for x in rows if x[4]==kind)
                if fault in ('review','filing','statement'):
                    rows.remove(get('statement-v1' if fault=='statement' else fault))
                if fault=='future':
                    raw['version']=999
                if fault=='missingParent':
                    rows.remove(get(reports.KIND))
                if fault=='unknown':
                    get(reports.KIND)[4]='research-report-v2'
                if fault in ('state','digest'):
                    row=get(runs.KIND)
                    packet=json.loads(row[-1])
                    if fault=='state':
                        packet['record']['status']='running'
                        packet['checksum']=fingerprint(packet['record'])
                    else:
                        packet['checksum']='invalid'
                    row[-1]=json.dumps(packet)
                with self.assertRaises(ValueError):
                    store.restore(out,store.encoded(raw),practice=fault=='zone')
                with store.connect(out) as db:
                    self.assertFalse(db.execute('SELECT 1 FROM notes').fetchone())
        with patch.object(store,'LIMIT',len(original)-1):
            with self.assertRaisesRegex(ValueError,'容量'):
                store.restore(out,original)
            with self.assertRaisesRegex(ValueError,'容量'):
                store.archive(self.base)
        self.assertEqual(original,store.archive(self.base))

    def test_restore_never_resumes_a_live_request_or_preview(self):
        with mock_text(answer()) as send:
            p=self.preview()
            q=self.preview(requestId='running-2')
            with store.connect() as db:
                r=runs.load(db,dict(self.ctx,run=q['run']['id']))
                r.pop('grant')
                runs.begin(db,r,{})
            raw=store.archive(self.base)
            out=self.base/'working'
            store.restore(out,raw)
            with patch.object(desk,'DATA',out):
                with self.assertRaises(ValueError):
                    self.confirm(p)
                send.assert_not_called()
                interrupted=self.read(q['run'])
                self.assertEqual(interrupted['error'],'interrupted')
                self.assertEqual(interrupted['budget']['uncertain'],1)
                again=self.preview(self.read(p['run']))
                self.confirm(again)
                send.assert_called_once()

    def test_legacy_snapshot_and_no_report_from_unfinished_work(self):
        old=json.loads(store.archive(self.base))
        legacy={name:old[name] for name in store.TABLES}
        out=self.base/'legacy'
        store.restore(out,store.encoded(legacy))
        with patch.object(desk,'DATA',out):
            self.assertEqual(self.reader('List')['items'],[])
            r=self.start()
            with self.assertRaises(ValueError):
                self.call('ReportSave',r)
            self.call('RunCancel',r)
            self.assertTrue(store.archive(out))

    def test_capacity_guard_before_transport_and_atomic_result_rollback(self):
        with mock_text(answer()) as send:
            size=len(store.archive(self.base))
            with patch.object(store,'LIMIT',size+10),self.assertRaisesRegex(ValueError,'容量'):
                self.preview()
            self.assertEqual(len(store.archive(self.base)),size)
            send.assert_not_called()
            p=self.preview()
            def change_limit(*args):
                store.LIMIT=len(store.archive(self.base))+500
                return answer()
            send.side_effect=change_limit
            with patch.object(store,'LIMIT',store.LIMIT),self.assertRaisesRegex(ValueError,'容量'):
                self.confirm(p)
            self.assertFalse(self.research()['history'])
            self.assertEqual(self.read(p['run'])['error'],'capacity')
            send.side_effect=None
            q=self.retry(p)
            self.confirm(q)
            r=self.read(q['run'])
            with patch.object(store,'LIMIT',len(store.archive(self.base))+10),self.assertRaises(ValueError):
                self.call('ReportSave',r)
            self.assertFalse(self.reader('List')['items'])
            self.assertEqual(self.call('ReportSave',r)['report']['number'],1)

    def test_hk_quote_and_distinct_practice_zone_with_same_ticker(self):
        self.code='00700.HK'
        self.ctx.update(code=self.code)
        with patch.object(store,'fetch',return_value=tx('hk00700')),mock_text(answer()):
            for practice in (False,True):
                self.ctx.update(practice=practice)
                with patch.object(desk.ZONE,'practice',practice,create=True):
                    store.refresh(self.code)
                    items=next(x for x in store.snapshot()['stocks'] if x['code']==self.code)['research']['items']
                p=self.preview(code=self.code,practice=practice,items=items,selection=['E1'])
                doc=self.confirm(p)
                self.assertEqual(doc['result']['figure']['unit'],'HKD')
                r=self.read(p['run'])
                self.assertEqual(self.lookup(r,'E1:growth',True)['inputs'][0]['unit'],'HKD')
                report=self.call('ReportSave',r)['report']
                self.assertEqual(self.reader('List')['items'],[report])
                with self.assertRaises(ValueError):
                    self.reader('Read',id=report['id'],practice=not practice)
                base=self.base/'练习区' if practice else self.base
                data=store.archive(base)
                out=self.base/str(practice)
                store.restore(out,data,practice=practice)
                if practice:
                    with patch.object(desk,'DATA',out),self.assertRaisesRegex(ValueError,'资料区'):
                        store.snapshot()
