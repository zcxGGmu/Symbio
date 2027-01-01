"""No live providers or personal storage. Run from app with unittest."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import firefly_team as team


class Teams(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for obj, key, value in [(desk, 'DATA', self.root/'records'), (desk.engine, 'STORAGE', self.root)]:
            patcher = patch.object(obj, key, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.spec = dict(goal='研究海岸生态，整理报告，并准备视频选题', keyword='潮位', notes='核对观测日期。')

    def call(self, op, **data):
        return desk.action(dict({'practice':True, 'op':op}, **data))

    def create(self, **options):
        p = self.call('teamPlan', spec={**self.spec, **options})
        return self.call('teamCreate', spec=p['spec'], signature=p['signature'], confirmed=True)

    def test_no_implicit_access_and_confirmation_bound_to_zone_and_scope(self):
        p = self.call('teamPlan', spec=self.spec)
        self.assertFalse(self.root.joinpath('records').exists())
        self.assertEqual(p['spec']['sources'], [])
        self.assertEqual(p['spec']['outputs'], ['report','video'])
        self.assertEqual(p['roles'][-2]['needs'], ['report','video'])
        for bad in [dict(practice=False),dict(confirmed=False),dict(spec=dict(self.spec, sources=['reading']))]:
            with self.assertRaises(ValueError):
                self.call('teamCreate', **dict(dict(spec=self.spec, signature=p['signature'], confirmed=True), **bad))
        self.assertEqual(self.call('teamList')['runs'], [])
        for values in [dict(sources=['tasks']),dict(sources=['fake']),dict(outputs=[]),dict(outputs=['video']*2)]:
            with self.assertRaises(ValueError):
                self.create(**values)

    def test_versioned_plan_and_restore(self):
        from restore_backup import restore
        run = self.create(sources=['knowledge','tasks'], scenes=['read'])
        self.assertEqual(self.call('teamList', practice=False)['runs'], [])
        with self.assertRaises(ValueError):
            self.call('teamOpen', id=run['id'], practice=False)
        p = self.call('teamPlan', spec=dict(self.spec, goal='制定行动计划'))
        args = dict(id=run['id'], rev=1, spec=p['spec'], signature=p['signature'], confirmed=True)
        changed = self.call('teamRevise', **args)
        self.assertEqual(changed['rev'], 2)
        self.assertEqual(self.call('teamOpen', id=run['id']), changed)
        with self.assertRaises(ValueError):
            self.call('teamRevise', **args)
        file = self.root/'test.zip'
        with patch.object(desk.ZONE, 'practice', True):
            desk._write_backup(desk.DATA/'练习区', file)
        with self.assertRaises(ValueError):
            restore(file, self.root, practice=False)
        folder = restore(file, self.root, practice=True)
        self.assertTrue((folder/team.GROUP/run['id']/'000002.json').exists())
