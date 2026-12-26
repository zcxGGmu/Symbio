"""Whole-workspace backups must include and rebuild the selected logical library."""
from contextlib import redirect_stderr, redirect_stdout
import hashlib
import io
import json
from pathlib import Path
from unittest.mock import patch
import zipfile

from books import archive, library
import desk
import restore_backup
from test_books_archive import Fixture
from test_books_report_history import ReportFixture
from test_books_reports import TEXT


class WorkspaceBooks(Fixture):
    def backup(self):
        return Path(self.call('backup')['path'])

    def task(self):
        task = self.call('save', title='阅读', fields=['本地测试','','',''],
                         state='待处理', step=desk.SCENES['read']['steps'][0])
        return Path('任务') / task['id'] / '000001.json'

    def test_zone_round_trips_with_annotations_and_revisions(self):
        key, _ = self.populate()
        opened = self.call('bookOpen', **key)
        self.study()
        self.add('只属于练习区')
        for zone in (False, True):
            self.practice = zone
            task = self.task()
            expected = self.snap()
            result = self.call('backup')
            self.assertEqual(result['count'], len(expected)+1)
            with zipfile.ZipFile(result['path']) as z:
                entries = json.loads(z.read('清单.json'))
                self.assertEqual(set(entries), {*expected, str(task)})
                self.assertEqual(set(z.namelist()), {*entries, '清单.json'})
                self.assertEqual({k:z.read(k) for k in expected}, expected)
                for k,v in expected.items():
                    self.assertEqual(entries[k], hashlib.sha256(v).hexdigest())
            for wrong in (None, not zone, int(zone), 'true'):
                with self.assertRaises(ValueError):
                    restore_backup.restore(result['path'], self.out, practice=wrong)
            folder = restore_backup.restore(result['path'], self.out, practice=zone)
            self.assertTrue((folder / task).is_file())
            self.assertTrue(library._file(folder).is_file())
            self.assertFalse(any((folder / k).exists() for k in expected))
            self.assertEqual(archive._snapshot(folder, zone), expected)
            self.assertEqual(self.snap(), expected)
            if not zone:
                with patch.object(desk, 'DATA', folder):
                    self.assertEqual(self.call('bookOpen', **key), opened)

    def test_empty_library_and_legacy_path_only_cli(self):
        task = self.task()
        path = self.backup()
        folder = restore_backup.restore(path, self.out)
        self.assertTrue((folder / task).is_file())
        self.assertFalse((folder / '书籍').exists())
        with patch.object(desk.engine, 'STORAGE', self.root), redirect_stdout(io.StringIO()):
            restore_backup.main([str(path)])
        self.assertEqual(len(list((self.root / '本地备份').glob('已恢复-*'))), 1)

    def test_cli_uses_selected_zone_even_when_renamed(self):
        with patch.object(desk.engine, 'STORAGE', self.out), redirect_stdout(io.StringIO()):
            for zone in (False, True):
                self.practice = zone
                self.add('本区原文')
                path = self.backup().rename(self.root / ('正式.zip' if zone else '练习.zip'))
                option, wrong = ('--practice', '--formal') if zone else ('--formal', '--practice')
                with self.assertRaisesRegex(SystemExit, '--practice'):
                    restore_backup.main([str(path)])
                with self.assertRaisesRegex(SystemExit, '资料区'):
                    restore_backup.main([wrong, str(path)])
                with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                    restore_backup.main([option, wrong, str(path)])
                restore_backup.main([option, str(path)])
        self.assertEqual(len(list((self.out / '本地备份').glob('已恢复-*'))), 2)

    def test_invalid_inventory_source_limits_and_paths_fail_before_output(self):
        self.add('原文')
        original = self.snap()
        source = next(k for k in original if k != archive.INDEX)
        invalid = self.root / 'invalid.zip'

        def reject(members, change=lambda s:s):
            entries = {k:hashlib.sha256(v).hexdigest() for k,v in members.items()}
            with zipfile.ZipFile(invalid, 'w', zipfile.ZIP_DEFLATED) as z:
                for k,v in members.items():
                    z.writestr(k, v)
                z.writestr('清单.json', change(json.dumps(entries)))
            with self.assertRaises(ValueError):
                restore_backup.restore(invalid, self.out, practice=False)
            self.assertEqual(list(self.out.iterdir()), [])

        reject(original, lambda s:'{}')
        reject(original, lambda s:s[:-1]+','+s[1:])
        reject(original, lambda s:s.replace(hashlib.sha256(original[source]).hexdigest(), 'f'*64))
        reject({archive.INDEX:original[archive.INDEX]})
        reject({**original, source:b'changed'})
        reject({**original, archive.INDEX:original[archive.INDEX].replace(b'"schema":1', b'"schema":10')})
        for name in ('书籍/../outside', '书籍/library.sqlite3', '书籍/原件/other.pdf'):
            reject({**original, name:b'unexpected'})
        with patch.object(archive, 'MAX_BYTES', sum(map(len, original.values()))-1):
            reject(original)
        with patch.object(archive, 'MAX_FILES', 1):
            reject(original)
        with patch.object(archive, 'read_members', side_effect=AssertionError('oversized member')):
            reject({**original, source:b'x'*(library.BYTE_LIMIT+1)})
        self.assertEqual(self.snap(), original)

    def test_no_failed_copies_or_partial_archives(self):
        self.task()
        self.add('原文')
        original = self.snap()
        with patch.object(archive, 'snapshot', side_effect=ValueError('书库损坏')), self.assertRaises(ValueError):
            self.backup()
        self.assertEqual(list(desk.backup_folder().iterdir()), [])
        path = self.backup()
        with patch.object(archive, '_rebuild', side_effect=OSError('磁盘不足')), self.assertRaises(OSError):
            restore_backup.restore(path, self.out, practice=False)
        self.assertEqual(list(self.out.iterdir()), [])
        self.assertEqual(self.snap(), original)


class WorkspaceReports(ReportFixture):
    def test_report_and_evidence_reopen_from_shared_backup(self):
        result = self.create()
        for schema in (8, 9):
            if schema == 9:
                result = self.call('bookReportEvidence', **self.ref(result), point=1,
                                   role='限制', quote=TEXT[3], anchor=self.spans[3])
            path = self.call('backup')['path']
            with zipfile.ZipFile(path) as z:
                self.assertEqual(json.loads(z.read(archive.INDEX))['schema'], schema)
            folder = restore_backup.restore(path, self.out, practice=False)
            with patch.object(desk, 'DATA', folder):
                reopened = self.call('bookReportOpen', **self.ref(result))
                self.assertEqual(reopened['history'], result['history'])
