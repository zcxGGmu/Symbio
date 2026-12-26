"""Point-in-time price multiples. Only an explicit refresh reads public capital and FX data."""
from datetime import date, timedelta, datetime
import json
import math
import re
from urllib.parse import urlencode

import desk
import invest_store as store
import invest_filings as filings
import invest_disclosure as feed
from . import fingerprint, sources, statements as st

KIND = 'valuation-input-v1'
MULTIPLES = {'pe':('PE · TTM','parent','归母净利润'), 'pb':('PB · MRQ','equity','归母权益'),
             'ps':('PS · TTM','sales','营业收入'), 'pcf':('P/CF · TTM','cfo','经营现金流'),
             'annual':('PE · 年报','parent','年度归母净利润')}
FX = 'https://api.frankfurter.dev/v2/rates?'
ECB = 'ECB · Frankfurter'
EM = '东方财富 · 股本变动'
HK = '披露易 · 月报表'


def day(s):
    return date.fromisoformat(s)


def later(s,n=1):
    return str(day(s)+timedelta(days=n))


def mainland(code,today):
    q = dict(reportName='RPT_F10_EH_EQUITY',columns='ALL',filter='(SECUCODE="'+code+'")',
             pageSize=200,sortColumns='END_DATE',sortTypes='-1',source='F10',client='PC')
    rows = store.fetch(feed.EM+urlencode(q))['result']['data']
    out = {}
    for r in rows:
        if r['SECUCODE']!=code or not r.get('NOTICE_DATE') or not r.get('TOTAL_SHARES'):
            continue
        effective = st.iso(r['END_DATE'])
        published = st.iso(r['NOTICE_DATE'])
        if max(effective,published)>str(today):
            continue
        value = r['TOTAL_SHARES']
        desk.check(st.valid(value) and 0<value<1e15 and int(value)==value,'股数无效。')
        if effective in out:
            desk.check(out[effective]['value']==value and out[effective]['published']==published,
                       '同日股本口径冲突。')
            continue
        out[effective] = dict(kind='capital',date=effective,published=published,source=EM,
                              value=int(value),reason=str(r.get('CHANGE_REASON') or '')[:50],
                              multi=bool(r.get('H_FREE_SHARE') or r.get('B_FREE_SHARE')))
    desk.check(out,'暂无股本记录。')
    return list(out.values())


def month_shares(code,doc,pages):
    """One ordinary share class. Reject authorized capital and total including treasury."""
    desk.check(doc['code']==code and pages and not pages[0]['ocr'],'月报表归属待核。')
    head = re.sub(r'\s+','',pages[0]['text'])
    stamp = re.search(r'(?:截至月份[:：]|月報表[-–])(\d{4})年(\d{1,2})月',head)
    desk.check(stamp and '普通股' in head and re.search(r'(?<!\d)'+code[:5]+r'(?!\d)',head) and
               not re.search(r'[AH]股|股份類別[:：]?[A-Z]類|非上市股份',head),'证券代号、股份类别或月末口径待核。')
    first = date(int(stamp[1]),int(stamp[2]),1)
    end = (first+timedelta(days=32)).replace(day=1)-timedelta(days=1)
    desk.check(0<(day(doc['date'])-end).days<=45,'月报期间与披露日不匹配。')
    hits = []
    started = False
    for p in pages:
        if p['ocr']:
            started = False
            continue
        text = p['text']
        compact = re.sub(r'\s+','',text)
        if '已發行股份（不包括庫存股份）數目庫存股份數目已發行股份總數' in compact:
            started = True
        if not started:
            continue
        for m in re.finditer(r'^(?:本月底結存|期末結存)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*$',text,re.M):
            amount,treasury,total = [int(x.replace(',','')) for x in m.groups()]
            if amount+treasury==total and 0<amount<1e15:
                hits.append((amount,p['page'],m[0].strip()))
    desk.check(len(hits)==1,'股本列不唯一或缺少已发行股数，需人工核页。')
    value,page,quote = hits[0]
    return dict(kind='capital',date=str(end),published=doc['date'],source=HK,value=value,
                reason='月末已发行普通股，扣除库存股',multi=False,document=doc['id'],digest=doc['digest'],
                page=page,quote=quote)


