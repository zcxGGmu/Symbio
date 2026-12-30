"""H06. Independent storage, logical backups and restore into a new directory."""
import hashlib
import json
from pathlib import Path
import sqlite3
from unittest.mock import patch
import zipfile

import desk
import restore_backup
from hub import store
from test_hub_baseline import Sandbox

G = 'a'*16
P = 'b'*16
REQUEST = 'c'*32
INTENT = 'd'*64


def fixture(zone=False):
    s = store.State(zone)
    s.data['goals'][G] = dict(id=G, rev=1, title='练习' if zone else '本地目标', success='完成交付',
                              rank=1, horizon='季度', status='进行中', origin=dict(id=P, rev=2, scene='read'))
    s.data['projects'][P] = dict(id=P, rev=1, goalId=G, ownerScene='media', title='样稿', brief='',
                                  criteria=[dict(label='交样稿', confirmedAt='')], status='进行中',
                                  deadlineAt='2026-01-12T15:00+08:00')
    s.grants[G] = '2026-02-01'
    return s


class Storage(Sandbox):
    def put(self, zone=False):
        base = desk.DATA/'练习区' if zone else desk.DATA
        store.save(base, fixture(zone), REQUEST, INTENT)
        return store.read(base, zone)

    def backup(self, zone=False):
        return Path(desk.action(dict(op='backup', practice=zone))['path'])

    def test_no_implicit_db_and_legacy_archive(self):
        self.assertFalse(store.read(desk.DATA, False).library)
        self.assertFalse(desk.DATA.exists())
        self.task('review')
        archive = self.backup()
        self.assertFalse(store.path(desk.DATA).exists())
        with zipfile.ZipFile(archive) as z:
            self.assertNotIn(store.ARCHIVE, z.namelist())
        result = restore_backup.restore(archive, desk.DATA.parent/'out')
        self.assertFalse(store.path(result).exists())

    def test_restart_zones_requests_and_concurrency(self):
        a, b = self.put(), self.put(True)
        self.assertNotEqual(a.library, b.library)
        self.assertNotEqual(a.data, b.data)
        with self.assertRaises(ValueError):
            store.read(desk.DATA, True)
        self.assertEqual(store.receipt(desk.DATA, False, REQUEST, INTENT), dict(generation=1, replay=True))
        self.assertTrue(store.save(desk.DATA, fixture(), REQUEST, INTENT)['replay'])
        with self.assertRaisesRegex(ValueError, '不同操作'):
            store.save(desk.DATA, a, REQUEST, '0'*64)
        self.assertEqual(store.save(desk.DATA, a, '1'*32, INTENT)['generation'], 2)
        with self.assertRaisesRegex(ValueError, '变化'):
            store.save(desk.DATA, a, '2'*32, INTENT)
        self.assertIsNone(store.receipt(desk.DATA, False, '2'*32, INTENT))
        self.assertEqual(store.read(desk.DATA, False).generation, 2)

    def test_budget_capacity_and_rollback(self):
        state = self.put()
        with patch.object(store, 'LIMIT', 20):
            with self.assertRaises(ValueError):
                store.save(desk.DATA, state, '1'*32, INTENT)
            with self.assertRaises(ValueError):
                self.backup()
        self.assertFalse(list(desk.backup_folder().glob('*.zip')))
        self.assertEqual(store.read(desk.DATA, False).generation, 1)

    def test_new_identity_no_grants_or_request_history(self):
        for zone in (False, True):
            state = self.put(zone)
            archive = self.backup(zone)
            with zipfile.ZipFile(archive) as z:
                self.assertEqual(set(z.namelist()), {store.ARCHIVE, '清单.json'})
                doc = z.read(store.ARCHIVE).decode()
                for secret in (REQUEST, INTENT, '2026-02-01', state.library, 'grants'):
                    self.assertNotIn(secret, doc)
            out = desk.DATA.parent/('restore-'+str(zone))
            for bad in (None, not zone, 1):
                with self.assertRaises(ValueError):
                    restore_backup.restore(archive, out, practice=bad)
                self.assertFalse(list(out.glob('*')))
            folder = restore_backup.restore(archive, out, practice=zone)
            restored = store.read(folder, zone)
            self.assertEqual(restored.data, state.data)
            self.assertNotEqual(restored.library, state.library)
            self.assertEqual(restored.grants, {})
            self.assertIsNone(store.receipt(folder, zone, REQUEST, INTENT))
            with self.assertRaises(ValueError):
                store.save(folder, state, '1'*32, INTENT)

    def test_tamper_dangling_oversized_and_duplicate_keys_clean_up(self):
        self.put()
        raw = store.archive(desk.DATA, False)
        bad = json.loads(raw)
        bad['data']['projects'][P]['goalId'] = 'f'*16
        output = desk.DATA.parent/'temp'
        for body in (store.encode(bad).encode(), raw.replace(b'"schemaVersion":1', b'"schemaVersion":3'),
                     raw.replace(b'"practice":false', b'"practice":false,"practice":false'),
                     raw.replace(b'"origin":', b'"unknown":'), raw):
            packet = desk.DATA.parent/'broken.zip'
            with zipfile.ZipFile(packet, 'w') as z:
                z.writestr(store.ARCHIVE, body)
                z.writestr('清单.json', json.dumps({store.ARCHIVE: hashlib.sha256(body).hexdigest()
                                                  if body != raw else '0'*64}))
            with self.assertRaises(ValueError):
                restore_backup.restore(packet, output, practice=False)
            self.assertFalse(list(output.glob('*')))
        archive = self.backup()
        with patch.object(store, 'LIMIT', len(raw)-1), self.assertRaises(ValueError):
            restore_backup.restore(archive, output, practice=False)
        self.assertFalse(list(output.glob('*')))

    def test_no_symlinks_or_unrecognized_schema(self):
        self.put()
        path = store.path(desk.DATA)
        copy = path.rename(path.with_suffix('.other'))
        path.symlink_to(copy)
        with self.assertRaises(ValueError):
            self.backup()
        path.unlink()
        copy.rename(path)
        with sqlite3.connect(path) as db:
            db.execute('PRAGMA user_version=99')
        db.close()
        with self.assertRaises(ValueError):
            store.read(desk.DATA, False)
        with self.assertRaises(ValueError):
            self.backup()
