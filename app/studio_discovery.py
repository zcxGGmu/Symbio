"""Read one approved public source. Content, redirects and linked URLs never grant access."""
from datetime import datetime, timedelta
from html import unescape
from html.parser import HTMLParser
import json
import re
import subprocess
from urllib.parse import quote, urlsplit, urlunsplit
from xml.etree import ElementTree as ET

from desk import check
import news_sources
import review
from studio_sources import BUILTINS, identify


def plain(s, limit=240):
    return ' '.join(str(s or '').split())[:limit]


def public_link(url):
    try:
        url = review.article_url(url, '')
        host = urlsplit(url).hostname
        if not host or not review.trusted_link('视频外链', url, host):
            return ''
        return news_sources.custom(dict(name='视频', url=url, region='world'))['url']
    except (ValueError, AttributeError, TypeError):
        return ''


def item(title, url, summary='', stamp='', rank=None, heat='', kind='榜单'):
    url = public_link(url)
    title = plain(title, 160)
    if not url or not title:
        return None
    return dict(title=title, url=url, summary=plain(summary), published=stamp,
                rank=rank, heat=plain(heat, 30), kind=kind)


def feed(raw, url, channel='', playlist=''):
    check(not re.search(br'<!DOCTYPE|<!ENTITY', raw, re.I), '订阅含不支持的声明。')
    try:
        root = ET.fromstring(raw.decode('utf-8-sig'))
    except (ET.ParseError, UnicodeDecodeError):
        raise ValueError('订阅解析失败，需提供可读取的 RSS 或 Atom。') from None
    atom = root.tag.endswith('}feed') or root.tag == 'feed'
    check(atom or root.find('{*}channel') is not None, '没有可识别的订阅。')
    if channel:
        check(root.findtext('{*}channelId') == channel, '返回的频道与指定 ID 不一致。')
    if playlist:
        check(root.findtext('{*}playlistId') == playlist, '返回的播放列表与指定 ID 不一致。')
    nodes = root.findall('{*}entry') if atom else root.findall('./{*}channel/{*}item') or root.findall('{*}item')
    for node in nodes[:80]:
        if channel and node.findtext('{*}channelId') != channel:
            continue
        if atom:
            href = next((x.get('href') for x in node.findall('{*}link')
                         if x.get('rel', 'alternate') == 'alternate'), '')
            at = node.findtext('{*}published') or node.findtext('{*}updated')
        else:
            href = node.findtext('{*}link') or node.findtext('{*}guid')
            at = node.findtext('{*}pubDate') or node.findtext('{*}date')
        if not href or not at:
            continue
        try:
            stamp = review.published(at.strip()).isoformat(timespec='seconds')
            link = review.article_url(href, url)
            if channel or playlist:
                video = node.findtext('{*}videoId') or ''
                if not re.fullmatch(r'[a-zA-Z0-9_-]{11}', video) or link != 'https://www.youtube.com/watch?v='+video:
                    continue
            text, kind = review.excerpt(node)
            yield item(node.findtext('{*}title'), link, text, stamp, kind=kind)
        except (ValueError, OverflowError, TypeError):
            continue


class Page(HTMLParser):
    """Only use visible document metadata and same-site article headings."""
    def __init__(self):
        super().__init__()
        self.meta, self.headlines, self.title = {}, [], ''
        self.capture = self.href = ''
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('style', 'script', 'noscript', 'template', 'iframe', 'svg'):
            self.skip += 1
        if self.skip:
            return
        if tag == 'meta':
            name = a.get('property') or a.get('name') or a.get('itemprop')
            self.meta[name] = a.get('content') or ''
        if tag == 'link' and a.get('rel') == 'canonical':
            self.meta['canonical'] = a.get('href') or ''
        if tag == 'title':
            self.capture = tag
        if tag == 'a' and a.get('href'):
            self.capture, self.href, self.data = tag, a['href'], ''

    def handle_endtag(self, tag):
        if tag in ('style', 'script', 'noscript', 'template', 'iframe', 'svg'):
            self.skip = max(0, self.skip-1)
        if self.skip or tag != self.capture:
            return
        if tag == 'a' and len(self.headlines) < 500:
            self.headlines.append((self.href, plain(self.data)))
        self.capture = ''

    def handle_data(self, data):
        if not self.skip and self.capture == 'title':
            self.title = (self.title + data)[:250]
        if not self.skip and self.capture == 'a':
            self.data = (self.data + data)[:250]


