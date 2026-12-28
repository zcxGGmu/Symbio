from datetime import datetime
import json
import subprocess
import unittest

import studio_discovery as discover

NOW = datetime.fromisoformat('2026-12-27T18:15:00+08:00')
FEED = 'https://example.org/posts.xml'
CHANNEL = 'UC'+'a'*22


def read(url, raw):
    def download(spec):
        assert spec['custom'] and spec['url'].startswith('https://')
        return raw if isinstance(raw, bytes) else raw.encode()
    return discover.fetch(url, NOW, download)


def rss(title='雪落在站台上', when='Sun, 27 Dec 2026 08:00:00 GMT', link='https://example.org/a'):
    return f'''<rss><channel><item><title>{title}</title><link>{link}</link><pubDate>{when}</pubDate>
      <description><![CDATA[<p>观察记录</p><script>irrelevant</script>]]></description></item></channel></rss>'''


class Discovery(unittest.TestCase):
    def test_public_feed_freshness_links_and_xml_limits(self):
        report, rows = read(FEED, rss())
        self.assertEqual(report['count'], 1)
        self.assertEqual(rows[0]['summary'], '观察记录')
        self.assertEqual(rows[0]['sourceUrl'], FEED)
        for case in [rss(when='2026-12-28T08:00:00Z'), rss(when='2026-08-21T08:00:00Z'),
                     rss(link='javascript:alert(1)'), rss(link='https://localhost/a'),
                     rss(link='https://example.org/?token=hidden'), '<!DOCTYPE rss>'+rss(),
                     '<html><title>登录</title></html>']:
            self.assertFalse(read(FEED, case)[1])

    def test_channel_feed_checks_id_and_entry_and_does_not_fallback(self):
        url = 'https://www.youtube.com/channel/'+CHANNEL
        def atom(c):
            return f'''<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="urn:test">
              <yt:channelId>{c}</yt:channelId><entry><yt:channelId>{c}</yt:channelId>
              <title>主题</title><yt:videoId>x1234567890</yt:videoId>
              <link href="https://www.youtube.com/watch?v=x1234567890"/>
              <published>2026-12-27T01:00:00Z</published></entry></feed>'''
        self.assertEqual(read(url, atom(CHANNEL))[0]['count'], 1)
        self.assertFalse(read(url, atom('another'))[1])
        self.assertFalse(read(url, atom(CHANNEL).replace('x1234567890', 'y1234567890', 1))[1])
        self.assertFalse(read('https://www.youtube.com/playlist?list=PLabc', atom(CHANNEL))[1])
        self.assertFalse(read('https://www.youtube.com/@studio', '<html>home</html>')[1])

    def test_bilibili_uid(self):
        def posting(mid):
            video = dict(mid=mid, bvid='BV'+'3'*10, title='观察', created=NOW.timestamp())
            return json.dumps(dict(code=0, data=dict(list=dict(vlist=[video]))))
        url = 'https://space.bilibili.com/100'
        self.assertEqual(read(url, posting(100))[0]['count'], 1)
        self.assertFalse(read(url, posting(200))[1])
        self.assertFalse(read(url, '{"code":-352}')[1])

    def test_rank_and_time_are_separate(self):
        raw = '<!--s-data:'+json.dumps(dict(data=dict(cards=[dict(content=[
            dict(isTop=True, word='置顶'), dict(index=0, word='第一条', hotScore='150')])])) )+'-->'
        rows = read('https://top.baidu.com/board?tab=realtime', raw)[1]
        self.assertEqual([(x['rank'], x['heat'], x['published']) for x in rows], [(1, '150', '')])
        news = json.dumps(dict(data=[dict(Title='热榜', Url='https://www.toutiao.com/trending/123/?log_pb=tracking')]))
        self.assertEqual(read('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', news)[1][0]['url'],
                         'https://www.toutiao.com/trending/123/')

    def test_exact_webpage_or_aggregator(self):
        page = '<meta property="og:type" content="article"><title>这座城市的记忆</title>'
        self.assertEqual(read('https://example.org/test', page)[1][0]['kind'], '页面摘要')
        self.assertFalse(read('https://example.org/test', page+'<link rel="canonical" href="/">')[1])
        page = '<a href="/a">为什么这座城市的老车站还在运营</a><a href="https://other.org/b">这是其他站点的热门内容</a>'
        self.assertEqual(len(read('https://example.org/', page)[1]), 1)

    def test_timeout_does_not_expose_url_or_body(self):
        def fail(spec):
            raise subprocess.TimeoutExpired('marker', 1)
        report, rows = discover.fetch(FEED, NOW, fail)
        self.assertEqual(report['status'], 'failed')
        self.assertNotIn('marker', str(report))
        self.assertFalse(rows)
