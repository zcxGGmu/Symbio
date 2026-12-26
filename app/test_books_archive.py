"""R07 book-only entries in a shared ZIP and isolated staging directories."""
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import books
from books import archive as arc, library
import desk


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = self.root / 'data'
        self.out = self.root / 'restored'
        self.out.mkdir()
        data = patch.object(desk, 'DATA', self.data)
        data.start()
        self.addCleanup(data.stop)
        self.practice = False

    def call(self, op, **fields):
        return desk.action(dict(dict(scene='read', practice=self.practice), **fields, op=op))

    def add(self, text, **fields):
        data = dict(dict(title='潮线', format='md', edition='测试版', synthetic=True, text=text), **fields)
        preview = self.call('bookImportPreview', **data)
        return self.call('bookImport', **data, confirmation=preview['confirmation'])['item']

    def study(self):
        self.practice = True
        d = dict(books.SAMPLE.identity(), scope=['p2','p3'], initial='初步想法', question='收款了吗？',
                 conclusion='有待核实', rate=60, anchors=[r['anchor'] for r in books.SAMPLE.rows(['p2'])])
        first = self.call('bookStudySave', **d, rev=0)['item']
        self.call('bookStudySave', **d, rev=1, id=first['id'], missing='每日收款凭证')
        return self.call('bookStudies', **d)

    def populate(self):
        text = '\ufeff# 甲\r\n\r\n观察潮水🌊。\r\n# 乙\r\n竹竿下方。\n石阶已湿。'
        item = self.add(text)
        other = self.add('# 另一版\n纸书', book=item['book'], edition='次版')
        key = dict(book=item['book'], version=item['version'], chapter='c2')
        opened = self.call('bookOpen', **key)
        base = dict(key, editionRev=1, revision=opened['revision'], rev=0)
        a, b = [row['anchor'] for row in opened['paragraphs'][1:]]
        mark = self.call('bookMarkSave', **base, kind='highlight', color='jade', thought='私人想法',
                         anchors=[dict(a,start=2), dict(b,end=2)])['mark']
        self.call('bookMarkSave', **dict(base, rev=1), kind='highlight', color='rose', id=mark['id'],
                  thought='私人想法第二版', anchors=mark['anchors'])
        self.call('bookMarkSave', **base, kind='bookmark', anchors=[b])
        self.call('bookProgressSave', **base, anchor=a)
        self.call('bookArchive', book=item['book'], version=other['version'], archived=True, rev=1)
        return key, text

    def snap(self):
        return arc.snapshot(self.data / '练习区' if self.practice else self.data, practice=self.practice)

    def restore(self, members):
        return arc.restore(self.out, members, practice=self.practice)

    def zipread(self, members, **changes):
        buf = io.BytesIO()
        entries = {k:library._digest(v) for k,v in members.items()}
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as archive:
            for k,v in dict(members, **changes).items():
                archive.writestr(k, v)
            archive.writestr('清单.json', json.dumps(entries))
        with zipfile.ZipFile(buf) as archive:
            return arc.read_members(archive, entries, practice=self.practice)