def fx_rows(unit,today):
    start = today-timedelta(days=1120)
    rows = store.fetch(FX+urlencode({'from':str(start),'to':str(today),'base':'HKD',
                                    'quotes':unit,'providers':'ECB'}))
    out = []
    for r in rows:
        if r['base']=='HKD' and r['quote']==unit and start<=day(r['date'])<=today:
            desk.check(st.valid(r['rate']) and 0<r['rate']<1e5,'汇率无效。')
            out.append(dict(kind='fx',date=r['date'],published=r['date'],source=ECB,value=r['rate'],unit=unit))
    desk.check(out,'未取得参考汇率。')
    return out


def key(entry):
    return entry['kind'],entry['date'],entry.get('unit','')


def check_input(code,r,seen):
    typ = r['kind']
    desk.check(typ in ('fx','capital','release') and st.iso(r['date'])==r['date'] and
               st.iso(r['published'])==r['published'] and
               max(day(r['date']),day(r['published']))<=seen.date(),'估值日期异常。')
    if typ=='capital':
        desk.check(type(r['value']) is int and 0<r['value']<1e15 and
                   r['source']==(HK if code.endswith('.HK') else EM) and
                   isinstance(r['reason'],str) and type(r['multi']) is bool,'股本无效。')
        if r['source']==HK:
            desk.check(type(r['page']) is int and 0<r['page']<=240 and isinstance(r['quote'],str) and
                       re.fullmatch('[a-f0-9]{64}',r['digest']) and desk.ident(r['document']),'月报证据无效。')
    elif typ=='fx':
        desk.check(code.endswith('.HK') and r['source']==ECB and r['unit'] in feed.UNITS-{'HKD'}
                   and r['date']==r['published']
                   and st.valid(r['value']) and 0<r['value']<1e5,'汇率口径异常。')
    else:
        desk.check(code.endswith('.HK') and r['date']<r['published'] and r['source']=='披露易 · 业绩公告'
                   and filings.pdf_url(code,r['uid'],r['url'])==r['url'],'披露依据无效。')


def inputs(db,code):
    out = {}
    for row in db.execute('SELECT * FROM notes WHERE code=? AND kind=? ORDER BY rowid',(code,KIND)):
        try:
            batch = json.loads(row['payload'])['changes']
            stamp = datetime.fromisoformat(row['created'])
            desk.check(stamp.tzinfo==store.CN and row['asof']==str(stamp.date()) and 0<len(batch)<6000
                       and row['id']==fingerprint([KIND,code,row['created'],batch]),'估值批次指纹不匹配。')
            for entry in batch:
                check_input(code,entry,stamp)
                if entry['source']==HK:
                    original = db.execute("SELECT payload FROM notes WHERE kind='filing' AND code=? AND id=?",
                                          (code,entry['document'])).fetchone()
                    doc = original and json.loads(original[0])
                    desk.check(doc and doc['code']==code and doc['date']==entry['published'] and
                               doc['digest']==entry['digest'] and doc['pages']>=entry['page'],'月报原件不匹配。')
                versions = out.setdefault(key(entry),[])
                desk.check(not versions or versions[-1]['seen']<=row['created'],'估值版本次序无效。')
                versions.append(dict(entry,seen=row['created'],version=row['id'],revision=len(versions)+1))
        except st.ERRORS as exc:
            raise ValueError('估值输入或来源无效。') from exc
    return out


def save(code,entries):
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        st.active(db,code)
        old = inputs(db,code)
        changes = {}
        now = store.clock()
        for entry in entries:
            check_input(code,entry,now)
            k = key(entry)
            desk.check(k not in changes or changes[k]==entry,'同一日期存在冲突的估值输入。')
            if k not in old or any(old[k][-1].get(field)!=value for field,value in entry.items()):
                changes[k] = entry
        if changes:
            batch = list(changes.values())
            ident = fingerprint([KIND,code,now.isoformat(),batch])
            db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
                       (ident,code,str(now.date()),now.isoformat(),KIND,json.dumps(dict(changes=batch))))
            inputs(db,code)
    return len(changes)


