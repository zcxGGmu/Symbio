"""Exercise the real ticket checks and local commits with isolated transport."""
import json
from unittest.mock import patch

import desk
import engine
import invest_store as store
from ai_mock import mock_text
from test_invest_ai import answer
from test_invest_evidence import AnnualFixture


class StepFixture(AnnualFixture):
    def preview(self,r=None,**kw):
        if r:
            return self.call('StepPreview',r,**kw)
        return desk.action(dict(self.args,op='investStepPreview',**kw))

    def confirm(self,p,**kw):
        return self.call('StepGenerate',p['run'],**dict({'ticket':p['ticket']},**kw))

    def retry(self,p):
        return self.preview(self.call('RunResume',self.read(p['run'])))


class Authorization(StepFixture):
    def test_company_optional_scope(self):
        self.annual()
        for bad in (['counter'],['peers','peers'],None):
            with self.assertRaises(ValueError):
                self.start(task='公司深度研究',options=bad)
        with mock_text(answer()):
            p=self.preview(task='公司深度研究',options=['peers','receipts'])
            self.assertEqual(len(p['run']['plan']['agenda']),6)
            r=p['run']
            p2=self.preview(task='公司深度研究',options=['receipts'],requestId='next-plan',
                            replaces=r['id'],revision=r['revision'])
            agenda=p2['run']['plan']['agenda']
            self.assertEqual(len(agenda),5)
            self.assertEqual(agenda[2]['requires'],['statements'])
            self.assertNotIn('同行',p2['prompt'])
            with self.assertRaises(ValueError):
                self.confirm(p)
            self.assertTrue(self.confirm(p2)['run'])
        with mock_text(json.dumps(
                dict(json.loads(answer()),finding=dict(text='同行排名靠前',refs=['E1'])))):
            with self.assertRaises(ValueError):
                self.confirm(self.preview(task='公司深度研究',options=[],requestId='bad-answer'))

    def test_selected_material_scope_and_single_confirmation(self):
        self.annual()
        item=self.args['items'][1]
        with mock_text(answer(item['id'])) as send:
            p=self.preview(selection=[item['id']],items=[item])
            send.assert_not_called()
            self.assertNotIn('收盘快照',p['prompt'])
            self.assertNotIn('locator',p['prompt'])
            self.assertNotIn(self.doc['digest'],p['prompt'])
            self.assertEqual(p['runtime']['model'],'fixture')
            for bad in (dict(ticket=''), dict(prompt='wrong'),
                        dict(private=True),dict(practice=True),dict(code='00700.HK')):
                with self.assertRaises(ValueError):
                    self.confirm(p,**bad)
            send.assert_not_called()
            doc=self.confirm(p)
            self.assertEqual(doc['items'],[item])
            self.assertEqual(doc['result']['figure']['pins']['net']['page'],86)
            self.assertEqual(send.call_args.args[1],p['prompt'])
            self.assertEqual(self.research()['history'],[doc])
            r=self.read(p['run'])
            self.assertEqual(r['review'],doc['id'])
            self.assertEqual((r['done'],r['budget']['calls']),(3,1))
            with self.assertRaises(ValueError):
                self.confirm(p)
            send.assert_called_once()
            with store.connect() as db:
                self.assertNotIn(p['ticket'],str([x[0] for x in db.execute('SELECT payload FROM notes')]))

    def test_edit_revoke_expiry_and_route_change(self):
        with mock_text(answer()) as send:
            a=self.preview()
            r=a['run']
            b=self.preview(requestId='changed-02',question='修改问题',replaces=r['id'],revision=r['revision'])
            self.call('RunRevoke',b['run'])
            for p in (a,b):
                with self.assertRaises(ValueError):
                    self.confirm(p)
            c=self.preview(self.read(b['run']))
            with patch.object(engine.time,'monotonic',return_value=10**15):
                with self.assertRaises(ValueError):
                    self.confirm(c)
            d=self.retry(c)
            with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'changed'}},'')):
                with self.assertRaises(ValueError):
                    self.confirm(d)
            send.assert_not_called()
            self.assertEqual(self.read(d['run'])['budget']['calls'],0)
            with patch.object(engine,'scoped_profile',side_effect=ValueError('sensitive diagnostic')):
                off=self.retry(d)
            self.assertIsNone(off['ticket'])
            self.assertNotIn('sensitive',str(off))

    def test_busy_timeout_retry_and_limit(self):
        with mock_text(answer()) as send:
            p=self.preview(limit=2)
            with engine.mutex,self.assertRaisesRegex(ValueError,'未排队'):
                self.confirm(p)
            self.assertEqual(self.read(p['run'])['budget']['remaining'],2)
            send.assert_not_called()
            q=self.retry(p)
            send.side_effect=TimeoutError('private diagnostic')
            with self.assertRaisesRegex(ValueError,'超时'):
                self.confirm(q)
            with self.assertRaises(ValueError):
                self.confirm(q)
            send.side_effect=None
            send.return_value='{"findings":[]}'
            t=self.retry(q)
            self.assertTrue(self.confirm(t)['empty'])
            r=self.read(t['run'])
            self.assertNotIn('diagnostic',str(r))
            self.assertEqual([a['status'] for a in r['attempts']],['busy','timeout','empty'])
            self.assertEqual(r['steps'][0],p['run']['steps'][0])
            self.assertEqual(r['budget']['remaining'],0)
            with self.assertRaisesRegex(ValueError,'额度'):
                self.retry(t)
            self.assertEqual(send.call_count,2)
            self.assertFalse(self.research()['history'])

    def test_reject_untrusted_results(self):
        with mock_text(answer()) as send:
            for i,change in enumerate([None,dict(page=86),dict(text='收盘 888 元'),
                                       dict(text='00700.HK'),dict(refs=['E8']),dict(text='合并净利润')]):
                raw=json.loads(answer())
                if change:
                    raw['finding'].update(change)
                send.return_value=json.dumps(raw) if change else ''
                p=self.preview(requestId='invalid-'+str(i))
                with self.assertRaisesRegex(ValueError,'结构或证据'):
                    self.confirm(p)
                self.assertEqual(self.read(p['run'])['error'],'invalid')
            self.assertFalse(self.research()['history'])

    def test_ambiguous_or_corrupt_reply_is_retryable(self):
        duplicate=answer().replace('"refs":', '"refs":["E99"],"refs":',1)
        for n,reply in enumerate([duplicate,'{"ask":"覆盖",'+answer()[1:],
                                  json.dumps(dict(json.loads(answer()),ask='\ud800')),
                                  '['*1200+']'*1200]):
            with self.subTest(n=n),mock_text(reply) as send:
                p=self.preview(requestId='malformed-'+str(n))
                with self.assertRaisesRegex(ValueError,'结构或证据'):
                    self.confirm(p)
                r=self.read(p['run'])
                self.assertEqual((r['status'],r['error'],r['done']),('failed','invalid',1))
                self.assertEqual(r['steps'][0],p['run']['steps'][0])
                send.assert_called_once()
        self.assertFalse(self.research()['history'])

    def test_reject_nonfinite_model_values_even_in_lists(self):
        from investment import model_json
        for value in ('NaN','Infinity','-Infinity','1e999'):
            with self.subTest(value=value),self.assertRaises(ValueError):
                model_json('[{"value":'+value+'}]')

    def test_network_loss_then_explicit_retry(self):
        with mock_text(answer()) as send:
            p=self.preview(limit=2)
            send.side_effect=ConnectionError('offline-private-detail')
            with self.assertRaises(ValueError) as err:
                self.confirm(p)
            r=self.read(p['run'])
            self.assertEqual((r['status'],r['budget']['calls']),('failed',1))
            self.assertNotIn('offline-private-detail',str(err.exception)+str(r))
            with self.assertRaises(ValueError):
                self.confirm(p)
            self.assertFalse(self.research()['history'])
            send.side_effect=None
            result=self.confirm(self.retry(p))
            self.assertEqual(self.research()['history'],[result])
            self.assertEqual(send.call_count,2)

    def test_concurrent_confirm_cancel_and_late_reply(self):
        import threading
        from concurrent.futures import ThreadPoolExecutor
        started,release=threading.Event(),threading.Event()
        def transport(*args):
            started.set()
            if not release.wait(5):
                raise TimeoutError()
            return answer()
        with mock_text(answer()) as send,ThreadPoolExecutor(max_workers=1) as worker:
            p=self.preview()
            send.side_effect=transport
            future=worker.submit(self.confirm,p)
            try:
                self.assertTrue(started.wait(5))
                with self.assertRaises(ValueError):
                    self.confirm(p)
                cancelled=self.call('RunCancel',self.read(p['run']))
                self.assertEqual(cancelled['status'],'cancelled')
            finally:
                release.set()
            self.assertTrue(future.result(timeout=5)['stopped'])
            self.assertEqual(cancelled,self.read(p['run']))
            self.assertFalse(self.research()['history'])
            send.assert_called_once()

    def test_pause_then_publish_once_and_cancel_late(self):
        with mock_text(answer()) as send:
            for op in ('Pause','Cancel','Revoke'):
                p=self.preview(requestId='control-'+op)
                def control(*args):
                    self.call('Run'+op,self.read(p['run']))
                    return answer()
                send.side_effect=control
                result=self.confirm(p)
                if op=='Pause':
                    r=result['run']
                    self.assertTrue(result['paused'])
                    self.assertFalse(self.research()['history'])
                    self.assertEqual(r['done'],2)
                    finished=self.call('RunResume',r)
                    self.assertEqual(finished['done'],3)
                    self.assertEqual(self.research()['history'][0]['id'],finished['review'])
                    send.assert_called_once()
                else:
                    self.assertTrue(result['stopped'])
                    self.assertEqual(result['run']['status'],'cancelled')
                self.assertEqual(len(self.research()['history']),1)

    def test_material_or_route_change_before_and_during(self):
        with mock_text(answer()) as send:
            p=self.preview()
            with patch('invest_ai.compose',side_effect=ValueError('updated')):
                with self.assertRaises(ValueError):
                    self.confirm(p)
            send.assert_not_called()
            p=self.preview(self.read(p['run']))
            def alter(*args):
                engine.model_selection.resolve.side_effect=lambda:dict(info={'model':'other'},patch=[])
                return answer()
            send.side_effect=alter
            with self.assertRaises(ValueError):
                self.confirm(p)
            q=self.retry(p)
            def update(*args):
                with store.connect() as db:
                    db.execute('UPDATE prices SET close=15 WHERE code=?',(self.code,))
                return answer()
            send.side_effect=update
            with self.assertRaises(ValueError):
                self.confirm(q)
            self.assertEqual(self.read(q['run'])['error'],'expired')
            self.assertFalse(self.research()['history'])

    def test_intent_prompts_and_private_routes(self):
        import invest_ai
        with mock_text(answer()) as send:
            for i,(task,focus) in enumerate(invest_ai.FOCUS.items()):
                p=self.preview(requestId='intent-0'+str(i),task=task)
                self.assertIn(focus,p['prompt'])
                self.assertEqual(p['run']['task'],task)
            for task in ('组合复核','假设验证','其他'):
                with self.assertRaises(ValueError):
                    self.preview(task=task)
            send.assert_not_called()

    def test_progress_identifies_real_artifacts_and_gaps(self):
        self.annual()
        with mock_text(answer('E2')) as send:
            p=self.preview(task='财报精读')
            r=p['run']
            self.assertEqual(r['done'],1)
            self.assertIn('未发送财报原文',r['gaps'][0])
            self.assertEqual(len(r['metrics']),4)
            def inspect(*args):
                active=self.read(r)
                self.assertTrue(active['inFlight'])
                self.assertNotIn('answer',active)
                self.assertEqual(active['attempts'][-1]['route']['model'],'fixture')
                return answer('E2')
            send.side_effect=inspect
            doc=self.confirm(p)
            result=self.read(r)
            self.assertEqual(result['answer'],doc)
            self.assertEqual(result['done'],3)
            self.assertEqual(result['steps'][0],r['steps'][0])
            self.assertEqual(result['metrics'],r['metrics'])
            self.assertEqual(self.read(r),result)
            send.assert_called_once()
