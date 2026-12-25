"""Model changes run against a fake desktop profile without touching real settings."""
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

import desk
import engine
import model_selection as models
import native_host
import test_remote


class ModelSelection(unittest.TestCase):
    setUp=test_remote.Remote.setUp
    write=test_remote.Remote.write
    account=test_remote.Remote.account

    def catalog(self):
        return desk.action(dict(op='modelCatalog'))

    def choose(self,model,view=None):
        return desk.action(dict(op='modelSelect',model=model,revision=(view or self.catalog())['revision']))

    def refresh(self,ids):
        with patch.object(models,'discover',return_value=ids):
            return desk.action(dict(op='modelRefresh',revision=self.catalog()['revision']))

    def test_only_native_gets_the_active_provider_catalog(self):
        view=self.catalog()
        self.assertFalse(models.settings_file().exists())
        self.assertEqual([m['id'] for m in view['models']],['v4','unused'])
        view=self.refresh(['unused','flash'])
        for scene in native_host.SCOPES:
            info,items=native_host.make_route(scene,self.home,self.home,'http://127.0.0.1:18761','','')
            adapter=next(p for p in items if p.get('id')=='llm-pi-ai')
            self.assertEqual(list(adapter['config']['providers']),['example'])
            self.assertEqual([m['id'] for m in adapter['config']['providers']['example']['models']],
                             ['v4','unused','flash'])
            self.assertEqual(info['model'],'v4')
            self.assertNotIn('fake-secret',json.dumps(items))
        for private in ('fake-secret','apiKeyEnv','EXAMPLE_KEY','.credentials','baseURL'):
            self.assertNotIn(private,json.dumps(view)+models.settings_file().read_text())
        self.assertNotIn('flash',json.dumps(engine.profile()[0]))
        self.run_model.assert_not_called()

    def test_persistent_choice_uses_real_route_and_invalidates_ticket(self):
        path=self.home/'profiles/desktop/cordis.patch.yml'
        before=path.read_bytes()
        ticket=engine.preview('demo',{})['ticket']
        self.choose('unused')
        self.assertEqual(engine.status()['model'],'unused')
        self.assertEqual(desk.action(dict(op='state',practice=True))['runtime']['model'],'unused')
        with self.assertRaisesRegex(ValueError,'重新预览'):
            engine.generate('demo',ticket=ticket,context={},trace={})
        self.run_model.assert_not_called()
        trace={}
        engine.generate('demo',ticket=engine.preview('demo',{})['ticket'],context={},trace=trace)
        self.assertEqual(trace['model'],'unused')
        route=self.run_model.call_args.args[0]
        self.assertEqual(models.service_of(route)['models'],[dict(id='unused')])
        self.assertEqual(route['patch'][0]['config'],dict(model='unused',provider='example'))
        self.assertNotIn('reasoningEffort',trace)
        self.assertEqual(self.choose('')['runtime']['reasoningEffort'],'high')
        self.assertEqual(path.read_bytes(),before)

    def test_candidate_probe_sends_only_test_and_never_commits(self):
        self.run_model.return_value='SYMBIO_OK'
        req=dict(op='probe',revision=self.catalog()['revision'],model='unused')
        self.assertEqual(desk.action(req)['model'],'unused')
        route,text=self.run_model.call_args.args
        self.assertEqual(text,engine.TEST)
        self.assertEqual(models.service_of(route)['models'],[dict(id='unused')])
        self.assertEqual(engine.status()['model'],'v4')
        self.run_model.side_effect=ValueError('offline')
        with self.assertRaisesRegex(ValueError,'offline'):desk.action(req)
        self.assertFalse(models.settings_file().exists())

    def test_no_provider_or_model_injection_or_stale_writes(self):
        old=self.catalog()
        for value in ('other-model','../secrets',None,{'baseURL':'fake'}):
            for op in ('modelSelect','probe'):
                with self.assertRaises(ValueError):
                    desk.action(dict(op=op,revision=old['revision'],model=value))
        self.refresh(['found'])
        with self.assertRaisesRegex(ValueError,'变化'):self.choose('unused',old)
        self.choose('found')
        self.write(host='https://models.example.com/alternate')
        self.assertEqual(engine.status()['model'],'v4')
        self.assertNotIn('found',json.dumps(self.catalog()))
        self.account()
        self.assertTrue(self.catalog()['managed'])
        with self.assertRaises(ValueError):self.choose('found')
        self.run_model.assert_not_called()

    def test_refresh_handles_untrusted_catalog_and_discovery_failure(self):
        revision=self.catalog()['revision']
        def popen(command,**kw):
            self.assertEqual(kw['stdin'],subprocess.PIPE)
            path=Path(kw['cwd'])
            config=json.loads((path/'profile.yml').read_text())[-1]['insert'][0]['config']
            self.assertEqual(config,dict(provider='example',baseURL='https://models.example.com/v1',api='openai-completions'))
            (path/'catalog.json').write_text(json.dumps(dict(ids=['v4','new','new','bad id','<script>',{},None])))
            return Mock(__enter__=Mock(),__exit__=Mock(return_value=False))
        req=dict(op='modelRefresh',revision=revision,baseURL='https://wrong.example.com')
        with patch.object(subprocess,'Popen',side_effect=popen):
            view=desk.action(req)
        self.assertEqual([m['id'] for m in view['models']],['v4','unused','new'])
        with patch.object(subprocess,'Popen',side_effect=OSError('private')):
            with self.assertRaisesRegex(ValueError,'已保留') as exc:
                desk.action(dict(req,revision=view['revision']))
        self.assertNotIn('private',str(exc.exception))
        self.assertEqual(view,self.catalog())

    def test_removed_model_does_not_reroute_tasks_and_has_no_implied_vision(self):
        self.refresh(['flash'])
        self.choose('flash')
        with self.assertRaisesRegex(ValueError,'图片输入'):
            engine.scoped_profile(dict(op='knowledgeVision',images=['page']))
        view=self.refresh(['other'])
        self.assertTrue(view['missing'])
        self.assertEqual(engine.status()['model'],'flash')
        self.assertFalse(self.choose('')['missing'])
        self.assertEqual(engine.status()['model'],'v4')

    def test_refresh_during_default_change_does_not_overwrite_choice(self):
        def delayed(route):
            self.choose('unused')
            return ['flash']
        with patch.object(models,'discover',side_effect=delayed):
            with self.assertRaisesRegex(ValueError,'变化'):
                desk.action(dict(op='modelRefresh',revision=self.catalog()['revision']))
        self.assertEqual(self.catalog()['choice'],'unused')
        self.assertNotIn('flash',json.dumps(self.catalog()))

    def single_model(self):
        path=self.home/'profiles/desktop/cordis.patch.yml'
        profile=json.loads(path.read_text())
        profile[1]['config']['providers']['example']['models']=[dict(id='v4',input=['text','image'])]
        path.write_text(json.dumps(profile))

    def test_first_composer_has_choices_without_settings_or_reconnect(self):
        self.single_model()
        opened=[]
        def launch(worker,route):
            worker.info=route['info']
            opened.append(models.service_of(route)['models'])
        with patch.dict(native_host.WORKERS,{},clear=True),patch.dict(native_host.PASSES,{},clear=True), \
                patch.object(native_host.Web,'start',launch),patch.object(models,'discover',return_value=['v4','other']) as fetch:
            try:
                self.assertEqual(engine.status()['model'],'v4')
                self.catalog()
                fetch.assert_not_called()
                first=native_host.open_frame(dict(scene='knowledge'),'http://127.0.0.1:18761')
                second=native_host.open_frame(dict(scene='read'),'http://127.0.0.1:18761')
                self.assertIn('右下角',first['modelNotice'])
                self.assertFalse(second['modelNotice'])
                self.assertEqual(first['revision'],second['revision'])
                self.assertEqual(first['runtime']['model'],'v4')
                self.assertEqual(self.catalog()['choice'],'')
                self.assertEqual(opened[0],opened[1])
                self.assertEqual([m['id'] for m in opened[0]],['v4','other'])
                self.assertEqual(opened[0][0]['input'],['text','image'])
                self.assertEqual(opened[0][1]['input'],['text'])
                fetch.assert_called_once()
                self.run_model.assert_not_called()
            finally:
                for worker in native_host.WORKERS.values():worker.close()

    def test_composer_discovery_failure_leaves_original_and_can_retry(self):
        self.single_model()
        with patch.object(models,'discover',side_effect=[ValueError('private'),['v4','other']]):
            warning=models.prepare_native()
            self.assertIn('重试',warning)
            self.assertNotIn('private',warning)
            self.assertFalse(models.settings_file().exists())
            self.assertEqual(engine.status()['model'],'v4')
            self.assertIn('2 个型号',models.prepare_native())
        self.run_model.assert_not_called()

    def test_native_does_not_query_managed_or_already_populated_catalogs(self):
        with patch.object(models,'discover') as fetch:
            self.assertEqual(models.prepare_native(),'')
            self.account()
            self.assertEqual(models.prepare_native(),'')
            fetch.assert_not_called()

    def test_catalog_change_marks_native_host_stale_without_interrupting(self):
        w=Mock(ready=True,busy=1,warning=False,revision=self.catalog()['revision'])
        w.proc.poll.return_value=None
        req=dict(scene='knowledge')
        with patch.dict(native_host.WORKERS,{(False,'knowledge'):w}):
            self.assertFalse(native_host.heartbeat(req)['changed'])
            self.refresh(['alternative'])
            self.assertTrue(native_host.heartbeat(req)['changed'])
            with self.assertRaisesRegex(ValueError,'正在回复'):
                native_host.open_frame(req,'http://127.0.0.1:18761')
            w.close.assert_not_called()
