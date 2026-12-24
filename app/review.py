"""Local review notebook. Public headlines use fixed sources, never notebook text."""
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import json
import re
import subprocess
import threading
from urllib.parse import urlsplit, urlunsplit
import xml.etree.ElementTree as ET

import desk
import native_host
import news_topics

TOPICS = ('news', 'invest', 'clarity', 'society', 'dialogue', 'reading', 'resume', 'agents')
SOURCES = {
    'IT之家': ('https://www.ithome.com/rss/', 'ithome.com'),
    '爱范儿': ('https://www.ifanr.com/feed', 'ifanr.com'),
    '36氪': ('https://www.36kr.com/feed', '36kr.com'),
    'OpenAI': ('https://openai.com/news/rss.xml', 'openai.com'),
    'TechCrunch': ('https://techcrunch.com/category/artificial-intelligence/feed/', 'techcrunch.com'),
    'The Decoder': ('https://the-decoder.com/feed/', 'the-decoder.com'),
    'The Verge': ('https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', 'theverge.com'),
    'MIT 科技评论': ('https://www.technologyreview.com/topic/artificial-intelligence/feed/', 'technologyreview.com'),
    'Google AI': ('https://blog.google/innovation-and-ai/technology/ai/rss/', 'blog.google'),
    'DeepMind': ('https://deepmind.google/blog/rss.xml', 'deepmind.google'),
    'MIT News': ('https://news.mit.edu/rss/topic/artificial-intelligence2', 'news.mit.edu'),
}
DOMESTIC = frozenset(('IT之家', '爱范儿', '36氪'))
AI = re.compile(r'人工智能|大模型|智能体|生成式|深度学习|人形机器人|机器学习|神经网络|具身智能|推理模型|算力|'
                r'(?<![a-z])ai(?![a-z])|openai|deepseek|深度求索|千问|豆包|智谱|大语言模型|'
                r'chatgpt|gpt-|gemini|claude|anthropic|codex|copilot|agent|llm|grok|kimi|minimax', re.I)
FEED_LOCKS = {source: threading.Lock() for source in SOURCES}


def storage():
    root = desk.root() / 'review'
    desk.check(not root.is_symlink(), '复盘目录不能使用符号链接。')
    return root


def note_fields(item):
    topic = item.get('topic')
    desk.check(topic in TOPICS, '请选择复盘专题。')
    title = desk.clean(item['title'], 160)
    body = item['body']
    desk.check(isinstance(body, str) and len(body) <= 64000, '笔记正文最多 64000 字。')
    desk.check(title or body.strip(), '请填写标题或正文。')
    date = item['date']
    desk.check(isinstance(date, str) and date and desk.valid_date(date), '请设置笔记日期。')
    desk.check(all(type(item[k]) is bool for k in ('star', 'archived')), '笔记标记无效。')
    return dict(topic=topic, title=title, body=body, date=date,
                star=item['star'], archived=item['archived'])


def validate(item, name):
    desk.check(isinstance(item, dict) and desk.ident(item['id']) == name
               and type(item['rev']) is int and item['rev'] > 0, '笔记编号或版本无效。')
    datetime.fromisoformat(item['at'])
    return dict(note_fields(item), id=name, rev=item['rev'], at=item['at'])


def load(path):
    desk.check(not path.is_symlink(), '不能打开外部笔记链接。')
    return validate(json.loads(path.read_text(encoding='utf-8')), path.stem)


def action(data):
    desk.check(data['scene'] == 'review', '请进入个人复盘。')
    base = storage()
    if data['op'] == 'reviewList':
        rows = []
        bad = 0
        for path in base.glob('*.json'):
            if not re.fullmatch('[0-9a-f]{16}', path.stem):
                continue
            try:
                rows.append(load(path))
            except (KeyError, ValueError, TypeError, OSError):
                bad += 1
        return dict(notes=sorted(rows, key=lambda n:n['at'], reverse=True), unreadable=bad)
    item = data['note']
    fields = note_fields(item)
    rev = item['rev']
    desk.check(type(rev) is int and rev >= 0, '版本错误。')
    key = desk.ident(item['id']) if rev else desk.uid()
    path = base / (key+'.json')
    desk.check(not path.is_symlink() and ((not rev and not path.exists()) or
               (rev and path.is_file() and load(path)['rev'] == rev)),
               '笔记已被其他窗口修改，请先复制当前内容，再重新打开。')
    saved = dict(fields, id=key, rev=rev+1, at=datetime.now().astimezone().isoformat())
    native_host.atomic(path, json.dumps(saved, ensure_ascii=False).encode())
    return saved


def published(stamp):
    try:
        dt = parsedate_to_datetime(stamp)
    except (TypeError, ValueError, OverflowError):
        try:
            dt = datetime.fromisoformat(stamp.replace('Z','+00:00'))
        except ValueError:
            dt = datetime.strptime(stamp, '%Y-%m-%d %H:%M:%S %z')
    if dt.tzinfo is None:
        raise ValueError('缺少时区')
    return dt.astimezone()


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script','style','noscript','iframe','svg'):
            self.skip += 1

    def handle_endtag(self, tag):
        if self.skip and tag in ('script','style','noscript','iframe','svg'):
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def excerpt(item):
    # Only text distributed by the feed. No links, embeds or scripts are fetched.
    for field, label in (('encoded','正文节选'),('content','正文节选'),
                         ('description','摘要'),('summary','摘要')):
        raw = item.findtext('{*}'+field, '')
        if not raw.strip():
            continue
        parser = PlainText()
        try:
            parser.feed(raw[:80000])
            parser.close()
        except (ValueError, AssertionError):
            continue
        text = ' '.join(' '.join(parser.parts).split())
        if text:
            return text[:1800], label if len(text)>400 else '摘要'
    return '', '标题'


