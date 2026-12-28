"""No network or live service. Exercise the same report operations used in the reader."""
import json
from unittest.mock import patch
import desk
import restore_backup
from test_invest_backup import members, repack
import invest_filings as filings
from investment import research_archive
import invest_store as store
from ai_mock import mock_text
from investment import fingerprint, statements, research_versions
from test_invest_steps import StepFixture
from test_invest_statements import mainland, hongkong, H
from test_invest_store import tx
from test_invest_ai import answer

OTHER='300991.SZ'


class ReportFixture(StepFixture):
    def prepare_report(self,options=None):
        self.annual()
        with store.connect() as db:
            db.execute("UPDATE instruments SET name=? WHERE code=?",('云川精密',self.code))
        self.prepare()
        data=dict(finding='利润增加的同时，经营现金流却在下降。',
                  hypothesis='客户验收与结算节奏可能发生变化，仍需核对账龄和经营支出。',
                  counter='期末余额不代表实际收款节奏。',
                  test='核对相同客户的信用条款和结算记录。')
        parts={k:dict(text=v,refs=['E3']) for k,v in data.items()}
        with mock_text(json.dumps(dict(parts,ask='还有哪些解释？'))) as ai:
            args=dict(question='利润增长，为什么经营现金流反而下降？',task='公司深度研究',
                      options=['peers','receipts'] if options is None else options)
            p=self.preview(**args)
            self.review=self.confirm(p)
            ai.assert_called_once()
        self.run=self.read(p['run'])

    def peers(self):
        tables=mainland()
        for group in tables:
            for row in group:
                row['SECUCODE']=OTHER
        with store.connect() as db:
            db.execute("INSERT INTO instruments VALUES(?,?,?,?,?,?,1)",
                       (OTHER,'和序科技','CNY','stock','样本',store.clock().isoformat()))
        with patch.object(statements.feed,'reports',side_effect=tables):
            statements.sync(OTHER)

    def report(self,op,**kw):
        return desk.action(dict(self.ctx,op='investReport'+op,**kw))

    def draft(self,peers=None):
        return self.call('ReportDraft',self.run,peers=peers or [])

    def save(self,draft,peers=None):
        return self.call('ReportSave',self.run,digest=draft['digest'],peers=peers or [])

    def update(self):
        self.prepare_report()
        v1=self.save(self.draft())
        after=store.clock().replace(hour=19)
        later=patch.object(store,'clock',return_value=after)
        later.start()
        self.addCleanup(later.stop)
        with store.connect() as db:
            store.write_event(db,self.code,'cn-AN541',dict(self.event,time='18:20',date='2026-05-19',
                              title='云川精密 · 期后回款补充说明',url=self.event['url'].replace('AN123','AN541')))
        pages=[dict(ocr=False,lines=[['补充说明']]),
               dict(ocr=False,lines=[['截至五月，部分客户期后收回 18.40 亿元。样本未覆盖所有客户。']])]
        with patch.object(filings,'download',return_value=b'%PDF-synthetic-supplement'), \
                patch.object(filings.pdf,'process',return_value=json.dumps(dict(pages=pages))):
            f=filings.collect(self.code,'cn-AN541')
        key=dict(id=v1['report']['id'],file=f['id'],page=2)
        part=self.report('Excerpts',**key)['items'][0]
        key['selection']=part['selection']
        draft=self.report('Update',**key)
        params=dict(key,digest=draft['digest'])
        reply=self.report('Append',**params)
        self.assertEqual(self.report('Append',**params),reply)
        v2=self.report('Read',id=reply['id'])
        self.params=params
        return v1,v2,draft,self.report('Compare',id=reply['id'])

    def flow(self):
        v1,v2,staged,changes=self.update()
        args,auth,reply=self.discussion(v2)
        key={k:self.params[k] for k in ('id','file','page')}
        return dict(run=self.run,doc=self.review,v1=v1,v2=v2,changes=changes,staged=staged,
                    ask=args,auth=auth,reply=reply,params=self.params,
                    sources=self.report('Sources',id=key['id']),parts=self.report('Excerpts',**key))

    def discussion(self,v2):
        args=dict(anchor=dict(id=v2['report']['id']),chapter=0,paragraph=1,refs=['S1','C3','E3'],
                  question='补件改变了原来的解释吗？还需要核对什么？',previous=None)
        result=dict(answer='补件说明部分客户在期后付款，但无法判断验收是否推迟。结算节奏变化仍是假设。',
                    limit='仍需同一批客户的账龄和信用期变化。',refs=['S1'])
        with mock_text(json.dumps(result)) as send:
            p=self.report('AskPreview',**args)
            send.assert_not_called()
            response=self.report('AskGenerate',ticket=p['ticket'],**args)
            send.assert_called_once()
            p['ticket']='offline'
        return args,p,response


