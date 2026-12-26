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
                delay='延迟未知', disabled=['逐笔成交','委托盘口'])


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
    approx=source==TX and store.share_factor(code,TX)==100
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
            # Preserve just this security's provider row for an eventual triggered alert.
            desk.check(len(line)<=4096,'单条行情过长。')
            q['original']=line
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
    """Observed prices and cumulative totals. These are never converted into OHLC."""
    key=ticker(code)
    raw=json.loads(fetch('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+key))
    desk.check(raw['code']==0,'分时数据不可用。')
    record=raw['data'][key]['data']
    hk=code.endswith('.HK')
    factor=store.share_factor(code,TX)
    points={}
    for line in record['data']:
        hhmm,price,volume,*extra=line.split()
        at=datetime.strptime(record['date']+hhmm,'%Y%m%d%H%M').replace(tzinfo=store.CN)
        if hhmm=='1300' or at>=now.replace(second=0,microsecond=0) or not session('HK' if hk else 'CN',at)['active']:
            continue
        price,volume=number(price),number(volume)*factor
        desk.check(price>0 and volume.is_integer() and volume<=2**53-1,'分时样本无效。')
        average=number(extra[0])/volume if extra and volume else None
        row=dict(at=at.isoformat(),price=price,cumulative=int(volume),approx=factor==100,
                 average=average if average and price*.5<=average<=price*2 else None)
        desk.check(hhmm not in points or points[hhmm]==row,'分时样本冲突。')
        points[hhmm]=row
    desk.check(points,'缺少有效分时记录。')
    rows=[points[k] for k in sorted(points)]
    desk.check(all(a['cumulative']<=b['cumulative'] for a,b in zip(rows,rows[1:])),'分时累计量异常。')
    return rows


def minute_rows(code,source,raw,now):
    """One latest session, end-labelled bars, excluding the standalone opening auction."""
    market='HK' if code.endswith('.HK') else 'CN'
    factor=1 if source=='CSV' else store.share_factor(code,source)
    rows={}
    for fields in raw:
        stamp,opening,closing,high,low,volume=fields[:6]
        pattern='%Y%m%d%H%M' if source==TX else '%Y-%m-%d %H:%M'
        at=datetime.strptime(stamp,pattern).replace(tzinfo=store.CN)
        desk.check(at.strftime(pattern)==stamp,'分钟时间格式错误。')
        if (at>=now.replace(second=0,microsecond=0) or at.strftime('%H%M') in ('0930','1300')
                or not session(market,at)['active']):
            continue
        op,cl,hi,lo,vol=map(number,(opening,closing,high,low,volume))
        shares=vol*factor
        if source==EM and op==0:  # Some trends responses omit open. Never fill from the previous close.
            continue
        desk.check(shares.is_integer(),'分钟成交量单位异常。')
        store.validate(at.date().isoformat(),op,hi,lo,cl,int(shares))
        row=dict(at=at.isoformat(),open=op,high=hi,low=lo,close=cl,volume=int(shares))
        desk.check(at not in rows or rows[at]==row,'同一分钟存在冲突记录。')
        rows[at]=row
    desk.check(rows,'没有已完成的分钟记录。')
    latest=max(rows).date()
    return [rows[t] for t in sorted(rows) if t.date()==latest]


def minute_feed(code,source,now):
    key=ticker(code)
    num,market=store.symbol(code)
    if source==TX:
        url='https://proxy.finance.qq.com/ifzqgtimg/appstock/app/kline/mkline?param='+key+',m1,,320'
        packet=json.loads(fetch(url))
        data=packet['data'][key]
        desk.check(packet['code']==0 and data['qt'][key][2]==num,'证券不匹配。')
        raw=data['m1']
    else:
        url='https://push2his.eastmoney.com/api/qt/stock/trends2/get?'+urlencode(dict(
            secid=store.market_id(market)+'.'+num,ndays=1,iscr=0,
            fields1='f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13',
            fields2='f51,f52,f53,f54,f55,f56,f57,f58'),safe=',')
        packet=json.loads(fetch(url))
        data=packet['data']
        desk.check(packet['rc']==0 and data['code']==num and str(data['market'])==store.market_id(market),
                   '证券不匹配。')
        raw=[line.split(',') for line in data['trends']]
    return minute_rows(code,source,raw,now)


def minute_csv(code,text,now):
    desk.check(isinstance(text,str) and 0<len(text)<=64000,'请粘贴一天的分钟 CSV。')
    lines=text.strip().splitlines()
    desk.check(2<=len(lines)<=400 and lines[0]=='code,time,open,high,low,close,volume','请核对分钟 CSV 表头和行数。')
    raw=[]
    for line in lines[1:]:
        fields=line.strip().split(',')
        desk.check(len(fields)==7 and fields[0]==code,'请核对分钟 CSV 代码与列数。')
        _,stamp,op,hi,lo,cl,vol=fields
        raw.append([stamp,op,cl,hi,lo,vol])
    desk.check(len({x[0][:10] for x in raw})==1,'仅支持单个交易日。')
    return minute_rows(code,'CSV',raw,now)


def intraday(d):
    code,kind=d.get('code'),d.get('kind')
    ticker(code)
    desk.check(kind in ('line','bars'),'请选择分时或分钟 K 线。')
    with store.connect() as db:
        desk.check(db.execute("SELECT 1 FROM instruments WHERE active=1 AND kind='stock' AND code=?",
                              (code,)).fetchone(),'仅可查看本区在跟踪的股票。')
    now=store.clock()
    market='HK' if code.endswith('.HK') else 'CN'
    if 'csv' in d:
        desk.check(kind=='bars','分钟 CSV 只供 K 线使用。')
        source,rows='CSV',minute_csv(code,d['csv'],now)
    else:
        reserve((d['practice'],'minute',market,kind),2)
        providers=(TX,) if kind=='line' else (EM,) if market=='HK' or code.endswith('.BJ') else (TX,EM)
        for source in providers:
            try:
                rows=minutes(code,now) if kind=='line' else minute_feed(code,source,now)
                break
            except ERRORS:
                continue
        else:
            raise ValueError('暂未取得分时样本。' if kind=='line' else '暂无有效分钟 OHLC。可切换分时或粘贴分钟 CSV。')
    day=rows[-1]['at'][:10]
    return dict(code=code,kind=kind,day=day,rows=rows,now=now.isoformat(),source=source,
                approx=source!='CSV' and store.share_factor(code,source)==100,
                half=session(market,datetime.fromisoformat(rows[-1]['at']))['half'])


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
