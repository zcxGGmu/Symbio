"""Public historical retrieval never consults the vault or a remote issuer."""
from unittest.mock import patch

import desk
import invest_store as store
from test_invest_report_ideas import IdeaFixture
from test_invest_company import A, H, Local, ReportFixture, read, task, labs

EARLY='2026-05-19T18:30'


def search(code=A,**args):
    return read(code,**dict(dict(op='investResearchLibrary',start='',until='',source='',state=''),**args))


class Library(ReportFixture):
    def test_boundary_including_backlinks_counts_and_chapter_hits(self):
        v1,v2,_,_=self.update()
        old=search(until=EARLY)
        self.assertEqual(old['counts']['研究报告'],1)
        self.assertNotIn(v2['report']['id'],str(old))
        self.assertNotIn(self.params['file'],str(old))
        self.assertNotIn('补充版本',str(old))
        self.assertEqual(search(until='2026-05-19T17:59')['counts']['全部'],0)
        pdf=search(category='原始资料',source='合成披露',state='原件',until=EARLY,start='2026-05-19')['items']
        self.assertEqual([x['id'] for x in pdf[0]['related']],[v1['report']['id']])
        self.assertFalse(search(subject='18.40',until=EARLY)['items'])
        new=search(until='2026-05-19T19:00',category='研究报告',subject='18.40',state='补充版本')
        self.assertEqual(new['counts']['全部'],1)
        self.assertEqual(new['items'][0]['chapter'],0)
        self.assertIn('18.40',new['items'][0]['match'])
        self.assertNotIn('paragraphs',str(search()))
        gap=search(category='待补资料',until=EARLY)['items'][0]
        self.assertTrue(gap['gap'])
        self.assertIn(gap['title'],v1['book']['sections'][gap['chapter']]['gaps'])
        self.assertEqual(search(category='研究课题',state='已完成')['items'][0]['calls'],1)

    def test_notice_precedes_pdf_and_links_to_the_exact_title(self):
        v1,v2,_,_=self.update()
        with store.connect() as db:
            db.execute("UPDATE notes SET created=? WHERE kind='filing' AND id<>?",
                       ('2026-05-19T18:40:00+08:00',self.params['file']))
        x=search(until=EARLY,category='原始资料')['items'][0]
        self.assertEqual((x['state'],x['type']),('仅索引','event'))
        self.assertEqual(x['proof'],v1['book']['sources']['E4']['version'])
        self.assertEqual(x['related'],[dict(id=v1['report']['id'],number=1,ref='E4',page=None)])
        self.assertNotIn(v2['report']['id'],str(x))
        self.assertEqual(search(until='2026-05-19T18:40',category='原始资料')['items'][0]['type'],'pdf')

    def test_revisions_local_visibility_and_missing_original(self):
        self.update()
        before=search(until=EARLY)
        with store.connect() as db:
            store.write_event(db,self.code,'cn-AN123',dict(self.event,title='原文同址更正',source='晚到资料'))
            store.write_event(db,self.code,'cn-AN444',dict(self.event,title='只有日期',date='2026-05-19'),precision='date')
        self.assertEqual(before,search(until=EARLY))
        result=search(category='原始资料')
        self.assertNotIn('只有日期',str(result))
        self.assertIn('晚到资料',result['providers'])
        self.assertEqual(search(state='更正索引')['items'][0]['title'],'原文同址更正')
        self.assertNotIn('更正索引',str(search(until=EARLY)))

    def test_explicit_scope_and_fail_closed(self):
        self.update()
        task(A)
        with patch.object(desk,'records',side_effect=AssertionError):
            items=search()
        self.assertNotIn('私人笔记',str(items))
        self.assertNotIn('投资任务',items['counts'])
        for args in (dict(until='2026-05-19'),dict(until='2026-05-19T20:00'),dict(until='2026-05-19T24:01'),
                     dict(start='2026-05-20'),dict(until=EARLY,start='2026-05-20'),dict(token='x'),
                     dict(practice=True),dict(offset=-1),dict(category='历史判断'),dict(state=['待补'])):
            with self.subTest(args=args),self.assertRaises(ValueError):
                search(**args)

    def test_originals_only_compare_relevant_files_but_check_every_revision(self):
        import invest_filings
        self.update()
        comparisons=[]
        class Indexed(dict):
            def get(self, key, default=None):
                if key=='listingVersion':
                    comparisons.append(self['uid'])
                return super().get(key,default)
        with store.connect() as db:
            files=invest_filings.catalogue(db,A)
        expected=search(category='原始资料')
        # Same UID with a wrong version must remain invisible, as must unrelated files.
        extra=[Indexed(files[0],id=str(i),uid='cn-AN9'+str(i)) for i in range(300)]
        extra.append(Indexed(files[0],id='wrong',listingVersion='wrong'))
        with patch.object(invest_filings,'catalogue',return_value=files+extra):
            self.assertEqual(search(category='原始资料'),expected)
        self.assertEqual(comparisons,[files[0]['uid']])

    def test_hk_same_name_paging_and_date_filter(self):
        self.update()
        with store.connect() as db:
            db.execute("INSERT INTO instruments SELECT ?,name,'HKD',kind,provider,fetched,1 FROM instruments WHERE code=?",(H,A))
            for n in range(25):
                store.write_event(db,H,'hk-'+str(n),dict(self.event,title='公告 '+str(n),source='合成港股',url=''))
        entries=search(H,category='原始资料',source='合成港股',subject='公告')
        self.assertTrue(entries['more'])
        self.assertEqual(len(search(H,offset=24)['items']),1)
        self.assertEqual(entries['counts']['全部'],25)
        self.assertFalse(search(H,until=EARLY)['items'])
        self.assertFalse(search(A,source='合成港股')['items'])
        self.assertEqual(search(H)['market'],'港股')