def trusted_link(source, link):
    if source not in SOURCES or not isinstance(link, str) or re.search(r'[\\\s<>"`]', link):
        return False
    try:
        url = urlsplit(link)
    except ValueError:
        return False
    domain = SOURCES[source][1]
    return (url.scheme == 'https' and url.netloc in (domain,'www.'+domain)
            and url.path.startswith('/') and len(link)<=1000 and not url.query and not url.fragment)


def parse(source, raw, detailed=False, now=None, focus=None):
    if len(raw)>3000000 or re.search(br'<!DOCTYPE|<!ENTITY', raw, re.I):
        raise ValueError('订阅格式不支持')
    root = ET.fromstring(raw.decode('utf-8-sig'))
    atom = root.tag == '{http://www.w3.org/2005/Atom}feed'
    if not atom and root.find('channel') is None:
        raise ValueError('订阅源格式错误')
    rows = []
    now = now or datetime.now().astimezone()
    entries = root.findall('{*}entry' if atom else './channel/item')
    for item in entries[:100]:
        title = ' '.join(item.findtext('{*}title', '').split())[:250]
        if not title or (source in DOMESTIC and not AI.search(title) and not (focus and focus['include'])):
            continue
        if source == '36氪' and re.search(r'不涉及|涨停|跌停|股价|证券部|公告称|龙虎榜|主力资金|净流入|净流出',title):
            continue
        try:
            if atom:
                href = next((el.get('href','') for el in item.findall('{*}link')
                             if el.get('rel','alternate')=='alternate'), '')
                stamp = item.findtext('{*}published') or item.findtext('{*}updated', '')
            else:
                href = item.findtext('link', '')
                stamp = item.findtext('pubDate', '')
            url = urlsplit(href.strip())
            date = published(stamp.strip()).astimezone(now.tzinfo)
        except (ValueError, OverflowError, TypeError):
            continue
        link = urlunsplit((url.scheme, url.netloc, url.path, '', ''))
        if not trusted_link(source,link) or not now-timedelta(days=7) <= date <= now:
            continue
        row = dict(source=source, title=title, url=link, at=date.isoformat())
        if detailed or focus:
            row['text'], row['kind'] = excerpt(item)
        if focus:
            row=news_topics.filter_row(focus,row)
            if not row:
                continue
            if not detailed:
                del row['text'],row['kind']
        rows.append(row)
    return rows


def fetch(source, detailed=False, now=None, focus=None):
    # Use macOS system certificates, no curl config, cookies, redirects or user inputs.
    raw = subprocess.run(['/usr/bin/curl','-q','--proto','=https','-fsS',
                          '--connect-timeout','14','--max-time','24','--max-filesize','3000000',
                          SOURCES[source][0]], timeout=26, capture_output=True, check=True).stdout
    return parse(source, raw, detailed, now, focus)


def news(data):
    desk.check(data.get('scene') == 'review', '请进入个人复盘。')
    source = data.get('source')
    desk.check(isinstance(source, str) and source in SOURCES, '未知订阅来源。')
    with FEED_LOCKS[source]:
        import daily
        config=news_topics.load(daily.storage())
        scope=news_topics.signature(config)
        cache = storage() / ('feed-'+str(list(SOURCES).index(source))+'.json')
        desk.check(not cache.is_symlink(), '新闻缓存路径无效。')
        now = datetime.now().astimezone()
        old = {}
        if cache.exists():
            try:
                previous = json.loads(cache.read_text(encoding='utf-8'))
                if (isinstance(previous, dict) and previous.get('scope','')==scope and isinstance(previous.get('rows'), list)
                        and all(isinstance(r, dict) and r.get('source') == source and
                                all(isinstance(r.get(k), str) for k in ('at','title','url'))
                                and urlsplit(r['url']).netloc in (SOURCES[source][1], 'www.'+SOURCES[source][1])
                                and r['url'].startswith('https://') for r in previous['rows'])):
                    age = (now-datetime.fromisoformat(previous['at'])).total_seconds()
                    if 0 <= age < 86400*7:
                        old = previous
                        if (age < 8 or (not data.get('refresh') and age < 3600
                                       and previous['at'][:10] == now.date().isoformat())):
                            return old
            except (KeyError, TypeError, ValueError):
                pass
        if data.get('cached'):
            return old
        try:
            rows = fetch(source,focus=config) if scope else fetch(source)
        except (OSError, ValueError, subprocess.SubprocessError, ET.ParseError):
            return dict(at=old.get('at',''), rows=old.get('rows',[]), offline=True,scope=scope)
        result = dict(at=now.isoformat(), rows=rows, offline=False,scope=scope)
        native_host.atomic(cache, json.dumps(result, ensure_ascii=False).encode())
        return result
