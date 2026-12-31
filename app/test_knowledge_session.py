import json
import threading
import time
from unittest.mock import patch

import desk
import dialogue
import knowledge as lib
import knowledge_library as shelf
import native_host
from test_board import native
from test_knowledge import Store


class SessionBase(Store):
    def setUp(self):
        super().setUp()
        self.web=native_host.Web('knowledge',False,'http://127.0.0.1:18761')
        self.addCleanup(self.web.close)
        self.sid=native()['id']
        self.web.focus=self.sid
        self.web.ready=True
        workers=patch.dict(native_host.WORKERS,{(False,'knowledge'):self.web})
        workers.start()
        self.addCleanup(workers.stop)
        self.c=self.web.channel
        self.signal=self.web.tmp/'request'
        self.signal.touch()

    def direct(self,action,**kw):
        with patch.object(self.c,'approve',side_effect=AssertionError('研读不应请求确认')):
            result=self.c.request(self.sid,dict(action=action,plan='测试研读',**kw),self.signal)
        self.assertIsNone(self.c.pending)
        return result

    def propose(self,action,**kw):
        self.result=[]
        def request():
            self.result.append(self.c.request(self.sid,dict(action=action,plan='测试计划',**kw),self.signal))
        thread=threading.Thread(target=request,daemon=True)
        thread.start()
        self.addCleanup(thread.join,1)
        self.addCleanup(self.signal.unlink,missing_ok=True)
        for _ in range(100):
            p=self.call('Poll',session=self.sid)['pending']
            if p:return p['token']
            time.sleep(.01)
        self.fail('未出现确认请求')

    def decide(self,token,**kw):
        return self.call('Decide',token=token,session=self.sid,approve=True,**kw)