class Frozen(Local):
    def test_exact_members(self):
        with patch.object(labs.hyp,'_plans',{}):
            labs.execution(labs.proposal(labs.setup(self)))
        self.assertEqual({x['type'] for x in search(category='实验档案')['items']},{'sample'})
        with patch.object(store,'clock',return_value=store.clock().replace(day=29)):
            self.assertEqual({x['type'] for x in search(category='实验档案')['items']},{'hyp','sample','strategy'})
        self.assertFalse(search(H,category='实验档案')['items'])
        self.assertFalse(search(until='2020-01-01T00:00',category='实验档案')['items'])


class PrivateSearch(IdeaFixture):
    def record(self):
        self.begin()
        self.snapshot=search()
        auth=self.unlock()
        draft=self.private('IdeaDraft',ref=self.ref,**auth)
        args=dict(ref=self.ref,stamp=draft['stamp'],values=self.values,confirm=True)
        first=self.private('IdeaSave',**args,**auth)
        key=first['idea']
        with patch.object(store,'clock',return_value=store.clock().replace(hour=20)):
            second=self.private('IdeaSave',**dict(args,ref=dict(kind='previous',id=key,version=1),
                                base=1,idea=key,token=auth['token'],rev=first['rev'],
                                values=dict(self.values,logic='私人条件修订',decision='修订')))
        auth['rev']=second['rev']
        self.auth=auth
        self.key=key
        return second

    def lookup(self,subject='',until='',code=A):
        return self.private('Ideas',history=dict(code=code,until=until,subject=subject),**self.auth)

    def test_private_versions_and_no_public_counts(self):
        self.record()
        snapshot=self.snapshot
        self.assertNotIn('tasks',self.lookup())
        self.assertEqual(len(self.lookup()['chains'][self.key]),1)
        self.assertEqual(self.lookup(until=EARLY)['chains'],{})
        self.assertFalse(self.lookup(code=H)['chains'])
        with patch.object(store,'clock',return_value=store.clock().replace(hour=21)):
            old=self.lookup(until='2026-05-19T19:59')
            self.assertNotIn('私人条件修订',str(old))
            self.assertEqual([v['version'] for v in self.lookup('私人条件')['chains'][self.key]],[2])
            self.assertEqual(len(self.lookup()['chains'][self.key]),2)
            self.assertEqual(search(subject='私人条件')['counts']['全部'],0)
        self.assertEqual(snapshot,search())
        self.private('Lock',token=self.auth['token'])
        for subject in ('','私人条件'):
            with self.assertRaises(ValueError):
                self.lookup(subject)
        self.assertEqual(snapshot,search())
