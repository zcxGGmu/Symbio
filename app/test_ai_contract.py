"""The two workbenches must be testable before any optional backend is installed."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import engine
from ai_mock import mock_text


class TextContract(unittest.TestCase):
    def test_both_scenes_use_the_same_offline_preview_and_draft(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)), \
                mock_text('合成回答') as send:
            for scene in ('invest', 'read'):
                with self.subTest(scene=scene):
                    spec = desk.SCENES[scene]
                    task = desk.action(dict(op='save', scene=scene, practice=True,
                                            title='合成任务', state='进行中', step=spec['steps'][0],
                                            fields=['测试材料'] + [''] * (len(spec['fields']) - 1)))
                    preview = desk.action(dict(task, op='preview', practice=True))
                    self.assertEqual(preview['runtime'], engine.status())
                    send.assert_not_called()
                    result = desk.action(dict(task, op='draft', practice=True, ticket=preview['ticket']))
                    send.assert_called_once()
                    self.assertEqual(send.call_args.args[1], preview['prompt'])
                    self.assertEqual(result['text'], '合成回答')
                    self.assertEqual(result['lastRun']['provider'], 'mock')
                    send.reset_mock()
            self.assertFalse(desk.records('任务'))

    def test_cannot_move_confirmation_between_scenes_or_libraries(self):
        context = dict(op='draft', scene='read', practice=True)
        with mock_text('不应收到') as send:
            for change in (dict(scene='invest'), dict(practice=False)):
                ticket = engine.preview('片段', context)['ticket']
                with self.assertRaises(ValueError):
                    engine.generate('片段', context=dict(context, **change), ticket=ticket, trace={})
            send.assert_not_called()

    def test_error_consumes_confirmation_and_restores_test_patches(self):
        original = engine.run
        context = dict(op='investBrief', scene='invest', practice=True)
        with mock_text('') as send:
            send.side_effect = ValueError('模拟超时')
            ticket = engine.preview('片段', context)['ticket']
            for message in ('模拟超时', '重新预览'):
                with self.assertRaisesRegex(ValueError, message):
                    engine.generate('片段', context=context, ticket=ticket, trace={})
            send.assert_called_once()
        self.assertIs(engine.run, original)