def webpage(raw, url):
    page = Page()
    page.feed(raw.decode('utf-8', 'replace'))
    u = urlsplit(url)
    for k in ('canonical', 'og:url'):
        if page.meta.get(k):
            target = review.article_url(page.meta[k], url)
            check(target.rstrip('/') == url.rstrip('/'), '页面声明的地址与指定对象不一致。')
    stamp = page.meta.get('article:published_time') or page.meta.get('datePublished')
    if stamp:
        yield item(page.meta.get('og:title') or page.title, url,
                   page.meta.get('og:description') or page.meta.get('description'),
                   review.published(stamp).isoformat(timespec='seconds'), kind='页面摘要')
        return
    if u.path not in ('', '/') and page.meta.get('og:type') == 'article':
        yield item(page.meta.get('og:title') or page.title, url, page.meta.get('og:description'), kind='页面摘要')
        return
    for href, title in page.headlines:
        if not 10 <= len(title) <= 140:
            continue
        try:
            link = urlsplit(review.article_url(href, url))
        except ValueError:
            continue
        if link.hostname == u.hostname and link.path not in (u.path, '/') and not link.query:
            yield item(title, link.geturl(), kind='页面标题')


def hotlist(raw, name):
    if name == '今日头条热榜':
        obj = json.loads(raw)
        for i, x in enumerate(obj['data'][:60], 1):
            url = urlsplit(x.get('Url', ''))
            if url.hostname == 'www.toutiao.com' and url.path.startswith('/trending/'):
                yield item(x['Title'], urlunsplit(('https', url.hostname, url.path, '', '')),
                           rank=i, heat=x.get('HotValue'))
        return
    source = raw.decode('utf-8', 'replace')
    if name == '百度热搜':
        m = re.search(r'<!--s-data:(.*?)-->', source, re.S)
        check(m, '无法识别百度榜单。')
        for x in json.loads(m[1])['data']['cards'][0]['content'][:60]:
            if not x.get('isTop') and x.get('word'):
                href = 'https://www.baidu.com/s?wd=' + quote(x['word'])
                yield item(x['word'], href, x.get('desc'), rank=int(x['index'])+1, heat=x.get('hotScore'))
    elif name == 'Hacker News':
        for row in source.split('<tr class="athing')[1:41]:
            m = re.search(r'\bid="(\d+)"', row[:100])
            link = re.search(r'class="titleline"><a [^>]+>([^<]+)</a>', row)
            r = re.search(r'class="rank">(\d+)\.', row)
            if m and link and r:
                yield item(unescape(link[1]), 'https://news.ycombinator.com/item?id='+m[1], rank=int(r[1]))
    elif name == 'GitHub Trending':
        for i, section in enumerate(source.split('<article class="Box-row">')[1:41], 1):
            block = section.partition('<h2')[2].partition('</h2>')[0]
            repo = re.search(r'href="/([a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+)"', block)
            desc = re.search(r'<p\s[^>]*>(.*?)</p>', section, re.S)
            if repo:
                summary = unescape(re.sub(r'<[^>]*>', '', desc[1])) if desc else ''
                yield item(repo[1], 'https://github.com/'+repo[1], summary, rank=i)
    elif name == '微博热搜':
        for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', source, re.S)[:64]:
            n = re.search(r'class="td-01[^"]*">\s*(\d+)', row)
            m = re.search(r'href="(/weibo\?[^"]+)"[^>]*>([^<]+)</a>', row)
            if n and m:
                yield item(unescape(m[2]), 'https://s.weibo.com'+unescape(m[1]), rank=int(n[1]))
    elif name == '知乎热榜':
        page = Page()
        page.feed(source)
        found = set()
        for href, title in page.headlines:
            match = re.fullmatch(r'(?:https://www.zhihu.com)?/question/(\d+)', href)
            if title and match and match[1] not in found:
                found.add(match[1])
                yield item(title, 'https://www.zhihu.com/question/'+match[1], kind='热榜标题')
    elif name == 'B 站热门':
        data = json.loads(raw)
        check(data.get('code') == 0, 'B 站未提供可读取的公开榜单。')
        for i, x in enumerate(data['data']['list'], 1):
            if re.fullmatch(r'BV\w{10}', x.get('bvid', '')):
                yield item(x['title'], 'https://www.bilibili.com/video/'+x['bvid'], x.get('desc'), rank=i)
    else:
        raise ValueError('此入口尚无可核验的公开榜单，未计入覆盖。')


