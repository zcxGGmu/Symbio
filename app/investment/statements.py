"""Original-denomination consolidated accounts, immutable by observation and period."""
from datetime import date, datetime, timedelta
import json
import math
import re
import subprocess

import desk
import invest_disclosure as feed
import invest_filings as filings
import invest_store as store
from . import fingerprint, sources

# (label, statement index, mainland column, HK item). No inference across missing rows.
FIELDS = {
    'sales': ('营业收入',0,'OPERATE_INCOME','营运收入'),
    'totalSales': ('营业总收入',0,'TOTAL_OPERATE_INCOME',None),
    'cost': ('营业成本',0,'OPERATE_COST',None),
    'gross': ('毛利',0,None,'毛利'),
    'operating': ('营业利润',0,'OPERATE_PROFIT','经营溢利'),
    'net': ('合并净利润',0,'NETPROFIT','除税后溢利'),
    'parent': ('归母净利润',0,'PARENT_NETPROFIT','股东应占溢利'),
    'recurring': ('扣非归母净利润',0,'DEDUCT_PARENT_NETPROFIT',None),
    'assets': ('总资产',1,'TOTAL_ASSETS','总资产'),
    'liabilities': ('总负债',1,'TOTAL_LIABILITIES','总负债'),
    'equity': ('归母权益',1,'TOTAL_PARENT_EQUITY','股东权益'),
    'current': ('流动资产',1,'TOTAL_CURRENT_ASSETS','流动资产合计'),
    'due': ('流动负债',1,'TOTAL_CURRENT_LIAB','流动负债合计'),
    'receivable': ('应收账款',1,'ACCOUNTS_RECE','应收帐款'),
    'stock': ('存货',1,'INVENTORY','存货'),
    'payable': ('应付账款',1,'ACCOUNTS_PAYABLE','应付帐款'),
    'salesCash': ('销售收现',2,'SALES_SERVICES',None),
    'cashIn': ('经营现金流入小计',2,'TOTAL_OPERATE_INFLOW',None),
    'cashOut': ('经营现金流出小计',2,'TOTAL_OPERATE_OUTFLOW',None),
    'cfo': ('经营现金流',2,'NETCASH_OPERATE','经营业务现金净额'),
    'cfi': ('投资现金流',2,'NETCASH_INVEST','投资业务现金净额'),
    'cff': ('筹资现金流',2,'NETCASH_FINANCE','融资业务现金净额'),
    'capex': ('购建长期资产支出',2,'CONSTRUCT_LONG_ASSET',None),
    'plant': ('购建固定资产',2,None,'购建固定资产'),
    'otherCapex': ('购建无形及其他资产',2,None,'购建无形资产及其他资产'),
    'endCash': ('期末现金及等价物',2,'END_CCE','期末现金'),
    'arMove': ('经营性应收减少',2,'OPERATE_RECE_REDUCE',None),
    'inventoryMove': ('存货减少',2,'INVENTORY_REDUCE','存货(增加)减少'),
    'apMove': ('经营性应付增加',2,'OPERATE_PAYABLE_ADD',None),
    'impairment': ('信用减值损益',0,'CREDIT_IMPAIRMENT_INCOME',None),
    'investment': ('投资收益',0,'INVEST_INCOME',None),
    'fair': ('公允价值变动收益',0,'FAIRVALUE_CHANGE_INCOME',None),
    'depreciation': ('折旧与摊销',2,None,'加:折旧及摊销'),
    'repurchase': ('回购现金流',2,None,'回购股份'),
}
CN = ('RPT_F10_FINANCE_GINCOME','RPT_F10_FINANCE_GBALANCE','RPT_F10_FINANCE_GCASHFLOW')
HK = ('RPT_HKF10_FN_INCOME','RPT_HKF10_FN_BALANCE','RPT_HKF10_FN_CASHFLOW_PC')
ERRORS = (KeyError, ValueError, IndexError, TypeError, AttributeError, ArithmeticError,
          OSError, subprocess.TimeoutExpired)
