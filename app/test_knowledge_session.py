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
