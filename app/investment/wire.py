"""Fixed public feeds. Association, edition history and event grouping stay in this vault."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from itertools import islice
from http.client import HTTPException
import json
import re
import threading
from urllib.request import build_opener, HTTPRedirectHandler
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

import desk
import invest_store as store
import review
from . import CN, as_of, fingerprint, observation

# Never interpolate any instrument or caller input into a request. Use RTHK's final RSS host.
FEEDS = {
    'stats': ('国家统计局','宏观','www.stats.gov.cn','https://www.stats.gov.cn/sj/zxfb/rss.xml'),
    'policy': ('中国政府网','政策','www.gov.cn','https://www.gov.cn/zhengce/zuixin/ZUIXINZHENGCE.json'),
    'hkma': ('香港金管局','监管','www.hkma.gov.hk','https://api.hkma.gov.hk/public/press-releases?lang=sc'),
    'hkex': ('香港交易所','市场','www.hkex.com.hk','https://www.hkex.com.hk/Services/RSS-Feeds/News-Releases?sc_lang=zh-HK'),
    'radio': ('香港电台','快讯','news.rthk.hk','https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_cfinance.xml'),
}
INDUSTRY = re.compile('制造|製造|工业|工業|房地产|房地產|销售|銷售|产量|產量|汽车|汽車|能源|钢铁|半导体|农业|銀行|银行|医药|保险|保險')
REPRINT = re.compile(r'^(?:【|\[)?(?:转载|轉載|转发)(?:】|\]|：|:|\s)+')
FIX = re.compile(r'更正|修订|修訂|勘误|勘誤|修正')
LOCKS = [threading.Lock(),threading.Lock()]
NOTE = 'wire-v1'
LINK = 'wire-link-v1'


class Direct(HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None


def download(key):
    with build_opener(Direct).open(FEEDS[key][3],timeout=10) as response:
        desk.check(response.status==200,'资讯源暂不可用。')
        # The stats archive contains hundreds of full articles. Read only complete leading items.
        if key=='stats':
            raw = response.read(800_000)
            end = raw.rfind(b'</item>')
            desk.check(end>0,'没有完整的发布条目。')
            return raw[:end+7]+b'</channel></rss>'
        raw = response.read(1_500_001)
        desk.check(len(raw)<=1_500_000,'资讯列表过大。')
        return raw


def entries(key,raw):
    if key in ('policy','hkma'):
        data = json.loads(raw)
        if key=='hkma':
            desk.check(data['header']['success'] is True,'接口异常。')
            data = data['result']['records']
        for x in data[:60]:
            if isinstance(x,dict):
                yield (x.get('TITLE'),x.get('URL'),x.get('DOCRELPUBTIME'),'') if key=='policy' else (
                    x.get('title'),x.get('link'),x.get('date'),'')
    else:
        desk.check(not re.search(br'<!DOCTYPE|<!ENTITY',raw,re.I),'不支持外部声明。')
        root = ET.fromstring(raw.decode('utf-8-sig'))
        for x in root.findall('./channel/item')[:60]:
            yield tuple(x.findtext(k,'') for k in ('title','link','pubDate','description'))


def identity(key,url):
    return 'wire-'+key+'-'+fingerprint(url)


def parse(key,raw,now):
    name,_,host,base = FEEDS[key]
    output = {}
    for title,link,stamp,desc in entries(key,raw):
        try:
            if not all(isinstance(v,str) for v in (title,link,stamp,desc)):
                continue
            url = review.article_url(link,base)
            if not link.startswith('https://') or urlsplit(url).netloc!=host:
                continue
            if key in ('policy','hkma','stats'):
                # The statistics feed has no timezone and an ambiguous clock. Keep the day only.
                day = date.fromisoformat(stamp[:10])
                if day>now.date():
                    continue
                precision,time = 'date','23:59'
            else:
                at = review.published(stamp).astimezone(CN)
                if at>now:
                    continue
                precision,day,time = 'minute',at.date(),at.strftime('%H:%M')
            title = ' '.join(title.split())[:280]
            text = ' '.join(re.sub('<[^>]*>',' ',desc).split())
            doc = store.event_payload(dict(title=title,url=url,source=name,date=str(day),time=time,
                kind='订阅',text=text[:180] if text!=title else ''))
            uid = identity(key,url)
            output.setdefault(uid,(doc,precision))
        except (ValueError,TypeError,OverflowError):
            continue
    return dict(sorted(output.items(),key=lambda r:(r[1][0]['date'],r[1][0]['time']),reverse=True)[:32])


def collect(key):
    try:
        return parse(key,download(key),store.clock())
    except (OSError,HTTPException,ValueError,TypeError,KeyError,AttributeError,ET.ParseError,RecursionError):
        return {}


def versions(row):
    uid = row['id']
    key = uid.split('-')[1]
    series = store.event_versions('MARKET',uid,json.loads(row['payload']))
    for n,x in enumerate(series,1):
        desk.check(key in FEEDS and row['code'] is None and x['source']==FEEDS[key][0]
                   and x['kind']=='订阅' and x['evidence']['revision']==n and x['evidence']['acquired']
                   and urlsplit(x['url']).netloc==FEEDS[key][2] and uid==identity(key,x['url'])
                   and (n==1 or x['evidence']['acquired']>=series[n-2]['evidence']['acquired']),
                   '资讯来源或版本错误。')
    desk.check(row['created']==series[-1]['evidence']['acquired'] and row['asof']==series[-1]['date'],
               '资讯时点不一致。')
    return series


def save(db,uid,doc,precision,now):
    row = db.execute('SELECT * FROM notes WHERE id=? AND kind=?',(uid,NOTE)).fetchone()
    old = versions(row) if row else []
    if old and all(old[-1][k]==v for k,v in doc.items()):
        return False
    desk.check(not old or row['created']<=now.isoformat(),'请核对本机时钟。')
    doc = observation('MARKET',uid,doc,now,precision=precision,earlier=old)
    db.execute("""INSERT INTO notes VALUES(?,NULL,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        asof=excluded.asof,created=excluded.created,payload=excluded.payload WHERE notes.kind=excluded.kind""",
        (uid,doc['date'],now.isoformat(),NOTE,json.dumps(dict(doc,earlier=old),ensure_ascii=False)))
    desk.check(db.execute('SELECT changes()').fetchone()[0]==1,'资讯标识冲突。')
    return True


def sync(d):
    lock = LOCKS[int(d['practice'])]
    desk.check(lock.acquire(False),'公开资讯正在刷新。')
    try:
        with store.connect() as db:
            last = db.execute("SELECT MAX(at) FROM updates WHERE code IS NULL AND provider LIKE '资讯/%'").fetchone()[0]
        desk.check(not last or store.clock()>=datetime.fromisoformat(last)+timedelta(minutes=10),
                   '公开源每 10 分钟可刷新一次。请先查看本机快照。')
        with ThreadPoolExecutor(max_workers=len(FEEDS)) as pool:
            batches = list(pool.map(collect,FEEDS))
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            now = store.clock()
            added = 0
            for key,items in zip(FEEDS,batches):
                added += sum(save(db,uid,doc,p,now) for uid,(doc,p) in items.items())
                store.log(db,None,now.isoformat(),'资讯/'+key,len(items),'' if items else '未取得有效条目，保留旧版')
        return dict(changed=added,success=sum(bool(x) for x in batches),total=len(batches))
    finally:
        lock.release()


def health(db):
    rows = []
    for key,(name,kind,_,_) in FEEDS.items():
        runs = db.execute("""SELECT at,count,warning FROM updates WHERE code IS NULL AND provider=?
                             ORDER BY id DESC LIMIT 1""",('资讯/'+key,)).fetchone()
        good = db.execute('SELECT MAX(at) FROM updates WHERE code IS NULL AND provider=? AND count>0',
                          ('资讯/'+key,)).fetchone()[0]
        rows.append(dict(name=name,kind=kind,good=good,**(dict(runs) if runs else {})))
    return rows


def link_id(code,uid):
    return LINK+'-'+fingerprint([code,uid])


def links(db,code,until):
    rows = db.execute('SELECT * FROM notes WHERE kind=? AND code=? ORDER BY rowid',(LINK,code))
    out = {}
    for r in rows:
        x = json.loads(r['payload'])
        desk.check(r['id']==link_id(code,x['uid']) and x['hash']==fingerprint([code,x['uid'],x['history']])
                   and x['history'][-1]==r['created'] and sorted(x['history'])==x['history'],
                   '资讯关联损坏。')
        history = [t for t in x['history'] if datetime.fromisoformat(t)<=until]
        if len(history)%2:
            out[x['uid']] = history[-1]
    return out


def validate(db):
    try:
        ids = {versions(r)[0]['uid'] for r in db.execute('SELECT * FROM notes WHERE kind=?',(NOTE,))}
        for (uid,) in db.execute('SELECT payload FROM notes WHERE kind=?',(LINK,)):
            desk.check(json.loads(uid)['uid'] in ids,'找不到已关联资讯。')
        for (code,) in db.execute('SELECT DISTINCT code FROM notes WHERE kind=?',(LINK,)):
            store.symbol(code)
            desk.check(set(links(db,code,datetime.max.replace(tzinfo=CN)))<=ids,'找不到已关联资讯。')
    except (KeyError,TypeError,AttributeError,IndexError):
        raise ValueError('资讯归档格式错误。') from None


def market(db,until=None):
    """A revision must never move the previous edition out of a replay's source window."""
    rows = db.execute('SELECT * FROM notes WHERE kind=? ORDER BY created DESC,asof DESC,id',(NOTE,))
    result = []
    settled = 0
    for row in rows:
        series = versions(row)
        x = as_of(series,until) if until else series[-1]
        if not x:
            continue
        key = x['uid'].split('-')[1]
        kind = FEEDS[key][1]
        if key in ('stats','policy') and INDUSTRY.search(x['title']):
            kind = '行业'
        result.append(dict(x,channel=kind,earlier=[p for p in series[:x['evidence']['revision']-1]
            if not until or p['evidence']['visible']<=until.isoformat()]))
        if x['evidence']['revision']==len(series):
            settled += 1
        if settled>=450:
            break
    result.sort(key=lambda x:x['uid'])
    return sorted(result,key=lambda x:(x['evidence']['acquired'],x['date']),reverse=True)[:450]


def associate(batch,code,linked):
    pattern = re.compile(r'(?<![0-9A-Z])'+re.escape(code)+r'(?![0-9A-Z])',re.I)
    for x in batch:
        match = pattern.search(x['title']+' '+x['text'])
        yield dict(x,relation='手动关联' if x['uid'] in linked else '代码匹配' if match else '',
                   linked=linked.get(x['uid']))


def company(db,code,until=None):
    for row in db.execute('SELECT ident,payload FROM events WHERE code=? ORDER BY published DESC,ident',(code,)):
        series = store.event_versions(code,row['ident'],json.loads(row['payload']))
        x = as_of(series,until) if until else series[-1]
        if x:
            yield dict(x,relation='本股材料',channel=x['kind'],earlier=[p for p in series[:x['evidence']['revision']-1]
                if not until or p['evidence']['visible'] and p['evidence']['visible']<=until.isoformat()])


def headline(title):
    title = re.sub(r'^(?:【|\[)?(?:转载|轉載|转发|更正|修订|修訂)(?:】|\]|：|:|\s)+','',title.strip())
    title = re.sub(r'[（(](?:更正|修订|修訂|修正)(?:后|後|版|稿)?[）)]$','',title)
    return re.sub(r'[\s:：]+','',title)


def groups(docs):
    """Identical URLs or sufficiently specific same-scope titles. Never pool different companies."""
    buckets,urls,titles = [],{},{}
    for x in sorted(docs,key=lambda x:(x['date'],x['time'],x['uid'])):
        key = headline(x['title'])
        scope = 'stock' if x['relation'] else 'market'
        try:
            link = review.article_url(x['url'],x['url']) if x.get('url') else None
        except ValueError:
            link = x['url']
        group = urls.get(link) if link else None
        if group is None and (len(key)>=10 or len(key)>=6 and re.search(r'\d{4}',key)) and not x.get('data'):
            other = titles.get((scope,key))
            if other and (date.fromisoformat(x['date'])-date.fromisoformat(other[0]['date'])).days<=7:
                # Do not collapse separate regular company notices just because titles repeat.
                official = lambda y:y['uid'].startswith(('cn-','hk-')) and not REPRINT.search(y['title'])
                if not official(x) or not any(official(y) for y in other) or FIX.search(x['title']):
                    group = other
        if group is None:
            group = []
            buckets.append(group)
        group.append(x)
        if link:
            urls[link] = group
        if not x.get('data'):
            titles[scope,key] = group
    out = []
    for members in buckets:
        first = next((x for x in members if x['uid'].startswith(('cn-','hk-')) and not REPRINT.search(x['title'])),members[0])
        latest = max(members,key=lambda x: max(x['date']+'T'+x['time'],
                     x['evidence']['acquired'] if x['earlier'] else ''))
        corrected = any(x['earlier'] or FIX.search(x['title']) for x in members)
        out.append(dict(id=first['uid'],kind=first['channel'],members=members,updated=corrected,
                        related=any(x['relation'] for x in members),last=latest['uid'],
                        at=max(latest['date']+'T'+latest['time'],latest['evidence']['acquired'] if latest['earlier'] else '')))
    return sorted(out,key=lambda g:g['at'],reverse=True)


def action(d):
    if d['op']=='investWireSync':
        return sync(d)
    code = d.get('code')
    store.symbol(code)
    now = store.clock()
    until = datetime.fromisoformat(desk.clean(d['until'],40)) if d.get('until') else None
    if until:
        desk.check(until.tzinfo and until<=now,'请核对回放时点。')
        until = until.astimezone(CN)
    with store.connect() as db:
        edit = d['op']=='investWireLink'
        db.execute('BEGIN IMMEDIATE' if edit else 'BEGIN')
        desk.check(db.execute("SELECT 1 FROM instruments WHERE kind='stock' AND code=? AND active=1",
                              (code,)).fetchone(),'请先添加该标的。')
        if edit:
            desk.check(not until and type(d.get('link')) is bool,'请核对关联操作。')
            uid = desk.clean(d.get('uid'),120)
            row = db.execute('SELECT * FROM notes WHERE id=? AND kind=?',(uid,NOTE)).fetchone()
            desk.check(row and versions(row)[-1]['evidence']['version']==d.get('version'),'资讯已变更，请刷新。')
            lid = link_id(code,uid)
            if (uid in links(db,code,now))!=d['link']:
                old = db.execute('SELECT payload FROM notes WHERE id=? AND kind=? AND code=?',(lid,LINK,code)).fetchone()
                history = json.loads(old[0])['history'] if old else []
                desk.check(not history or history[-1]<=now.isoformat(),'请核对本机时钟。')
                history.append(now.isoformat())
                payload = dict(uid=uid,history=history,hash=fingerprint([code,uid,history]))
                db.execute("""INSERT INTO notes VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                    created=excluded.created,payload=excluded.payload WHERE notes.kind=excluded.kind""",
                    (lid,code,str(now.date()),now.isoformat(),LINK,json.dumps(payload)))
        batch = market(db,until)
        stories = list(islice(company(db,code,until),300))+list(associate(batch,code,links(db,code,until or now)))
        return dict(groups=groups(stories),feeds=[] if until else health(db),asOf=until and until.isoformat())