def published_title(term,title):
    table = str.maketrans('0123456789','零一二三四五六七八九')
    def number(n):
        a,b = divmod(n,10)
        return ((str(a).translate(table) if a>1 else '')+('十' if a else '')+
                (str(b).translate(table) if b else ''))
    d = day(term)
    cjk = str(d.year).translate(table)+'年'+number(d.month)+'月'+number(d.day)+'日'
    stamp = rf'(?:{cjk}|{d.year}年0?{d.month}月0?{d.day}日)'
    return bool(re.fullmatch('截至'+stamp+r'止.{0,18}業績公[佈布告]',re.sub(r'\s+','',title)))


def hk_disclosures(code,docs,now,old,more,warnings):
    end = now
    dates = [day(k[1]) for k in old if k[0]=='capital']
    if more and dates:
        end = datetime.combine(min(dates),datetime.max.time(),store.CN)
    months,dates = [],{}
    # Match exact fiscal ends. A title supplies timing, never accounting amounts.
    for _ in range(1 if more else 4):
        start = end.date()-timedelta(days=149)
        try:
            for uid,ts,title,link,source in feed.notices(code,end,since=start):
                stamp = str(ts.date())
                if ts.replace(tzinfo=store.CN)>now or not str(start)<=stamp<=str(end.date()):
                    continue
                if '月報表' in title and '證券變動' in title:
                    months.append((uid,ts,title,link,source))
                elif '業績' in title:
                    for doc in docs:
                        term = doc['term']
                        if term<stamp<=later(term,150) and published_title(term,title):
                            filings.pdf_url(code,uid,link)
                            dates.setdefault(term,[]).append(dict(kind='release',date=term,published=stamp,
                                                    source='披露易 · 业绩公告',uid=uid,url=link))
        except st.ERRORS:
            warnings.append('部分港交所披露日期未取到，缺口按本机取得时间处理。')
        end = datetime.combine(start-timedelta(days=1),datetime.max.time(),store.CN)
    out = [v[0] for v in dates.values() if len(v)==1]
    for uid,ts,title,link,source in sorted(months,key=lambda x:x[1],reverse=True)[:3]:
        try:
            filings.pdf_url(code,uid,link)
            event = dict(kind='公司',date=str(ts.date()),time=ts.strftime('%H:%M'),source=source,
                         title=title,url=link,text='仅同步公告标题与发布时间，内容及影响请核对原文。')
            with store.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                st.active(db,code)
                store.write_event(db,code,uid,event)
            doc = filings.collect(code,uid)
            out.append(month_shares(code,doc,filings.verified_pages(doc)))
        except st.ERRORS:
            warnings.append(str(ts.date())+' 月报的股本口径未核准。')
    if not any(r['kind']=='capital' for r in out):
        warnings.append('未取得可验证的港股月报股本，保留已收录记录。')
    return out


def sync(code,more):
    with store.connect() as db:
        st.active(db,code)
        docs = st.history(db,code)[:12]
        old = inputs(db,code)
    desk.check(docs,'请先在财务透视同步三表。')
    warnings = []
    now = store.clock()
    if code.endswith('.HK'):
        rows = hk_disclosures(code,docs,now,old,more,warnings)
        if not more:
            for unit in sorted({x['unit'] for x in docs}-{'HKD'}):
                try:
                    rows.extend(fx_rows(unit,now.date()))
                except st.ERRORS:
                    warnings.append(unit+' 汇率源未返回有效记录。')
    else:
        try:
            rows = mainland(code,now.date())
        except st.ERRORS as exc:
            raise ValueError('股本变动源不可用，已保留本机记录。') from exc
    count = save(code,rows)
    return dict(added=count,warnings=list(dict.fromkeys(warnings)))


