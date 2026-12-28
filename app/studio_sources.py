"""Content-video research preferences. No DNS, network, scheduler or engine calls."""
import hashlib
import json
import re
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit, urlunsplit

import news_sources
from desk import check, clean
from studio_content import database, encode, fields, integer

BUILTINS = {
    'https://top.baidu.com/board?tab=realtime': '百度热搜',
    'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc': '今日头条热榜',
    'https://www.chinanews.com.cn/rss/scroll-news.xml': '中新网即时新闻',
    'https://www.chinanews.com.cn/rss/society.xml': '中新网社会新闻',
    'https://www.ithome.com/rss/': 'IT之家',
    'https://www.ifanr.com/feed': '爱范儿',
    'https://s.weibo.com/top/summary': '微博热搜',
    'https://www.zhihu.com/hot': '知乎热榜',
    'https://www.bilibili.com/v/popular/all': 'B 站热门',
    'https://www.douyin.com/hot': '抖音热点',
    'https://www.youtube.com/feed/trending': 'YouTube 热门入口',
    'https://trends.google.com/trending/rss?geo=US': 'Google Trends · 美国',
    'https://news.ycombinator.com/': 'Hacker News',
    'https://github.com/trending': 'GitHub Trending',
    'https://www.producthunt.com/': 'Product Hunt',
}
DEFAULT = dict(count=10, mode='popular', directions=[], excluded=[], urls=[], disabled=[])
OPS = {'makerContentSources': '', 'makerContentInspect': 'value',
       'makerContentPreferences': 'value rev actionId'}
PUBLIC = '请使用公开 HTTPS 地址，不要附带登录、签名或私密参数。'


def identify(raw):
    # Reuse the public URL validator only. Never open the daily desk's data or subscriptions.
    url = clean(raw, 1500)
    check(not re.search(r'[\s\x00-\x1f\x7f\\#]', url) and not re.search(r'%(?![a-fA-F0-9]{2})', url), PUBLIC)
    url = quote(url, safe="/:;&?=%@~+,-._")
    spec = news_sources.custom(dict(name='视频', url=url, region='world'))
    u = urlsplit(spec['url'])
    if spec['url'] in BUILTINS:
        return ('热门站点', BUILTINS[spec['url']], spec['url'])
    host = u.hostname
    path = unquote(u.path, errors='strict')
    check(not re.search(r'[\x00-\x1f\x7f\\?#]', path)
          and not any(x in ('.', '..') for x in path.split('/')), PUBLIC)
    pairs = parse_qsl(u.query, keep_blank_values=True, max_num_fields=20)
    query = {}
    for k, v in pairs:
        if k.lower().startswith('utm_') or k in ('si', 'spm_id_from', 'feature', 'vd_source'):
            continue
        check(k not in query and k in ('id', 'list', 'type', 'sid', 'season_id', 'series_id', 'v',
                                       'channel_id', 'feed', 'tab', 'geo', 'since', 'lang', 'cat')
              and re.fullmatch(r'[-.\w]{1,120}', v, re.ASCII), PUBLIC)
        query[k] = v
    url = urlunsplit(('https', host, u.path, urlencode(query), ''))
    if url in BUILTINS:
        return ('热门站点', BUILTINS[url], url)
    parts = path.strip('/').split('/')
    if host in ('youtube.com', 'www.youtube.com', 'm.youtube.com'):
        if parts[0].startswith('@') and parts[0] != '@' and len(parts) <= 2:
            check((len(parts) == 1 or parts[1] in ('videos', 'shorts', 'streams', 'featured'))
                  and re.fullmatch(r'@[\w.\-·]+', parts[0]), '请核对 YouTube 频道地址。')
            return ('YouTube 频道别名', parts[0], 'https://www.youtube.com/' + quote(parts[0], safe='@'))
        if parts[0] == 'channel' and len(parts) in (2, 3):
            check(re.fullmatch(r'UC[A-Za-z0-9_-]{22}', parts[1])
                  and (len(parts) == 2 or parts[2] in ('videos', 'shorts', 'streams', 'featured')),
                  '请核对 YouTube 频道 ID。')
            return ('YouTube 频道', parts[1], 'https://www.youtube.com/channel/' + parts[1])
        if parts[0] == 'playlist':
            check('list' in query and len(parts) == 1, '播放列表需要 list 参数。')
            return ('YouTube 播放列表', query['list'], 'https://www.youtube.com/playlist?list=' + query['list'])
        if parts[0] == 'watch':
            check('v' in query, '请提供视频 ID。')
            return ('YouTube 单条视频', query['v'], 'https://www.youtube.com/watch?v=' + query['v'])
        check(parts[0] == 'feeds', '请填写具体 YouTube 频道、播放列表或视频地址。')
    if host == 'space.bilibili.com':
        check(re.fullmatch('[1-9][0-9]{0,19}', parts[0]), '请核对 B 站 UID。')
        if len(parts) == 3 and parts[1] == 'lists' and re.fullmatch('[0-9]+', parts[2]):
            return ('B 站合集或列表', parts[0] + ' / ' + parts[2], url)
        check(len(parts) == 1 or parts[1:] == ['video'], '请填写具体 UP 主或合集地址。')
        check(not query, '请保留 UID 或完整的合集链接。')
        return ('B 站 UP 主', parts[0], 'https://space.bilibili.com/' + parts[0])
    if host in ('www.bilibili.com', 'bilibili.com'):
        if len(parts) == 2 and parts[0] == 'list' and parts[1].isdecimal():
            return ('B 站列表', parts[1], url)
        if len(parts) == 2 and parts[0] == 'video':
            return ('B 站单条视频', parts[1], url)
        raise ValueError('请填写具体 B 站空间、列表或视频地址。')
    if host in ('www.reddit.com', 'reddit.com') and len(parts) == 2 and parts[0] == 'r':
        return ('Reddit 社区', parts[1], url)
    feed = re.search(r'(?:/(?:rss|feed|atom)/?|\.(?:rss|atom|xml))$', path, re.I) or 'feed' in query
    return ('RSS / Atom 候选' if feed else '公开页面', host, url)


