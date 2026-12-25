"""Public market snapshots. No account, credentials, user-supplied URLs, or persistent ticks."""
from datetime import datetime, timedelta
import json
import math
import re
import subprocess
import threading
import time
from urllib.parse import urlencode

import desk
import invest_store as store

TX = '腾讯证券'
SINA = '新浪财经'
EM = '东方财富'
TAGS = {'SH':'sh', 'SZ':'sz', 'BJ':'bj', 'HK':'hk'}
HOLIDAYS = {
    # Scheduled weekday closures, see the exchange circulars linked in README.md.
    'CN': {2026:'0101 0102 0216 0217 0218 0219 0220 0223 0406 0501 0504 0505 0619 0925 1001 1002 1005 1006 1007',
           2027:'0101 0205 0208 0209 0210 0211 0212 0405 0503 0504 0505 0609 0915 1001 1004 1005 1006 1007'},
    'HK': {2026:'0101 0217 0218 0219 0403 0406 0407 0501 0525 0619 0701 1001 1019 1225',
           2027:'0101 0208 0209 0326 0329 0405 0513 0609 0701 0916 1001 1008 1227'},
}
HALF = {2026:'0216 1224 1231', 2027:'0205 1224 1231'}


def session(market, now):
    """Indicative continuous trading windows, not a trading permission or halt feed."""
    now = now.astimezone(store.CN)
    y, day, hhmm = now.year, now.strftime('%m%d'), now.strftime('%H%M')
    hk = market=='HK'
    if y not in HOLIDAYS[market]:
        return dict(label='日历待核', active=False, half=False)
    half = hk and day in HALF[y].split()
    if now.weekday()>=5 or day in HOLIDAYS[market][y].split():
        label = '休市'
    elif hhmm<'0930':
        label = '盘前'
    elif hhmm<=('1200' if hk else '1130'):
        label = '交易时段'
    elif half or hhmm>('1600' if hk else '1500'):
        label = '已收盘'
    elif hhmm<'1300':
        label = '午休'
    else:
        label = '交易时段'
    return dict(label=('半日市 · ' if half else '')+label,active=label=='交易时段',half=half)


def capabilities(_):
    now=store.clock()
    return dict(now=now.isoformat(), sessions={k:session(k,now) for k in HOLIDAYS},
                directory=[EM,TX],quotes=[TX,SINA],minutes=[TX], calendar=sorted(HALF),
                delay='延迟未知', disabled=['逐笔成交','委托盘口','分钟 OHLC'])


def fetch(url, encoding='utf-8', referer=False):
    args=['/usr/bin/curl','-q','-fsS','--proto','=https','--globoff','--connect-timeout','2',
          '--max-time','4','--max-filesize','1000000']
    if referer:
        args.extend(['--referer','https://finance.sina.com.cn/'])
    desk.check(store.gate.acquire(timeout=1),'行情请求繁忙，请稍后重试。')
    try:
        r=subprocess.run([*args,'--url',url],capture_output=True,timeout=5)
    finally:
        store.gate.release()
    if r.returncode==28:
        raise TimeoutError('行情源超时。')
    desk.check(not r.returncode and 0<len(r.stdout)<=1_000_000,'行情源未返回有效资料。')
    return r.stdout.decode(encoding)


def ticker(code):
    num,market=store.symbol(code)
    desk.check(code not in store.INDEX and not (market=='HK' and num.startswith('8')),
               '仅支持人民币 A 股和港币股票。')
    return TAGS[market]+num


def number(raw):
    x=float(raw)
    desk.check(math.isfinite(x) and 0<=x<=2**53-1,'数值越界。')
    return x


