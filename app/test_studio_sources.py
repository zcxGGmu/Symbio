"""Source recognition is entirely offline and independent of the news desk."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

import desk
import studio_sources as sources
from test_studio_content import call, write, TOPIC


def save(value, rev=0, token=None):
    return call('Preferences', value=value, rev=rev, actionId=token or uuid4().hex)


class Sources(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for ctx in (patch.object(desk, 'DATA', self.root),
                    patch('socket.getaddrinfo', side_effect=AssertionError('network')),
                    patch('news_sources.load', side_effect=AssertionError('daily data')),
                    patch('news_sources.download', side_effect=AssertionError('download'))):
            ctx.start()
            self.addCleanup(ctx.stop)

    def test_preview_and_defaults_without_scheduling(self):
        initial = call('Sources')
        self.assertEqual(initial['rev'], 0)
        self.assertEqual(initial['value']['count'], 10)
        self.assertEqual(initial['scope'], list(sources.BUILTINS))
        self.assertEqual({x['health'] for x in initial['sources']}, {'unverified'})
        self.assertEqual(call('Inspect', value=initial['value'])['scope'], initial['scope'])
        self.assertFalse(list(self.root.iterdir()))

    def test_exact_objects_and_normalization(self):
        urls = [
            ('https://space.bilibili.com/913/video?spm_id_from=2', 'B 站 UP 主'),
            ('https://space.bilibili.com/913', 'B 站 UP 主'),
            ('https://space.bilibili.com/913/lists/21?type=season', 'B 站合集或列表'),
            ('https://www.bilibili.com/list/913?sid=123', 'B 站列表'),
            ('https://youtube.com/@科学/videos?si=tracking', 'YouTube 频道别名'),
            ('https://www.youtube.com/channel/UC'+'a'*22, 'YouTube 频道'),
            ('https://www.youtube.com/playlist?list=PLresearch_12', 'YouTube 播放列表'),
            ('https://www.youtube.com/watch?v=video&list=PL', 'YouTube 单条视频'),
            ('https://www.zhihu.com/hot', '热门站点'),
            ('https://example.org/feed.xml', 'RSS / Atom 候选'),
            ('https://example.org/posts/topic', '公开页面'),
            ('https://www.reddit.com/r/science/', 'Reddit 社区'),
        ]
        for url, kind in urls:
            with self.subTest(url=url):
                result = sources.identify(url)
                self.assertEqual(result[0], kind)
                self.assertEqual(sources.identify(result[2]), result)
        item = save(dict(sources.DEFAULT, mode='only', urls=[x for x, _ in urls]))
        self.assertEqual(len(item['scope']), len(urls)-1)
        self.assertNotIn('tracking', str(item))
        self.assertEqual(item['scope'], call('Sources')['scope'])

    def test_no_widening_disable_and_reenable(self):
        url = 'https://example.org/feed'
        for value in (dict(sources.DEFAULT, mode='only'),
                      dict(sources.DEFAULT, mode='only', urls=[url], disabled=[url]),
                      dict(sources.DEFAULT, disabled=list(sources.BUILTINS))):
            self.assertFalse(call('Inspect', value=value)['scope'])
            with self.assertRaisesRegex(ValueError, '启用'):
                save(value)
        self.assertFalse(list(self.root.iterdir()))
        item = save(dict(sources.DEFAULT, mode='only', urls=[url], count=3, directions=['天空', '天空'],
                         excluded=['广告']))
        self.assertEqual(item['scope'], [url])
        self.assertEqual(item['value']['directions'], ['天空'])
        mixed = save(dict(item['value'], mode='mixed', disabled=[url]), 1)
        self.assertNotIn(url, mixed['scope'])
        self.assertEqual(mixed['sources'][0]['health'], 'disabled')
        both = save(dict(mixed['value'], disabled=[]), 2)
        self.assertEqual(len(both['scope']), len(sources.BUILTINS)+1)
        self.assertNotIn(url, save(dict(both['value'], mode='popular'), 3)['scope'])

    def test_reject_ambiguous_links_and_credentials(self):
        for url in ['http://example.org', 'file:///etc/passwd', 'https://localhost/feed',
                    'https://127.0.0.1/feed', 'https://example.org:8080/',
                    'https://name:secret@example.com', 'https://example.org/feed?access_token=x',
                    'https://example.org/feed?%74oken=x', 'https://example.org/#token',
                    'https://example.org/%0a', 'https://example.org/a/../b', 'https://example.org/?id=a&id=b',
                    'https://www.youtube.com/channel/1', 'https://www.youtube.com/playlist',
                    'https://www.youtube.com/', 'https://space.bilibili.com/none',
                    'https://space.bilibili.com/123/lists']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                save(dict(sources.DEFAULT, urls=[url]))
        self.assertFalse(list(self.root.iterdir()))

    def test_stale_idempotent_zone_and_project_independence(self):
        project = write('Create', value=TOPIC)
        token = uuid4().hex
        save(sources.DEFAULT, token=token)
        with self.assertRaises(ValueError):
            save(dict(sources.DEFAULT, count=5))
        save(dict(sources.DEFAULT, count=6), 1)
        result = save(sources.DEFAULT, token=token)
        self.assertTrue(result['replayed'])
        self.assertEqual(result['value']['count'], 6)
        with self.assertRaises(ValueError):
            save(dict(sources.DEFAULT, count=2), token=token)
        self.assertEqual(call('Sources', practice=False)['value'], sources.DEFAULT)
        self.assertEqual(call('Open', projectId=project['projectId'])['rev'], 1)
        self.assertFalse((self.root/'内容视频').exists())

    def test_invalid_settings_rejected(self):
        for args in [dict(count=0), dict(count=31), dict(count=True), dict(mode='expand'),
                     dict(excluded='x'), dict(directions=['x']*51), dict(schedule=True),
                     dict(disabled=['bad\nrow']), dict(health='ok')]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                save(dict(sources.DEFAULT, **args))
        with self.assertRaises(ValueError):
            call('Sources', scene='media')
