"""Exercise content-video ZIP entries against real temporary project databases."""
from contextlib import closing
from datetime import timedelta
import hashlib
import io
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
import zipfile

import desk
import production
import studio_archive as archive
import studio_content as content
import studio_delivery as delivery
import studio_schedule as schedule
import studio_sources as sources
import studio_topics as topics
from test_studio_content import TOPIC, call, confirm, edit, scripted, write
from test_studio_schedule import NOW
from test_studio_sources import save
from test_studio_topics import fixture, URL


def repack(snapshot, change):
    """Rehash edited records, so that a digest alone cannot satisfy these checks."""
    buf = io.BytesIO()
    with zipfile.ZipFile(snapshot[0]) as z:
        records = [json.loads(line) for line in z.read(archive.ARCHIVE).splitlines()]
    change(records)
    data = ''.join(content.encode(r)+'\n' for r in records).encode()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr(archive.ARCHIVE, data)
    return buf, {archive.ARCHIVE: hashlib.sha256(data).hexdigest()}


class StudioArchive(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.live = self.home/'live'
        self.base = self.live/'练习区'
        self.db = self.base/'内容视频'/'工程.sqlite3'
        self.out = self.home/'restore'/'练习区'
        self.out.mkdir(parents=True)
        for ctx in (patch.object(desk, 'DATA', self.live),
                    patch.object(desk.ZONE, 'practice', True, create=True),
                    patch.object(production, 'ACCESS', {}),
                    patch('engine.run', side_effect=AssertionError('offline'))):
            ctx.start()
            self.addCleanup(ctx.stop)

    def snapshot(self, practice=True):
        buf, entries = io.BytesIO(), {}
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
            archive.add_to_zip(self.base, z, entries, practice=practice)
        return buf, entries

    def restore(self, snapshot, practice=True):
        buf, entries = snapshot
        with zipfile.ZipFile(buf) as z:
            archive.restore(self.out, z, entries, practice=practice)

    def test_snapshot_history_replay_and_media_exclusion(self):
        token = uuid4().hex
        first = write('Create', actionId=token, value=TOPIC)
        p = scripted()
        chosen = edit(p, 'selection', dict(scriptRev=p['refs']['script'], ranges=[[0, 3600]]))
        changed = edit(chosen, 'copy', dict(body='新的段落。'))
        write('Restore', changed, part='copy', fromRev=p['rev'])
        final = call('Open', projectId=p['projectId'])
        chosen = call('Read', projectId=p['projectId'], revision=chosen['rev'])
        extra = self.db.parent/'制作'
        extra.mkdir(exist_ok=True)
        (extra/'film.mp4').write_bytes(b'private raw')
        (self.db.parent/'lock').touch()
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('BEGIN IMMEDIATE')
            db.execute('DELETE FROM actions')
            snap = self.snapshot()
            db.rollback()
        with zipfile.ZipFile(snap[0]) as z:
            self.assertEqual(z.namelist(), [archive.ARCHIVE])
            self.assertNotIn(b'private raw', z.read(archive.ARCHIVE))
        edit(final, 'topic', dict(TOPIC, angle='备份后'))
        self.restore(snap)
        self.assertEqual([x.name for x in (self.out/'内容视频').iterdir()], ['工程.sqlite3'])
        with patch.object(desk, 'DATA', self.out.parent):
            replayed = write('Create', actionId=token, value=TOPIC)
            self.assertTrue(replayed['replayed'])
            self.assertEqual(replayed['projectId'], first['projectId'])
            self.assertEqual(call('Open', projectId=p['projectId']), final)
            self.assertEqual(call('Read', projectId=p['projectId'], revision=chosen['rev']), chosen)
            self.assertEqual(confirm(final, 'copy')['stage'], 'writing')

    def test_formal_interview_and_explicit_zone(self):
        self.base = self.live
        self.out = self.home/'restore'
        first = write('Create', value=TOPIC, practice=False)
        accepted = write('Confirm', first, practice=False, part='topic', version=1, approved=True)
        value = dict(turns=[dict(question='拍什么？', answer='夜空中的灯光。')])
        p = write('Edit', accepted, practice=False, value=value, part='interview')
        snap = self.snapshot(practice=False)
        for mode in (True, None):
            with self.assertRaises(ValueError):
                self.restore(snap, practice=mode)
        self.restore(snap, practice=False)
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(call('Open', practice=False, projectId=p['projectId'])['documents']['interview'], value)
            with self.assertRaises(ValueError):
                call('Open', projectId=p['projectId'])

    def test_research_picks_marks_and_disabled_schedule(self):
        save(dict(sources.DEFAULT, mode='only', urls=[URL]))
        call('ScheduleSet', rev=1, version=0, approved=True, value=dict(schedule.DEFAULT, enabled=True))
        with patch('studio_discovery.fetch', side_effect=fixture):
            key = schedule.tick(now=NOW)
        item = call('ResearchGet', run=key)['run']['topics'][0]['id']
        call('ResearchMark', run=key, item=item, mark='收藏')
        p = write('Pick', run=key, item=item, edition=0, value=TOPIC)
        pending = schedule.claim(NOW+timedelta(days=1))
        with content.database(create=True) as db:
            run = topics.get(db, pending)
            run.update(grant='SECRET', once='SECRET', articles=['SECRET'], ticket='SECRET')
            topics.save(db, run)
            plan = schedule.read(db)
            plan.update(grant='SECRET', runtime={'key': 'SECRET'})
            db.execute('UPDATE topic_schedule SET data=?', (content.encode(plan),))
        snap = self.snapshot()
        with zipfile.ZipFile(snap[0]) as z:
            self.assertNotIn(b'SECRET', z.read(archive.ARCHIVE))

        def enable(rows):
            row = rows[-1][1]
            plan = json.loads(row[1])
            plan['value']['enabled'] = True
            row[1] = content.encode(plan)
        with self.assertRaises(ValueError):
            self.restore(repack(snap, enable))
        self.restore(snap)
        with patch.object(desk, 'DATA', self.out.parent):
            self.assertEqual(call('ResearchGet', run=key)['run']['marks'][item], '收藏')
            self.assertEqual(call('ResearchGet', run=pending)['run']['state'], 'interrupted')
            self.assertEqual(call('Open', projectId=p['projectId'])['research'], p['research'])
            self.assertFalse(call('ScheduleGet')['active'])
            self.assertIsNone(schedule.tick(now=NOW+timedelta(days=2)))
        with content.database() as db:
            self.assertTrue(schedule.read(db)['value']['enabled'])
            self.assertEqual(topics.get(db, pending)['state'], 'running')

    def test_import_needs_matching_archived_task(self):
        from test_studio_content import Projects
        p = write('Import', source=Projects.legacy(self))
        snap = self.snapshot()
        with self.assertRaises(ValueError):
            self.restore(snap)
        shutil.copytree(self.base/'任务', self.out/'任务')
        self.restore(snap)
        with patch.object(desk, 'DATA', self.out.parent):
            self.assertEqual(call('Open', projectId=p['projectId'])['source'], p['source'])

    def test_reject_corruption_cross_zone_and_bad_revisions_atomically(self):
        p = scripted()
        snap = self.snapshot()
        with self.assertRaises(ValueError):
            self.snapshot(practice=False)
        with self.assertRaises(ValueError):
            self.restore(snap, practice=False)
        with self.assertRaises(ValueError):
            self.restore((snap[0], {archive.ARCHIVE: '0'*64}))
        with patch.object(archive, 'LIMIT', 40):
            with self.assertRaises(ValueError):
                self.snapshot()
            with self.assertRaises(ValueError):
                self.restore(snap)

        def change_state(rows, **kw):
            row = rows[1][1]
            row[2] = content.encode(dict(json.loads(row[2]), **kw))
        for change in (lambda rows: rows[0].update(schema=2),
                       lambda rows: rows[0]['counts'].update(sql=1),
                       lambda rows: rows[0]['counts'].update(revisions=0),
                       lambda rows: rows[1][1].__setitem__(1, 33),
                       lambda rows: rows[1][1].__setitem__(5, '{}'),
                       lambda rows: rows[-1][1].__setitem__(3, 33),
                       lambda rows: change_state(rows, practice=False),
                       lambda rows: change_state(rows, stage='delivered'),
                       lambda rows: change_state(rows, approvals={'film':{}})):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.restore(repack(snap, change))
        self.assertEqual(list(self.out.iterdir()), [])
        self.assertEqual(call('Open', projectId=p['projectId'])['documents'], p['documents'])
        self.restore(snap)
        with self.assertRaises(ValueError):
            self.restore(snap)

    def test_absent_linked_or_unknown_database(self):
        self.restore(self.snapshot())
        self.assertFalse(self.db.exists())
        self.assertEqual(list(self.out.iterdir()), [])
        write('Create', value=TOPIC)
        snap = self.snapshot()
        (self.out/'内容视频').symlink_to(self.db.parent)
        with self.assertRaises(ValueError):
            self.restore(snap)
        link = self.db.with_name(self.db.name+'-wal')
        link.symlink_to(self.home/'missing')
        with self.assertRaises(ValueError):
            self.snapshot()
        link.unlink()
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('CREATE TABLE secret(data TEXT)')
        with self.assertRaises(ValueError):
            self.snapshot()
        self.db.write_bytes(b'invalid')
        with self.assertRaises(ValueError):
            self.snapshot()

    @unittest.skipUnless(delivery.media.tools()['ffmpeg'] and delivery.media.tools()['ffprobe']
                         and Path('/usr/bin/sips').exists(), '需要本机音视频工具')
    def test_media_status_rechecks_without_changing_the_revision(self):
        from test_studio_delivery import fixture
        p = fixture(self.home)
        key = p['projectId']
        self.assertNotIn('unavailable', p)
        source = delivery.folder(key, p['documents']['film']['bundle'])
        self.restore(self.snapshot())
        with patch.object(desk, 'DATA', self.out.parent):
            def reopen():
                state = call('Open', projectId=key)
                self.assertEqual(state['rev'], p['rev'])
                self.assertNotIn('film', state['approvals'])
                return state.get('unavailable', {})
            gaps = reopen()
            self.assertEqual(gaps['demo'], ['demo.mp4','poster.jpg'])
            self.assertEqual(gaps['film'], list(delivery.FILES))
            target = delivery.folder(key, p['documents']['film']['bundle'])
            shutil.copytree(source, target)
            self.assertNotIn('film', reopen())
            (target/'captions.srt').write_bytes(b'bad')
            (target/'1wide.jpg').unlink()
            self.assertEqual(reopen()['film'], ['captions.srt','1wide.jpg'])
            for name in ('captions.srt','1wide.jpg'):
                shutil.copyfile(source/name,target/name)
            self.assertNotIn('film', reopen())

    @unittest.skipUnless(delivery.media.tools()['ffmpeg'] and delivery.media.tools()['ffprobe']
                         and Path('/usr/bin/sips').exists(), '需要本机音视频工具')
    def test_delivery_receipts_keep_hashes_without_media(self):
        from test_studio_demo import fixture as demo
        from test_studio_delivery import fixture as film
        p, movie, timeline = demo(self.home)
        p = delivery.studio_demo.attach(p, movie, timeline)
        p = write('Note', p, version=p['refs']['demo'], start=0, end=15, body='意见')
        done = confirm(film(self.home, confirm(p, 'demo'), timeline), 'film')
        self.restore(self.snapshot())
        with patch.object(desk, 'DATA', self.out.parent):
            restored = call('Open', projectId=p['projectId'])
            self.assertEqual(restored['notes'], p['notes'])
            self.assertEqual(restored['documents']['film']['sha256'], done['documents']['film']['sha256'])
            with self.assertRaises(ValueError):
                call('Export', **{k:restored[k] for k in ('projectId','rev','epoch')})