def parse_quote(code,source,f,now):
    hk=code.endswith('.HK')
    if source==TX:
        desk.check(f[2]==code.split('.')[0],'行情代码不符。')
        if hk:
            desk.check('HKD' in f[65:],'港股报价币种不明。')
        name,price,previous,volume=f[1],f[3],f[4],f[6]
        at=datetime.strptime(f[30],'%Y/%m/%d %H:%M:%S' if hk else '%Y%m%d%H%M%S')
        high,low=f[33],f[34]
    elif hk:
        name,price,previous,volume=f[1],f[6],f[3],f[12]
        at=datetime.strptime(f[17]+' '+f[18],'%Y/%m/%d %H:%M')
        high,low=f[4],f[5]
    else:
        name,price,previous,volume=f[0],f[3],f[2],f[8]
        at=datetime.strptime(f[30]+' '+f[31],'%Y-%m-%d %H:%M:%S')
        high,low=f[4],f[5]
    at=at.replace(tzinfo=store.CN)
    price,previous,volume,high,low=map(number,(price,previous,volume,high,low))
    approx=source==TX and not hk
    shares=volume*(100 if approx else 1)
    desk.check(name.strip() and 0<low<=price<=high<=1e8 and 0<previous<=1e8 and
               shares.is_integer() and shares<=2**53-1 and at<=now+timedelta(seconds=60),
               '价格、成交量或时点异常。')
    return dict(code=code,price=price,previous=previous,change=round((price/previous-1)*100,4),
                volume=int(shares),approx=approx,currency='HKD' if hk else 'CNY',
                at=at.isoformat(),precision='minute' if source==SINA and hk else 'second',
                source=source,delay='未知')


def quote_batch(codes,source,now):
    symbols={ticker(c):c for c in codes}
    tx=source==TX
    url=('https://qt.gtimg.cn/q=' if tx else 'https://hq.sinajs.cn/list=')+','.join(symbols)
    raw=fetch(url,'gb18030',not tx)
    prefix='v_' if tx else 'var hq_str_'
    result={}
    for line in raw.splitlines():
        tag,sep,body=line.strip().partition('="')
        if not sep or not tag.startswith(prefix) or not body.endswith('";'):
            continue
        code=symbols.get(tag[len(prefix):])
        if not code:
            continue
        try:
            q=parse_quote(code,source,body[:-2].split('~' if tx else ','),now)
            if code not in result or q['at']>result[code]['at']:
                result[code]=q
        except (IndexError,ValueError,OverflowError):
            continue
    return result


def eastmoney(query):
    url='https://searchapi.eastmoney.com/api/suggest/get?'+urlencode(dict(input=query,type=14,count=20))
    table=json.loads(fetch(url))['QuotationCodeTable']
    desk.check(table['Status']==0,'证券目录暂时不可用。')
    for row in table['Data'] or []:
        market={'沪A':'SH','深A':'SZ','京A':'BJ','港股':'HK'}.get(row.get('SecurityTypeName'))
        if market and row.get('Classify') in ('AStock','NEEQ','HK'):
            yield row['Code']+'.'+market,row['Name'],row.get('PinYin','')


def smartbox(query):
    url='https://smartbox.gtimg.cn/s3/?'+urlencode(dict(q=query,t='all'),encoding='gb18030')
    raw=fetch(url,'gb18030').strip().rstrip(';')
    desk.check(raw.startswith('v_hint='),'备用目录响应异常。')
    for item in json.loads(raw[7:]).split('^'):
        f=item.split('~')
        if len(f)>=5 and f[0] in TAGS.values() and f[4] in ('GP-A','GP'):
            yield f[1]+'.'+f[0].upper(),f[2],f[3]


ERRORS=(ValueError,IndexError,KeyError,TypeError,AttributeError,OverflowError,OSError,subprocess.TimeoutExpired)
DIRECTORIES=((EM,eastmoney),(TX,smartbox))
QUOTES=(TX,SINA)


