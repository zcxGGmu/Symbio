"""Offline, public-dispatch integration for the shared workbench transcript."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

import desk
import engine
import model_selection
import restore_backup
import test_remote
from ai_providers import codex, dsh


class SharedPanel(unittest.TestCase):
    write = test_remote.Remote.write
    account = test_remote.Remote.account

    def setUp(self):
        test_remote.Remote.setUp(self)
        for p in (patch.object(engine, '_tickets', {}), patch.dict(os.environ, CODEX_HOME=str(self.home)),
                  patch.object(codex, 'executable', return_value=Path(sys.executable))):
            p.start()
            self.addCleanup(p.stop)
        self.requests = []
        def respond(route, prompt, *args, **kwargs):
            name = route['info']['backend']
            self.requests.append((name, prompt))
            return name + ' 回复 ' + str(len(self.requests))
        for p in (patch.object(codex.CodexBackend, 'complete', side_effect=respond),
                  patch.object(dsh, 'complete', side_effect=respond)):
            p.start()
            self.addCleanup(p.stop)
        self.base = dict(scene='read', practice=True, id='', rev=0, backend='dsh',
                         model='v4', effort='default', text='问题一')
        self.codex = dict(backend='codex', model=codex.MODELS[0], effort='medium')

    def call(self, name, **params):
        return desk.action(dict(self.base, op='aiPanel'+name, **params))

    def send(self, **params):
        p = self.call('Preview', **params)
        result = self.call('Send', ticket=p['ticket'], **params)
        self.assertEqual(self.requests[-1], (p['runtime']['backend'], p['prompt']))
        self.base.update(id=result['id'], rev=result['rev'])
        return result

    def test_all_workbenches_both_directions_and_new_thread(self):
        for scene in [*desk.SCENES, 'knowledge']:
            with self.subTest(scene=scene):
                self.base.update(scene=scene, id='', rev=0)
                self.requests.clear()
                first = self.send()
                second = self.send(text='追问二', **self.codex)
                third = self.send(text='继续三')
                self.assertEqual(first['id'], second['id'])
                self.assertEqual(first['id'], third['id'])
                self.assertIn('问题一', self.requests[1][1])
                self.assertIn('dsh 回复 1', self.requests[1][1])
                self.assertIn('追问二', self.requests[2][1])
                self.assertIn('codex 回复 2', self.requests[2][1])
                self.assertEqual([t['backend'] for t in self.call('Open')['turns']], ['dsh','codex','dsh'])
                self.assertFalse(self.call('Open', practice=False)['turns'])
                fresh = self.call('New')
                self.assertFalse(fresh['turns'])
                self.base.update(id=fresh['id'], rev=fresh['rev'])
                self.assertNotIn('追问二', self.call('Preview')['prompt'])
                self.assertEqual(self.call('Select', target=first['id'])['turns'], third['turns'])

    def test_selection_does_not_change_global_model_or_expose_secrets(self):
        path = self.home/'profiles/desktop/cordis.patch.yml'
        cfg = json.loads(path.read_text())
        cfg[1]['config']['providers']['example']['models'][1]['reasoningEfforts'] = ['low', 'high']
        path.write_text(json.dumps(cfg))
        panel = self.call('Open', catalog=True)
        group = panel['groups'][1]
        self.assertEqual(group['models'][1]['efforts'], ['default','low','high'])
        self.assertNotIn('fake-secret', str(panel))
        self.assertNotIn('EXAMPLE_KEY', str(panel))
        p = self.call('Preview', model='unused', effort='low', revision=group['revision'])
        self.assertEqual(p['runtime']['model'], 'unused')
        self.assertEqual(p['runtime']['reasoningEffort'], 'low')
        self.assertEqual(engine.status()['model'], 'v4')
        self.assertFalse(model_selection.settings_file().exists())
        for change in [dict(model='unknown'), dict(effort='bad'), dict(revision='stale')]:
            self.assertNotIn('ticket', self.call('Preview', **change))
        with self.assertRaises(ValueError):
            self.call('Preview', backend='unknown')
        with self.assertRaisesRegex(ValueError, '预览'):
            self.call('Send', ticket=p['ticket'], **self.codex)
        self.assertFalse(self.requests)

    def test_exclusions_and_failure_are_bound_to_preview(self):
        self.send()
        p = self.call('Preview', omit=[0], text='新问题', **self.codex)
        self.assertEqual(p['prior'], 0)
        self.assertEqual(p['prompt'], '新问题')
        with self.assertRaisesRegex(ValueError, '预览'):
            self.call('Send', ticket=p['ticket'], text='新问题', **self.codex)
        for omit in [[True], [-1], [1], '0']:
            with self.assertRaisesRegex(ValueError, '历史范围'):
                self.call('Preview', omit=omit)
        with patch.object(dsh, 'complete', side_effect=ValueError('离线失败')):
            with self.assertRaisesRegex(ValueError, '离线失败'):
                self.send()
        self.assertEqual(len(self.call('Open')['turns']), 1)

    def test_old_codex_record_and_mixed_backup_round_trip(self):
        self.base['practice'] = False
        old = self.send(**self.codex)
        path = next(desk.DATA.rglob('codex-'+old['id']+'.json'))
        data = json.loads(path.read_text())
        del data['turns'][0]['backend']
        path.write_text(json.dumps(data))
        shared = self.send(text='切到 DSH')
        self.assertIn('codex 回复 1', self.requests[1][1])
        with patch.object(desk.ZONE,'practice',False,create=True):
            archive = desk.backup()
        restored = restore_backup.restore(archive['path'], self.home.parent)
        with patch.object(desk,'DATA',restored):
            self.assertEqual(self.call('Open')['turns'], shared['turns'])

    def test_dsh_process_stream_and_cancellation(self):
        with tempfile.TemporaryDirectory() as tmp:
            stop = threading.Event()
            progress = []
            code = ('import sys,json;print(json.dumps(dict(type="text",text=sys.stdin.read())));'
                    'print(json.dumps(dict(type="final",reason=dict(kind="completed"),text="done")))')
            def run(script, callback):
                return dsh.stream([sys.executable, '-IB', '-c', script], {}, tmp, '问题', stop, callback, timeout=4)
            self.assertEqual(run(code, progress.append), 'done')
            self.assertEqual(progress, ['问题'])
            with ThreadPoolExecutor(1) as pool:
                task = pool.submit(run, 'import time;time.sleep(10)', progress.append)
                stop.set()
                with self.assertRaisesRegex(ValueError, '已停止'):
                    task.result(2)
