"""Exercise real ticket binding and both adapters with synthetic transports only."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

import desk
import engine
import test_remote
from ai_providers import codex, dsh
from voice.tools import Tools


class VoiceModels(unittest.TestCase):
    write = test_remote.Remote.write

    def setUp(self):
        test_remote.Remote.setUp(self)
        self.tools = Tools()
        self.base = dict(request='a'*32, practice=True, backend='dsh', model='v4', effort='default',
                         question='海边的开场白', history=[])
        for p in [patch.object(engine, '_tickets', {}), patch.dict(os.environ, CODEX_HOME=str(self.home)),
                  patch.object(codex, 'executable', return_value=Path(sys.executable))]:
            p.start()
            self.addCleanup(p.stop)

    def call(self, name, **args):
        return self.tools.handle(dict(self.base, op='voice'+name, **args))

    def test_private_preview_and_two_backends(self):
        groups = self.call('Models')['groups']
        self.assertEqual({g['id'] for g in groups}, {'codex', 'dsh'})
        for backend in ('dsh', 'codex'):
            if backend == 'codex':
                self.base.update(backend=backend, model=codex.MODELS[0], effort='medium')
            with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete',
                              return_value='合成回复') as send:
                v = self.call('Preview', records=[dict(title='不发送')], instructions='不发送')
                self.assertNotIn('不发送', str(v))
                self.assertNotIn('fake-secret', str(v))
                self.assertEqual(v['runtime']['backend'], backend)
                self.assertEqual(v['prompt'], self.base['question'])
                send.assert_not_called()
                reply = self.call('Send', ticket=v['ticket'])
                self.assertEqual(reply['text'], '合成回复')
                self.assertEqual(send.call_args.args[1], v['prompt'])
                with self.assertRaisesRegex(ValueError, '预览'):
                    self.call('Send', ticket=v['ticket'])
        self.assertFalse(desk.DATA.exists())
        self.run_model.assert_not_called()

    def test_bind_history_usage_and_route(self):
        self.base['history'] = [dict(question='上个问题', reply='上个回答')]
        for change in [dict(question='替换'), dict(history=[]), dict(practice=False), dict(model='unused')]:
            v = self.call('Preview')
            self.assertIn('上个回答', v['prompt'])
            with self.assertRaisesRegex(ValueError, '预览'):
                self.call('Send', ticket=v['ticket'], **change)
        with self.assertRaises(ValueError):
            self.call('Preview', history=self.base['history']*3)
        self.run_model.assert_not_called()

    def test_streaming_and_cancellation(self):
        ready = threading.Event()

        def run(route, prompt, cancel, progress, tool):
            self.assertIsNone(tool)
            progress('流式草稿')
            ready.set()
            cancel.wait(3)
            return '旧回复'

        with patch.object(dsh, 'complete', side_effect=run), ThreadPoolExecutor(1) as pool:
            ticket = self.call('Preview')['ticket']
            task = pool.submit(self.call, 'Send', ticket=ticket)
            self.assertTrue(ready.wait(2))
            self.assertEqual(self.call('Progress', practice=False), {})
            self.assertEqual(self.call('Cancel', request='b'*32), {})
            self.assertEqual(self.call('Progress')['partial'], '流式草稿')
            self.call('Cancel')
            with self.assertRaisesRegex(ValueError, '取消'):
                task.result(timeout=2)
        self.assertFalse(self.tools.jobs)
        self.assertFalse(engine.mutex.locked())