class Reports(ReportFixture):
    def test_chapters_refs_and_idempotent_save(self):
        self.prepare_report()
        draft=self.draft()
        b=draft['book']
        self.assertEqual(len(b['sections']),12)
        self.assertTrue(all(s['blocks'] or s['gaps'] for s in b['sections']))
        self.assertEqual(self.report('List')['items'],[])
        obj=b['sources']
        ratio=obj[b['periods'][-1]['refs']['conversion']]
        self.assertEqual(ratio['text'],'52.16%')
        self.assertEqual([obj[id]['locator']['page'] for id in ratio['inputs']],[90,86])
        self.assertIn('26.80',str(b['sections'][7]))
        with self.assertRaises(ValueError):
            self.save(dict(draft,digest='wrong'))
        with self.assertRaises(ValueError):
            self.call('ReportSave',self.run,book=b)
        saved=self.save(draft)
        self.assertEqual(saved,self.save(draft))
        self.assertEqual(saved,self.report('Read',id=saved['report']['id']))
        self.assertEqual(self.report('List')['items'],[saved['report']])
        self.assertEqual(saved['book'],b)
        self.assertEqual(draft['digest'],fingerprint(b))

    def test_retro_index_keeps_source_and_gaps(self):
        from investment import retrospective
        import invest_store as store
        self.prepare_report()
        saved=self.save(self.draft())
        with store.connect() as db:
            now=store.clock()
            period=dict(start=str(now.date()),end=str(now.date()))
            row,=retrospective.activity(db,{},period,now,False)
            self.assertEqual(row['ref'],saved['report']['id'])
            self.assertIn('12 章',row['summary'])
            self.assertIn('待补',row['summary'])

    def test_peer_and_time_constraints(self):
        self.peers()
        self.prepare_report()
        p=self.draft([OTHER])
        self.assertIn('和序科技',str(p['book']['sections'][4]))
        with self.assertRaises(ValueError):
            self.save(p)
        self.assertEqual(self.save(p,[OTHER])['book'],p['book'])

    def test_exclusions_and_bad_context(self):
        self.peers()
        self.prepare_report([])
        with self.assertRaises(ValueError):
            self.draft([OTHER])
        for invalid in (dict(practice=True),dict(code=OTHER),dict(revision=0),dict(ledger='forbidden')):
            with self.assertRaises(ValueError):
                self.call('ReportDraft',self.run,**invalid)
        b=self.draft()['book']
        self.assertFalse(b['sections'][4]['blocks'])
        self.assertNotIn('放慢假设',str(b))
        self.assertFalse(b['allowReceipts'])


