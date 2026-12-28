"""Exercise the actual maker dispatch with disposable projects, no external services."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
import json
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

import desk
import production
import studio_content as content
from test_production import SHOT


TOPIC = dict(title='星空', angle='一盏路灯', seconds=300, platforms=['B 站', 'YouTube'])
BRIEF = dict(audience='通勤者', point='光的方向', style='观察记录')
COPY = dict(body='看见星星。\n抬头。')
SCRIPT = dict(shots=[dict(id='1'*16, chapter='起', visual='天空', line='看见星星。', frames=3600),
                     dict(id='2'*16, chapter='承', visual='灯', line='抬头。', frames=5400)])


def call(op, **data):
    return desk.action(dict({'op': 'makerContent' + op, 'scene': 'video', 'practice': True}, **data))


def write(op, state=None, **data):
    args = dict(actionId=uuid4().hex, rev=0, epoch=0)
    if state:
        args.update({k: state[k] for k in ('projectId', 'rev', 'epoch')})
    args.update(data)
    return call(op, **args)


def confirm(state, part):
    return write('Confirm', state, part=part, version=state['refs'][part], approved=True)


def edit(state, part, value):
    return write('Edit', state, part=part, value=value)


def scripted():
    p = write('Create', value=TOPIC)
    p = edit(confirm(p, 'topic'), 'brief', BRIEF)
    p = edit(p, 'copy', COPY)
    p = edit(confirm(p, 'copy'), 'script', SCRIPT)
    return confirm(p, 'script')


class Projects(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = self.root / '练习区' / '内容视频'
        self.db = self.folder / '工程.sqlite3'
        for p in (patch.object(desk, 'DATA', self.root),
                  patch.object(desk.engine, 'generate', side_effect=AssertionError('offline'))):
            p.start()
            self.addCleanup(p.stop)

    def test_persistent_gate_history_and_upstream_edits(self):
        p = scripted()
        key = p['projectId']
        loaded = call('Open', projectId=key)
        self.assertEqual(loaded['stage'], 'demo')
        self.assertEqual(loaded['approvals']['script']['inputs'], p['refs'])
        self.assertEqual(loaded['documents']['script'], SCRIPT)
        self.assertEqual(loaded['rev'], 7)
        self.assertEqual(loaded['epoch'], 4)
        self.assertEqual(edit(p, 'topic', TOPIC)['rev'], p['rev'])
        changed = edit(p, 'script', dict(shots=[dict(SCRIPT['shots'][0], frames=4000), SCRIPT['shots'][1]]))
        self.assertEqual(set(changed['approvals']), {'topic', 'copy'})
        new = edit(confirm(changed, 'script'), 'copy', dict(body='另一段。'))
        self.assertEqual(new['stage'], 'writing')
        self.assertEqual(set(new['approvals']), {'topic'})
        self.assertNotIn('script', new['documents'])
        older = call('Read', projectId=key, revision=p['rev'])
        self.assertEqual(older, loaded)
        restored = write('Restore', new, part='copy', fromRev=older['rev'])
        self.assertEqual(restored['rev'], new['rev'] + 1)
        self.assertEqual(restored['documents']['copy'], COPY)
        self.assertNotIn('copy', restored['approvals'])
        self.assertNotIn('script', restored['refs'])
        self.assertEqual(call('History', projectId=key, before=99)['revisions'][0]['event'], 'Restore')
        reset = edit(restored, 'topic', dict(TOPIC, angle='夜景'))
        self.assertEqual(reset['approvals'], {})
        self.assertEqual(set(reset['documents']), {'topic'})
        self.assertEqual(reset['stage'], 'research')

    def test_no_skips_no_injected_state_or_fake_media(self):
        p = write('Create', value=TOPIC)
        bad = [
            lambda: edit(p, 'brief', BRIEF), lambda: edit(p, 'copy', COPY),
            lambda: edit(p, 'script', SCRIPT),
            lambda: write('Edit', p, part='topic', value=TOPIC, stage='delivered'),
            lambda: write('Confirm', p, part='topic', approved=1, version=1),
            lambda: write('Confirm', p, part='topic', approved=True, version=2),
            lambda: write('Edit', p, rev=True, part='topic', value=TOPIC),
            lambda: write('Edit', p, epoch=True, part='topic', value=TOPIC),
            lambda: write('Import', source=None),
            lambda: write('Create', value=dict(TOPIC, seconds=True)),
            lambda: write('Create', value=dict(TOPIC, file='/outside')),
            lambda: write('Create', value=dict(TOPIC, platforms=['B 站', 'B 站'])),
            lambda: call('Read', projectId=p['projectId'], revision=None),
        ]
        for i, fn in enumerate(bad):
            with self.subTest(i=i), self.assertRaises(ValueError):
                fn()
        self.assertEqual(call('Open', projectId=p['projectId'])['rev'], 1)
        p = confirm(p, 'topic')
        with self.assertRaises(ValueError):
            edit(p, 'copy', COPY)
        p = edit(edit(p, 'brief', BRIEF), 'copy', COPY)
        with self.assertRaises(ValueError):
            edit(p, 'script', SCRIPT)
        p = confirm(p, 'copy')
        for shot in [dict(SCRIPT['shots'][0], id='2'*16), dict(SCRIPT['shots'][0], frames=1.5),
                     dict(SCRIPT['shots'][0], line='漏字'), dict(SCRIPT['shots'][0], path='/outside')]:
            with self.assertRaises(ValueError):
                edit(p, 'script', {'shots': [shot, SCRIPT['shots'][1]]})
        p = confirm(edit(p, 'script', SCRIPT), 'script')
        for part in ('demo', 'film'):
            with self.assertRaises(ValueError):
                edit(p, part, {'verified': True})
            with self.assertRaises(ValueError):
                write('Confirm', p, part=part, approved=True, version=1)

    def test_later_gates_revoke_together_in_domain_model(self):
        # Internal state transitions only. The HTTP caller cannot submit media receipts.
        p = scripted()
        with self.assertRaises(ValueError):
            content.transition(p, 'film', False, 't')
        with self.assertRaises(ValueError):
            content.transition(p, 'demo', False, 't')
        p = edit(p, 'selection', dict(scriptRev=p['refs']['script'], ranges=[[0, 3600]]))
        for part in ('demo', 'film'):
            content.transition(p, part, False, 't')
            content.transition(p, part, True, 't')
        self.assertEqual(p['stage'], 'delivered')
        content.transition(p, 'demo', False, 't')
        self.assertEqual(p['stage'], 'demo')
        self.assertEqual(set(p['approvals']), {'topic', 'copy', 'script'})
        self.assertNotIn('film', p['refs'])
        content.transition(p, 'brief', False, 't')
        self.assertEqual(set(p['approvals']), {'topic'})
        self.assertEqual(set(p['refs']), {'topic', 'brief'})

    def test_selection_binds_script_and_cannot_approve_media(self):
        p = scripted()
        self.assertEqual(p['demoPlan']['ranges'], [[0, 3600]])
        self.assertNotIn('selection', p['refs'])
        chosen = dict(scriptRev=p['refs']['script'], ranges=[[7200, 9000], [0, 1800]])
        for value in (dict(chosen, scriptRev=3), dict(chosen, ranges=None),
                      dict(chosen, ranges=[[0, 3601]]), dict(chosen, ranges=[[0, 3000], [0, 600]])):
            with self.assertRaises(ValueError):
                edit(p, 'selection', value)
        q = edit(p, 'selection', chosen)
        self.assertEqual(q['stage'], 'demo')
        self.assertEqual(q['approvals'], p['approvals'])
        self.assertEqual(q['demoPlan']['segments'][1]['output'], 1800)
        self.assertEqual(call('Open', projectId=q['projectId'])['documents']['selection'], chosen)
        with self.assertRaises(ValueError):
            confirm(q, 'selection')
        changed = edit(q, 'script', dict(shots=[dict(SCRIPT['shots'][0], frames=1500),
                                               dict(SCRIPT['shots'][1], frames=1500)]))
        self.assertNotIn('selection', changed['refs'])
        self.assertNotIn('demoPlan', changed)
        short = confirm(changed, 'script')
        self.assertEqual(short['demoPlan']['frames'], 3000)
        with self.assertRaises(ValueError):
            write('Restore', short, part='selection', fromRev=q['rev'])
        short = edit(short, 'selection', dict(scriptRev=short['refs']['script'], ranges=[[0, 3000]]))
        self.assertFalse(short['demoPlan']['segments'][0]['partial'])

    def test_more_than_24_shots_and_ten_minutes_without_changing_quick(self):
        p = confirm(write('Create', value=dict(TOPIC, seconds=1800)), 'topic')
        p = edit(p, 'brief', BRIEF)
        lines = [('第 %s 段。' % i) * 55 for i in range(30)]
        p = confirm(edit(p, 'copy', dict(body='\n'.join(lines))), 'copy')
        shots = [dict(id=desk.uid(), chapter='章 %s' % (i//6), line=line,
                      frames=1800, visual='说明图') for i, line in enumerate(lines)]
        p = confirm(edit(p, 'script', dict(shots=shots)), 'script')
        saved = call('Open', projectId=p['projectId'])['documents']
        self.assertEqual(saved['copy']['body'], '\n'.join(lines))
        self.assertEqual(sum(s['frames'] for s in saved['script']['shots']), 54000)
        with self.assertRaises(ValueError):
            production.studio_ai.plan([SHOT] * 30)

    def test_idempotent_actions_reload_latest_and_reject_reuse(self):
        token = uuid4().hex
        p = write('Create', actionId=token, value=TOPIC)
        first = confirm(p, 'topic')
        replay = write('Create', actionId=token, value=TOPIC)
        self.assertEqual(replay['rev'], first['rev'])
        self.assertEqual(replay['appliedRev'], 1)
        self.assertTrue(replay['replayed'])
        self.assertEqual(len(call('List')['projects']), 1)
        with self.assertRaises(ValueError):
            write('Create', actionId=token, value=dict(TOPIC, title='不同'))
        with self.assertRaises(ValueError):
            write('Confirm', p, part='topic', approved=True, version=1)
        with self.assertRaises(ValueError):
            write('Edit', first, epoch=4, part='topic', value=TOPIC)

    def test_concurrent_only_one_writer_wins(self):
        p = write('Create', value=TOPIC)
        def race(i):
            try:
                return edit(p, 'topic', dict(TOPIC, title=str(i)))['rev']
            except ValueError as e:
                self.assertIn('更新', str(e))
                return 0
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(race, range(4))), 2)

    def test_zone_schema_and_path_fail_closed(self):
        self.assertFalse(call('List')['projects'])
        self.assertFalse(self.db.exists())
        state = write('Create', value=TOPIC)
        for args in [dict(practice=False), dict(practice=1), dict(scene='media')]:
            with self.assertRaises(ValueError):
                call('Open', projectId=state['projectId'], **args)
        self.assertFalse((self.root / '内容视频').exists())
        with self.assertRaises(ValueError):
            call('Open', projectId='../x')
        db = sqlite3.connect(self.db)
        db.execute('PRAGMA user_version=99')
        db.close()
        with self.assertRaisesRegex(ValueError, '版本不匹配'):
            call('List')
        self.folder.rename(self.root / 'old')
        self.folder.symlink_to(self.root / 'old')
        with self.assertRaisesRegex(ValueError, '目录异常'):
            call('List')

    def test_failure_rolls_back_document_and_retry_key(self):
        p = write('Create', value=TOPIC)
        token = uuid4().hex
        with patch.object(content, 'view', side_effect=OSError('write failure')):
            with self.assertRaises(OSError):
                write('Confirm', p, actionId=token, part='topic', version=1, approved=True)
        self.assertEqual(call('Open', projectId=p['projectId'])['rev'], 1)
        self.assertFalse(write('Confirm', p, actionId=token, part='topic',
                               version=1, approved=True)['replayed'])

    def legacy(self):
        def act(op, **d):
            return desk.action(dict(d, op=op, practice=True))
        task = act('save', scene='media', title='未共享母稿', text='仅媒体可见'*500,
                   fields=['读者', '', '', ''], step='母稿', state='进行中')
        letter = act('deliver', id=task['id'], rev=task['rev'], to='video', purpose='示例',
                     summary='仅共享摘要', until=(date.today()+timedelta(days=1)).isoformat())
        task = act('transition', id=letter['id'], rev=letter['rev'], actor='video', move='accept')
        plan = act('makerPlan', id=task['id'], rev=task['rev'], version=0, shots=[SHOT])
        return dict(id=task['id'], rev=task['rev'], epoch=task['epoch'], version=plan['rev'])

    def test_read_only_preview_copy_revocation_and_no_resurrection(self):
        source = self.legacy()
        file = self.root / '练习区' / '创作' / (source['id'] + '.json')
        old = file.read_bytes()
        preview = call('Preview', source=source)
        self.assertNotIn('仅媒体可见', json.dumps(preview, ensure_ascii=False))
        self.assertFalse(self.db.exists())
        token = uuid4().hex
        p = write('Import', source=source, actionId=token)
        self.assertEqual(p['approvals'], {})
        self.assertEqual(p['seed'], preview['seed'])
        self.assertEqual(file.read_bytes(), old)
        approved = confirm(p, 'topic')
        with self.assertRaisesRegex(ValueError, '模型使用范围'):
            call('WriterPreview', projectId=approved['projectId'], rev=approved['rev'],
                 epoch=approved['epoch'], mode='interview')
        desk.action(dict(op='transition', practice=True, id=source['id'], rev=source['rev'],
                         actor='media', move='withdraw'))
        for fn in (lambda: call('Open', projectId=p['projectId']),
                   lambda: call('Read', projectId=p['projectId'], revision=1),
                   lambda: write('Import', source=source, actionId=token),
                   lambda: edit(p, 'topic', TOPIC)):
            with self.assertRaises(ValueError):
                fn()
        self.assertEqual(call('List'), {'projects': [], 'blocked': 1})
        self.assertEqual(file.read_bytes(), old)

    def test_preview_stale_when_quick_shots_change(self):
        source = self.legacy()
        desk.action(dict(op='makerPlan', practice=True, id=source['id'], rev=source['rev'],
                         version=source['version'], shots=[dict(SHOT, line='修改口播')]))
        with self.assertRaises(ValueError):
            write('Import', source=source)
