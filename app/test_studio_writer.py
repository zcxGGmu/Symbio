"""Use real ticket validation with synthetic routes and an offline completion function."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

import desk
import engine
from test_studio_content import call, write, confirm, edit, TOPIC, BRIEF, COPY


def preview(p, mode, **extra):
    return call('WriterPreview', projectId=p['projectId'], rev=p['rev'], epoch=p['epoch'], mode=mode, **extra)


def suggest(p, mode, ticket):
    return call('WriterGenerate', projectId=p['projectId'], rev=p['rev'], epoch=p['epoch'],
                mode=mode, ticket=ticket)


def offline(context):
    return {'info': {'configured': True, 'model': '离线替身', 'provider': 'local',
                     'host': 'offline.invalid'}, 'private': 'local-token'}, '测试指令'


TURN = dict(question='希望观众重新思考什么？', answer='抬头的时候。')


class Writer(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for obj in [patch.object(desk, 'DATA', Path(tmp.name)), patch.object(engine, '_tickets', {}),
                    patch.object(engine, 'scoped_profile', side_effect=offline), patch.object(engine, 'run')]:
            self.run_stub = obj.start()
            self.addCleanup(obj.stop)
        self.topic = write('Create', value=TOPIC)

    def ask(self, p, mode, reply):
        self.run_stub.return_value = json.dumps(reply, ensure_ascii=False)
        token = preview(p, mode)['ticket']
        return suggest(p, mode, token)['suggestion']

    def test_interview_scope_confirmed_script_and_no_automatic_signoff(self):
        p = confirm(self.topic, 'topic')
        result = preview(p, 'interview')
        self.run_stub.assert_not_called()
        self.assertNotIn('local-token', str(result))
        question = self.ask(p, 'interview', dict(question=TURN['question']))
        self.assertEqual(question['question'], TURN['question'])
        p = edit(p, 'interview', dict(turns=[TURN]))
        self.assertIn(TURN['answer'], preview(p, 'interview')['prompt'])
        second = dict(question='从哪里讲起？', answer='某个天台上的白色路灯。')
        p = edit(p, 'interview', dict(turns=[TURN, second]))
        brief = self.ask(p, 'brief', BRIEF)
        p = edit(p, 'brief', brief)
        body = self.ask(p, 'copy', COPY)
        p = edit(p, 'copy', body)
        with self.assertRaises(ValueError):
            preview(p, 'script')
        p = confirm(p, 'copy')
        self.assertIn('interview', p['approvals']['copy']['inputs'])
        self.assertNotIn(second['answer'], preview(p, 'script')['prompt'])
        shots = self.ask(p, 'script', dict(shots=[dict(index=i, chapter='观察', visual='灯光')
                                                   for i in (1, 2)]))['shots']
        self.assertEqual([x['line'] for x in shots], COPY['body'].splitlines())
        self.assertEqual(sum(x['frames'] for x in shots), TOPIC['seconds']*30)
        current = call('Open', projectId=p['projectId'])
        self.assertNotIn('script', current['refs'])
        scripted = confirm(edit(p, 'script', dict(shots=shots)), 'script')
        changed = edit(scripted, 'interview', dict(turns=[TURN]))
        self.assertEqual(set(changed['refs']), {'topic', 'interview'})
        self.assertEqual(set(changed['approvals']), {'topic'})

    def test_interview_sources_stay_local_and_question_is_new(self):
        p = confirm(self.topic, 'topic')
        note = dict(title='目击记录', url='https://example.org/book', note='现场有人重新接手。')
        for notes in ([note, note], [dict(note, url='http://localhost')], [dict(note, note='')], None):
            with self.assertRaises(ValueError):
                edit(p, 'interview', dict(turns=[TURN], notes=notes))
        p = edit(p, 'interview', dict(turns=[TURN], notes=[note]))
        prompt = preview(p, 'interview')['prompt']
        self.assertIn(note['note'], prompt)
        self.assertNotIn(note['url'], prompt)
        with self.assertRaisesRegex(ValueError, '已保留原稿'):
            self.ask(p, 'interview', dict(question='希望观众 重新思考什么?'))
        p = edit(p, 'interview', dict(turns=[TURN]*32))
        with self.assertRaisesRegex(ValueError, '32'):
            preview(p, 'interview')

    def test_cannot_send_arbitrary_inputs_or_replay_tickets(self):
        with self.assertRaises(ValueError):
            preview(self.topic, 'interview')
        p = confirm(self.topic, 'topic')
        for mode in ('free', 'brief', 'copy', 'script'):
            with self.assertRaises(ValueError):
                preview(p, mode)
        for data in (dict(prompt='extra'), dict(scene='media'), dict(practice=False), dict(approved=True)):
            with self.assertRaises(ValueError):
                preview(p, 'interview', **data)
        self.run_stub.assert_not_called()
        token = preview(p, 'interview')['ticket']
        self.run_stub.return_value = '{"question":"谁？"}'
        self.assertNotIn('local-token', str(suggest(p, 'interview', token)))
        with self.assertRaises(ValueError):
            suggest(p, 'interview', token)
        self.run_stub.assert_called_once()

    def test_ticket_bound_to_mode_project_and_model(self):
        p = edit(confirm(self.topic, 'topic'), 'interview', dict(turns=[TURN]))
        other = edit(confirm(write('Create', value=TOPIC), 'topic'), 'interview', dict(turns=[TURN]))
        for project, mode in [(p, 'brief'), (other, 'interview')]:
            token = preview(p, 'interview')['ticket']
            with self.assertRaises(ValueError):
                suggest(project, mode, token)
        token = preview(p, 'interview')['ticket']
        with patch.object(engine, 'scoped_profile', return_value=({'info': {'model': 'another'}}, '指令')):
            with self.assertRaises(ValueError):
                suggest(p, 'interview', token)
        self.run_stub.assert_not_called()

    def test_late_reply_discarded_and_lock_released(self):
        p = confirm(self.topic, 'topic')
        token = preview(p, 'interview')['ticket']
        with ThreadPoolExecutor(max_workers=1) as pool:
            def run(*args):
                pool.submit(edit, p, 'interview', dict(turns=[TURN])).result(timeout=3)
                return '{"question":"旧问题"}'
            self.run_stub.side_effect = run
            with self.assertRaisesRegex(ValueError, '工程已更新'):
                suggest(p, 'interview', token)
        stored = call('Open', projectId=p['projectId'])
        self.assertNotIn('旧问题', str(stored))
        self.assertEqual(stored['documents']['interview']['turns'], [TURN])

    def test_reject_untrusted_suggestions_and_invalid_turns(self):
        p = confirm(self.topic, 'topic')
        for value in ([], [dict(TURN, command='run')], [dict(TURN, answer='')], [TURN]*33):
            with self.assertRaises(ValueError):
                edit(p, 'interview', dict(turns=value))
        for raw in ('not JSON', '{"question":"1","question":"2"}', '{"question":"1","approved":true}'):
            self.run_stub.return_value = raw
            with self.assertRaisesRegex(ValueError, '已保留原稿'):
                suggest(p, 'interview', preview(p, 'interview')['ticket'])
        p = confirm(edit(edit(p, 'brief', BRIEF), 'copy', COPY), 'copy')
        a = dict(index=1, chapter='one', visual='灯')
        for rows in ([a], [a, a], [a, dict(a, index=2, line='擅改')], [a, dict(a, index=2, file='x')]):
            with self.assertRaises(ValueError):
                self.ask(p, 'script', dict(shots=rows))
        self.assertEqual(call('Open', projectId=p['projectId'])['rev'], p['rev'])
