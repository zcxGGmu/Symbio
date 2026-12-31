import json
from unittest.mock import patch

import engine
import knowledge as lib
import knowledge_clock as clock
import knowledge_daily as daily
import knowledge_digest as digest
import knowledge_feeds as feeds
import knowledge_library as shelf
import knowledge_suggestions as proposals
from test_knowledge import Store
from test_knowledge_daily import TODAY, OK, sample


class Suggestions(Store):
    def setUp(self):
        super().setUp()
        self.route=dict(info=dict(host='test',model='offline'))
        self.change=dict(source=1,target=1,paragraph=1,kind='补充',reason='说明方法的适用范围',
                         quote='We present a new method',text='这是一种可尝试的新方法。')
        def response(route,prompt):
            if prompt.startswith(digest.TASK):
                return json.dumps([dict(index=1,finding='研究问题',plain='通俗解读',value='改进共生',
                    experiment='在同一份资料上对照',limit='范围有限',next='还缺什么？',quote='We present a new method')])
            self.assertTrue(prompt.startswith(proposals.TASK))
            return json.dumps(dict(suggestions=[self.change]))
        for mock in (patch.object(lib,'now',return_value=TODAY+'T09:00:00+08:00'),
                     patch.object(engine,'profile',side_effect=lambda **kw:(self.route,kw['persona'])),
                     patch.object(engine,'run',side_effect=response)):
            self.remote=mock.start()
            self.addCleanup(mock.stop)
        self.call('Add',title='未授权资料',body='不应发送的私人材料')
        with lib.writing():
            source=lib.capture(dict(title='依据',body='第一份原文',coverage='摘要'))
            self.old=shelf.report(dict(folder='AI 前沿',title='已授权专题',body='确切观点 [1]\n\n旧稿第二段',
                                 sources=[shelf.citation(source)],anchors={}),'topic-test')
            self.a=dict(sample('World models',1,day=TODAY),author=daily.PRESETS[0])
            b=dict(sample('VLA sensors custom',2,day=TODAY),author='订阅 1',body='custom feed '*10)
            daily.publish([self.a,b],OK,daily.DEFAULTS)
            lib.write(lib.base()/'clock.json',dict(enabled=True))
            lib.write(lib.base()/digest.SETTINGS,dict(authorized=engine.digest('knowledgeDigest',{},self.route).hex(),
                                                     model='offline'))
        self.enable()

    def enable(self):
        self.call('SuggestConfigure',ids=[self.old['id']],enable=True)

    def waiting(self):
        q=self.call('SuggestQueue',day=TODAY)
        g,=q['groups']
        c,=g['changes']
        self.assertEqual(g['state'],'pending')
        return dict(id=g['id'],run=q['run'],day=TODAY,decision='approve',confirmed=True,
                    accept=[dict(id=c['id'],text='我校订过的段落。')])

    def test_digest_triggers_once_without_writing(self):
        before=self.call('List')['rows']
        digest.run(TODAY)
        digest.run(TODAY)
        proposals.after_digest(TODAY)
        self.assertEqual(self.remote.call_count,2)
        prompt=self.remote.call_args.args[1]
        for phrase in ('已授权专题','旧稿第二段','通俗解读','World models'):self.assertIn(phrase,prompt)
        for phrase in ('未授权资料','第一份原文','custom feed','VLA sensors custom','不应发送的私人材料'):
            self.assertNotIn(phrase,prompt)
        self.assertEqual(before,self.call('List')['rows'])
        status=self.call('Brief',day=TODAY)['suggestions']
        self.assertEqual(status['pending'],[dict(day=TODAY,count=1)])
        self.assertNotIn('authorized',status)
        self.assertFalse(self.call('SuggestQueue',day=TODAY,practice=True)['groups'])
        self.assertRaises(ValueError,self.call,'SuggestPreview',day=TODAY)

    def test_approval_rechecks_and_preserves_history(self):
        digest.run(TODAY)
        d=self.waiting()
        for bad in (dict(confirmed=False),dict(accept=[]),dict(run='stale'),
                    dict(accept=[dict(d['accept'][0],text='伪造标记 [3]')])):
            self.assertRaises(ValueError,self.call,'SuggestDecide',**dict(d,**bad))
        self.assertEqual(lib.read(d['id']),self.old)
        saved=self.call('SuggestDecide',**d)
        self.assertEqual(saved['version'],2)
        report=lib.read(d['id'])
        self.assertEqual(report['versions'][0],lib.version(self.old))
        v=lib.version(report)
        self.assertEqual(v['body'],'确切观点 [1]\n\n我校订过的段落。 [2]\n\n旧稿第二段')
        self.assertEqual(v['increment']['quotes'][0]['quote'],self.change['quote'])
        self.assertEqual(v['increment']['briefDay'],TODAY)
        self.assertEqual(lib.version(lib.read(v['sources'][1]['id']))['body'],self.a['body'])
        self.assertRaises(ValueError,self.call,'SuggestDecide',**d)
        self.assertFalse(self.call('SuggestStatus')['pending'])

    def test_suggested_source_remains_pending_in_other_folders(self):
        with lib.writing():feeds.queue([dict(self.a,watched=['AI 前沿','其他'])])
        digest.run(TODAY)
        self.call('SuggestDecide',**self.waiting())
        self.assertEqual(self.call('Inbox')[0]['watched'],['其他'])

    def test_stale_article_or_skipped_entry_cannot_be_approved(self):
        digest.run(TODAY)
        d=self.waiting()
        k=proposals.queue(TODAY)['groups'][0]['changes'][0]['key']
        self.call('BriefProcess',day=TODAY,key=k,mode='skip')
        self.assertRaises(ValueError,self.call,'SuggestDecide',**d)
        self.call('BriefProcess',day=TODAY,key=k,mode='restore')
        self.update(self.old,notes='新批注')
        self.assertRaises(ValueError,self.call,'SuggestDecide',**d)
        self.call('SuggestDecide',**dict(d,decision='dismiss'))
        self.assertEqual(lib.read(d['id'])['version'],1)
        self.assertFalse(self.call('SuggestStatus')['pending'])

    def test_failed_file_write_restores_report_and_removes_new_source(self):
        digest.run(TODAY)
        d=self.waiting()
        before=self.call('List')['rows']
        with patch.object(shelf,'save_changes',side_effect=OSError('disk')):
            self.assertRaises(OSError,self.call,'SuggestDecide',**d)
        self.assertEqual(self.call('List')['rows'],before)
        self.assertEqual(self.waiting(),d)
        self.assertEqual(lib.read(d['id']),self.old)

    def test_bad_excerpt_preserves_digest_and_does_not_retry(self):
        self.change['quote']='A fabricated quote'
        digest.run(TODAY)
        proposals.after_digest(TODAY)
        self.assertEqual(self.remote.call_count,2)
        self.assertTrue(daily.load(TODAY)['digest']['notes'])
        self.assertTrue(self.call('SuggestStatus')['error'])
        self.assertFalse(proposals.queue(TODAY)['groups'])
        self.assertEqual(lib.read(self.old['id']),self.old)

    def test_disable_empty_and_model_change(self):
        self.call('SuggestOff')
        digest.run(TODAY)
        self.enable()
        self.assertTrue(self.call('SuggestPreview',day='2026-12-30')['reason'])
        self.route['info']['host']='different'
        self.assertRaises(ValueError,self.call,'SuggestPreview',day=TODAY)
        self.assertEqual(self.remote.call_count,1)

    def test_manual_preview_and_recheck(self):
        self.call('SuggestOff')
        digest.run(TODAY)
        self.enable()
        plan=self.call('SuggestPreview',day=TODAY)
        self.assertEqual((plan['screened'],plan['available']),(1,1))
        self.assertEqual(self.remote.call_count,1)
        args=dict(day=TODAY,ticket=plan['ticket'],signature=plan['signature'])
        self.update(self.old,tags='changed')
        self.assertRaises(ValueError,self.call,'SuggestRun',**args)
        plan=self.call('SuggestPreview',day=TODAY)
        self.call('SuggestRun',day=TODAY,ticket=plan['ticket'],signature=plan['signature'])
        self.waiting()
        self.assertEqual(self.remote.call_count,2)

    def test_timer_can_finish_interrupted_dispatch_once(self):
        with patch.object(proposals,'after_digest'):digest.run(TODAY)
        with patch.object(feeds,'start'):
            clock.scheduled()
            clock.scheduled()
        self.assertEqual(self.remote.call_count,2)
        self.waiting()

    def test_no_work_if_article_or_authorization_changes_in_flight(self):
        def turn_off(*args,**kwargs):
            self.call('SuggestOff')
            return json.dumps(dict(suggestions=[self.change]))
        with patch.object(proposals,'after_digest'):digest.run(TODAY)
        self.remote.side_effect=turn_off
        proposals.after_digest(TODAY)
        self.assertFalse(self.call('SuggestStatus')['enabled'])
        self.assertFalse(proposals.queue(TODAY)['groups'])
        self.assertEqual(lib.read(self.old['id']),self.old)

    def test_no_recommendations_and_input_cap(self):
        with patch.object(proposals,'after_digest'):digest.run(TODAY)
        with lib.writing():
            daily.publish([dict(sample('World models '+str(i),i,day=TODAY),author=daily.PRESETS[0])
                           for i in range(3,24)],OK,daily.DEFAULTS)
        self.remote.side_effect=None
        self.remote.return_value='{"suggestions":[],"skipped":[{"source":1,"reason":"已覆盖"}]}'
        proposals.after_digest(TODAY)
        q=self.call('SuggestQueue',day=TODAY)
        self.assertGreater(q['available'],16)
        self.assertEqual(q['screened'],16)
        self.assertEqual(q['skipped'][0]['reason'],'已覆盖')
        self.assertFalse(self.call('SuggestStatus')['pending'])
        self.assertEqual(lib.read(self.old['id']),self.old)

    def test_review_expires_with_its_issue(self):
        digest.run(TODAY)
        self.waiting()
        with lib.writing():
            for i in range(1,32):daily.store(dict(day=f'2027-01-{i:02d}',items=[]))
            daily.publish([],OK,daily.DEFAULTS)
        self.assertFalse(proposals.queue_path(TODAY).exists())
        self.assertFalse(daily.path(TODAY).exists())