KIND = 'statement-v1'


def schema(code):
    hk = code.endswith('.HK')
    return {k:dict(label=label, table=i, column=column, report=(HK if hk else CN)[i],
                   instant=i==1 or k=='endCash')
            for k,(label,i,a,h) in FIELDS.items() for column in [h if hk else a] if column}


def iso(value):
    return date.fromisoformat(value[:10]).isoformat()


def valid(n):
    return type(n) in (int,float) and abs(n)<1e23 and math.isfinite(n)


def normalize(code, tables, today):
    hk = code.endswith('.HK')
    fields = schema(code)
    groups = {}
    for i,rows in enumerate(tables):
        for row in rows:
            if row['SECUCODE'] != code:
                continue
            term = iso(row['REPORT_DATE'])
            if term>str(today):
                continue
            groups.setdefault(term,[[],[],[]])[i].append(row)
    result = []
    for term, parts in sorted(groups.items(),reverse=True)[:12]:
        income, balance, flow = parts
        if not income:
            continue
        base = income[0]
        unit = base['CURRENCY_CODE' if hk else 'CURRENCY']
        start = iso(base['START_DATE']) if hk else term[:4]+'-01-01'
        desk.check(unit in feed.UNITS and start<=term,'报告币种或期间缺失。')
        if hk and unit != 'CNY':
            # The PC table carries no original currency and may be converted to RMB.
            parts[2] = []
        gaps = []
        if hk and any(r['ACCOUNT_STANDARD']!=base['ACCOUNT_STANDARD'] for r in balance):
            parts[1] = []
            gaps.append('资产负债表与利润表准则冲突，已隔离本期资产负债表')
        if hk and unit!='CNY':
            gaps.append('现金流源可能已折算，缺少可核对的原币金额')
        values, dates, ids = {}, [], {}
        for i,rows in enumerate(parts):
            stamps = set()
            if not hk:
                desk.check(len(rows)<=1, '同一期存在多个合并口径。')
            for row in rows:
                desk.check(row.get('ORG_CODE')==base.get('ORG_CODE') and
                           row.get('FISCAL_YEAR')==base.get('FISCAL_YEAR') and
                           (i==1 or not hk or iso(row['START_DATE'])==start) and
                           (hk and i==2 or row['CURRENCY_CODE' if hk else 'CURRENCY']==unit) and
                           (not hk or i==2 or row['ACCOUNT_STANDARD']==base['ACCOUNT_STANDARD']),
                           '三表期间、主体、准则或币种不一致。')
                if not hk:
                    stamp = iso(row['NOTICE_DATE'])
                    update = iso(row.get('UPDATE_DATE') or stamp)
                    desk.check(term<=stamp<=str(today) and update<=str(today),'披露日期待核。')
                    stamps.add((stamp,update))
                for k,f in fields.items():
                    if f['table']!=i:
                        continue
                    if hk:
                        if row['STD_ITEM_NAME' if i==2 else 'ITEM_NAME']!=f['column']:
                            continue
                        v = row['AMOUNT']
                    else:
                        v = row.get(f['column'])
                    if v is None:
                        continue
                    desk.check(k not in values and valid(v),'财务字段冲突或金额无效。')
                    values[k] = v
                    if hk:
                        ids[k] = row['STD_ITEM_CODE']
            dates.append(list(next(iter(stamps))) if stamps else None)
        if not values.keys() & {'sales','parent','net'}:
            continue
        issuer=base.get('ORG_CODE')
        binding={'issuer':str(issuer)} if issuer and len(str(issuer))<=60 else {}
        result.append(dict(code=code, term=term, start=start, unit=unit, values=values, **binding,
                           standard=base['ACCOUNT_STANDARD'] if hk else '企业会计准则',
                           sector=base['ORG_TYPE'], fiscal=base['FISCAL_YEAR'] if hk else '12-31',
                           report=base['REPORT_TYPE'], dates=dates, ids=ids, gaps=gaps))
    desk.check(result, '暂无可用的合并报表。')
    return result