class Archive(Fixture):
    def test_double_zone_round_trip_and_reopen(self):
        key, text = self.populate()
        expected = self.call('bookOpen', **key)
        live = self.snap()
        self.assertEqual(live[arc._source(key['version'])], text.encode())
        history = self.study()
        self.add('仅在练习区')
        sample = self.snap()
        self.assertNotIn('私人想法'.encode(), sample[arc.INDEX])
        self.assertNotIn('初步想法'.encode(), live[arc.INDEX])
        with self.assertRaises(ValueError):
            self.restore(live)
        practice = self.out/'练习区'
        practice.mkdir()
        n = arc.restore(practice, self.zipread(sample), practice=True)
        self.assertEqual((n['studies'], n['revisions']), (1,2))
        self.practice = False
        n = self.restore(self.zipread(live))
        self.assertEqual([n[k] for k in ('versions','archived','highlights','bookmarks','thoughts','progress')],
                         [2,1,1,1,1,1])
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(self.call('bookOpen', **key), expected)
            self.assertEqual(arc.snapshot(self.out, practice=False), live)
            self.assertEqual(arc.snapshot(practice, practice=True), sample)
            self.assertEqual(self.call('bookStudies', **books.SAMPLE.identity(), scope=['p2','p3'],
                                       practice=True), history)
        with self.assertRaisesRegex(ValueError, '已有书库'):
            self.restore(live)
        self.assertEqual(self.snap(), live)

    def test_short_lines_only_retain_referenced_chapters(self):
        self.add('潮\n' * 15000)
        item = self.add('岸\n' * 14999 + '石阶。')
        key = dict(book=item['book'], version=item['version'], chapter='c313')
        opened = self.call('bookOpen', **key)
        self.call('bookProgressSave', **key, editionRev=1, rev=0, revision=opened['revision'],
                  anchor=opened['paragraphs'][-1]['anchor'])
        with patch.object(library, '_chapter', wraps=library._chapter) as make:
            members = self.snap()
            self.assertEqual(make.call_count, 1)
        self.assertEqual(self.restore(members)['versions'], 2)
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(self.call('bookOpen', **key)['progress']['position'], 15000)

    def test_legacy_empty_and_v1_read_without_upgrade(self):
        self.assertEqual(self.snap(), {})
        self.assertIsNone(self.restore(self.zipread({})))
        self.assertFalse(self.data.exists())
        self.add('旧书')
        path = library._file(self.data)
        with sqlite3.connect(path) as db:
            db.execute('DROP TABLE marks')
            db.execute('DROP TABLE positions')
            db.execute('PRAGMA user_version=1')
        self.restore(self.snap())
        with sqlite3.connect(path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(self.call('bookLibrary')['items'][0]['title'], '潮线')

    def test_corrupt_zip_and_bad_fields_even_with_recomputed_digest(self):
        key, _ = self.populate()
        members = self.snap()
        raw = arc._source(key['version'])
        with self.assertRaises(ValueError):
            self.zipread(members, **{raw:b'bad'})
        for bad in (dict(members, **{raw:b'bad'}), {arc.INDEX:members[arc.INDEX]},
                    dict(members, **{'书籍/../escape':b'x'}), {arc.INDEX:b'{"a":1,"a":2}'},
                    dict(members, **{raw:b'x'*(library.BYTE_LIMIT+1)})):
            with self.assertRaises(ValueError):
                self.restore(bad)
        for mutate in [lambda x:x.update(schema=True), lambda x:x.update(schema=20),
                       lambda x:x.update(ticket='test'), lambda x:x['marks'][0].update(chapter='c1'),
                       lambda x:x['marks'][0]['anchors'][0].update(end=3000),
                       lambda x:x['marks'].append(x['marks'][0]),
                       lambda x:x['editions'][0].update(fingerprint='9'*64),
                       lambda x:x['sources'][0].update(size=0),
                       lambda x:x['positions'][0].update(position=3),
                       lambda x:x['marks'][1].update(thought='附在书签上')]:
            meta = json.loads(members[arc.INDEX])
            mutate(meta)
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                self.zipread(dict(members, **{arc.INDEX:arc._encode(meta)}))
        self.assertFalse(list(self.out.iterdir()))

    def test_all_study_revisions_must_be_valid(self):
        self.study()
        members = self.snap()
        self.assertEqual(self.restore(members)['revisions'], 2)
        first = next(self.data.rglob('000001.json'))
        item = json.loads(first.read_text())
        for fields in [dict(initial='篡改'),dict(scope=['p1']),dict(prompt='伪造'),dict(rev=True)]:
            first.write_text(json.dumps(dict(item, **fields)))
            with self.assertRaises(ValueError):
                self.snap()
        first.write_text(json.dumps(dict(item, at='私人内容')))
        with self.assertRaisesRegex(ValueError, '时间格式') as error:
            self.snap()
        self.assertNotIn('私人内容', str(error.exception))
        first.unlink()
        with self.assertRaisesRegex(ValueError, '版本不连续'):
            self.snap()

    def test_links_bad_database_and_interruption_do_not_publish(self):
        key, _ = self.populate()
        members = self.snap()
        (self.out/'书籍').symlink_to(self.data/'书籍')
        with self.assertRaises(ValueError):
            self.restore(members)
        (self.out/'书籍').unlink()
        with patch.object(arc.os, 'rename', side_effect=OSError('磁盘故障')), self.assertRaises(OSError):
            self.restore(members)
        self.assertFalse(list(self.out.iterdir()))
        with sqlite3.connect(library._file(self.data)) as db:
            db.execute('UPDATE sources SET original=? WHERE version=?', (b'changed',key['version']))
        with self.assertRaisesRegex(ValueError, '原件校验'):
            self.snap()
        with self.assertRaises(ValueError):
            arc.snapshot(self.out, practice=False)

    def test_archived_annotations_and_wal_snapshot(self):
        key, _ = self.populate()
        self.call('bookArchive', **key, rev=1, archived=True)
        with sqlite3.connect(library._file(self.data)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute("UPDATE marks SET thought='未提交' WHERE kind='highlight'")
            members = self.snap()
            self.assertNotIn('未提交'.encode(), members[arc.INDEX])
            self.assertEqual(self.restore(members)['archived'], 2)
            db.rollback()
        with patch.object(desk, 'DATA', self.out):
            self.call('bookArchive', **key, rev=2, archived=False)
            self.assertIn('私人想法第二版',str(self.call('bookOpen', **key)['marks']))