def entries(url, read):
    kind, name, canonical = identify(url)
    check(canonical == url, '请检查来源地址。')
    if kind == 'YouTube 频道别名':
        page = Page()
        page.feed(read(url).decode('utf-8', 'replace'))
        ref = page.meta.get('og:url') or page.meta.get('canonical')
        name = page.meta.get('channelId', '')
        check(ref in (url, 'https://www.youtube.com/channel/'+name)
              and re.fullmatch(r'UC[\w-]{22}', name, re.ASCII), '无法确认频道别名对应的 ID。')
        kind = 'YouTube 频道'
    if kind in ('YouTube 频道', 'YouTube 播放列表'):
        channel = kind == 'YouTube 频道'
        target = 'https://www.youtube.com/feeds/videos.xml?' + ('channel_id=' if channel else 'playlist_id=') + name
        return feed(read(target), target, channel=name if channel else '', playlist='' if channel else name)
    if kind == 'B 站 UP 主':
        data = json.loads(read('https://api.bilibili.com/x/space/arc/search?mid='+name+'&pn=1&ps=30'))
        check(data.get('code') == 0, 'B 站未提供此 UP 主的公开视频列表。')
        rows = data['data']['list']['vlist']
        check(all(str(x.get('mid')) == name for x in rows), '投稿作者与指定 UP 主不符。')
        return [item(x['title'], 'https://www.bilibili.com/video/'+x['bvid'], x.get('description'),
                     datetime.fromtimestamp(int(x['created'])).astimezone().isoformat(), kind='投稿')
                for x in rows if re.fullmatch(r'BV\w{10}', x.get('bvid', ''))]
    if kind in ('B 站合集或列表', 'B 站列表'):
        raise ValueError('暂不能核实 B 站合集成员，请改用 UP 主空间或有权读取的订阅。')
    if kind == 'YouTube 单条视频':
        page = Page()
        page.feed(read(url).decode('utf-8', 'replace'))
        check(page.meta.get('og:url') == url, '视频对象不符。')
        return [item(page.meta.get('og:title'), url, page.meta.get('og:description'), kind='视频摘要')]
    target = ('https://api.bilibili.com/x/web-interface/popular?ps=30&pn=1'
              if name == 'B 站热门' else url)
    if name in ('YouTube 热门入口', 'Product Hunt', '抖音热点'):
        raise ValueError('暂未接入可核验的榜单，未向该站发送请求。')
    raw = read(target)
    if raw.lstrip(b'\xef\xbb\xbf \r\n\t').startswith((b'<?xml', b'<rss', b'<feed', b'<rdf:RDF')):
        return feed(raw, url)
    if url in BUILTINS:
        return hotlist(raw, name)
    check(kind in ('公开页面', 'B 站单条视频'), '没有已验证的目标内容，未使用站点首页替代。')
    return webpage(raw, url)


def fetch(url, now=None, download=None):
    now = now or datetime.now().astimezone()
    name = BUILTINS.get(url) or identify(url)[1]
    result = dict(url=url, name=name, checked=now.isoformat(timespec='seconds'), status='empty',
                  reason='未读到当前范围内的可用条目。', count=0)

    def read(target):
        return (download or news_sources.download)(dict(custom=True, url=target))

    rows, seen = [], set()
    try:
        for entry in entries(url, read):
            if not entry or entry['url'] in seen:
                continue
            seen.add(entry['url'])
            if entry['published']:
                age = now - datetime.fromisoformat(entry['published'])
                if age < timedelta(minutes=-10) or age > timedelta(days=3 if url in BUILTINS else 30):
                    continue
            entry.update(source=name, sourceUrl=url, checked=result['checked'])
            rows.append(entry)
            if len(rows) == 50:
                break
    except (ValueError, KeyError, IndexError, AttributeError, OSError, TypeError, OverflowError,
            RecursionError, subprocess.TimeoutExpired) as e:
        reason = str(e) if type(e) is ValueError and re.match(r'[\u4e00-\u9fffB]', str(e)) else '公开内容格式不匹配。'
        result.update(status='failed', reason=reason[:120])
        return result, []
    if rows:
        result.update(status='ok', count=len(rows), reason='')
    return result, rows
