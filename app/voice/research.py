"""Ephemeral public searches and extractive reading, never a knowledge-library import."""
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
from urllib.parse import unquote, urlsplit

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import knowledge_web as web

UNAVAILABLE = '未能核实公开来源，请检查网络、地址或稍后再试。'
NO_DATES = '没有找到符合时间范围的公开来源，无法核实。'
NO_TEXT = '网页没有可读取的静态正文，无法生成摘要。'
PRIVATE = re.compile(r'(?:\d[ -]?){11,}|[\w.-]+@[\w.-]+|(?:密码|密钥|令牌|手机号|身份证|验证码|住址)|'
                     r'/(?:Users|Volumes|home)/|(?:token|key|auth|password|secret)\s*[=:]', re.I)


def validate(data):
    if data['op'] == 'voiceSearch':
        query = web.keywords(data['query'])
        if len(query) > 100 or PRIVATE.search(unquote(query)) or re.search('://', query):
            raise ValueError('请只使用简短的公开关键词。')
        if data['range'] not in ('today', 'week', 'all'):
            raise ValueError('无法核对查询日期。')
        return dict(op='voiceSearch', query=query, range=data['range'])
    if data['op'] == 'voiceRead':
        url = web.public(data['url'])
        if PRIVATE.search(unquote(url)) or len(url) > 1000:
            raise ValueError('请提供不含个人信息的公开网址。')
        return dict(op='voiceRead', url=url)
    raise ValueError('不支持这项操作。')


def search_text(data, today):
    window = data['range']
    earliest = today-timedelta(days=6) if window == 'week' else today
    query = data['query']
    if window != 'all':
        query += ' '+str(earliest)+(' 至 '+str(today) if window == 'week' else '')
    return query


def search(data, today):
    window = data['range']
    earliest = today-timedelta(days=6) if window == 'week' else today
    query = search_text(data,today)
    if 'approvedQuery' in data and data['approvedQuery'] != query:
        raise ValueError('查询日期已变化，请重新预览。')
    seen, rows = set(), []
    for hit in web.search(query, 'web'):
        try:
            url = validate(dict(op='voiceRead', url=hit['url']))['url']
        except ValueError:
            continue
        title = web.space(hit['title'])
        key = re.sub(r'\W+', '', title.lower())[:55]
        if not key or key in seen or url in seen:
            continue
        try:
            stamp = date.fromisoformat(hit['date'])
        except (ValueError, TypeError):
            stamp = None
        if (stamp and stamp > today) or (window != 'all' and (not stamp or stamp < earliest)):
            continue
        seen.update((key, url))
        rows.append(dict(title=title[:100], url=url, host=urlsplit(url).hostname,
                         date=str(stamp) if stamp else '未标日期'))
    if window != 'all':
        rows.sort(key=lambda r: r['date'], reverse=True)
    if not rows:
        raise ValueError(NO_DATES)
    return dict(rows=rows[:3], source='Exa', query=query)


def extract(body, title):
    # Select complete sentences by title overlap and position. No generative additions.
    words = set(re.findall(r'[a-z0-9]{3,}', title.lower()))
    words.update(re.findall(r'(?=([\u4e00-\u9fff]{2}))', title))
    choices = {}
    for line in body[:30000].splitlines():
        for part in re.split(r'(?<=[。！？])|(?<=[.!?])\s+', line):
            sentence = web.space(part)
            if not 14 <= len(sentence) <= 160 or sentence in choices:
                continue
            if re.search(r'https?://|登录|扫码|分享到|免责声明|订阅|点击|隐私政策|cookie|sign up|subscribe', sentence, re.I):
                continue
            score = sum(w in sentence.lower() for w in words) + 3/(len(choices)+1)
            choices[sentence] = score
    if not choices:
        raise ValueError('正文缺少可提炼的完整语句。')
    best = []
    for text in sorted(choices, key=choices.get, reverse=True):
        if len(' '.join(best+[text])) <= 175:
            best.append(text)
        if len(best) == 2:
            break
    return ' '.join(s for s in choices if s in best)


def read_page(url):
    raw, mime, final = web.request(url, limit=2500000)
    if mime.split(';')[0].strip() not in ('text/html', 'application/xhtml+xml'):
        raise ValueError('目前只读取公开的静态网页。')
    match = re.search(r'charset=["\x27]?([\w-]+)', mime+' '+raw[:1500].decode('ascii', 'ignore').lower())
    encoding = match[1] if match else 'utf-8'
    if encoding not in ('utf-8', 'utf8', 'gbk', 'gb2312', 'gb18030', 'big5', 'windows-1252', 'iso-8859-1'):
        raise ValueError('网页编码暂不支持。')
    page = web.Article()
    page.parse(raw.decode(encoding))
    try:
        body = page.extract()
    except ValueError:
        raise ValueError(NO_TEXT) from None
    title = web.space(page.meta.get('og:title') or page.title or body.splitlines()[0])[:100]
    return dict(title=title, url=final, host=urlsplit(final).hostname, summary=extract(body, title))


def run(data, cancel):
    # Give the pinned public-HTTPS adapter and its curl child a single cancellable lifetime.
    params = validate(data)
    if 'approvedQuery' in data:
        params['approvedQuery'] = data['approvedQuery']
    if cancel.is_set():
        raise ValueError('已取消。')
    end = time.monotonic()+20
    with subprocess.Popen([sys.executable, '-I', '-B', str(Path(__file__).resolve())],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          start_new_session=True) as proc:
        packet = json.dumps(params).encode()
        while True:
            if cancel.is_set() or time.monotonic() > end:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                raise ValueError('查询已停止或超时，无法核实。')
            try:
                output, _ = proc.communicate(packet, timeout=.2)
                break
            except subprocess.TimeoutExpired:
                packet = None
        if proc.returncode or not output or len(output) > 50000:
            raise ValueError(UNAVAILABLE)
        result = json.loads(output)
        if 'error' in result:
            raise ValueError(result['error'])
        if cancel.is_set():
            raise ValueError('已取消。')
        return result


if __name__ == '__main__':
    try:
        packet = json.load(sys.stdin)
        request = validate(packet)
        now = datetime.now().astimezone()
        if request['op'] == 'voiceSearch':
            if 'approvedQuery' in packet:
                request['approvedQuery'] = packet['approvedQuery']
            result = search(request, now.date())
        else:
            result = read_page(request['url'])
        result['checked'] = datetime.now().astimezone().strftime('%Y-%m-%d %H:%M %z')
    except ValueError as exc:
        # Never echo diagnostics, untrusted redirects or the provider's response body.
        reason = str(exc)
        if '限流' in reason:
            reason = '来源拒绝访问或已限流，请稍后再试。'
        elif reason not in (NO_DATES, NO_TEXT):
            reason = UNAVAILABLE
        result = dict(error=reason)
    except (OSError, TypeError, IndexError, KeyError, RecursionError, AttributeError):
        result = dict(error=UNAVAILABLE)
    print(json.dumps(result))
