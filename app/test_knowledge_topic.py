from pathlib import Path
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_topic as topic
import restore_backup
from test_knowledge import Store


class TopicReport(Store):
    def setUp(self):
        super().setUp()
        self.a=self.call('Add',title='第一篇',body='paper A',subject='Agent 架构',coverage='摘要')
        self.b=self.call('Add',title='第二篇',body='paper B',subject='Agent')
        self.options=dict(topic='Agent 架构',question='如何对照？',backend='local')

    def request(self,*rows,**extra):
        return dict(self.options,materials=[dict(id=r['id'],rev=r['rev']) for r in rows],**extra)

    def plan(self,*rows,**extra):
        d=self.request(*rows,**extra)
        p=self.call('TopicPreview',**d)
        return dict(d,signature=p['signature']),p

    def test_append_only_series_and_backup(self):
        d,p=self.plan(self.a)
        self.assertEqual(p['edition'],1)
        first=self.call('TopicSave',**d,body='第一版 [1]')
        with self.assertRaises(ValueError):self.call('TopicSave',**d,body='并行修改 [1]')
        d,p=self.plan(self.b)
        self.assertEqual(p['previous'],'第一版 [1]')
        self.assertEqual(p['edition'],2)
        self.assertEqual([s['marker'] for s in p['sources']],['[1]','[2]'])
        with self.assertRaises(ValueError):self.call('TopicSave',**d,body='漏了来源 [2]')
        second=self.call('TopicSave',**d,body='综合 [1] 与 [2]')
        self.assertEqual(second,dict(id=first['id'],version=2))
        data=restore_backup.restore(Path(desk.backup()['path']),desk.DATA/'restored')
        with patch.object(desk,'DATA',data):
            row=self.call('Read',id=second['id'])
            self.assertEqual(row['versions'][0]['body'],'第一版 [1]')
            self.assertEqual(row['topicSeries'],'Agent 架构')
            self.assertEqual(self.plan(self.a)[1]['edition'],3)

    def test_prior_edition_revocation_rebuild_and_independent_topics(self):
        d,_=self.plan(self.a)
        first=self.call('TopicSave',**d,body='不可再发 [1]')
        d,_=self.plan(self.b)
        self.update(self.a,state='已撤回')
        with self.assertRaises(ValueError):self.call('TopicSave',**d,body='过期 [1] [2]')
        with self.assertRaises(ValueError):self.plan(self.b)
        d,p=self.plan(self.b,restart=True)
        self.assertNotIn('不可再发',p['prompt'])
        self.assertEqual(self.call('TopicSave',**d,body='重写 [1]')['id'],first['id'])
        self.options['topic']='Agent'
        d,p=self.plan(self.b)
        self.assertEqual(p['edition'],1)
        self.assertNotEqual(self.call('TopicSave',**d,body='新版 [1]')['id'],first['id'])

    def test_preview_bound_to_choice_and_draft_does_not_publish(self):
        a=self.update(self.a,notes='private annotation')
        self.options['backend']='dsh'
        with patch.object(engine,'profile',return_value=({'info':{'model':'test'}},topic.ROLE)),\
             patch.object(engine,'run',return_value='## 方法\n新判断 [1]') as send:
            d,p=self.plan(a)
            self.assertIn('paper A',p['prompt'])
            for value in ('paper B','private annotation'):self.assertNotIn(value,p['prompt'])
            send.assert_not_called()
            body=self.call('TopicGenerate',**d,ticket=p['ticket'])['body']
            send.assert_called_once()
            self.assertEqual(body,'## 方法\n新判断 [1]')
            self.assertIsNone(topic.series('Agent 架构'))
            with self.assertRaises(ValueError):self.call('TopicGenerate',**d,ticket=p['ticket'])
            with self.assertRaises(ValueError):self.call('TopicSave',**dict(d,question='其他问题'),body=body)

    def test_codex_and_inflight_change(self):
        self.options['backend']='codex'
        with patch.object(engine,'preview',return_value={'ticket':'test'}) as preview:
            d,p=self.plan(self.a)
            self.assertEqual(preview.call_args.args[1]['backend'],'codex')
        def change(*args,**kw):
            self.update(self.a,state='已撤回')
            return 'draft [1]'
        with patch.object(engine,'generate',side_effect=change),self.assertRaises(ValueError):
            self.call('TopicGenerate',**d,ticket=p['ticket'])
        self.assertIsNone(topic.series('Agent 架构'))

    def test_original_pending_and_exact_marker(self):
        url='https://example.com/paper'
        row=self.call('Add',title='摘要',body='abstract',url=url,coverage='摘要')
        data=dict(url=url,body='first\n\nsecond',coverage='网页正文',title='原文',
                  origin=dict(illustrations=[],reader='HTML'))
        with patch('knowledge_web.original',return_value=data):
            result=self.call('TopicOriginal',id=row['id'],rev=row['rev'])
        self.assertEqual(result['pending'],2)
        pending=lib.read(row['id'])
        self.assertEqual(lib.version(pending)['body'],'abstract')
        active=self.update(pending,use=2)
        d,p=self.plan(active,self.a)
        self.assertIn('[1:s2]',p['prompt'])
        for body in ('错误 [1] [2]','未读 [1:s5] [2]','错号 [1:s1] [3]'):
            with self.assertRaises(ValueError):self.call('TopicSave',**d,body=body)
        saved=self.call('TopicSave',**d,body='来源 [1:s2] [2]')
        self.assertIn('1:s2',lib.version(lib.read(saved['id']))['anchors'])
        d,p=self.plan(self.b)
        with self.assertRaises(ValueError):self.call('TopicSave',**d,body='换段 [1:s1] [2] [3]')

    def test_no_silent_overwrite_or_report_recursion(self):
        d,p=self.plan(self.a,self.b)
        row=self.call('TopicSave',**d,body='两份 [1] [2]')
        with self.assertRaises(ValueError):self.plan(lib.read(row['id']))
        d,p=self.plan(self.a)
        self.update(lib.read(row['id']),star=True)
        with self.assertRaises(ValueError):self.call('TopicSave',**d,body='过期 [1] [2]')
        with self.assertRaises(ValueError):self.plan(self.a,self.a)
        with self.assertRaises(ValueError):self.plan(self.a,practice=True)