def validate(row):
    item = json.loads(row['payload'])
    core = item['core']
    code = core['code']
    fields = schema(code)
    stamp = datetime.fromisoformat(row['created'])
    desk.check(row['code']==code and stamp.tzinfo==store.CN and
               row['asof']==core['term']==iso(core['term'])<=str(stamp.date()) and
               iso(core['start'])==core['start']<=core['term'] and core['unit'] in feed.UNITS and
               all(isinstance(core[k],str) and len(core[k])<80 for k in ('standard','report','sector','fiscal')) and
               isinstance(core['gaps'],list) and all(isinstance(g,str) for g in core['gaps']) and
               len(core['dates'])==3 and all(not x or len(x)==2 and all(iso(t)==t for t in x)
                                              for x in core['dates']) and
               all(k in fields and valid(n) for k,n in core['values'].items()) and
               all(k in fields and isinstance(v,str) and len(v)<32 for k,v in core['ids'].items()) and
               (not code.endswith('.HK') or core['unit']=='CNY' or
                all(fields[k]['table']!=2 for k in core['values'])) and
               fingerprint([KIND,core,row['created'],item['revision']])==row['id'],
               '三表版本无效。')
    return dict(core,version=row['id'],seen=row['created'],revision=item['revision'])


def history(db,code,cutoff=None):
    result = {}
    for row in db.execute('SELECT * FROM notes WHERE kind=? AND code=? ORDER BY rowid',(KIND,code)):
        try:
            doc = validate(row)
            versions = result.setdefault(doc['term'],[])
            desk.check(doc['revision']==len(versions)+1 and
                       (not versions or doc['seen']>=versions[-1]['seen']), '三表版本顺序无效。')
        except ERRORS as exc:
            raise ValueError('无法核对财务快照，请检查备份。') from exc
        versions.append(doc)
    visible = []
    for term in sorted(result,reverse=True):
        rows = [r for r in result[term] if not cutoff or datetime.fromisoformat(r['seen'])<=cutoff]
        if rows:
            visible.append(dict(rows[-1],earlier=rows[:-1]))
    return visible


def active(db,code):
    desk.check(db.execute("SELECT 1 FROM instruments WHERE code=? AND kind='stock' AND active=1",
                          (code,)).fetchone(), '请先同步此股票的日线。')


def sync(code):
    hk = code.endswith('.HK')
    with store.locks[hash((str(desk.root()),code)) % len(store.locks)]:
        try:
            tables = [feed.reports(code,table,1000 if hk else 12) for table in (HK if hk else CN)]
            desk.check(all(tables),'来源缺表。')
            now = store.clock()
            docs = normalize(code,tables,now.date())
        except ERRORS as exc:
            raise ValueError('三表源响应不完整或口径冲突，已保留本机版本。') from exc
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            active(db,code)
            old = {x['term']:x for x in history(db,code)}
            desk.check(not old or docs[0]['term']>=max(old),'来源最新一期回退，保留本机版本。')
            for core in docs:
                prev = old.get(core['term'])
                if prev:
                    desk.check(now.isoformat()>=prev['seen'],'本机时间早于已有版本。')
                    if all(prev.get(k)==v for k,v in core.items()) and prev.get('issuer')==core.get('issuer'):
                        continue
                    desk.check(core['values'].keys()>=prev['values'].keys(),'已有字段丢失，保留本机版本。')
                rev = prev['revision']+1 if prev else 1
                key = fingerprint([KIND,core,now.isoformat(),rev])
                payload = json.dumps(dict(core=core,revision=rev),ensure_ascii=False)
                db.execute('INSERT INTO notes VALUES (?,?,?,?,?,?)',
                           (key,code,core['term'],now.isoformat(),KIND,payload))
            history(db,code)