def strings(values, size, limit=50):
    check(isinstance(values, list) and len(values) <= limit, '每组最多填写 '+str(limit)+' 项。')
    out = []
    for value in values:
        item = clean(value, size)
        check(item and not re.search(r'[\x00-\x1f\x7f]', item), '每项单独一行。')
        if item not in out:
            out.append(item)
    return out


def inspect(value):
    fields(value, 'count mode directions excluded urls disabled')
    mode = value['mode']
    check(mode in ('popular', 'mixed', 'only'), '请选择探索范围。')
    profile = dict(mode=mode, count=integer(value['count'], 1, 30),
                   directions=strings(value['directions'], 100), excluded=strings(value['excluded'], 100),
                   urls=[], disabled=[])
    sources = {}
    for url in strings(value['urls'], 1500):
        kind, name, canonical = identify(url)
        if canonical not in sources:
            sources[canonical] = dict(url=canonical, kind=kind, name=name, custom=True)
            profile['urls'].append(canonical)
    for url, name in BUILTINS.items():
        sources.setdefault(url, dict(url=url, kind='热门站点', name=name, custom=False))
    disabled = set(strings(value['disabled'], 1500, 50+len(BUILTINS)))
    scope = []
    for url, row in sources.items():
        enabled = url not in disabled
        row.update(enabled=enabled, health='unverified' if enabled else 'disabled')
        if not enabled:
            profile['disabled'].append(url)
        row['eligible'] = (mode == 'mixed' or (mode == 'only' and row['custom'])
                           or (mode == 'popular' and url in BUILTINS))
        if enabled and row['eligible']:
            scope.append(url)
    return dict(value=profile, sources=list(sources.values()), scope=scope)


def current(db):
    if db and db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='research'").fetchone():
        row = db.execute('SELECT * FROM research ORDER BY rev DESC LIMIT 1').fetchone()
        if row:
            return dict(rev=row['rev'], **inspect(json.loads(row['value'])))
    return dict(rev=0, **inspect(DEFAULT))


def action(d):
    op = d['op']
    fields(d, 'op scene practice ' + OPS[op])
    if op == 'makerContentInspect':
        return inspect(d['value'])
    if op == 'makerContentSources':
        with database() as db:
            return current(db)
    token = d['actionId']
    check(isinstance(token, str) and re.fullmatch('[a-f0-9]{32}', token), '设置操作编号无效。')
    rev = integer(d['rev'], 0)
    item = inspect(d['value'])
    check(item['scope'], '请至少启用一个范围内的来源。仅指定源时不会自动扩搜。')
    fingerprint = hashlib.sha256(encode(d).encode()).hexdigest()
    with database(create=True) as db:
        db.execute('''CREATE TABLE IF NOT EXISTS research (
            rev INTEGER PRIMARY KEY, value TEXT NOT NULL, action TEXT UNIQUE, request TEXT NOT NULL)''')
        before = current(db)
        prior = db.execute('SELECT request FROM research WHERE action=?', (token,)).fetchone()
        if prior:
            check(prior[0] == fingerprint, '操作编号已用于其他请求。')
            return dict(before, replayed=True)
        check(rev == before['rev'], '选题设置已更新，请重新打开并核对。')
        db.execute('INSERT INTO research VALUES (?,?,?,?)',
                   (rev + 1, encode(item['value']), token, fingerprint))
        return dict(item, rev=rev + 1, replayed=False)
