"""Remote routing regressions with synthetic records and no network calls."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import desk
import engine
import dsh_route

class Remote(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base=Path(tmp.name)
        self.home=base/'desktop'
        (self.home/'profiles'/'desktop').mkdir(parents=True)
        (self.home/'.credentials.yaml').write_text('fake-credential-never-open')
        self.cli=base/'dsh'
        self.cli.touch()
        for obj,key,new in [(desk,'DATA',base/'data'),(dsh_route,'DESKTOP',self.home),(dsh_route,'DSH',self.cli)]:
            p=patch.object(obj,key,new)
            p.start()
            self.addCleanup(p.stop)
        self.write()
        p=patch.object(engine,'run',return_value='测试结果')
        self.run_model=p.start()
        self.addCleanup(p.stop)
    def write(self,host='https://models.example.com/v1',model='v4'):
        default={'provider':'example','model':model,'reasoningEffort':'high'}
        provider={'api':'openai-completions','apiKeyEnv':'EXAMPLE_KEY','baseURL':host,
                  'models':[{'id':model},{'id':'unused'}],'headers':{'private':'fake-secret'}}
        entries=[dict(id='agent-default-model',config=default),
                 dict(id='llm-pi-ai',config={'providers':{'example':provider,'unused':{'apiKey':'no'}}})]
        (self.home/'profiles/desktop/cordis.patch.yml').write_text(json.dumps(entries))
    def card(self,scene='review',accepted=False):
        s=desk.SCENES[scene]
        return desk.action(dict(op='save',scene=scene,step=s['steps'][0],title='本轮选中的任务',
               fields=['素材甲','','',''],source='/private/test/不可发送',
               state='已验收' if accepted else '进行中',text='成果' if accepted else '',
               proof='验收依据' if accepted else '',checks=list(range(len(s['checks']))) if accepted else []))
    def test_all_scenes(self):
        for key in desk.SCENES:
            with self.subTest(key=key):
                t=self.card(key)
                p=desk.action(dict(t,op='preview'))
                self.assertNotIn('不可发送',p['prompt'])
                self.assertIn(desk.SCENES[key]['name'],p['prompt'])
                d=desk.action(dict(t,op='draft',ticket=p['ticket']))
                self.assertEqual(d['lastRun']['model'],'v4')
                self.assertEqual(d['state'],'待验收')
        self.assertEqual(self.run_model.call_count,len(desk.SCENES))
    def test_no_ticket(self):
        with self.assertRaises(ValueError):desk.action(dict(self.card(),op='draft'))
        self.run_model.assert_not_called()
    def test_route_changed(self):
        t=self.card()
        p=desk.action(dict(t,op='preview'))
        self.write('https://another.example.com/v1')
        with self.assertRaises(ValueError):desk.action(dict(t,op='draft',ticket=p['ticket']))
        self.run_model.assert_not_called()
    def test_changed_input_or_context(self):
        t=self.card()
        v=desk.action(dict(t,op='preview'))
        with self.assertRaises(ValueError):
            engine.generate(v['prompt']+'更多内容',context=desk.run_context('draft',[t]),ticket=v['ticket'],trace={})
        self.run_model.assert_not_called()
    def test_one_use_even_if_remote_failed(self):
        t=self.card()
        p=desk.action(dict(t,op='preview'))
        self.run_model.side_effect=ValueError('timeout')
        for _ in range(2):
            with self.assertRaises(ValueError):desk.action(dict(t,op='draft',ticket=p['ticket']))
        self.assertEqual(self.run_model.call_count,1)
        self.assertEqual(desk.read('任务',t['id'])['rev'],t['rev'])
    def test_reflection_is_previewed(self):
        t=self.card(accepted=True)
        args=dict(sources=[desk.pointer(t)])
        with self.assertRaises(ValueError):desk.action(dict(args,op='reflect'))
        v=desk.action(dict(args,op='previewReflect'))
        self.assertIn('验收依据',v['prompt'])
        self.assertNotIn('不可发送',v['prompt'])
        self.run_model.assert_not_called()
        desk.action(dict(args,op='reflect',ticket=v['ticket']))
        self.assertEqual(self.run_model.call_args.args[1],v['prompt'])
        self.assertFalse(desk.snapshot()['memories'])
    def account(self,*extras):
        path=self.home/'profiles/desktop/cordis.patch.yml'
        entries=json.loads(path.read_text())
        entries[0]['config']={'provider':'deepseek-account','model':'deepseek-flash','reasoningEffort':'high'}
        path.write_text(json.dumps(entries+list(extras)))

    def test_account_route_is_scoped_for_all_scenes_and_headless(self):
        import native_host
        self.account()
        core,_=engine.profile()
        self.assertEqual(core['info'],dict(configured=True,provider='deepseek-account',
            model='deepseek-flash',host='api.deepseek.com',reasoningEffort='high'))
        web=dsh_route.web('/fake/session-root')
        profiles=[core['patch'], web['patch']]
        for scene in desk.SCENES:
            info,items=native_host.make_route(scene,self.home,self.home,'http://127.0.0.1:18761','','')
            self.assertEqual(info,core['info'])
            profiles.append(items)
        for items in profiles:
            with self.subTest(scope=items[1]['insert'][0]['id']):
                plugins={i['id']:i for i in items if 'id' in i}
                self.assertNotIn('credentials',plugins)
                creds=items[1]['insert'][0]
                self.assertEqual(creds['config'],{'path':str(self.home/'.credentials.yaml')})
                scope=creds['isolate']['credentials']
                self.assertTrue(scope)
                for key in ['deepseek-account','authorization','deepseek-auth','llm-deepseek-account']:
                    self.assertFalse(plugins[key]['disabled'])
                    self.assertEqual(sum(i.get('id')==key for i in items),1)
                for key in ['authorization','deepseek-account']:
                    self.assertEqual(plugins[key]['isolate']['credentials'],scope)
                    self.assertEqual(plugins[key]['isolate']['authorization'],scope)
                for key in ['deepseek-account','deepseek-auth','llm-deepseek-account']:
                    self.assertEqual(plugins[key]['isolate']['deepseekAccount'],scope)
                for key in ['deepseek-auth','llm-deepseek-account']:
                    self.assertEqual(plugins[key]['isolate']['deepseekAuth'],scope)
                self.assertEqual(plugins['llm-deepseek-account']['config']['baseURL'],
                                 'https://api.deepseek.com/anthropic')
                for key in ['llm-pi-ai','llm-deepseek','session-log-deepseek','web-deepseek-api']:
                    self.assertTrue(plugins[key]['disabled'])
                for private in ('fake-credential-never-open','EXAMPLE_KEY','fake-secret','models.example.com'):
                    self.assertNotIn(private,json.dumps(items))
        self.assertNotIn('.credentials',json.dumps(desk.snapshot()))
        self.run_model.assert_not_called()

    def test_account_never_switches_provider_or_forwards_endpoint_overrides(self):
        for entry in [dict(id='llm-deepseek-account',disabled=True),
                      dict(id='deepseek-account',config={'inferenceOrigin':'https://not.example.org'}),
                      dict(id='llm-deepseek-account',config={'baseURL':'https://models.example.com/v1'})]:
            self.write()
            self.account(entry)
            self.assertFalse(engine.status()['configured'])
        self.write()
        self.account()
        (self.home/'.credentials.yaml').unlink()
        self.assertIn('登录',engine.status()['error'])
        self.assertNotIn('ticket',engine.preview('test',{}))
        self.run_model.assert_not_called()

    def test_account_sign_in_errors_and_stale_confirmation(self):
        self.account()
        route,_=engine.profile()
        for error in ('ACCOUNT_SIGN_IN_REQUIRED','Sign in to DeepSeek','HTTP 401'):
            with self.assertRaisesRegex(ValueError,'登录') as exc:
                engine.check_account_error(route,error+' fake-secret')
            self.assertNotIn('fake-secret',str(exc.exception))
        ticket=engine.preview('hello',{})['ticket']
        self.write()
        self.assertTrue(engine.status()['configured'])
        with self.assertRaisesRegex(ValueError,'重新预览'):
            engine.generate('hello',ticket=ticket,context={},trace={})
        self.run_model.assert_not_called()

    def test_unconfigured_remains_local(self):
        self.write('http://127.0.0.1:8080/v1')
        t=self.card()
        self.assertFalse(desk.snapshot()['available'])
        v=desk.action(dict(t,op='preview'))
        self.assertNotIn('ticket',v)
        self.assertIn('素材甲',v['prompt'])
        self.assertEqual(len(desk.snapshot()['tasks']),1)
        self.run_model.assert_not_called()
    def test_reject_local_or_embedded_auth(self):
        for url in ('http://models.example.com','https://127.0.0.1','https://localhost',
                    'https://[::1]/v1','https://192.168.1.2','https://user:pass@a.example.com',
                    'https://a.example.com/v1?key=unsafe'):
            with self.assertRaises(ValueError):dsh_route.remote_host(url)
    def test_provider_minimization_and_web_isolation(self):
        web=dsh_route.web('/fake/session-root')
        core,_=engine.profile()
        self.assertEqual(web['info'],core['info'])
        for p in (web,core):
            raw=json.dumps(p)
            for denied in ('fake-secret','fake-credential-never-open','unused'):self.assertNotIn(denied,raw)
        self.assertNotIn('apiKeyEnv',json.dumps(desk.snapshot()))
        self.assertNotIn('.credentials',json.dumps(desk.snapshot()))
        self.assertNotIn('credentials',[p.get('id') for p in web['patch']])
        provider=next(p for p in web['patch'] if p.get('id')=='llm-pi-ai')
        auth=next(p['insert'][0] for p in web['patch'] if 'insert' in p)
        self.assertTrue(auth['isolate'])
        self.assertEqual(provider['isolate'],auth['isolate'])
        self.assertTrue({'tool-fs','tool-bash','agent-instructions','tool-web'} <=
                        {p['id'] for p in core['patch'] if p.get('disabled')})
    def test_connection_check_is_synthetic(self):
        self.card()
        self.run_model.return_value='SYMBIO_OK'
        self.assertTrue(engine.probe()['configured'])
        self.assertEqual(self.run_model.call_args.args[1],engine.TEST)
        self.assertNotIn('素材甲',str(self.run_model.call_args))
    def test_expires(self):
        t=self.card()
        v=desk.action(dict(t,op='preview'))
        with patch.object(engine.time,'monotonic',return_value=10**13),self.assertRaises(ValueError):
            desk.action(dict(t,op='draft',ticket=v['ticket']))
        self.run_model.assert_not_called()