def comparable(current, prior):
    if not prior:
        return '缺少上年同期'
    if current.get('issuer') and prior.get('issuer') and current['issuer']!=prior['issuer']:
        return '发行人标识不同'
    for key,title in [('code','主体'),('unit','报告币种'),('standard','会计准则'),
                      ('fiscal','财年末'),('sector','报表类型'),('report','报告类型')]:
        if current[key]!=prior[key]:
            return title+'不同'
    for key in ('start','term'):
        a,b = current[key],prior[key]
        if int(a[:4])-int(b[:4])!=1 or a[4:]!=b[4:]:
            return '报告起止日不可比'
    if revised(current) or revised(prior):
        return '来源已换版，需核对重述口径'
    return ''


def revised(item):
    additions = {'totalSales','salesCash','cashIn','cashOut'}
    return any(any(old.get(key)!=item[key] for key in ('start','unit','standard','sector','report','dates','fiscal'))
               or old.get('issuer')!=item.get('issuer')
               or not (set(old['values']) < set(item['values']) <= set(old['values'])|additions)
               or any(item['values'].get(k)!=v for k,v in old['values'].items())
               for old in item.get('earlier',[])) if item.get('earlier') else item['revision']>1


def growth(now,prior):
    if now is None or prior is None:
        return None,'缺少同期原值'
    if prior<=0:
        return None,'基数非正，查看金额变化'
    change = (now/prior-1)*100
    return (change,'') if math.isfinite(change) else (None,'基数过小')


def matches(item, title, published):
    """Only full issuer reports, bounded by fiscal end and the title's year."""
    years = item['term'][:4]
    title = re.sub(r'\s+','',title).translate(str.maketrans('報業績零一二三四五六七八九〇','报业绩01234567890'))
    if not item['term']<=published<=str(date.fromisoformat(item['term'])+timedelta(days=155)):
        return False
    if years not in title or re.search('摘要|更正说明|社会|社會|管治|可持[续續]|英文|审计|審計',title):
        return False
    pattern = {'年报':r'年(?:度)?报(?:告)?','中报':r'(?:半年(?:度)?|中期)报(?:告)?',
               '半年报':r'(?:半年(?:度)?|中期)报(?:告)?','一季报':r'第一季(?:度)?报(?:告)?',
               '三季报':r'第三季(?:度)?报(?:告)?'}.get(item['report'])
    return bool(pattern and re.search(years+r'年?(?:度)?'+pattern+r'(?:[（(](?:修订版|更新版|更正版)[）)])?$',title))


def results(item,title,published):
    if not item['code'].endswith('.HK') or item['report']!='年报':
        return False
    term = date.fromisoformat(item['term'])
    if not item['term']<=published<=str(term+timedelta(days=155)):
        return False
    def chinese(n):
        digits = '零一二三四五六七八九'
        a,b = divmod(n,10)
        return (digits[a] if a>1 else '')+('十' if a else '')+(digits[b] if b else '')
    stamp = str(term.year)+'年'+chinese(term.month)+'月'+chinese(term.day)+'日'
    title = re.sub(r'\s+','',title)
    year = str(term.year).translate(str.maketrans('0123456789','零一二三四五六七八九'))
    return bool(re.fullmatch('截至'+stamp+r'止年度(?:全年)?業績公[佈布告]',title.replace(year,str(term.year))))