def search(d):
    query=desk.clean(d.get('query'),32)
    desk.check(re.fullmatch(r'[\w.\- *]+',query) and len(query)>=2,'请至少输入两个字、字母或数字。')
    suffix=query.upper().rsplit('.',1)
    target=suffix[1] if len(suffix)==2 and suffix[1] in TAGS else None
    if target:
        query=suffix[0]
    warnings=[]
    for source,provider in DIRECTORIES:
        found={}
        try:
            for code,name,alias in provider(query):
                try:
                    ticker(code)
                    if target and not code.endswith('.'+target):
                        continue
                    label=desk.clean(name,80)
                    if label:
                        found[code]=dict(code=code,name=label,alias=desk.clean(alias or '',80).upper(),source=source)
                except (TypeError,ValueError):
                    continue
            if found:
                return dict(items=list(found.values())[:20],warnings=warnings)
        except ERRORS:
            warnings.append(source+' 暂不可用')
    desk.check(len(warnings)<len(DIRECTORIES),'目录来源均暂不可用，可按完整代码添加。')
    return dict(items=[],warnings=warnings)


def minutes(code,now):
    """Probe actual price samples and cumulative volume, never fabricate intraminute OHLC."""
    key=ticker(code)
    raw=json.loads(fetch('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+key))
    desk.check(raw['code']==0,'分时数据不可用。')
    record=raw['data'][key]['data']
    hk=code.endswith('.HK')
    points={}
    for line in record['data']:
        hhmm,price,volume,*_=line.split()
        at=datetime.strptime(record['date']+hhmm,'%Y%m%d%H%M').replace(tzinfo=store.CN)
        if at>now or not session('HK' if hk else 'CN',at)['active']:
            continue
        price,volume=number(price),number(volume)*(1 if hk else 100)
        desk.check(price>0 and volume.is_integer() and volume<=2**53-1,'分时样本无效。')
        points[hhmm]=dict(at=at.isoformat(),price=price,cumulative=int(volume),approx=not hk)
    desk.check(points,'缺少有效分时记录。')
    return [points[k] for k in sorted(points)]


_lock=threading.Lock()
_last={}
_running=set()


def reserve(key,interval,*,exclusive=False):
    with _lock:
        now=time.monotonic()
        desk.check(key not in _running,'该市场报价正在刷新。')
        desk.check(now-_last.get(key,-float('inf'))>=interval,'请求过于频繁，请稍后重试。')
        _last[key]=now
        if exclusive:
            _running.add(key)


def quotes(d):
    codes=d.get('codes')
    desk.check(isinstance(codes,list) and 1<=len(codes)<=store.MAX_STOCKS and
               all(isinstance(x,str) for x in codes) and len(set(codes))==len(codes),'请核对批量报价范围。')
    market='HK' if codes[0].endswith('.HK') else 'CN'
    with store.connect() as db:
        tracked={r[0] for r in db.execute("SELECT code FROM instruments WHERE active=1 AND kind='stock'")}
        last={r[0]:r[1] for r in db.execute('SELECT code,max(day) FROM prices GROUP BY code')}
    for code in codes:
        ticker(code)
        desk.check(code in tracked and code.endswith('.HK')==(market=='HK'),'仅可查询当前区同一市场的跟踪股票。')
    key=(d['practice'],market)
    reserve(key,5,exclusive=True)
    try:
        return collect(codes,market,last)
    finally:
        with _lock:
            _running.remove(key)


def collect(codes,market,last):
    now=store.clock()
    results={}
    issues={code:[] for code in codes}
    for source in QUOTES:
        pending=[c for c in codes if c not in results]
        if not pending:
            break
        try:
            batch=quote_batch(pending,source,now)
        except ERRORS as exc:
            reason='超时' if isinstance(exc,(TimeoutError,subprocess.TimeoutExpired)) else '不可用'
            for code in pending:
                issues[code].append(source+reason)
            continue
        for code in pending:
            q=batch.get(code)
            if not q:
                issues[code].append(source+'缺少有效报价')
            elif q['at'][:10]<last.get(code,''):
                issues[code].append(source+'早于日线')
            else:
                results[code]=q
    missing=[c for c in codes if c not in results]
    return dict(items=list(results.values()),missing=missing,
                reasons={code:' · '.join(issues[code]) for code in missing},
                now=now.isoformat(),session=session(market,now))
