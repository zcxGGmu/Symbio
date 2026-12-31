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
