"""H20 access boundaries, lost volumes and transaction fault injection."""
from contextlib import closing
from copy import deepcopy
import errno
import os
from pathlib import Path
import sqlite3
from unittest.mock import patch

import desk
import restore_backup
from hub import store
import test_hub_journey
import test_hub_relay
from test_hub_graph import link
from test_hub_plans import PlanEditor
from test_hub_projects import project
from voice.test_source import Source, pair, select


def invoke(op, practice=False, **fields):
    return desk.action(dict(op=op, practice=practice, **fields))


class Rollout(PlanEditor):
    def test_both_journeys_in_fresh_practice_only_libraries(self):
        # Route all fixture requests through the public practice flag, including
        # desk-level reads outside actions. Keep every authorization check live.
        dispatch = desk.action
        for case, exercise in ((test_hub_relay.Relay(), test_hub_relay.Relay.test_real_chain_through_verified_video_delivery_and_personal_review),
                               (test_hub_journey.Journey(), test_hub_journey.Journey.test_interest_to_personal_review_without_implied_validation)):
            with self.subTest(case=exercise.__name__):
                try:
                    case.setUp()
                    with patch.object(desk.ZONE, 'practice', True), patch.dict(os.environ, SYMBIO_HUB_MODE='practice'), \
                            patch.object(desk, 'action', lambda d: dispatch(dict(d, practice=True))), \
                            patch('socket.socket.connect', side_effect=AssertionError):
                        case.zone = True
                        case.open()
                        exercise(case)
                        self.assertEqual([p.name for p in desk.DATA.iterdir()], ['练习区'])
                        self.assertEqual(len(store.read(desk.root(), True).data['projects']), 1)
                        self.assertEqual(len(list((desk.root()/'review').glob('*.json'))), 1)
                finally:
                    case.doCleanups()

    def test_default_off_and_unrecognized_modes_do_not_scan_or_create(self):
        for mode in ('', 'unknown', 'FULL', 'off'):
            with patch.dict(os.environ, SYMBIO_HUB_MODE=mode), patch.object(store, 'read', side_effect=AssertionError):
                if not mode:
                    del os.environ['SYMBIO_HUB_MODE']
                for zone in (True, False):
                    for op in ('hubAttention', 'hubProjectOpen', 'hubOpen', 'hubProjectIndex',
                               'hubProjectInspect', 'hubPlanCommit', 'hubEditCommit', 'hubChanges'):
                        with self.assertRaisesRegex(ValueError, '未开启'):
                            invoke(op, zone)
        self.assertFalse(desk.DATA.exists())

    def test_practice_only_cannot_enable_formal_with_request_fields(self):
        with patch.dict(os.environ, SYMBIO_HUB_MODE='practice'):
            with self.assertRaises(ValueError):
                invoke('hubProjectOpen', False, hubAccess='full')
            with self.assertRaises(ValueError):
                invoke('hubProjectOpen', 1)
            with self.assertRaises(ValueError):
                invoke('hubProjectOpen', True, mode='full')
            self.zone = True
            self.open()
            self.save(dict(action='goal', id='', title='练习', success='练习', horizon='季度'))
            self.assertTrue(store.path(desk.DATA/'练习区').is_file())
            self.assertFalse(store.path(desk.DATA).exists())
            with self.assertRaises(ValueError):
                invoke('hubProjectList', scope=self.scope)

    def test_only_selected_project_read_and_no_change_writes(self):
        self.prepare()
        other = self.save(project(self.gid, title='第二个项目', brief='不应显示的另一项说明'))
        self.save(link(other, self.task('career', title='另一项工作')))
        before = store.read(desk.DATA, False)
        desk.action(dict(self.source, op='save', text='项目来源已有修改'))
        with patch.dict(os.environ, SYMBIO_HUB_MODE='readonly'), patch.object(store, 'save', side_effect=AssertionError):
            index = invoke('hubProjectIndex')
            self.assertEqual({p['id'] for p in index['choices']}, {self.pid,other})
            self.assertNotIn('不应显示', str(index))
            view = invoke('hubProjectInspect', id=self.pid, revision=index['revision'])
            self.assertNotIn('另一项', str(view))
            self.assertIn('待复核', str(view))
            self.assertEqual(len(view['items']), 2)
            with self.assertRaises(ValueError):
                invoke('hubProjectInspect', id=other, revision='stale')
            scope = invoke('hubOpen', scenes=['read'])['scope']
            self.assertEqual(invoke('hubSnapshot', scope=scope, cursor='')['total'], 1)
            invoke('hubClose', scope=scope)
            for op in ('hubProjectList', 'hubChanges', 'hubAttention', 'hubEditPreview', 'hubPlanCommit'):
                with self.assertRaisesRegex(ValueError, '只允许'):
                    invoke(op, scope=self.scope)
            with self.assertRaisesRegex(ValueError, '只允许'):
                invoke('reviewSave', confirmation='a'*64, scene='review', scope=self.scope)
            with self.assertRaisesRegex(ValueError, '只允许'):
                invoke('deliver', relay=dict(id=self.first, scope=self.scope, revision='x', authorized=True))
        self.assertEqual(before, store.read(desk.DATA, False))
        self.save(dict(action='revoke', projectId=self.pid, id=self.first))
        with self.assertRaises(ValueError):
            invoke('hubProjectInspect', id=self.pid, revision=index['revision'])
        view = invoke('hubProjectInspect', id=self.pid, revision=invoke('hubProjectIndex')['revision'])
        self.assertNotIn('书摘原题', str(view))
        self.assertIn('不可用', str(view))

    def test_disable_with_pending_confirmation_and_reopen_backup(self):
        self.prepare()
        ticket = self.ticket(self.trial())
        original = store.read(desk.DATA, False)
        with patch.dict(os.environ, SYMBIO_HUB_MODE='off'):
            with self.assertRaisesRegex(ValueError, '未开启'):
                self.call('hubPlanCommit', **ticket)
            path = Path(invoke('backup')['path'])
            restored = restore_backup.restore(path, desk.DATA.parent/'restore', practice=False)
            self.assertEqual(store.read(restored, False).data, original.data)
            self.assertEqual(store.read(restored, False).grants, {})
            self.assertEqual(desk.read('任务', self.source['id']), self.source)

    def test_exclusive_lock_and_full_disk_never_advance_generation(self):
        self.prepare()
        before = store.read(desk.DATA, False)
        with closing(sqlite3.connect(store.path(desk.DATA))) as db:
            db.execute('BEGIN EXCLUSIVE')
            with self.assertRaisesRegex(ValueError, '忙碌'):
                invoke('hubAttention')
            db.rollback()
        changed = deepcopy(before)
        changed.data['projects'][self.pid]['title'] = '失败的写入不应落库'
        with self.assertRaisesRegex(ValueError, '磁盘不可用'):
            def full():
                raise sqlite3.OperationalError('database or disk is full')
            store.save(desk.DATA, changed, 'a'*32, 'b'*64, check_time=full)
        self.assertEqual(before, store.read(desk.DATA, False))
        self.assertIsNone(store.receipt(desk.DATA, False, 'a'*32, 'b'*64))
        with patch.object(desk, '_write_backup', side_effect=OSError(errno.ENOSPC, 'full')):
            with self.assertRaises(OSError):
                invoke('backup')
        self.assertFalse(list(desk.backup_folder().glob('*.zip')))

    def test_lost_external_library_and_replaced_root_do_not_fall_back(self):
        self.prepare()
        external = desk.DATA.parent/'volume'/'本地资料'
        pair(external)
        source = Source(current=desk.DATA)
        token = select(source, external)
        external.parent.rename(external.parent.with_name('disconnected'))
        with self.assertRaises(ValueError):
            source.read(dict(practice=False, source=token, details=True))
        intent = self.ticket(self.trial())
        desk.DATA.rename(desk.DATA.with_name('unmounted'))
        with self.assertRaises(ValueError):
            self.call('hubPlanCommit', **intent)
        self.assertFalse(desk.DATA.exists())
