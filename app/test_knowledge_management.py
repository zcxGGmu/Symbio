"""Both knowledge adapters share the same user-approved management operations."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import subprocess
import threading
import time
import unittest

from unittest.mock import patch
from ai_providers import knowledge as provider
import knowledge_library
from test_knowledge import Store
from test_knowledge_session import SessionBase


class ToolParity(Store):
    @unittest.skipUnless(shutil.which('node'), 'Node is required to load the DSH schema')
    def test_tools_match_except_specialized_research(self):
        bridge=Path(__file__).with_name('knowledge-tool.cjs')
        script="require(process.argv[1]).apply({tools:{register:t=>console.log(JSON.stringify(t.parameters.properties))}})"
        schema=json.loads(subprocess.check_output([shutil.which('node'),'-e',script,str(bridge)]))
        self.assertEqual(set(schema['action']['enum'])-{'vision','audit'},set(provider.ACTIONS))
        self.assertEqual(set(schema),set(provider.SCHEMA['properties']))

    def setUp(self):
        super().setUp()
        self.key=self.call('Add',title='第一份',body='原文',subject='研究')['id']
        self.outside=self.call('Add',title='另一份',body='私人资料',subject='其他')['id']
        self.call('Folder',path='研究/空')
        self.event=threading.Event()
        self.tool=provider.KnowledgeTool(provider.scope(dict(folder='研究'))[0],self.event)
        self.addCleanup(self.event.set)

    def ask(self,action,**kw):
        return self.tool(dict(action=action,plan='整理',**kw))

    def approve(self,action,**kw):
        with ThreadPoolExecutor(1) as pool:
            job=pool.submit(self.ask,action,**kw)
            try:
                for _ in range(150):
                    if job.done():self.fail(str(job.result()))
                    p=self.tool.handle(dict(op='knowledgePoll',session=provider.SESSION))['pending']
                    if p:break
                    time.sleep(.01)
                self.assertEqual(p['action'],'collect' if action=='inspect' else action)
                self.tool.handle(dict(op='knowledgeDecide',session=provider.SESSION,token=p['token'],approve=True))
                return job.result(timeout=3)
            except Exception:
                self.event.set()
                raise

    def test_resume_from_new_session_without_private_judgment(self):
        import knowledge_research as research
        self.call('ResearchSave',**research.destination('研究'),title='记忆研究',question='如何处理冲突',confirm=True)
        t=research.topics()[0]
        scope=dict(series=t['series'],folder=t['folder'],topicRev=t['rev'])
        s=self.call('ProgressRead',**scope)
        self.call('ProgressSave',**scope,signature=s['signature'],nextStep='冲突测试',judgment='仅本人',confirm=True)
        self.approve('recordResearch',body='已完成初筛')
        self.tool=provider.KnowledgeTool(provider.scope(dict(folder='研究'))[0],self.event)
        result=self.approve('resumeResearch')
        self.assertIn('已完成初筛',result['context'])
        self.assertIn('冲突测试',result['context'])
        self.assertNotIn('仅本人',str(result))
        self.assertFalse(self.tool.channel.operations)
        self.assertEqual(self.call('ProgressRead',**scope)['entry']['judgment'],'仅本人')
        self.assertIn('error',self.ask('resumeResearch',folder='其他'))

    def test_plan_is_only_a_proposal_and_does_not_grant_reads(self):
        before=self.call('List')['rows']
        steps=[dict(source='papers:Agent memory',sub='证据')]
        reply=self.approve('planResearch',title='记忆研究',body='评估',folder='新目录',steps=steps,report=True)
        self.assertEqual(self.call('PlanRead',id=reply['planId'])['phase'],'ready')
        self.assertEqual(self.tool.channel.operations[-1]['planId'],reply['planId'])
        self.assertEqual(before,self.call('List')['rows'])
        self.assertNotIn('新目录',self.tool.channel.directories)
        self.assertIn('error',self.ask('planResearch',steps=steps,approve=True))

    def test_link_move_and_tracking(self):
        for action in ('move','link','versions','useVersion'):
            self.assertIn('error',self.ask(action,target=self.outside,folder='研究'))
        self.approve('link',target=self.key,folder='其他')
        self.assertEqual(knowledge_library.paths(self.call('Read',id=self.key)),['研究','其他'])
        self.assertNotIn('其他',str(self.ask('list')))
        self.approve('move',target=self.key,folder='研究/空')
        self.assertEqual(self.call('Read',id=self.key)['subject'],'研究 / 空')
        self.assertEqual(self.ask('read',ids=[self.key])['items'][0]['text'],'原文')
        self.assertIn('error',self.ask('watch',folder='其他',query='科技'))
        self.assertTrue(self.approve('watch',folder='研究',query='Agent')['tracking'])
        self.assertTrue(self.approve('unwatch',folder='研究')['tracking'])

    def test_move_from_manually_entered_compact_path(self):
        row=self.call('Add',title='观察',body='记录',subject='研究/空')
        self.tool=provider.KnowledgeTool(provider.scope(dict(folder='研究/空'))[0],self.event)
        self.approve('move',target=row['id'],folder='其他')
        self.assertEqual(self.call('Read',id=row['id'])['subject'],'其他')

    def test_reimport_updates_only_the_previously_authorized_revision(self):
        url='https://example.org/record'
        row=self.call('Add',subject='研究',title='观察',body='已核对正文',url=url)
        self.tool=provider.KnowledgeTool(provider.scope(dict(folder='研究'))[0],self.event)
        page=dict(title='记录',author='站点',kind='文章',coverage='节选',body='新版本',url=url)
        with patch('knowledge_web.original',return_value=page):
            self.approve('inspect',url=url,folder='其他')
        self.assertEqual(self.ask('list')['total'],2)
        self.assertEqual(self.ask('read',ids=[row['id']])['items'][0]['text'],'已核对正文')
        self.assertNotIn(self.outside,self.tool.grants)

    def test_trash_requires_consent_and_restore_never_grants_old_body(self):
        self.assertIn('error',self.ask('delete',folder='研究',ids=[self.outside]))
        self.assertIn('error',self.ask('trash',folder='其他'))
        self.approve('delete',folder='研究',ids=[self.key])
        self.assertIn('error',self.ask('read',ids=[self.key]))
        self.assertIn('error',self.ask('restore',folder='研究',ids=[self.key]))
        view=self.approve('trash',folder='研究')
        self.assertEqual(view['items'],[dict(id=self.key,title='第一份')])
        self.approve('restore',folder='研究',ids=[self.key])
        self.assertNotIn(self.key,self.tool.grants)
        self.assertIn('第一份',[r['title'] for r in self.call('List')['rows']])

    def test_read_report_revise_and_switch(self):
        self.ask('read',ids=[self.key])
        args=dict(folder='研究',title='结论',ids=[self.key],body='第一版 [1]')
        key=self.approve('report',**args)['id']
        self.assertIn('error',self.ask('revise',target=key,**args))
        self.ask('read',ids=[key])
        args['body']='第二版 [1]'
        self.assertEqual(self.approve('revise',target=key,**args)['version'],2)
        self.assertEqual(self.ask('versions',target=key),dict(current=2,pending=0,total=2))
        self.assertEqual(self.approve('useVersion',target=key,version=1)['version'],1)
        self.assertIn('error',self.ask('read',ids=[key]))


class Versions(SessionBase):
    def test_change_requires_approval_and_same_revision(self):
        row=self.call('Add',subject='资料',title='旧版',body='材料')
        row=self.update(row,body='第二版',title='更新',coverage='节选')
        self.assertEqual(self.direct('versions',target=row['id'])['current'],2)
        token=self.propose('useVersion',target=row['id'],version=1)
        self.update(row,tags='同时修改')
        with self.assertRaises(ValueError):self.decide(token)
        self.assertEqual(self.call('Read',id=row['id'])['version'],2)