class VersionTests(ReportFixture):
    def test_supplement_keeps_frozen_metrics_and_old_quotes(self):
        a,b,preview,compare=self.update()
        self.assertEqual(self.report('Read',id=a['report']['id']),a)
        self.assertEqual(b['report']['previous'],a['report']['id'])
        self.assertEqual(b['report']['number'],2)
        self.assertEqual(preview['changes'],compare['changes'])
        self.assertEqual(compare['changes']['added'],['S1'])
        self.assertTrue(compare['changes']['unchanged'])
        self.assertTrue(all(x['same'] for x in compare['changes']['figures']))
        self.assertEqual([x['number'] for x in self.report('List')['items']],[2,1])
        self.assertNotIn('18.40',str(a))
        self.assertIn('18.40',b['book']['sources']['S1']['text'])
        self.assertEqual(b['book']['sources']['S1']['locator']['page'],2)
        self.assertIn('不能代表整体回款速度',str(b))
        self.assertEqual(b['book']['sources']['C3']['text'],'52.16%')
        self.assertEqual(b['book']['sources']['T7']['locator']['page'],86)
        with store.connect() as db:
            research_archive.validate_archive(db,practice=False)
        self.assertFalse(self.report('Sources',id=b['report']['id'])['items'])
        for bad in [dict(page=1),dict(digest='wrong'),dict(selection='new'),dict(code=OTHER)]:
            with self.assertRaises(ValueError):
                self.report('Append',**dict(self.params,**bad))

    def test_version_ask_and_deselection(self):
        a,b,_,_=self.update()
        args,p,reply=self.discussion(b)
        self.assertIn('18.40',p['prompt'])
        self.assertIn('验收与结算节奏',p['prompt'])
        previous={k:v for k,v in reply.items() if k!='model'}
        previous['question']=args['question']
        with mock_text('{}') as send:
            self.assertIn('信用期变化',self.report('AskPreview',**dict(args,previous=previous))['prompt'])
            smaller=dict(args,refs=['C3'])
            limited=self.report('AskPreview',**smaller)
            self.assertNotIn('18.40',limited['prompt'])
            self.assertNotIn('验收与结算节奏',limited['prompt'])
            with self.assertRaises(ValueError):
                self.report('AskGenerate',ticket=limited['ticket'],**args)
            for bad in [dict(smaller,previous=previous),dict(args,anchor={'id':a['report']['id']}),
                        dict(args,refs=[]),dict(args,practice=True)]:
                with self.assertRaises(ValueError):
                    self.report('AskPreview',**bad)
            send.assert_not_called()
        for result in [dict(answer='全部收回18.40亿元',refs=['S1'],limit='尚待核实'),
                       dict(answer='仅覆盖部分客户',refs=['S99'],limit='尚待核实')]:
            with mock_text(json.dumps(result)):
                p=self.report('AskPreview',**args)
                with self.assertRaises(ValueError):
                    self.report('AskGenerate',ticket=p['ticket'],**args)
        self.assertEqual(self.report('Read',id=b['report']['id']),b)

    def test_recovered_source_and_formula_inventory(self):
        from decimal import Decimal
        v1,v2,_,_=self.update()
        files=members()
        restored=restore_backup.restore(repack(files),self.base/'verified',practice=False)
        # The supplemental file and annual report have different page layouts.
        annual=filings.pdf.process.return_value
        supplement=json.dumps(dict(pages=[dict(ocr=False,lines=[['补充说明']]),
            dict(ocr=False,lines=[['截至五月，部分客户期后收回 18.40 亿元。样本未覆盖所有客户。']])]))
        def parse(data):
            return supplement if data==b'%PDF-synthetic-supplement' else annual
        with patch.object(desk,'DATA',restored),patch.object(filings.pdf,'process',side_effect=parse):
            for expected,count in [(v1,26),(v2,27)]:
                actual=self.report('Read',id=expected['report']['id'])
                self.assertEqual(actual,expected)
                book=actual['book']
                refs=book['sources']
                self.assertEqual(len(refs),count)
                research_versions.check_originals(book,list(refs))
                for src in refs.values():
                    self.assertTrue(src['version'])
                    self.assertTrue(set(src['inputs'])<=refs.keys())
                changes=[s for s in refs.values() if s['formula']=='本期原值 − 上年同期原值']
                self.assertEqual(len(changes),1)
                before,after=sorted((refs[k] for k in changes[0]['inputs']),key=lambda x:x['term'])
                self.assertEqual(Decimal(str(after['raw']))-Decimal(str(before['raw'])),Decimal('2680000000'))
                self.assertEqual(changes[0]['text'],'26.80 亿 CNY')
            records=self.run['references']['records']
            self.assertEqual(len(records),15)
            for key,uid in records.items():
                self.assertEqual(self.lookup(self.run,key)['record']['id'],uid)
            values={'E1:growth':'9.09','2023-12-31:conversion':'106.80',
                    '2024-12-31:conversion':'116.08','2025-12-31:conversion':'52.16'}
            self.assertEqual(self.run['references']['calculations'].keys(),values.keys())
            for key,want in values.items():
                result=self.lookup(self.run,key,True)
                x,y=[Decimal(str(row['value'])) for row in result['inputs']]
                value=(x/y-int(key=='E1:growth'))*100
                self.assertEqual(f'{value:.2f}',want)
                self.assertEqual(f"{Decimal(result['record']['value']):.2f}",want)

    def test_report_zip_and_isolated_missing_supplement(self):
        v1,v2,_,diff=self.update()
        files=members()
        restored=restore_backup.restore(repack(files),self.base/'copies',practice=False)
        with patch.object(desk,'DATA',restored):
            for record in (v1,v2):
                self.assertEqual(self.report('Read',id=record['report']['id']),record)
            self.assertEqual(self.report('Compare',id=v2['report']['id']),diff)
        files.pop('投资/原件/'+v2['book']['sources']['S1']['version']+'.pdf')
        with self.assertRaisesRegex(ValueError,'1 次研究、1 版报告') as err:
            restore_backup.restore(repack(files),self.base/'missing',practice=False)
        self.assertIn(v2['report']['id'],str(err.exception))
        self.assertNotIn(v1['report']['id'],str(err.exception))

    def test_revalidate_original_before_and_after_model(self):
        _,version,_,_=self.update()
        args,_,_=self.discussion(version)
        pdf=filings.path(desk.root(),version['book']['sources']['S1']['version'])
        data=pdf.read_bytes()
        def replace(*a,**kw):
            pdf.write_bytes(data+b'changed')
            return json.dumps(dict(answer='仅覆盖部分客户',refs=['S1'],limit='仍需核对'))
        with mock_text('{}') as send:
            p=self.report('AskPreview',**args)
            replace()
            with self.assertRaisesRegex(ValueError,'原件'):
                self.report('AskGenerate',**args,ticket=p['ticket'])
            send.assert_not_called()
            pdf.write_bytes(data)
            p=self.report('AskPreview',**args)
            send.side_effect=replace
            with self.assertRaisesRegex(ValueError,'原件'):
                self.report('AskGenerate',**args,ticket=p['ticket'])
            send.assert_called_once()
        self.assertEqual(self.report('Read',id=version['report']['id']),version)

    def test_draft_followup_and_new_research_comparison(self):
        self.prepare_report()
        draft=self.draft()
        args=dict(anchor=dict(run=self.run['id'],revision=draft['revision'],peers=[],digest=draft['digest']),
                  chapter=2,paragraph=0,refs=['C3'],question='如何核对净现比？',previous=None)
        with mock_text('{}') as send:
            p=self.report('AskPreview',**args)
            self.assertIn('52.16%',p['prompt'])
            self.assertNotIn('61.75',p['prompt'])
            v1=self.save(draft)
            with self.assertRaises(ValueError):
                self.report('AskGenerate',**args,ticket=p['ticket'])
            send.assert_not_called()
        with mock_text(answer('E2')):
            p=self.preview(requestId='followup-2',question='再次检查',task='跟踪假设',previous=self.review['id'])
            self.confirm(p)
            v2=self.call('ReportSave',self.read(p['run']))
        delta=self.report('Compare',id=v2['report']['id'])
        self.assertEqual(delta['book'],v1['book'])
        self.assertFalse(delta['changes']['unchanged'])

    def test_hk_supplement_and_missing_inputs(self):
        with patch.object(store,'fetch',return_value=tx('hk00700')):
            store.refresh(H)
        with patch.object(statements.feed,'reports',side_effect=hongkong()):
            statements.sync(H)
        items=next(x for x in store.snapshot()['stocks'] if x['code']==H)['research']['items']
        self.code=self.ctx['code']=H
        self.args.update(code=H,items=items,selection=[x['id'] for x in items])
        with mock_text(answer()):
            p=self.preview()
            self.confirm(p)
        self.run=self.read(p['run'])
        v1=self.save(self.draft())
        self.assertFalse(v1['book']['periods'])
        self.assertTrue(v1['book']['sections'][2]['gaps'])
        after=store.clock().replace(hour=19)
        with patch.object(store,'clock',return_value=after):
            event=dict(kind='公司',date='2026-05-19',time='18:20',title='補充公告',text='合成披露',
                       source='合成港交所',url='https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0519/sample.pdf')
            with store.connect() as db:
                store.write_event(db,H,'hk-123',event)
            pages=[dict(ocr=False,lines=[['港幣報價，財務報表以人民幣列示。']])]
            with patch.object(filings,'download',return_value=b'%PDF-synthetic-hk'), \
                    patch.object(filings.pdf,'process',return_value=json.dumps(dict(pages=pages))):
                f=filings.collect(H,'hk-123')
            key=dict(id=v1['report']['id'],file=f['id'],page=1)
            key['selection']=self.report('Excerpts',**key)['items'][0]['selection']
            doc=self.report('Update',**key)
            self.assertEqual(doc['book']['sources']['S1']['code'],H)
            self.assertIn('人民幣',doc['book']['sources']['S1']['text'])
            self.assertEqual(doc['changes']['figures'],[])
            with self.assertRaises(ValueError):
                self.report('Update',code='600519.SH',**key)

    def test_changed_underlying_values_are_not_hidden_by_rounding(self):
        self.prepare_report()
        book=self.draft()['book']
        other=json.loads(json.dumps(book))
        other['sources']['T7']['raw']+=1
        self.assertEqual(other['sources']['T7']['text'],book['sources']['T7']['text'])
        diff=research_versions.change(book,other)
        self.assertEqual({x['field'] for x in diff['figures'] if not x['same']},{'net','conversion'})
