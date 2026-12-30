"""Use only isolated, versioned tasks. No model, device or scheduler."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk


class ObservationTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        data = patch.object(desk, 'DATA', self.path)
        data.start()
        self.addCleanup(data.stop)

    def task(self, name, scene='video', practice=True, **fields):
        source = desk.SCENES[scene]
        payload = dict(op='save', scene=scene, title=name, practice=practice,
                       fields=[source['example'], '', '', ''], state='已验收',
                       step=source['steps'][0], text='已核对', checks=[0, 1, 2],
                       proof='原始记录与结果一致', signal='关键句听不清', fix='局部试听')
        request = dict(payload, **fields)
        pending = desk.action(dict(request, state='待验收'))
        if request['state'] == '待验收':
            return pending
        return desk.action(dict(request, id=pending['id'], rev=pending['rev'], audited=True))

    def items(self, practice=True, details=True):
        return desk.action(dict(op='observationList', practice=practice, details=details))['items']

    def draft(self, item):
        p = item['pattern']
        return dict(p, op='propose', practice=True, pattern=p['topic'], kind='流程',
                    observationRevision=item['revision'])

    def test_explicit_zone_and_independent_approvals(self):
        for zone in [None, 'false', 1]:
            with self.assertRaises(ValueError):
                self.items(zone)
        first = self.task('练习 A')
        desk.action(dict(first, op='save', practice=True))
        self.task('正式 A', practice=False)
        self.task('别的场景', scene='film')
        self.task('草稿', state='待验收')
        self.task('无标签', signal='')
        self.assertFalse(self.items())
        self.assertFalse(self.items(False))
        self.task('练习 B', signal='关键句，听不清。')
        self.assertEqual(self.items()[0]['pattern']['count'], 2)
        self.assertFalse(self.items(False))

    def test_read_only_and_minimal_badge(self):
        self.task('样例甲')
        self.task('样例乙')
        before = {p:p.read_bytes() for p in self.path.rglob('*') if p.is_file()}
        with patch.object(desk.engine, 'generate', side_effect=AssertionError):
            summary, = self.items(details=False)
            full, = self.items()
        self.assertEqual(set(summary), {'key', 'members', 'revision'})
        self.assertEqual(summary['revision'], full['revision'])
        self.assertNotIn('样例', json.dumps(summary, ensure_ascii=False))
        self.assertEqual(len(full['records']), 2)
        self.assertEqual(before, {p:p.read_bytes() for p in self.path.rglob('*') if p.is_file()})

    def test_cosmetic_save_evidence_and_withdrawal(self):
        self.task('样例甲')
        t = self.task('样例乙')
        original, = self.items()
        saved = desk.action(dict(t, op='save', practice=True, due='2031-08-05'))
        revised, = self.items()
        self.assertEqual(original['members'], revised['members'])
        self.assertNotEqual(original['revision'], revised['revision'])
        with self.assertRaisesRegex(ValueError, '观察依据已变化'):
            desk.action(self.draft(original))
        updated = desk.action(dict(saved, op='save', practice=True, fix='逐句试听'))
        self.assertNotEqual(original['members'], self.items()[0]['members'])
        desk.action(dict(updated, op='save', practice=True, state='进行中'))
        self.assertFalse(self.items())

    def test_full_group_signature_and_manual_approval(self):
        tasks = [self.task(f'任务 {i}') for i in range(6)]
        item, = self.items()
        self.assertEqual(len(item['members']), 6)
        self.assertEqual(len(item['records']), 5)
        displayed = {s['id'] for s in item['pattern']['sources']}
        last = next(t for t in tasks if t['id'] not in displayed)
        desk.action(dict(last, op='save', practice=True, state='进行中'))
        current, = self.items()
        self.assertEqual(current['pattern']['sources'], item['pattern']['sources'])
        with self.assertRaisesRegex(ValueError, '观察依据已变化'):
            desk.action(self.draft(item))
        draft = self.draft(current)
        with self.assertRaises(ValueError):
            desk.action(dict(draft, practice=False))
        candidate = desk.action(draft)
        self.assertEqual(candidate['status'], '候选')
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            desk.action(draft)
        desk.action(dict(candidate, op='decide', practice=True, status='驳回'))
        self.assertFalse(self.items())
        self.task('下一项')
        self.assertFalse(self.items())
        self.task('又一项')
        self.assertEqual(self.items()[0]['pattern']['count'], 2)