def prices(db,code,since):
    by_day = {}
    for r in db.execute("SELECT * FROM notes WHERE code=? AND kind='price-revision' AND asof>=? ORDER BY rowid",
                        (code,since)):
        by_day.setdefault(r['asof'],[]).append(store.price_revision(r))
    for r in db.execute('SELECT day AS date,close,provider,fetched AS acquired FROM prices WHERE code=? AND day>=?',
                        (code,since)):
        by_day.setdefault(r['date'],[]).append(dict(r))
    return by_day


class Timeline:
    def __init__(self,db,code,rebuild):
        self.schema = st.schema(code)
        self.trade = 'HKD' if code.endswith('.HK') else 'CNY'
        self.rebuild = rebuild
        self.history = st.history(db,code)
        self.raw = inputs(db,code)
        self.cap_dates = sorted([k[1] for k in self.raw if k[0]=='capital'],reverse=True)
        self.terms = {}

    def source(self,typ,effective,asof,unit=''):
        for r in reversed(self.raw.get((typ,effective,unit),[])):
            if (effective<=asof and r['published']<asof and
                    (r['seen'][:10]<=asof or self.rebuild and r['revision']==1)):
                return r

    def financials(self,asof,table):
        versions = {}
        for latest in self.history:
            term = latest['term']
            if term>=asof:
                continue
            for doc in [latest]+latest['earlier'][::-1]:
                dates = doc['dates'][table]
                release = self.source('release',term,asof) if self.trade=='HKD' else None
                known = max(dates) if dates else release and release['published']
                if known and known>=asof:
                    continue
                if doc['seen'][:10]>asof and (not self.rebuild or not known or doc['revision']>1):
                    continue
                versions[term] = dict(doc,release=release)
                break
        return versions

    def reference(self,doc,field,table):
        # Don't return another table's values if its publication date is later.
        uid = doc['version']
        if uid not in self.terms:
            self.terms[uid] = {k:doc[k] for k in ('unit','term','start','standard','report','seen',
                                                   'revision','version','fiscal','sector')}
            self.terms[uid].update(values={},columns={},dates=[None]*3)
        ref = self.terms[uid]
        ref['values'][field] = doc['values'].get(field)
        ref['columns'][field] = self.schema[field]['column']
        ref['dates'][table] = doc['dates'][table]
        return uid

    def price(self,versions,asof):
        for i in reversed(range(len(versions))):
            p = versions[i]
            if p['acquired'][:10]<=asof or self.rebuild and i==0:
                return dict(date=p['date'],close=p['close'],source=p['provider'],seen=p['acquired'])

    def point(self,versions,asof):
        price = self.price(versions,asof)
        cap = next((r for r in (self.source('capital',t,asof) for t in self.cap_dates if t<=asof) if r),None)
        tables = [self.financials(asof,i) for i in range(3)]
        result = dict(date=asof,price=price,capital=cap,ratios={},rates={},trade=self.trade)
        for name,(_,field,_) in MULTIPLES.items():
            table = 1 if name=='pb' else 2 if name=='pcf' else 0
            docs = tables[table]
            line = result['ratios'][name] = dict(value=None,reason='',denominator=None,refs=[],cap=None)
            try:
                rows = denominator(docs,name,asof)
                line['refs'] = [self.reference(doc,field,table) for doc in rows]
                if self.trade=='HKD':
                    line['releases'] = [doc['release'] for doc in rows]
                amounts = [doc['values'].get(field) for doc in rows]
                unit = line['unit'] = rows[0]['unit']
                desk.check(None not in amounts,'缺少原始财报科目')
                total = amounts[0] if len(rows)==1 else amounts[0]+amounts[1]-amounts[2]
                line['denominator'] = total
                desk.check(price,'无当时可用的未复权收盘价')
                desk.check(later(price['date'],7)>=asof,'最近收盘价超过七天')
                desk.check(cap,'缺少已披露的股本')
                desk.check(cap['date']<=price['date'],'股本变动晚于最新收盘价')
                desk.check(self.trade!='HKD' or later(cap['date'],65)>=asof,'港股月报股本超过 65 天')
                rate = 1
                if unit!=self.trade:
                    desk.check(self.trade=='HKD','暂未支持对应的交易币种')
                    if unit not in result['rates']:
                        result['rates'][unit] = next((r for r in (self.source('fx',later(price['date'],-i),asof,unit)
                                                         for i in range(8)) if r),None)
                    fx = result['rates'][unit]
                    desk.check(fx,'缺少七天内的可用汇率')
                    rate = fx['value']
                line['cap'] = price['close']*cap['value']*rate
                desk.check(total>0,'亏损或零利润' if field=='parent' else '分母非正')
                multiple = line['cap']/total
                desk.check(math.isfinite(multiple) and multiple>0,'金额超出范围')
                line['value'] = multiple
            except ValueError as exc:
                line['reason'] = str(exc)
        return result


