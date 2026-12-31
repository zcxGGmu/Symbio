"""Long-running questions, explicit creation, backup and stable report identity."""
from pathlib import Path
from unittest.mock import patch
import threading
from concurrent.futures import ThreadPoolExecutor
import time

import desk
import knowledge as lib
import knowledge_research as research
import knowledge_library as shelf
import restore_backup
from ai_providers import knowledge as provider
from test_knowledge_session import SessionBase
from test_knowledge import Store


class Research(Store):
    def setUp(self):
        super().setUp()
        self.info=dict(title='测站追踪',question='风力与潮位有关吗？',folder='河口',confirm=True,
                       facets=['风力','潮位'],due='2027-01-01')

    def create(self):
        return self.call('ResearchSave',**self.info,createFolder=True)

    def test_local_progress_follows_identity_and_detects_material_changes(self):
        t=self.create()
        args=dict(series='custom-'+t['id'],topicRev=t['rev'],folder='河口')
        def read():return self.call('ProgressRead',**args)
        sig=read()['signature']
        self.call('ProgressSave',**args,confirm=True,signature=sig,stage='实验验证',questions='潮位变化？',
                  conclusions='需补证据',nextStep='追加风力',judgment='个人偏好')
        with self.assertRaises(ValueError):self.call('ProgressSave',**args,confirm=True,signature=sig)
        with self.assertRaises(ValueError):self.call('ProgressRead',**args,practice=True)
        old=read()
        self.call('Add',subject='河口/一组',title='风力',body='潮位与风力')
        with self.assertRaises(ValueError):self.call('ProgressResume',**args,signature=old['signature'])
        latest=read()
        self.assertTrue(latest['stale'])
        self.assertIn('材料 1 份',latest['text'])
        self.assertIn('正文仅命中一份',latest['text'])
        self.assertNotIn('个人偏好',latest['text'])
        data=restore_backup.restore(Path(desk.backup()['path']),desk.DATA/'restored')
        with patch.object(desk,'DATA',data):self.assertEqual(read()['entry'],latest['entry'])
        self.call('ResearchSave',**dict(t,folder='新目录',createFolder=True,confirm=True))
        args.update(topicRev=2,folder='新目录')
        self.assertFalse(read()['local'])
        self.assertNotIn('追加风力',read()['text'])

    def test_lifecycle_and_restore(self):
        t=self.create()
        self.assertFalse(self.call('ResearchList',practice=True)['topics'])
        with self.assertRaises(ValueError):self.create()
        self.assertEqual(research.resolve('custom-'+t['id'])['folder'],'河口')
        renamed=dict(t,title='潮位研究',folder='河口',confirm=True)
        u=self.call('ResearchSave',**renamed)
        with self.assertRaises(ValueError):self.call('ResearchSave',**renamed)
        self.call('ResearchSave',id=u['id'],rev=u['rev'],toggle=True,confirm=True)
        with self.assertRaises(ValueError):research.resolve('custom-'+t['id'])
        rows=research.topics()
        self.assertTrue(rows[0]['archived'])
        data=restore_backup.restore(Path(desk.backup()['path']),desk.DATA/'restored')
        with patch.object(desk,'DATA',data):self.assertEqual(research.topics(),rows)
        self.assertFalse(self.call('List')['rows'])

    def test_implicit_directory_and_report_versions(self):
        a=self.call('Add',subject='河口/一组',title='风速',body='上午风速较大。')
        b=self.call('Add',subject='上游',title='对照',body='上游无风。')
        self.call('ResearchSave',**self.info,member=a['id'])
        t=research.topics()[0]
        args=dict(topic=t['series'],backend='local',question=t['question'],materials=[dict(id=a['id'],rev=a['rev'])])
        preview=self.call('TopicPreview',**args)
        self.assertNotIn('上游无风',preview['prompt'])
        self.assertEqual(preview['folder'],'河口')
        v1=self.call('TopicSave',**args,signature=preview['signature'],body='暂不能确定 [1]')
        self.assertEqual(lib.read(v1['id'])['subject'],'河口')
        args['materials']=[dict(id=b['id'],rev=b['rev'])]
        stale=self.call('TopicPreview',**args)
        self.call('ResearchSave',**dict(t,title='更新后的研究名称',confirm=True))
        with self.assertRaises(ValueError):self.call('TopicSave',**args,signature=stale['signature'],body='修改 [1] [2]')
        fresh=self.call('TopicPreview',**args)
        v2=self.call('TopicSave',**args,signature=fresh['signature'],body='两地风速有别 [1] [2]')
        self.assertEqual(v2,dict(id=v1['id'],version=2))

    def test_trashed_series_can_only_be_resumed_after_restore(self):
        self.create()
        t=research.topics()[0]
        a=self.call('Add',subject='河口',title='站点',body='记录')
        args=dict(topic=t['series'],question=t['question'],backend='local',materials=[dict(id=a['id'],rev=a['rev'])])
        p=self.call('TopicPreview',**args)
        saved=self.call('TopicSave',**args,signature=p['signature'],body='记录 [1]')
        def change(op):
            with lib.writing():
                shelf.apply_change(dict(action=op,folder='河口',changes=shelf.change_plan(op,'河口',[saved['id']])))
        change('delete')
        with self.assertRaisesRegex(ValueError,'回收站'):self.call('TopicPreview',**args)
        change('restore')
        self.assertEqual(self.call('TopicPreview',**args)['edition'],2)

    def test_recreated_folder_does_not_inherit_question(self):
        t=self.create()
        with lib.writing():lib.write(lib.base()/'folders.json',[])
        self.call('Folder',path='河口')
        self.assertFalse(research.topics()[0]['folder'])
        with self.assertRaises(ValueError):research.resolve('custom-'+t['id'])

    def test_consent_validation_and_rollback(self):
        for patch_data in [dict(confirm=False),dict(title=' '),dict(facets=['x','X']),dict(due='2026-02-31')]:
            with self.assertRaises(ValueError):
                self.call('ResearchSave',**dict(self.info,createFolder=True,**patch_data))
        write=lib.write
        def fail(path,data):
            if path.name=='research.json':raise OSError('offline')
            return write(path,data)
        with patch.object(lib,'write',side_effect=fail),self.assertRaises(OSError):self.create()
        self.assertFalse(shelf.folders())
        self.assertFalse(research.topics())


class ResearchChat(SessionBase):
    def test_both_backends_require_approval_without_authorizing_reads(self):
        self.call('Folder',path='河口')
        args=dict(title='连续观测',folder='河口',body='水位规律是什么？')
        token=self.propose('research',**args)
        self.assertFalse(research.topics())
        self.decide(token)
        self.assertEqual(research.topics()[0]['question'],args['body'])
        cancel=threading.Event()
        tool=provider.KnowledgeTool(provider.scope({})[0],cancel)
        with ThreadPoolExecutor(1) as pool:
            try:
                future=pool.submit(tool,dict(args,title='潮汐研究',action='research',plan='记录问题'))
                for _ in range(150):
                    p=tool.handle(dict(op='knowledgePoll',session=provider.SESSION))['pending']
                    if p:break
                    time.sleep(.01)
                self.assertEqual(p['question'],args['body'])
                tool.handle(dict(op='knowledgeDecide',session=provider.SESSION,token=p['token'],approve=True))
                self.assertEqual(future.result(timeout=2)['research'],research.topics()[0]['id'])
            finally:cancel.set()
        self.assertFalse(tool.grants)
        self.assertEqual(tool.channel.operations[0]['title'],'潮汐研究')
