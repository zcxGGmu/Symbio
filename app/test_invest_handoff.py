"""Synthetic INV-79 round trips. Include the public host in both directions."""
import shutil
import studio_archive
from test_studio_content import TOPIC, call, write
import unittest
from unittest.mock import patch

import desk
import invest_store as store
import restore_backup
from test_invest_backup import members, repack
from test_invest_reports import ReportFixture


class ZoneFixture(ReportFixture):
    def make_backup(self, practice):
        self.ctx.update(practice=practice)
        with patch.object(desk.ZONE, 'practice', practice, create=True):
            if practice:
                store.refresh(self.code)
            v1, v2, *_ = self.update()
            files = members()
            self.assertEqual(len([n for n in files if n.startswith('投资/原件/')]), 2)
        return files, v1, v2

    def check_pair(self, practice, *, public_gate=False):
        files, v1, v2 = self.make_backup(practice)
        raw = files[store.ARCHIVE]
        source = repack(files)
        copies = self.base / 'copies'
        saved = restore_backup.restore(source, copies, practice=practice)
        if practice:
            saved = saved.rename(copies / '练习区')
        with patch.object(desk, 'DATA', copies if practice else saved), \
                patch.object(desk.ZONE, 'practice', practice, create=True):
            for version in (v1, v2):
                self.assertEqual(self.report('Read', id=version['report']['id']), version)
            self.assertEqual(members(), files)

        # Check cleanup in a directory which already contains a valid restore.
        before = set(copies.iterdir())
        if public_gate:
            with self.assertRaisesRegex(ValueError, '资料区'):
                restore_backup.restore(source, copies, practice=not practice)
            self.assertEqual(set(copies.iterdir()), before)
        else:
            with self.assertRaisesRegex(ValueError, '资料区'):
                store.restore(self.base / 'rejected', raw, practice=not practice)
            # A previously recovered, unassigned copy can still be put in the wrong
            # live directory. Neither reading nor exporting it may cross zones.
            with patch.object(desk, 'DATA', self.base / 'misplaced'), \
                    patch.object(desk.ZONE, 'practice', not practice, create=True):
                shutil.copytree(saved / '投资', desk.root() / '投资')
                with self.assertRaisesRegex(ValueError, '资料区'):
                    store.snapshot()
                with self.assertRaisesRegex(ValueError, '资料区'):
                    desk.backup()
                self.assertEqual(list(desk.backup_folder().iterdir()), [])
        self.assertEqual(store.archive(saved), raw)
        with patch.object(desk.ZONE, 'practice', practice, create=True):
            self.assertEqual(members(), files)


class ZonedReports(ZoneFixture):
    def test_formal(self):
        self.check_pair(False)

    def test_practice(self):
        self.check_pair(True)


class PublicRestore(ZoneFixture):
    def test_formal_to_practice(self):
        self.check_pair(False, public_gate=True)

    def test_practice_to_formal(self):
        self.check_pair(True, public_gate=True)


class JointRestore(ZoneFixture):
    def test_video_history_with_report_evidence_and_invalid_snapshots(self):
        first = write('Create', value=TOPIC)
        second = write('Edit', first, part='topic', value=dict(TOPIC, title='月夜'))
        files, v1, v2 = self.make_backup(True)
        self.assertIn(studio_archive.ARCHIVE, files)
        copies = self.base / 'copies'
        source = repack(files)
        with self.assertRaisesRegex(ValueError, '资料区'):
            restore_backup.restore(source, copies)
        saved = restore_backup.restore(source, copies, practice=True)
        saved.rename(copies / '练习区')
        with patch.object(desk, 'DATA', copies), patch.object(desk.ZONE, 'practice', True, create=True):
            for version in (v1, v2):
                self.assertEqual(self.report('Read', id=version['report']['id']), version)
            records = call('History', projectId=second['projectId'], before=3)
            self.assertEqual([r['rev'] for r in records['revisions']], [2, 1])
            self.assertEqual(members(), files)
        before = set(copies.iterdir())
        # Even with a fresh outer checksum, a truncated project invalidates the entire restore.
        files[studio_archive.ARCHIVE] = files[studio_archive.ARCHIVE][:-2]
        with self.assertRaises(ValueError):
            restore_backup.restore(repack(files), copies, practice=True)
        self.assertEqual(set(copies.iterdir()), before)


if __name__ == '__main__':
    unittest.main()
