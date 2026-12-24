"""All tests use isolated data directories and local feed fixtures."""
from datetime import datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid
import zipfile

import desk
import dialogue
import native_host
import restore_backup
import review


class ReviewNotebook(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        saved = patch.object(desk, 'DATA', self.base / 'store')
        saved.start()
        self.addCleanup(saved.stop)

    def call(self, op='reviewList', **kwargs):
        return desk.action(dict(op=op, scene='review', **kwargs))

    def save(self, **kw):
        note = dict(rev=0, topic='news', date='2026-12-24', title='复盘样本',
                    body='## 事实\n测试数据', star=False, archived=False)
        note.update(kw)
        return self.call('reviewSave', note=note)

    def test_each_topic_and_zone(self):
        self.assertEqual(self.call()['notes'], [])
        self.assertFalse(desk.DATA.exists())
        saved = [self.save(topic=k) for k in review.TOPICS]
        self.assertEqual(len(saved), 8)
        self.assertEqual({x['id'] for x in self.call()['notes']}, {x['id'] for x in saved})
        self.assertFalse(self.call(practice=True)['notes'])
        self.call('reviewSave', note=dict(saved[0], rev=0), practice=True)
        self.assertEqual(len(self.call(practice=True)['notes']), 1)
        self.assertEqual(len(self.call()['notes']), 8)
        self.assertFalse(desk.journal().mem)
        self.assertFalse(desk.journal().tasks)

    def test_revision_and_archive(self):
        a = self.save()
        b = self.save(**dict(a, star=True, archived=True, topic='resume'))
        self.assertEqual(b['rev'], 2)
        with self.assertRaises(ValueError):
            self.save(**dict(a, title='过期副本'))
        self.assertEqual(self.call()['notes'], [b])
        restored = self.save(**dict(b, archived=False))
        self.assertTrue(restored['star'])
        self.assertFalse(restored['archived'])
        self.assertEqual(restored['body'], a['body'])
        with self.assertRaises(ValueError):
            self.call('reviewSave', note=b, practice=True)

    def test_validation_and_invalid_record(self):
        for bad in [dict(topic='read'), dict(star='true'), dict(title='a'*161),
                    dict(date='2026-02-29'), dict(body='a'*64001), dict(rev=1, id='../data')]:
            with self.assertRaises(ValueError):
                self.save(**bad)
        with self.assertRaises(ValueError):
            desk.action(dict(op='reviewList', scene='read'))
        item = self.save()
        (review.storage()/'0000000000000000.json').write_text('{')
        self.assertEqual(self.call(), dict(notes=[item], unreadable=1))

    def test_offline_and_cache(self):
        fake = [dict(title='AI 标题', source='IT之家', url='https://www.ithome.com/test', at='2026-12-23T16:40:22+08:00')]
        def news(**fields):
            return self.call('reviewNews', source='IT之家', **fields)
        with patch.object(review, 'fetch', return_value=fake) as fetch:
            self.assertFalse(news(cached=True))
            self.assertEqual(news()['rows'], fake)
            self.assertEqual(news()['rows'], fake)
            self.assertFalse(news(practice=True, cached=True))
            fetch.assert_called_once_with('IT之家')
        with patch.object(review, 'fetch', side_effect=OSError()),patch.object(review, 'datetime', wraps=datetime) as clock:
            clock.now.return_value = datetime.now()+timedelta(hours=2)
            response = news(refresh=True)
            self.assertTrue(response['offline'])
            self.assertEqual(response['rows'], fake)
            self.assertEqual(news(practice=True)['rows'], [])
        with self.assertRaises(ValueError):
            self.call('reviewNews', source='http://example.com')

    def test_feed_dates_sources_and_topics(self):
        now = datetime.now().astimezone()
        def row(title='AI 测试', url='https://36kr.com/p/1?from=rss', stamp=format_datetime(now)):
            return f'<item><title>{title}</title><link>{url}</link><pubDate>{stamp}</pubDate></item>'
        fixture = ('<rss><channel>'+row()+row('无关话题')+row(url='https://36kr.com.example/xx')+
                   row(url='javascript:alert(1)')+row(stamp=format_datetime(now-timedelta(days=10)))+
                   row(stamp=now.strftime('%Y-%m-%d %H:%M:%S  %z'))+'</channel></rss>')
        actual = review.parse('36氪', fixture.encode())
        self.assertEqual(len(actual), 2)
        self.assertEqual(actual[0]['url'], 'https://36kr.com/p/1')
        with self.assertRaises(ValueError):
            review.parse('IT之家', b'<!DOCTYPE rss><rss/>')

    def test_notes_in_backup_without_cached_headlines(self):
        original = self.save(topic='resume')
        (review.storage()/'feed-1.json').write_text('{}')
        (review.storage()/'random.json').write_text('{}')
        self.call('reviewSave', note=dict(original,rev=0), practice=True)
        zip_path = Path(self.call('backup')['path'])
        with zipfile.ZipFile(zip_path) as z:
            self.assertEqual(set(z.namelist()), {'清单.json', 'review/'+original['id']+'.json'})
        recovered = restore_backup.restore(zip_path, self.base/'restored')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(self.call()['notes'], [original])

    def worker(self):
        web = native_host.Web('review', False, 'http://127.0.0.1:18761')
        self.addCleanup(web.close)
        return web

    def test_encoded_session_roundtrip(self):
        w = self.worker()
        buckets = ['--P5-~4E2A~4EBA~590D~76D8--','--'+'a'*248+'~4E--','--'+'a'*251+'--']
        for i,key in enumerate(buckets):
            f=w.store/key/('session-'+str(uuid.uuid4()))/dialogue.FILENAME
            f.parent.mkdir(parents=True)
            f.write_bytes(str(i).encode())
        w.flush()
        path=Path(self.call('backup')['path'])
        restored=restore_backup.restore(path,self.base/'restored')
        with patch.object(desk,'DATA',restored):
            other=self.worker()
            other.restore({})
            self.assertEqual({p.parent.parent.name for p in native_host.logs(other.store)},set(buckets))

    def test_invalid_bucket_alert(self):
        for key in ('..','.', '../wrong','--~ZZZZ--','--~4E2--','--~1234--/etc','a'*256):
            self.assertFalse(dialogue.BUCKET.fullmatch(key))
        w=self.worker()
        f=w.store/'--~BAD--'/('session-'+str(uuid.uuid4()))/dialogue.FILENAME
        f.parent.mkdir(parents=True)
        f.write_bytes(b'sample')
        with self.assertRaises(ValueError):
            w.flush()
        self.assertTrue(w.warning)
        self.assertTrue(f.exists())
        self.assertFalse(native_host.logs(w.disk))


if __name__=='__main__':
    unittest.main()
