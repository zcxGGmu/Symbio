"""Exercise the stdio adapter with a temporary, non-networked fake executable."""
from pathlib import Path
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from ai_providers import codex

FAKE = r'''
import json, os, sys, time
from pathlib import Path
base = Path(__file__).parent
case = (base/'case').read_text()
def emit(**data):
    print(json.dumps(data), flush=True)
def event(method, **data):
    emit(method=method, params=dict(threadId='thread1', turnId='turn1', **data))
for line in sys.stdin:
    d = json.loads(line)
    op, p = d['method'], d['params']
    with (base/'log').open('a') as out:
        print(op, file=out)
    if op == 'initialize':
        assert p['capabilities']['experimentalApi']
        assert 'EXAMPLE_SECRET' not in os.environ
        assert not os.listdir('.') and os.getcwd() != str(base)
        assert sys.argv[1:4] == ['app-server','--listen','stdio://']
        if case == 'hang':
            time.sleep(20)
        if case == 'malformed':
            print('private diagnostic', flush=True)
            break
        emit(id=1, result={})
    elif op == 'account/read':
        emit(id=2, result=dict(account=None if case=='login' else dict(type='chatgpt')))
    elif op == 'thread/start':
        assert p['dynamicTools']==p['environments']==[]
        assert p['isolatedDynamicTools'] and p['ephemeral'] and p['sandbox']=='read-only'
        assert p['approvalPolicy']=='never' and not p['allowProviderModelFallback']
        assert p['developerInstructions']=='本机测试'
        emit(id=3,result=dict(thread=dict(id='thread1', ephemeral=True),
             approvalPolicy='never', sandbox=dict(type='readOnly',networkAccess=case=='unsafe'),
             isolatedDynamicTools=case!='old', modelProvider='openai',
             model='other' if case=='reroute' else p['model'],
             reasoningEffort=p['config']['model_reasoning_effort']))
    elif op == 'turn/start':
        assert p['threadId']=='thread1' and p['input']==[dict(type='text',text='合成正文')]
        emit(id=4,result=dict(turn=dict(id='turn1')))
        if case=='tool':
            emit(method='item/commandExecution/requestApproval',id=8,params={})
        if case=='limit':
            emit(method='error',params=dict(message='429 private diagnostic'))
        if case=='hang-turn':
            time.sleep(20)
        emit(method='item/agentMessage/delta',params=dict(threadId='other',turnId='turn1',delta='private'))
        event('item/reasoning/textDelta',delta='private')
        event('item/agentMessage/delta',delta='测试')
        event('item/completed',item=dict(type='agentMessage',phase='commentary',text='private'))
        if case!='empty':
            event('item/completed',item=dict(type='agentMessage',phase='final_answer',text='测试结果'))
        event('turn/completed',turn=dict(id='turn1',status='failed' if case=='failed' else 'completed'))
'''


class Transport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cli = self.root/'codex'
        self.cli.write_text('#!'+sys.executable+'\n'+FAKE)
        self.cli.chmod(0o700)
        for p in [patch.object(codex, 'executable', return_value=self.cli),
                  patch.dict(os.environ, CODEX_HOME=tmp.name, EXAMPLE_SECRET='private')]:
            p.start()
            self.addCleanup(p.stop)
        self.pieces = []
        self.cancel = threading.Event()
        self.backend = codex.CodexBackend(codex.MODELS[0], 'medium', progress=self.pieces.append,
                                          cancel=self.cancel)
        self.log = self.root/'log'

    def invoke(self, case, timeout=3):
        (self.root/'case').write_text(case)
        route = self.backend.resolve()
        route['instructions']='本机测试'
        return self.backend.complete(route, '合成正文', timeout=timeout)

    def test_only_send_after_isolation_ack_and_only_return_answer(self):
        self.assertEqual(self.invoke('ok'), '测试结果')
        self.assertEqual(self.pieces, ['测试'])
        self.assertEqual(self.log.read_text().splitlines(),
                         ['initialize','initialized','account/read','thread/start','turn/start'])

    def test_safe_failure_before_prompt(self):
        for case in ['old','unsafe','reroute','malformed','login']:
            with self.subTest(case=case), self.assertRaises(ValueError) as err:
                self.invoke(case)
            self.assertNotIn('private',str(err.exception))
            self.assertNotIn('turn/start',self.log.read_text())

    def test_no_partial_or_tool_result(self):
        for case in ['tool','empty','limit','failed']:
            with self.subTest(case=case), self.assertRaises(ValueError) as err:
                self.invoke(case)
            self.assertNotIn('private',str(err.exception))
            self.assertNotIn('合成正文',str(err.exception))

    def test_terminate_on_cancel_and_timeout(self):
        before = time.monotonic()
        with self.assertRaisesRegex(ValueError,'超时'):
            self.invoke('hang', .15)
        timer = threading.Timer(.35, self.cancel.set)
        timer.start()
        self.addCleanup(timer.cancel)
        with self.assertRaisesRegex(ValueError,'已停止'):
            self.invoke('hang-turn')
        self.assertLess(time.monotonic()-before, 3)

    def test_resolve_is_local_and_revision_tracks_configuration(self):
        route = self.backend.resolve()
        (self.root/'config.toml').write_text('example_private_config_marker')
        self.assertNotEqual(self.backend.resolve()['revision'],route['revision'])
        self.assertNotIn('example_private_config_marker',str(self.backend.resolve()))
        self.assertFalse(self.log.exists())
        for model,effort in [('--help','low'),('unknown','medium'),(codex.MODELS[0],'?')]:
            with self.assertRaises(ValueError):
                codex.CodexBackend(model,effort).resolve()