def locate(item,supplement=False):
    code = item['code']
    end = date.fromisoformat(item['term'])
    until = min(store.clock(),datetime.combine(end+timedelta(days=155),datetime.max.time(),store.CN))
    if not code.endswith('.HK') and item['dates'][0]:
        published = date.fromisoformat(item['dates'][0][0])
        end = max(end,published-timedelta(days=6))
        until = min(until,datetime.combine(published+timedelta(days=6),datetime.max.time(),store.CN))
    candidates = []
    try:
        for uid,stamp,title,link,source in feed.notices(code,until,since=end):
            day = str(stamp.date())
            if stamp.replace(tzinfo=store.CN)>until or not (results if supplement else matches)(item,title,day):
                continue
            pdf = filings.pdf_url(code,uid,link)
            event = dict(kind='公司',date=day,time=stamp.strftime('%H:%M'),source=source,
                         title=title,url=link,text='仅同步公告标题与发布时间，内容及影响请核对原文。')
            candidates.append((uid,event,pdf))
    except ERRORS as exc:
        raise ValueError('无法读取披露目录，请稍后重试。') from exc
    desk.check(len(candidates)==1,'未找到唯一匹配的报告全文，请在公告列表核对报告期与版本。')
    uid,event,pdf = candidates[0]
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        active(db,code)
        desk.check(any(x['version']==item['version'] for x in history(db,code)),'财报已换版。')
        precision = 'date' if uid.startswith('cn-') and event['time']=='23:59' else 'minute'
        store.write_event(db,code,uid,event,precision)
    return dict(uid=uid,url=pdf,title=event['title'])


def bind_originals(item,library,originals):
    for field,matcher in (('listing',matches),('results',results)):
        rows=[x for x in library if x['code']==item['code'] and matcher(item,x['title'],x['date'])]
        item[field]=rows[0] if len(rows)==1 else None
    item['pdf']=next((doc for link in (item['listing'],item['results']) if link
                      for doc in originals if all(doc.get(k)==v for k,v in link.items())),None)


def profile(db,stock):
    code=stock['code']
    periods=history(db,code,store.clock())
    if not periods:
        return None
    item=periods[0]
    bind_originals(item,stock['library'],stock['filings'])
    doc=item['pdf']
    link=(doc or item['listing'] or item['results'])
    info={k:item[k] for k in ('code','start','term','fiscal','unit','standard','report','seen','version')}
    info.update(issuer=item.get('issuer'),source='合并三表 · 本机快照',
                previousUnit=item['earlier'][-1]['unit'] if item['earlier'] else None)
    if link:
        info.update(publication={k:link[k] for k in ('uid','source','date','title')},
                    kind='业绩公告' if item['results'] and link['uid']==item['results']['uid'] else '报告全文',
                    digest=doc['digest'] if doc else None)
    return info


def snapshot(code):
    with store.connect() as db:
        db.execute('BEGIN')
        active(db,code)
        docs = history(db,code)[:12]
        entries = [dict(json.loads(r['payload']),uid=r['ident']) for r in db.execute(
            "SELECT ident,payload FROM events WHERE code=? AND (ident LIKE 'hk-%' OR ident LIKE 'cn-AN%')",
            (code,))]
        library = list(filings.listings(dict(code=code,events=entries)))
        originals = filings.catalogue(db,code)
    for item in docs:
        bind_originals(item,library,originals)
    return dict(code=code,fields=schema(code),periods=docs)


def action(d):
    code = d.get('code')
    store.symbol(code)
    with store.connect() as db:
        active(db,code)
    op = d['op']
    if op=='investStatementSync':
        sources.reserve((d['practice'],code,'statements'),4)
        sync(code)
    if op=='investStatementLocate':
        item = next((x for x in snapshot(code)['periods'] if x['version']==d.get('version')),None)
        desk.check(item,'财报已更新，请重新选择报告期。')
        if not item['listing']:
            sources.reserve((d['practice'],code,'listing'),1)
        try:
            uid = (item['listing'] or locate(item))['uid']
            filings.collect(code,uid)
        except ValueError:
            if not code.endswith('.HK') or item['report']!='年报':
                raise
            fallback = item['results'] or locate(item,supplement=True)
            filings.collect(code,fallback['uid'])
    return snapshot(code)
