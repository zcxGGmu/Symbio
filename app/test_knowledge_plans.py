"""Offline research, scoped grants, interruption and evidence checks."""
import threading
import time
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_plans as plans
import knowledge_web as web
from test_knowledge import Store
from test_knowledge_tasks import A,B,C,page


def ref(job):
    return dict(id=job['id'],rev=job['rev'])


class Plans(Store):
    def setUp(self):
        super().setUp()
        for obj,name in [(web,'original'),(plans.tasks.assets,'schedule')]:
            p=patch.object(obj,name)
            setattr(self,name,p.start())
            self.addCleanup(p.stop)
        self.original.side_effect=page
        self.addCleanup(self.drain)

    def drain(self):
        for _ in range(400):
            with desk.LOCK:
                if not plans.RUNNING:return
            time.sleep(.01)
        self.fail('任务仍在执行')

    def save(self,*urls,job=None,report=False):
        return self.call('PlanSave',confirm=True,title='长期记忆',body='冲突处理',folder='Agent / 记忆',
                         steps=[dict(source=u,sub='检索') for u in urls],report=report,**(ref(job) if job else {}))

    def preview(self,j,mode='all'):
        return self.call('PlanPreview',mode=mode,**ref(j))

    def run_token(self,p,**kw):
        return self.call('PlanRun',token=p['token'],approve=True,**kw)

    def execute(self,j,mode='all'):
        self.run_token(self.preview(j,mode))
        self.drain()
        return self.call('PlanRead',id=j['id'])

    def test_scope_replay_and_resume(self):
        j=self.save(A,B)
        p=self.preview(j)
        self.assertEqual(len(p['create']),3)
        self.assertEqual(len(p['ops']),2)
        with self.assertRaises(ValueError):self.run_token(p,practice=True)
        with self.assertRaises(ValueError):self.call('PlanRun',token=p['token'])
        j=self.save(B,A,job=j)
        with self.assertRaises(ValueError):self.run_token(p)
        self.original.assert_not_called()
        j=self.execute(j,'one')
        self.assertEqual(j['phase'],'paused',j)
        self.assertEqual(j['done'][0]['source'],B)
        self.assertEqual(self.call('PlanFocus',**ref(j))['body'],page(B)['body'])
        with self.assertRaises(ValueError):self.save(B,job=j)
        j=self.save(C,job=j)
        p=self.preview(j)
        self.run_token(p,steps=[dict(source=A)])
        self.drain()
        with self.assertRaises(ValueError):self.run_token(p)
        self.assertEqual([c.args[0] for c in self.original.call_args_list],[B,C])
        s=self.call('PlanList')['jobs'][0]
        self.assertEqual((s['phase'],s['count']),('complete',2))
        self.assertFalse(self.call('PlanList',practice=True)['jobs'])
        self.call('PlanForget',confirm=True,**ref(s))
        self.assertEqual(len(self.call('List')['rows']),2)

    def test_report_needs_text_before_linking_or_reusing_a_bookmark(self):
        self.call('Add',url=A,title='订阅材料',subject='Agent / 记忆 / 检索',coverage='摘要',body='只保存了摘要')
        link=self.call('Add',url=B,title='原始记录',subject='待读')
        j=self.save(A,B,C,report=True)
        p=self.preview(j)
        self.assertTrue(p['blocked'])
        first,second,third=p['ops']
        self.assertEqual((first['kind'],first['coverage'],first['hasBody']),('reuse','摘要',True))
        self.assertEqual((second['kind'],second['coverage'],second['hasBody']),('link','仅标题',False))
        self.assertEqual((second['id'],second['originFolder'],second['version']),(link['id'],'待读',1))
        self.assertNotIn('只保存了摘要',str(p))
        self.assertNotIn('coverage',third)
        with self.assertRaisesRegex(ValueError,'补全'):self.run_token(p,blocked=False,report=False)
        self.assertEqual(self.call('PlanRead',id=j['id']),j)
        self.assertNotIn('also',lib.read(link['id']))
        self.original.assert_not_called()
        self.assertFalse(self.preview(j,'one')['blocked'])
        j=self.execute(j,'one')
        self.assertEqual(j['phase'],'paused')
        self.assertTrue(self.preview(j,'one')['blocked'])
        full=dict(page(B),body='第一段\n\n第二段',coverage='网页正文',origin=dict(illustrations=[],reader='HTML'))
        self.original.side_effect=[full,page(C)]
        pending=self.call('TopicOriginal',**ref(link))
        with self.assertRaisesRegex(ValueError,'待核'):self.preview(j)
        self.update(lib.read(link['id']),use=pending['pending'])
        p=self.preview(j)
        self.assertFalse(p['blocked'])
        op=p['ops'][0]
        self.assertEqual((op['coverage'],op['hasBody'],op['version']),('网页正文',True,2))
        j=self.execute(j)
        self.assertEqual(j['phase'],'review')
        self.assertEqual([s['coverage'] for s in j['done']],['摘要','网页正文','节选'])
        draft=self.call('PlanDraft',**ref(j))
        self.assertIn('[2:s1]',draft['text'])
        saved=self.call('PlanPublish',**ref(j),confirm=True,signature=draft['signature'],text='依据 [1] [2:s2] [3]')
        self.assertEqual(saved['phase'],'complete')
        self.assertEqual([c.args[0] for c in self.original.call_args_list],[B,C])

    def test_skip_or_keep_a_title_only_source_without_silently_enabling_a_report(self):
        self.call('Add',url=A,title='仅网址',subject='Agent / 记忆 / 检索')
        j=self.save(A,B,report=True)
        self.assertTrue(self.preview(j)['blocked'])
        j=self.execute(self.save(B,job=j,report=True))
        self.assertEqual((j['phase'],len(j['done'])),('review',1))
        self.assertEqual(j['done'][0]['source'],B)
        j=self.save(A,B)
        self.assertFalse(self.preview(j)['blocked'])
        j=self.execute(j,'one')
        self.assertEqual(j['done'][0]['coverage'],'仅标题')
        with self.assertRaisesRegex(ValueError,'仅标题'):self.save(B,job=j,report=True)
        self.assertEqual(self.execute(j)['phase'],'complete')
        self.original.assert_called_once_with(B)

    def test_empty_download_keeps_the_step_for_retry_or_manual_completion(self):
        self.original.side_effect=[page(A),dict(page(B),body='  \n')]
        j=self.execute(self.save(A,B,report=True))
        self.assertEqual(j['phase'],'failed')
        self.assertIn('未提取到正文',j['status'])
        self.assertEqual((len(j['done']),j['steps'][0]['source']),(1,B))
        self.assertEqual(len(self.call('List')['rows']),1)
        self.call('Add',url=B,body='手动补充的原文',subject='Agent / 记忆 / 检索',coverage='本人提供全文')
        p=self.preview(j)
        self.assertFalse(p['blocked'])
        self.assertEqual(p['ops'][0]['coverage'],'本人提供全文')
        j=self.execute(j)
        self.assertEqual(j['phase'],'review')
        self.assertIn('手动补充的原文',self.call('PlanDraft',**ref(j))['text'])
        self.assertEqual(self.original.call_count,2)

    def test_preview_cannot_authorize_a_changed_edition(self):
        row=self.call('Add',url=A,title='原始记录',body='原文',subject='资料')
        j=self.save(A,report=True)
        p=self.preview(j)
        self.assertFalse(p['blocked'])
        self.update(row,title='原始记录',body='',coverage='仅标题')
        with self.assertRaisesRegex(ValueError,'变化'):self.run_token(p)
        self.assertTrue(self.preview(j)['blocked'])
        self.original.assert_not_called()

    def test_pause_during_fetch_and_restart(self):
        start,release=threading.Event(),threading.Event()
        def wait(url):
            start.set()
            release.wait(4)
            return page(url)
        self.original.side_effect=wait
        j=self.save(A)
        self.run_token(self.preview(j))
        self.assertTrue(start.wait(2))
        j=self.call('PlanRead',id=j['id'])
        with self.assertRaises(ValueError):self.call('PlanPause',id=j['id'],rev=1,runId='old')
        try:j=self.call('PlanPause',id=j['id'],rev=1,runId=j['runId'])
        finally:release.set()
        self.drain()
        self.assertEqual(self.call('List')['rows'],[])
        plans.put(j,'running','中断')
        paused=self.call('PlanRead',id=j['id'])
        self.assertEqual(paused['phase'],'paused')
        self.assertEqual(self.execute(paused)['phase'],'complete')

    def test_conflict_expiration_and_stop(self):
        j=self.save(A)
        p=self.preview(j)
        self.call('Folder',path=j['folder'])
        with self.assertRaises(ValueError):self.run_token(p)
        with patch.object(plans,'LEASE',-1):
            j=self.execute(j)
            self.assertEqual(j['phase'],'paused')
        p=self.preview(j)
        j=self.call('PlanStop',confirm=True,**ref(j))
        with self.assertRaises(ValueError):self.run_token(p)
        self.original.assert_not_called()

    def test_failure_then_retry_and_reuse(self):
        self.original.side_effect=[page(A),ValueError('私密路径'),page(B)]
        j=self.execute(self.save(A,B))
        self.assertEqual(j['phase'],'failed')
        self.assertNotIn('私密',j['status'])
        self.assertEqual(len(j['done']),1)
        j=self.execute(j)
        self.assertEqual(j['attempts'],3)
        self.assertEqual(self.call('PlanContinue',**ref(j))['folder'],j['folder'])
        j=self.execute(self.save(A,B))
        self.assertEqual([s['kind'] for s in j['done']],['reuse']*2)
        self.assertEqual(self.original.call_count,3)
        self.assertEqual(len(self.call('List')['rows']),2)

    def test_search_never_extends_grant(self):
        j=self.save('papers:Agent memory',B)
        self.assertFalse(self.preview(j)['create'])
        with patch.object(web,'search',return_value=[dict(url=A,title='论文')]):
            j=self.execute(j)
        self.original.assert_not_called()
        self.assertEqual(j['phase'],'choose',j)
        self.assertEqual(j['candidates'][0]['source'],A)
        with self.assertRaises(ValueError):self.preview(j)
        self.assertEqual(self.execute(self.save(A,B,job=j))['phase'],'complete')

    def test_crash_after_material_write_reuses_link_on_restart(self):
        original=plans.put
        def interrupt(job,phase,status):
            if phase=='complete':raise OSError('interrupted')
            return original(job,phase,status)
        with patch.object(plans,'put',side_effect=interrupt):
            j=self.execute(self.save(A))
        self.assertEqual(j['phase'],'failed')
        self.assertEqual(self.preview(j)['ops'][0]['kind'],'reuse')
        j=self.execute(j)
        self.assertEqual(len(j['done']),1)
        self.assertEqual(self.original.call_count,1)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_timeout_does_not_overwrite_review_and_publication_is_idempotent(self):
        j=self.execute(self.save(A,report=True))
        def args():
            return dict(ref(j),signature=self.call('PlanDraft',**ref(j))['signature'],confirm=True)
        j=self.call('PlanKeep',text='保留草稿 [1]',**args())
        with patch('engine.generate',side_effect=ValueError('模型超时')):
            with self.assertRaises(ValueError):self.call('PlanGenerate',ticket='timeout',**args())
        self.assertEqual(self.call('PlanDraft',**ref(j))['text'],'保留草稿 [1]')
        with patch.object(plans,'put',side_effect=OSError('interrupted')):
            with self.assertRaises(OSError):self.call('PlanPublish',text='核订稿 [1]',**args())
        self.assertEqual(self.call('PlanPublish',text='核订稿 [1]',**args())['phase'],'complete')
        self.assertEqual(len(self.call('List')['rows']),2)

    def test_report_and_stale_evidence(self):
        j=self.execute(self.save(A,report=True))
        self.assertEqual(j['phase'],'review',j)
        draft=self.call('PlanDraft',**ref(j))
        self.assertIn('[1]',draft['text'])
        def args():
            return dict(ref(j),signature=draft['signature'],confirm=True)
        with self.assertRaises(ValueError):self.call('PlanPublish',text='缺少引用',**args())
        j=self.call('PlanKeep',text='初稿[1]',**args())
        draft=self.call('PlanDraft',**ref(j))
        self.assertEqual(draft['text'],'初稿[1]')
        with patch('engine.preview',return_value=dict(ticket='ok')),patch('engine.generate',return_value='核对[1]'):
            model=self.call('PlanModel',**args())
            self.assertNotIn('初稿',model['prompt'])
            draft=self.call('PlanGenerate',ticket=model['ticket'],**args())
            j=draft['job']
        self.assertEqual(j['calls'],1)
        self.assertEqual(len(self.call('List')['rows']),1)
        published=self.call('PlanPublish',text=draft['text'],**args())
        self.assertEqual(published['phase'],'complete')
        with self.assertRaises(ValueError):self.call('PlanPublish',text=draft['text'],**args())
        self.assertEqual(len(self.call('List')['rows']),2)
        j=self.execute(self.save(A,report=True))
        self.update(lib.read(j['done'][0]['id']),state='已撤回')
        with self.assertRaises(ValueError):self.call('PlanDraft',**ref(j))

    def keep_draft(self,j,text):
        draft=self.call('PlanDraft',**ref(j))
        return self.call('PlanKeep',**ref(j),signature=draft['signature'],text=text,confirm=True)

    def test_rebind_requires_all_changed_sources_and_valid_new_markers_before_publish(self):
        with patch.object(web,'search',return_value=[dict(url=A,title='候选')]):
            j=self.execute(self.save('papers:memory',report=True))
        j=self.execute(self.save(A,B,C,job=j,report=True))
        old='原始判断 [1] [2] [3]'
        j=self.keep_draft(j,old)
        self.update(lib.read(j['done'][1]['id']),title='补充记录',body='已核对日期',coverage='实测记录')
        self.original.side_effect=[dict(page(C),title='校正记录',body='方法说明\n\n校正为 5 人',
                                        coverage='网页正文',origin=dict(illustrations=[],reader='HTML'))]
        row=lib.read(j['done'][3]['id'])
        pending=self.call('TopicOriginal',**ref(row))
        self.update(lib.read(row['id']),use=pending['pending'])
        with self.assertRaises(ValueError):self.call('PlanDraft',**ref(j))
        preview=self.call('PlanRecovery',**ref(j))
        self.assertEqual(preview['text'],old)
        self.assertTrue(preview['signature'])
        # Search steps consume no citation number. The unchanged middle source keeps [2].
        self.assertEqual([c['index'] for c in preview['changes']],[1,3])
        c=preview['changes'][1]
        self.assertEqual((c['title'],c['oldVersion'],c['version']),('校正记录',1,2))
        self.assertIn(('[3:s2]','校正为 5 人'),[(p['marker'],p['text']) for p in c['parts']])
        text='日期仍需复查 [1] [2]，校正后 5 人 [3:s2]'
        args=dict(ref(j),signature=preview['signature'],confirmed=[1,3],confirm=True,text=text)
        for change in (dict(confirm=False),dict(confirmed=[1]),dict(confirmed=[1,2,3]),dict(confirmed=[1,3,3]),
                       dict(confirmed=[True,3]),dict(signature='wrong'),dict(text=old),
                       dict(text='漏引 [1] [3:s2]'),dict(text='错段 [1] [2] [3:s9]')):
            with self.subTest(change=change),self.assertRaises(ValueError):
                self.call('PlanRebind',**dict(args,**change))
        self.assertEqual(self.call('PlanRead',id=j['id']),j)
        updated=self.call('PlanRebind',**args)
        self.assertEqual((updated['phase'],updated['draft']),('review',text))
        self.assertEqual(updated['done'][0],j['done'][0])
        self.assertEqual(updated['done'][2],j['done'][2])
        self.assertEqual([s['version'] for s in updated['done'] if 'key' in s],[2,1,2])
        self.assertEqual(len(self.call('List')['rows']),3)
        with self.assertRaises(ValueError):self.call('PlanRebind',**args)
        draft=self.call('PlanDraft',**ref(updated))
        self.assertEqual(draft['text'],text)
        saved=self.call('PlanPublish',**ref(updated),text=text,signature=draft['signature'],confirm=True)
        self.assertEqual(saved['phase'],'complete')
        report=lib.version(lib.read(saved['reportId']))
        self.assertEqual([s['version'] for s in report['sources']],[2,1,2])
        self.assertEqual(report['anchors']['3:s2']['excerpt'],'校正为 5 人')

    def test_recovery_is_read_only_for_pending_withdrawn_or_moved_sources(self):
        text='本人草稿，保留换行。\n\n核实样本 [1]'
        j=self.keep_draft(self.execute(self.save(A,report=True)),text)
        row=self.call('Add',url=A,title='改写',body='需要本人确认')
        def blocked():
            with self.assertRaises(ValueError):self.call('PlanDraft',**ref(j))
            result=self.call('PlanRecovery',**ref(j))
            self.assertEqual(result['text'],text)
            self.assertTrue(result['reason'])
            self.assertFalse(result['signature'])
            with self.assertRaises(ValueError):
                self.call('PlanRebind',**ref(j),signature=result['signature'],confirmed=[1],confirm=True,text=text)
            self.assertEqual(self.call('PlanRead',id=j['id']),j)
        blocked()
        row=self.update(row,keepCurrent=row['pending'])
        self.assertEqual(self.call('PlanDraft',**ref(j))['text'],text)
        row=self.update(row,state='已撤回')
        blocked()
        row=self.update(row,state='研读中',subject='移出目录')
        blocked()

    def test_rebind_rechecks_source_on_save_and_when_returning_to_the_original_version(self):
        j=self.execute(self.save(A,report=True))
        row=lib.read(j['done'][0]['id'])
        row=self.update(row,title='新版',body='第二版',coverage='节选')
        first=self.call('PlanRecovery',**ref(j))
        self.assertEqual(first['text'],'')
        self.assertTrue(first['signature'])
        args=dict(ref(j),signature=first['signature'],confirmed=[1],confirm=True,text='重新核实 [1]')
        row=self.update(row,use=1)
        with self.assertRaises(ValueError):self.call('PlanRebind',**args)
        with self.assertRaises(ValueError):self.call('PlanDraft',**ref(j))
        back=self.call('PlanRecovery',**ref(j))
        self.assertEqual([(c['oldVersion'],c['version']) for c in back['changes']],[(1,1)])
        self.assertNotEqual(back['signature'],first['signature'])
        self.assertEqual(self.call('PlanRead',id=j['id']),j)
        updated=self.call('PlanRebind',**dict(args,signature=back['signature']))
        self.assertEqual(updated['done'][0]['epoch'],row['epoch'])
        self.assertEqual(self.call('PlanDraft',**ref(updated))['text'],args['text'])
