"""Offline Codex RPC transcript. No CLI, workspace files or account are needed."""
import contextlib
import json
import tempfile
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from ai_providers import codex


def request(number=0, **updates):
    p = dict(threadId='thread', turnId='turn', tool='symbio_knowledge', namespace=None,
             callId='call'+str(number), arguments=dict(action='list'))
    p.update(updates)
    return dict(id=number, method='item/tool/call', params=p)


def item(kind, method='completed', **details):
    return dict(method='item/'+method, params=dict(threadId='thread', turnId='turn',
                item=dict(type=kind, **details)))


class KnowledgeTransport(unittest.TestCase):
    def setUp(self):
        self.cancel = threading.Event()
        self.tool = Mock(description='知识工作台', schema=dict(type='object'), return_value=dict(status='已读取'))
        self.sent = []

    def invoke(self, *events, enabled=True):
        model = codex.MODELS[0]
        route = dict(base='研究助手', instructions='仅处理公开测试材料',
                     info=dict(model=model, reasoningEffort='medium'))
        opened = dict(thread=dict(id='thread', ephemeral=True), model=model, modelProvider='openai',
                      approvalPolicy='never', sandbox=dict(type='readOnly', networkAccess=False),
                      isolatedDynamicTools=True, reasoningEffort='medium')
        transcript = [
            dict(id=1, result={}), dict(id=2, result=dict(account=dict(type='chatgpt'))),
            dict(id=3, result=opened), dict(id=4, result=dict(turn=dict(id='turn'))),
            *events, item('agentMessage', phase='final_answer', text='测试结果'),
            dict(method='turn/completed', params=dict(threadId='thread', turn=dict(id='turn', status='completed')))
        ]

        @contextlib.contextmanager
        def offline(*args):
            with tempfile.TemporaryFile() as output, tempfile.TemporaryFile() as sent:
                output.writelines(codex.Session.encode(e) for e in transcript)
                output.seek(0)
                try:
                    yield SimpleNamespace(stdout=output, stdin=sent)
                finally:
                    sent.seek(0)
                    self.sent = [json.loads(line) for line in sent]

        with patch.object(codex, 'server', offline):
            backend = codex.CodexBackend(model, 'medium', cancel=self.cancel,
                                          knowledge_tool=self.tool if enabled else None)
            return backend.complete(route, '测试问题', timeout=3)

    def test_single_isolated_tool_and_rpc_result_format(self):
        self.tool.side_effect = [dict(status='已读取'), dict(error='参数不足')]
        result = self.invoke(item('plan'), item('dynamicToolCall', 'started', tool='symbio_knowledge'),
                             request(), item('dynamicToolCall', tool='symbio_knowledge'), request('next'))
        self.assertEqual(result, '测试结果')
        params = self.sent[3]['params']
        self.assertTrue(params['isolatedDynamicTools'])
        self.assertEqual(params['environments'], [])
        self.assertEqual(params['dynamicTools'], [dict(type='function', name='symbio_knowledge',
                         description=self.tool.description, inputSchema=self.tool.schema, deferLoading=False)])
        for response, number, success, value in [(self.sent[-2], 0, True, dict(status='已读取')),
                                                  (self.sent[-1], 'next', False, dict(error='参数不足'))]:
            self.assertEqual(response['id'], number)
            self.assertEqual(response['result']['success'], success)
            content, = response['result']['contentItems']
            self.assertEqual(content['type'], 'inputText')
            self.assertEqual(json.loads(content['text']), value)

    def test_reject_unbound_other_tools_and_plain_text_requests(self):
        for event in [request(threadId='other'), request(turnId='other'), request(namespace='other'),
                      request(tool='exec'), request(arguments='bad'), request(callId=''),
                      dict(request(), method='item/commandExecution/requestApproval'),
                      item('dynamicToolCall', tool='other'), item('mcpToolCall'), item('commandExecution')]:
            with self.subTest(event=event), self.assertRaisesRegex(ValueError, '只读隔离'):
                self.invoke(event)
        with self.assertRaisesRegex(ValueError, '只读隔离'):
            self.invoke(request(), enabled=False)
        self.tool.assert_not_called()

    def test_no_replayed_call_or_followup_after_refusal(self):
        with self.assertRaisesRegex(ValueError, '只读隔离'):
            self.invoke(request(), request(2, callId='call0'))
        self.tool.assert_called_once_with(dict(action='list'))
        self.tool.reset_mock()
        self.tool.return_value = dict(stopTurn=True)
        with self.assertRaisesRegex(ValueError, '已停止'):
            self.invoke(request(), request(2))
        self.tool.assert_called_once()
        self.assertFalse(any('result' in msg for msg in self.sent))

    def test_cancel_while_waiting_for_approval(self):
        def cancel(args):
            self.cancel.set()
            return dict(status='测试结果')
        self.tool.side_effect = cancel
        with self.assertRaisesRegex(ValueError, '已停止 Codex'):
            self.invoke(request())
        self.assertEqual(self.sent[-1]['method'], 'turn/interrupt')
        self.assertFalse(any('result' in msg for msg in self.sent))
