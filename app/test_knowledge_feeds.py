import time
import zipfile
from unittest.mock import patch

import desk
import knowledge_feeds as feeds
import restore_backup
from test_knowledge import Store
from pathlib import Path

PAPER=b'''<rss><channel><item><title>Agent Memory</title>
<link>https://arxiv.org/abs/2412.12345v2</link><pubDate>Thu, 25 Dec 2025 01:00:00 GMT</pubDate>
<announce_type>replace</announce_type><description>retrieval</description></item></channel></rss>'''


class Discovery(Store):
    def test_public_candidates(self):
        cfg=dict(feeds.DEFAULT,feeds=['arXiv · 人工智能'])
        def wait():
            for _ in range(100):
                if not self.call('Status')['running']:return
                time.sleep(.04)
            self.fail('worker did not finish')
        with patch('news_sources.download',return_value=PAPER) as download, patch('engine.generate') as generate:
            self.call('Configure',config=cfg,enabled=True)
            wait()
            feeds.start()
            self.assertEqual(download.call_count,1)
            self.assertFalse(self.call('List')['rows'])
            row,=self.call('Inbox')
            self.assertFalse(self.call('Inbox',practice=True))
            self.assertEqual(self.call('Accept',key=row['key'],previewId=row['previewId'],subject='前沿')['subject'],'前沿')
            with self.assertRaises(ValueError):self.call('Accept',key=row['key'])
            self.call('Refresh')
            wait()
            self.assertEqual(len(self.call('List')['rows']),1)
            self.assertFalse(self.call('Inbox'))
            self.call('Configure',config=dict(cfg,exclude='retrieval'),enabled=True)
            wait()
            self.assertEqual(self.call('Status')['results'][0]['count'],0)
            generate.assert_not_called()
            archive=Path(desk.backup()['path'])
            with zipfile.ZipFile(archive) as z:self.assertNotIn('review/knowledge/clock.json',z.namelist())
            restored=restore_backup.restore(archive,desk.DATA/'restored')
            with patch.object(desk,'DATA',restored):
                self.assertFalse(self.call('Enter')['enabled'])
                self.assertEqual(self.call('Status')['config']['exclude'],'retrieval')

    def test_first_entry_and_explicit_pause(self):
        with patch('news_sources.download',return_value=PAPER) as download, patch('engine.generate') as model:
            self.assertFalse(self.call('Enter',practice=True)['enabled'])
            self.assertFalse(self.call('Status')['enabled'])
            download.assert_not_called()
            self.assertTrue(self.call('Enter')['enabled'])
            for _ in range(150):
                if not self.call('Status')['running']:break
                time.sleep(.03)
            self.assertEqual(download.call_count,len(feeds.DEFAULT['feeds']))
            self.call('Configure',config=feeds.DEFAULT,enabled=False)
            self.assertFalse(self.call('Enter')['enabled'])
            self.assertEqual(download.call_count,len(feeds.DEFAULT['feeds']))
            model.assert_not_called()

    def test_version_in_rss_header(self):
        cfg=dict(feeds.DEFAULT,feeds=['arXiv · 人工智能'])
        spec=next(feeds.specs(cfg))
        raw=PAPER.replace(b'12345v2',b'12345').replace(b'retrieval',
            b'arXiv:2412.12345v3 Announce Type: replace-cross Abstract: retrieval')
        with patch('news_sources.download',return_value=raw):
            row,=feeds.candidates(spec,cfg)
        self.assertEqual(row['body'],'retrieval')
        self.assertEqual(row['url'],'https://arxiv.org/abs/2412.12345v3')
        material=self.call('Add',**row)
        self.assertEqual(material['versions'][0]['publication'],'v3')
        self.assertEqual(material['version'],1)
        self.assertEqual(self.call('Add',url=row['url'])['id'],material['id'])
        for url in ['https://arxiv.org/abs/2412.12345v2','https://arxiv.org/abs/2412.12346']:
            other=dict(url=url,text='arXiv:2412.12345v3 Announce Type: replace Abstract: retrieval')
            self.assertEqual(feeds.paper_entry(other),other)

    def test_local_search_and_dedup(self):
        with patch('news_sources.download',return_value=PAPER) as dl:
            rows,status=feeds.discovery('Memory,记忆')
            self.assertEqual(len(rows),1)
            self.assertEqual(len(status),10)
            self.assertTrue(all('Memory' not in c.args[0]['url'] for c in dl.call_args_list))
            self.assertFalse(self.call('Inbox'))
            self.assertFalse(self.call('List')['rows'])

    def test_invalid_or_offline(self):
        with self.assertRaises(ValueError):
            self.call('Configure',config=dict(feeds.DEFAULT,custom=['http://localhost/']))
        with patch('news_sources.download',side_effect=OSError()):
            rows,error=feeds.fetch(next(feeds.specs(feeds.DEFAULT)),feeds.DEFAULT)
            self.assertFalse(rows)
            self.assertTrue(error)
