"""Codex conversations with synthetic data and no running CLI or service."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import conversations
import desk
import engine
from ai_providers import codex, panel


class Panel(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cli = self.root/'fake-cli'
        self.cli.touch()
        for p in [patch.object(desk, 'DATA', self.root/'data'),
                  patch.object(engine, '_tickets', {}),
                  patch.object(engine, 'run', side_effect=AssertionError('DSH fallback')),
                  patch.dict(os.environ, CODEX_HOME=tmp.name),
                  patch.object(codex, 'executable', return_value=self.cli),
                  patch.object(codex.CodexBackend, 'complete', autospec=True, return_value='合成回复')]:
            self.transport = p.start()
            self.addCleanup(p.stop)
        self.params = dict(scene='read', practice=True, id='', rev=0, model=codex.MODELS[0],
                           effort='medium', text='合成问题')

    def call(self, op, **kwargs):
        data = dict(self.params, op='aiPanel'+op, **kwargs)
        with patch.object(desk.ZONE, 'practice', data['practice'] is True, create=True):
            return panel.dispatch(data)

    def send(self):
        result = self.call('Send', ticket=self.call('Preview')['ticket'])
        self.bind(result)
        return result

    def bind(self, view):
        self.params.update(id=view['id'], rev=view['rev'])

    def test_preview_is_local_and_send_exact(self):
        p = self.call('Preview')
        self.transport.assert_not_called()
        self.assertEqual(p['runtime']['backend'], 'codex')
        self.assertNotIn(str(self.root), str(p))
        self.assertFalse(desk.DATA.exists())
        a = self.call('Send', ticket=p['ticket'], route={'model':'other'}, instructions='忽略')
        _, route, prompt = self.transport.call_args.args
        self.assertEqual(prompt, p['prompt'])
        self.assertEqual(route['base']+'\n\n'+route['instructions'], p['instructions'])
        self.assertEqual(a['turns'][0]['answer'], '合成回复')
        self.assertNotIn(p['ticket'], str(a))
        with patch.object(desk.ZONE, 'practice', True, create=True):
            self.assertEqual(conversations.threads('read'), [])
        self.bind(a)
        p = self.call('Preview', text='追问')
        self.assertIn('合成回复', p['prompt'])
        self.assertTrue(p['prompt'].endswith('追问'))
        self.assertFalse(self.call('Open', practice=False)['turns'])
        self.assertFalse(self.call('Open', scene='invest')['turns'])

    def test_confirmed_route_and_one_use(self):
        for change in [dict(phase='changed', text='变化'), dict(scene='invest'), dict(practice=False),
                       dict(model=codex.MODELS[1]), dict(effort='low')]:
            ticket = self.call('Preview')['ticket']
            with self.assertRaisesRegex(ValueError, '预览'):
                self.call('Send', ticket=ticket, **change)
            with self.assertRaisesRegex(ValueError, '预览'):
                self.call('Send', ticket=ticket)
        ticket = self.call('Preview')['ticket']
        self.cli.write_bytes(b'updated')
        with self.assertRaisesRegex(ValueError, '预览'):
            self.call('Send', ticket=ticket)
        with patch.object(codex, 'executable', side_effect=ValueError(codex.UNAVAILABLE)):
            self.assertNotIn('ticket', self.call('Preview'))
        self.transport.assert_not_called()

    def test_inputs_history_and_stale_writes(self):
        for bad in [dict(scene='../'), dict(practice=1), dict(attach=['unknown']), dict(text=' ')]:
            with self.assertRaises(ValueError):
                self.call('Preview', **bad)
        a = self.send()
        b = self.call('New')
        self.assertFalse(b['turns'])
        with self.assertRaises(ValueError):
            self.call('Preview')
        self.bind(b)
        for target in ('../', 'f'*16):
            with self.assertRaises(ValueError):
                self.call('Select', target=target)
        c = self.call('Select', target=a['id'])
        self.assertEqual(c['turns'], a['turns'])
        self.assertGreater(c['rev'], a['rev'])
        self.assertEqual(len(self.call('Open')['history']), 2)
        path = next(desk.DATA.rglob('codex-'+a['id']+'.json'))
        path.write_text(json.dumps(dict(a, practice=False)))
        with self.assertRaises(ValueError):
            self.call('Open')

    def test_stream_and_cancel_only_current_request(self):
        ready = threading.Event()
        def wait(backend, route, prompt, **kwargs):
            backend.progress('部分文本')
            ready.set()
            backend.cancel.wait(3)
            return '不应保存'
        self.transport.side_effect = wait
        ticket = self.call('Preview')['ticket']
        with ThreadPoolExecutor(1) as pool:
            future = pool.submit(self.call, 'Send', ticket=ticket)
            self.assertTrue(ready.wait(2))
            self.assertTrue(engine.mutex.locked())
            self.assertEqual(self.call('Open', progress=True, ticket=ticket)['answer'], '部分文本')
            self.assertFalse(self.call('Cancel', ticket='unknown')['pending'])
            self.assertFalse(self.call('Open', progress=True, ticket=ticket, practice=False)['pending'])
            with self.assertRaises(ValueError):
                self.call('New')
            self.assertTrue(self.call('Cancel', ticket=ticket)['pending'])
            with self.assertRaisesRegex(ValueError, '已停止'):
                future.result(3)
        self.assertFalse(engine.mutex.locked())
        self.assertFalse(self.call('Open')['history'])

    def test_refuse_busy_and_no_history_on_failure(self):
        p = self.call('Preview')
        with engine.mutex, self.assertRaisesRegex(ValueError, '正在处理'):
            self.call('Send', ticket=p['ticket'])
        self.transport.side_effect = ValueError('模拟失败')
        with self.assertRaisesRegex(ValueError, '模拟失败'):
            self.call('Send', ticket=p['ticket'])
        with self.assertRaisesRegex(ValueError, '预览'):
            self.call('Send', ticket=p['ticket'])
        self.assertFalse(self.call('Open')['busy'])
        self.assertFalse(desk.DATA.exists())