def denominator(docs,name,asof):
    curr = next((d for d in docs.values() if name!='annual' or d['report']=='年报'),None)
    desk.check(curr,'缺少该时点已知的财报')
    desk.check(later(curr['term'],550 if name=='annual' else 270)>=asof,'财报已过期或更新日期晚于估值日')
    if name=='pb':
        return [curr]
    if curr['report']=='年报':
        days = (day(curr['term'])-day(curr['start'])).days+1
        desk.check(364<=days<=366,'年度期间非完整财年')
        return [curr]
    annual = docs.get(later(curr['start'],-1))
    prior = docs.get(str(int(curr['term'][:4])-1)+curr['term'][4:])
    desk.check(annual and annual['report']=='年报' and prior,'滚动十二月缺少上年年报或同期')
    desk.check(364<=(day(curr['start'])-day(annual['start'])).days<=366
               and annual['start']==prior['start'] and not st.comparable(curr,prior)
               and not st.revised(annual) and all(curr[k]==annual[k] for k in ('unit','fiscal','standard','sector')),
               '跨期币种、财年、准则或版本不一致')
    return [curr,annual,prior]


def series(db,code,rebuild,asof,days):
    tl = Timeline(db,code,rebuild)
    quotes = prices(db,code,later(asof,-max(days,10)))
    dates = sorted(t for t in quotes if t<=asof)
    latest = next((t for t in reversed(dates) if tl.price(quotes[t],asof)),None)
    spot = tl.point(quotes.get(latest,[]),asof)
    points = [tl.point(quotes[t],t) for t in dates if rebuild or tl.price(quotes[t],asof)] if days else []
    return dict(code=code,spot=spot,points=points,terms=tl.terms)


def action(d):
    code = d.get('code')
    store.symbol(code)
    mode = d.get('mode','rebuild')
    desk.check(mode in ('rebuild','observed'),'请选择有效历史口径。')
    chosen = d.get('peers',[])
    desk.check(isinstance(chosen,list) and len(chosen)<=8 and all(isinstance(k,str) for k in chosen)
               and len(set(chosen))==len(chosen) and code not in chosen,'请选择最多八家其他公司。')
    today = str(store.clock().date())
    asof = d.get('asof',today)
    desk.check(isinstance(asof,str) and day(asof).isoformat()==asof and later(today,-1096)<=asof<=today,
               '请选择三年内的估值日。')
    report = None
    if d['op']=='investValuationSync':
        with store.connect() as db:
            st.active(db,code)
            for peer in chosen:
                st.active(db,peer)
        sources.reserve((d['practice'],'capital',code),5)
        report = sync(code,d.get('more') is True)
    with store.connect() as db:
        db.execute('BEGIN')
        st.active(db,code)
        pool = {r['code']:r['name'] for r in db.execute("SELECT code,name FROM instruments WHERE kind='stock' AND active=1")}
        desk.check(all(k in pool for k in chosen),'仅可比较当前资料区的活跃标的。')
        data = series(db,code,mode=='rebuild',asof,1096)
        peers = [series(db,k,mode=='rebuild',asof,0) for k in chosen]
        fields = {k:dict(title=title,label=label,field=field) for k,(title,field,label) in MULTIPLES.items()}
        return dict(data,asof=asof,mode=mode,pool=pool,peers=peers,fields=fields,refresh=report)