class Session(SessionBase):
    def test_reusing_folder_changes_writes_without_retargeting_reads(self):
        source=self.call('Add',subject='旧专题',title='读物',body='原文')
        self.call('Folder',path='新专题')
        self.call('Reading',session=self.sid,stamp=1,reading=None,folder='旧专题')
        self.c.pin(self.sid,'one')
        self.c.context(self.sid,'one')
        self.assertEqual(self.direct('folder',folder='新专题')['folder'],'新专题')
        self.call('Poll',session=self.sid,folder='导航已变化')
        args=dict(plan='收集',action='inspect',url='https://example.org/story')
        self.assertEqual(self.c.prepare(self.sid,args)['folder'],'新专题')
        self.assertEqual(self.direct('read')['items'][0]['ref']['id'],source['id'])
        self.c.pin(self.sid,'two')
        self.c.context(self.sid,'two')
        self.assertEqual(self.c.prepare(self.sid,args)['folder'],'旧专题')

    def test_shelf_folder_pinned_before_navigation_and_cleared_for_next_question(self):
        row=self.call('Add',subject='观测 / 潮位',title='原始记录',body='有两组记录')
        self.call('Add',subject='其他',title='无关资料',body='别的记录')
        self.call('Poll',session=self.sid,folder='其他')
        self.assertTrue(self.call('Reading',session=self.sid,stamp=1,reading=None,folder='观测')['linked'])
        self.c.pin(self.sid,'first')
        self.call('Reading',session=self.sid,stamp=2,reading=None,folder='其他')
        self.c.pin(self.sid,'second')
        self.assertEqual(self.c.context(self.sid,'first'),dict(kind='知识目录',folder='观测'))
        self.assertEqual([r['id'] for r in self.direct('list')['items']],[row['id']])
        self.assertEqual(self.direct('read')['folder'],'观测')
        self.assertEqual(self.c.context(self.sid,'second')['folder'],'其他')
        self.assertEqual(self.direct('list')['items'][0]['title'],'无关资料')
        self.call('Reading',session=self.sid,stamp=3,reading=None)
        self.call('Poll',session=self.sid,folder='')
        self.c.pin(self.sid,'clear')
        self.assertIsNone(self.c.context(self.sid,'clear'))
        with self.assertRaises(ValueError):self.direct('read')

    def test_new_folder_is_target_before_next_poll_only_after_approval(self):
        self.call('Folder',path='原目录')
        self.call('Reading',session=self.sid,stamp=1,reading=None,folder='原目录')
        self.c.pin(self.sid,'start')
        self.c.context(self.sid,'start')
        args=dict(action='inspect',plan='核对原文',url='https://example.org/source')
        token=self.propose('folder',folder='新建/资料')
        self.assertEqual(self.c.turn_folder[1],'原目录')
        self.decide(token)
        self.call('Poll',session=self.sid,folder='原目录')
        self.assertEqual(self.c.prepare(self.sid,args)['folder'],'新建 / 资料')
        self.assertEqual(self.c.prepare(self.sid,dict(args,folder='原目录'))['folder'],'原目录')

    def test_separate_session_replay_and_cancel(self):
        token=self.propose('folder',folder='世界模型')
        self.assertEqual(shelf.folders(),[])
        self.assertFalse(self.call('Poll',practice=True,session=self.sid))
        self.assertTrue(self.call('Poll',session=native()['id'])['mismatch'])
        with self.assertRaises(ValueError):self.decide(token)
        self.call('Poll',session=self.sid)
        self.call('Decide',session=self.sid,token=token,approve=False)
        self.assertFalse(shelf.folders())
        self.assertTrue(self.c.refused)
        with self.assertRaises(ValueError):
            self.c.prepare(self.sid,dict(plan='继续',action='read',folder='世界模型'))
        self.c.refused=False  # Simulate the next native turn.
        token=self.propose('folder',folder='世界模型')
        self.decide(token)
        with self.assertRaises(ValueError):self.decide(token)
        self.assertEqual(shelf.folders()[0]['path'],'世界模型')
        with self.assertRaises(ValueError):self.c.prepare(self.sid,dict(action='delete',folder='世界模型',plan='拒绝'))
        self.propose('folder',folder='不写入')
        self.signal.unlink()
        time.sleep(.3)
        self.assertIsNone(self.c.pending)
        self.assertEqual(len(shelf.folders()),1)

    def test_full_tool_flow_and_new_revision(self):
        self.decide(self.propose('folder',folder='世界模型'))
        row=dict(title='论文',url='https://arxiv.org/abs/2412.12345v4',body='摘要内容',kind='论文',
                 author='arXiv',locator='2026-01-01',coverage='摘要')
        with patch('knowledge_feeds.discovery',return_value=([row],[])):
            result=self.c.prepare(self.sid,dict(plan='检索',action='discover',query='世界模型'))
        key=result['candidates'][0]['key']
        self.assertFalse(self.call('List')['rows'])
        uid=self.decide(self.propose('collect',folder='世界模型',candidate=key))['id']
        self.call('Poll',session=self.sid,folder='世界模型')
        args=dict(folder='世界模型',ids=[uid],body='测试 [1]',title='报告')
        with self.assertRaises(ValueError):self.c.prepare(self.sid,dict(action='report',plan='计划',**args))
        result=self.direct('read')
        self.assertNotIn('notes',json.dumps(result))
        self.assertEqual(result['items'][0]['text'],'摘要内容')
        report=self.decide(self.propose('report',**args))['id']
        self.direct('read',folder='世界模型',ids=[report])
        token=self.propose('revise',target=report,**dict(args,body='更新 [1]'))
        self.assertEqual(self.c.pending['before'],'测试 [1]')
        self.decide(token)
        self.assertEqual(lib.read(report)['version'],2)
        token=self.propose('report',**args)
        self.update(lib.read(uid),state='已撤回')
        with self.assertRaises(ValueError):self.decide(token)
        self.assertEqual(len(self.call('List')['rows']),2)

    def test_single_id_from_all_materials_preserves_selected_folder_boundary(self):
        self.call('Folder',path='其他')
        uid=self.call('Add',subject='具身智能',title='OpenVLA',body='项目介绍')['id']
        self.call('Poll',session=self.sid,folder='')
        self.assertEqual(self.direct('read',ids=[uid])['folder'],'具身智能')
        self.assertEqual(self.c.selected,'')
        with self.assertRaises(ValueError):self.direct('read')
        self.call('Poll',session=self.sid,folder='其他')
        with self.assertRaises(ValueError):self.direct('read',ids=[uid])

    def test_auto_read_batches_exclude_notes_unavailable_and_foreign_material(self):
        current=self.call('Add',subject='课程',title='讲义',body='长文'*20000)
        self.update(current,notes='私人批注')
        other=self.call('Add',subject='其他',body='另一篇')
        for state in ('已撤回','已忽略'):
            row=self.call('Add',subject='课程',body=state)
            self.update(row,state=state)
            with self.assertRaises(ValueError):self.direct('read',folder='课程',ids=[row['id']])
        with self.assertRaises(ValueError):self.direct('read',folder='课程',ids=[other['id']])
        self.call('Poll',session=self.sid,folder='课程')
        first=self.direct('read')
        self.assertEqual(first['total'],1)
        self.assertNotIn('私人批注',json.dumps(first,ensure_ascii=False))
        recent=self.call('Poll',session=self.sid)['recent']
        self.assertEqual(recent[0]['length'],36000)
        self.assertNotIn('text',recent[0])
        self.assertIsNone(self.call('Poll',session=native()['id'])['recent'])
        self.assertEqual(first['items'][0]['nextOffset'],36000)
        more=self.direct('read',ids=[current['id']],offset=36000)
        self.assertEqual(more['items'][0]['text'],'长文'*2000)
        self.assertIsNone(more['items'][0]['nextOffset'])
        self.assertIsNone(self.c.receipt)
        self.signal.unlink()
        with self.assertRaises(ValueError):self.direct('read',folder='课程')

    def test_delete_and_restore_are_folder_bound_and_reversible(self):
        f='具身智能'
        a=self.call('Add',subject=f,title='原文',body='长篇')
        b=self.call('Add',subject=f,title='共享',body='共用')
        self.call('Add',subject='其他',body='共用')
        c=self.call('Add',subject=f+' / 子类',body='子类')
        ids=[a['id'],b['id']]
        for bad in ([],[ids[0],ids[0]],[c['id']],['../invalid']):
            with self.assertRaises(ValueError):self.direct('delete',folder=f,ids=bad)
        self.direct('read',folder=f,ids=ids)
        token=self.propose('delete',folder=f,ids=ids)
        self.assertEqual([r['remaining'] for r in self.c.pending['changes']],[[],['其他']])
        self.assertEqual(len(self.call('List')['rows']),3)
        self.assertFalse(self.call('Trash'))
        self.decide(token)
        with self.assertRaises(ValueError):self.decide(token)
        self.assertNotIn(a['id'],self.c.read)
        self.assertFalse(self.call('List',q='长篇')['rows'])
        self.assertEqual(lib.read(b['id'])['subject'],'其他')
        self.assertEqual(len(self.direct('trash',folder=f)['items']),2)
        self.assertEqual(self.call('Trash',practice=True),[])
        self.assertTrue(lib.read(a['id'])['trashed'])
        self.assertEqual(lib.read(c['id']),c)
        with self.assertRaises(ValueError):self.direct('read',folder=f,ids=ids)
        with self.assertRaises(ValueError):self.update(lib.read(a['id']),state='研读中')
        with self.assertRaises(ValueError):self.call('Add',subject=f,body='长篇')
        with self.assertRaises(ValueError):self.direct('restore',folder='其他',ids=ids)
        self.decide(self.propose('restore',folder=f,ids=ids))
        self.assertFalse(self.call('Trash'))
        self.assertEqual(lib.read(a['id'])['versions'],a['versions'])
        self.assertEqual(lib.read(a['id'])['epoch'],3)
        self.assertEqual(shelf.paths(lib.read(b['id'])),['其他',f])
        self.assertEqual(len(self.call('List')['rows']),3)

    def test_stale_rejected_or_interrupted_batch_does_not_remove_rows(self):
        f='课程'
        a,b=[self.call('Add',subject=f,body=s) for s in ('甲','乙')]
        ids=[a['id'],b['id']]
        token=self.propose('delete',folder=f,ids=ids)
        self.update(b,notes='新批注')
        with self.assertRaises(ValueError):self.decide(token)
        self.assertFalse(self.call('Trash'))
        token=self.propose('delete',folder=f,ids=ids)
        commit=lib.commit
        def fail(row):
            if row['id']==b['id']:raise OSError('测试写入失败')
            return commit(row)
        with patch.object(lib,'commit',side_effect=fail),self.assertRaises(OSError):
            self.decide(token)
        self.assertEqual(lib.read(a['id']),a)
        self.assertFalse(self.call('Trash'))
        token=self.propose('delete',folder=f,ids=ids)
        self.call('Decide',token=token,session=self.sid,approve=False)
        self.assertEqual(len(self.call('List')['rows']),2)
        self.assertFalse(self.call('Trash'))

    def test_manual_removal_clears_dsh_read_grants(self):
        row=self.call('Add',subject='课程',body='测试正文')
        self.direct('read',folder='课程',ids=[row['id']])
        self.assertIn(row['id'],self.c.read)
        targets=[dict(folder='课程')]
        proposal=self.call('DeletePlan',targets=targets)
        self.call('Delete',targets=targets,token=proposal['token'])
        self.assertNotIn(row['id'],self.c.read)
        self.assertNotIn(row['id'],self.c.allowed)

    def test_manual_recovery_preserves_empty_folder_and_invalidates_old_source(self):
        import knowledge_study as study
        a=self.call('Add',subject='课程',body='教材')
        ref=shelf.citation(a)
        self.decide(self.propose('delete',folder='课程',ids=[a['id']]))
        self.assertEqual(self.call('List')['folders'][0]['path'],'课程')
        with self.assertRaises(ValueError):study.source(ref)
        self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(lib.read(a['id'])['state'],a['state'])
        with self.assertRaises(ValueError):study.source(ref)

    def test_filing_opt_in_only_comes_from_user_for_reviewed_watch(self):
        import knowledge_feeds as feeds
        import knowledge_rules as rules
        self.call('Folder',path='河口')
        self.call('Configure',config=feeds.DEFAULT,enabled=False)
        token=self.propose('watch',folder='河口',query='潮位',allowAuto=True,mode='auto')
        self.decide(token)
        self.assertEqual(rules.state()['groups'][0]['mode'],'candidate')
        token=self.propose('watch',folder='河口',query='潮位')
        p=self.call('Poll',session=self.sid)['pending']
        self.assertNotIn('raw',p)
        self.assertEqual(p['sources'],rules.state()['sources'])
        self.assertEqual(p['exclude'],feeds.config()['exclude'])
        self.call('Configure',config=dict(feeds.config(),exclude='水库'),enabled=False)
        with self.assertRaisesRegex(ValueError,'已有变化'):self.decide(token,allowAuto=True)
        self.assertEqual(rules.state()['groups'][0]['mode'],'candidate')
        self.decide(self.propose('watch',folder='河口',query='潮位'),allowAuto=True)
        self.assertFalse(self.call('Status')['enabled'])
        self.assertEqual(rules.state()['groups'][0]['mode'],'auto')
        self.decide(self.propose('watch',folder='河口',query='风力'),allowAuto=1)
        self.assertEqual(rules.state()['groups'][0]['mode'],'candidate')

    def test_tracking_requires_consent_and_keeps_the_schedule(self):
        import knowledge_feeds as feeds
        from test_knowledge_feeds import PAPER
        self.call('Folder',path='记忆')
        self.call('Configure',config=dict(feeds.DEFAULT,include='不匹配'),enabled=False)
        token=self.propose('watch',folder='记忆',query='Memory,记忆')
        self.assertFalse(feeds.config()['tracks'])
        self.decide(token)
        cfg=self.call('Status')['config']
        self.assertEqual(cfg['tracks'],{'记忆':'Memory,记忆'})
        self.assertFalse(self.call('Status')['enabled'])
        with patch('news_sources.download',return_value=PAPER):
            spec=next(feeds.specs(cfg))
            row,=feeds.candidates(spec,cfg)
            self.assertEqual(row['watched'],['记忆'])
            self.assertFalse(list(feeds.candidates(spec,dict(cfg,exclude='agent'))))
        with lib.writing():feeds.queue([row])
        self.assertEqual(self.call('Status')['counts'],{'记忆':1})
        self.assertFalse(self.call('List')['rows'])
        token=self.propose('unwatch',folder='记忆')
        self.call('Configure',config=dict(cfg,hours=6),enabled=False)
        with self.assertRaises(ValueError):self.decide(token)
        self.decide(self.propose('unwatch',folder='记忆'))
        self.assertFalse(feeds.config()['tracks'])
        self.assertEqual(len(self.call('Inbox')),1)
        with self.assertRaises(ValueError):
            self.call('Configure',config=cfg,seenTracks=cfg['tracks'],enabled=False)

    def test_pinned_session_wins_over_newer_history(self):
        data=native()
        self.web.focus=dialogue.restore(self.web.store,data)
        self.web.flush()
        dialogue.restore(self.web.store,native())
        self.web.flush()
        other=native_host.Web('knowledge',False,'http://127.0.0.1:18761')
        self.addCleanup(other.close)
        other.restore({})
        self.assertEqual(other.focus,data['id'])
        self.assertEqual(len(native_host.logs(other.store)),1)
        self.assertTrue(native_host.archive_path((other.disk/'primary.json').relative_to(desk.root())))
