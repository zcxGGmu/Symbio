"""A file chosen from this zone only. No user paths, no overwrites."""
import io
from pathlib import Path
import shutil
import warnings
import zipfile
from unittest.mock import patch

import desk
from books import archive as arc, backup, library
from test_books_archive import Fixture


class Backup(Fixture):
    def create(self):
        result = self.call('bookBackup')
        path = Path(result['directory']) / result['created']
        self.assertTrue(path.is_file())
        self.assertEqual(library._digest(path.read_bytes()), path.stem.split('-')[-1])
        return path

    def preview(self, path):
        return self.call('bookRestorePreview', name=path.name)

    def recover(self, preview, target='copy'):
        return self.call('bookRestore', name=preview['name'], target=target,
                         confirmation=preview['confirmations'][target])

    def test_zip_fidelity_and_existing_library_untouched(self):
        self.assertEqual(self.call('bookBackups', offset=0)['items'], [])
        self.assertFalse(self.data.exists())
        with self.assertRaisesRegex(ValueError, '还没有'):
            self.call('bookBackup')
        self.populate()
        original = self.snap()
        path = self.create()
        with zipfile.ZipFile(path) as archive:
            self.assertEqual(set(archive.namelist()), {*original, '清单.json'})
        self.add('较新的版本')
        later = self.snap()
        preview = self.preview(path)
        self.assertEqual(preview['counts']['versions'], 2)
        self.assertEqual(set(preview['confirmations']), {'copy'})
        with self.assertRaises(ValueError):
            self.call('bookRestore', name=path.name, target='empty', confirmation=preview['confirmations']['copy'])
        with self.assertRaises(ValueError):
            self.call('bookRestore', name=path.name, target='copy', confirmation='wrong')
        out = Path(self.recover(preview)['directory'])
        self.assertEqual(out.parent.parent,path.parent)
        self.assertEqual(arc._snapshot(out.parent,False),original)
        self.assertEqual(self.snap(),later)
        self.assertEqual(self.call('bookBackups', offset=0)['count'],1)

    def test_recover_copy_with_damaged_live_database(self):
        self.practice = True
        key, _ = self.populate()
        expected = self.call('bookOpen', **key, history=True)
        path = self.create()
        damaged = library._file(self.data / '练习区')
        damaged.write_bytes(b'broken database')
        with self.assertRaises(ValueError):
            self.call('bookOpen', **key, history=True)
        self.assertEqual(self.call('bookBackups', offset=0)['items'][0]['name'], path.name)
        preview = self.preview(path)
        self.assertEqual(set(preview['confirmations']), {'copy'})
        out = Path(self.recover(preview)['directory'])
        self.assertEqual(damaged.read_bytes(), b'broken database')
        self.assertEqual(arc._snapshot(out.parent, True), backup._unpack(path.read_bytes(), True))
        shutil.copytree(out, self.out / '练习区' / '书籍')
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(self.call('bookOpen', **key, history=True), expected)

    def test_fresh_root_restore_and_reopen(self):
        key, _ = self.populate()
        expected = self.call('bookOpen', **key)
        path = self.create()
        with patch.object(desk,'DATA', self.root / 'new'):
            folder = backup._folder(False)
            folder.mkdir(parents=True)
            shutil.copyfile(path,folder/path.name)
            preview = self.preview(path)
            self.assertIn('empty',preview['confirmations'])
            self.assertEqual(self.recover(preview, 'empty')['target'],'empty')
            self.assertEqual(self.call('bookOpen', **key),expected)
            with self.assertRaises(ValueError):
                self.recover(preview,'empty')

    def test_zone_path_and_replacement(self):
        self.populate()
        path = self.create()
        for name in ['../'+path.name, str(path),'',path.name+'.part', None]:
            with self.assertRaises(ValueError):
                self.call('bookRestorePreview',name=name)
        with self.assertRaises(ValueError):
            self.call('bookBackup',path='/tmp')
        self.practice = True
        self.assertFalse(self.call('bookBackups',offset=0)['items'])
        other = backup._folder(True)
        other.mkdir()
        (other/path.name).symlink_to(path)
        with self.assertRaises(ValueError):
            self.preview(path)
        (other/path.name).unlink()
        shutil.copyfile(path,other/path.name)
        with self.assertRaisesRegex(ValueError,'资料区'):
            self.preview(path)
        self.practice = False
        preview = self.preview(path)
        path.write_bytes(path.read_bytes()[:-2])
        with self.assertRaisesRegex(ValueError,'损坏'):
            self.recover(preview)
        self.assertEqual(list(path.parent.iterdir()),[path])

    def test_duplicate_member_link_and_oversize_zip(self):
        self.populate()
        good = self.snap()
        for name in [arc.INDEX,'../outside','书籍/书库.json/','书籍/data.sqlite3','书籍/原件/'+'a'*16+'.utf8']:
            raw = io.BytesIO()
            with warnings.catch_warnings(), zipfile.ZipFile(raw,'w') as z:
                warnings.simplefilter('ignore',UserWarning)
                for k,v in good.items():
                    z.writestr(k,v)
                z.writestr(name,b'A'*(library.BYTE_LIMIT+1))
                z.writestr('清单.json',b'{}')
            with self.assertRaises(ValueError):
                backup._unpack(raw.getvalue(), False)
        with self.assertRaisesRegex(ValueError,'不完整'):
            bad = b'not a zip'
            path = self.create()
            (path.parent/(path.name[:-68]+library._digest(bad)+'.zip')).write_bytes(bad)
            self.preview(path.parent/(path.name[:-68]+library._digest(bad)+'.zip'))

    def test_no_partial_publish_on_error_and_paged_history(self):
        self.populate()
        with patch.object(backup.os,'fsync', side_effect=OSError('模拟磁盘不足')), self.assertRaises(ValueError):
            self.call('bookBackup')
        self.assertEqual(list(backup._folder(False).iterdir()),[])
        for _ in range(9):
            path = self.create()
        with backup._lock, self.assertRaisesRegex(ValueError,'正在备份'):
            self.call('bookBackup')
        self.assertEqual(len(self.call('bookBackups',offset=8)['items']),1)
        self.assertEqual(len(self.call('bookBackups',offset=0)['items']),8)
        preview = self.preview(path)
        with patch.object(arc,'_rebuild',side_effect=OSError('模拟中断')),self.assertRaises(ValueError):
            self.recover(preview)
        self.assertEqual(len(list(path.parent.iterdir())),9)

    def test_practice_only_history_and_linked_folder(self):
        self.study()
        path = self.create()
        restored = self.recover(self.preview(path))
        self.assertEqual(restored['counts']['revisions'], 2)
        self.assertEqual(arc._snapshot(Path(restored['directory']).parent,True), self.snap())
        self.practice = False
        folder = backup._folder(False)
        folder.symlink_to(path.parent)
        with self.assertRaises(ValueError):
            self.call('bookBackups',offset=0)
