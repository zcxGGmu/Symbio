"""Point-in-time universes for the investment workbench. No network or private ledger access."""
import csv
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from io import StringIO
import json
import math
import re

from desk import check
import invest_store as store
from . import CN, as_of, fingerprint, sources, statements, valuation

INPUT = 'sample-input-v1'
FROZEN = 'sample-frozen-v1'
HEADER = 'kind,date,code,value,published,source'
DAY = timedelta(days=1)
CHOICES = {'calendar':('open','half','closed'), 'member':('in','out'),
           'status':('trading','halted','delisted')}
SCOPED = ('member','count','exits')
ERRORS = (TypeError,KeyError,IndexError,ValueError,AttributeError,OverflowError,ArithmeticError)


def scope(market,pool):
    check(market in ('CN','HK') and isinstance(pool,str)
          and re.fullmatch(r'[\w.\-]{1,32}',pool),'请选择市场，样本池名限 1–32 个字、数字、点、横线或下划线。')


def day(value):
    check(isinstance(value,str) and '1900-01-01'<=value<='2100-12-31'
          and date.fromisoformat(value).isoformat()==value,'日期须为 YYYY-MM-DD。')
    return date.fromisoformat(value)


def stamp(value):
    check(isinstance(value,str) and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00',value),
          '时刻须含秒与 +08:00 时区。')
    return datetime.fromisoformat(value)


def raw_bar(value,dt):
    parts = value.split(':')
    check(len(parts)==5 and all(re.fullmatch(r'\d{1,9}(?:\.\d{1,8})?',v) for v in parts[:4])
          and re.fullmatch(r'\d{1,16}',parts[4]),'未复权日线须为 开:高:低:收:股数。')
    numbers = [*map(float,parts[:4]),int(parts[4])]
    store.validate(dt,*numbers)
    return dict(zip(('open','high','low','close','volume'),numbers))


def validate(item,seen):
    """Only the server supplies seen. A publication date alone never grants same-day access."""
    market,pool,kind,code = (item[k] for k in ('market','pool','kind','code'))
    dt,value,published,source = (item[k] for k in ('date','value','published','source'))
    scope(market,pool if kind in SCOPED else 'shared')
    check((kind in SCOPED or pool=='') and isinstance(value,str) and isinstance(source,str)
          and 1<=len(source)<=180 and source.isprintable() and source.strip()==source,'须注明来源与可定位的文号。')
    effective = day(dt)
    if kind in ('calendar','count','exits'):
        check(code=='','日历和成分总数不填代码。')
    else:
        store.symbol(code)
        check(code not in store.INDEX and code.isascii() and code.endswith('.HK')==(market=='HK'),
              '样本代码与市场不符。')
    if kind in CHOICES:
        check(value in CHOICES[kind] and (value!='half' or market=='HK'),'日历、成分或交易状态无效。')
    elif kind=='exits':
        check(re.fullmatch('0|[1-9][0-9]{0,4}',value),'请填信号日样本池累计退市数，无退市也需提供来源。')
    elif kind=='count':
        check(re.fullmatch('[1-9][0-9]{0,4}',value),'请填当天应有的成分总数。')
    elif kind=='action':
        check(value in ('unknown','none') or
              re.fullmatch(r'(split|cash|rights|combined):[0-9]{1,4}(?:\.[0-9]{1,12})?',value)
              and Decimal('0.0001')<=Decimal(value.split(':')[1])<=1000,'公司行动需填类别与正的价格乘数。')
    elif kind in ('terms','auction'):
        from . import matching
        matching.validate_input(kind,market,dt,value,published)
    elif kind=='bar':
        raw_bar(value,dt)
        check(effective<=seen.date(),'不能导入未来日线。')
    else:
        raise ValueError('未知样本记录类型。')
    if published=='-' and kind=='calendar':
        return seen
    if len(published)==10:
        release = datetime.combine(day(published),time(),CN)
        boundary = release+DAY
    else:
        release = boundary = stamp(published)
    check(release<=seen,'发布时间晚于本机收录时刻。')
    if kind=='bar':
        check(release.date()>=effective,'日线发布早于行情日。')
    return max(seen,boundary)


def identity(item):
    return tuple(item[k] for k in ('market','pool','kind','code','date'))


def versions(db,cut=None):
    """Validate before selecting. Do not expose the existence or number of later versions."""
    history = {}
    sql = 'SELECT * FROM notes WHERE kind=?'
    args = [INPUT]
    if cut:
        sql += ' AND asof<=? AND created<=?'
        args.extend([str(cut.date()),cut.isoformat()])
    for row in db.execute(sql+' ORDER BY rowid',args):
        try:
            doc = json.loads(row['payload'])
            item,seen = doc['item'],stamp(row['created'])
            visible = validate(item,seen)
            key = identity(item)
            chain = history.setdefault(key,[])
            check(row['code'] is None and row['asof']==item['date'] and doc['revision']==len(chain)+1
                  and doc['prior']==(chain[-1]['version'] if chain else None)
                  and (not chain or chain[-1]['seen']<=row['created'])
                  and row['id']==fingerprint([INPUT,row['created'],doc]),'输入版本不匹配。')
            chain.append(dict(item,seen=row['created'],visible=visible.isoformat(),
                              version=row['id'],revision=doc['revision']))
        except ERRORS as exc:
            raise ValueError('无法校验历史样本来源或版本顺序。') from exc
    return history


def plan(db,market,year):
    # Existing indicative sessions are suggestions only. Save the individual days on confirmation.
    check(type(year) is int and year in sources.HOLIDAYS[market],'本机没有该年计划日历，请导入逐日记录。')
    known = versions(db)
    rows = [HEADER]
    d = date(year,1,1)
    ref = ('港交所' if market=='HK' else '上交所')+str(year)+'计划 · INV-04'
    while d.year==year:
        if (market,'','calendar','',str(d)) not in known:
            session = sources.session(market,datetime.combine(d,time(10),CN))
            value = ('half' if session['half'] else 'open') if session['active'] else 'closed'
            rows.append(f'calendar,{d},,{value},-,{ref}')
        d += DAY
    check(len(rows)>1,'该年度日历已有记录。更正请按日导入。')
    return dict(csv='\n'.join(rows))


def confirm(d,digest):
    check(d.get('confirm') is True and digest==d.get('expected'),'请重新预览并确认，输入或版本已变化。')


def append(db,kind,uid,dt,now,doc):
    db.execute('INSERT INTO notes VALUES(?,NULL,?,?,?,?)',
               (uid,dt,now.isoformat(),kind,store.encoded(doc).decode()))


def check_capacity(db):
    # The archive escapes nested JSON. Check the actual serialized bytes before committing.
    used = 0
    for chunk in store.export_chunks(db):
        used += len(chunk)
        check(used<=store.LIMIT,'本次写入会超出投资库备份容量，已取消。请缩小样本。')


def import_rows(db,d,now):
    text,market,pool = d.get('csv'),d['market'],d['pool']
    check(isinstance(text,str) and 0<len(text.encode())<=320000,'请提供 320 KB 以内的 UTF-8 CSV。')
    reader = csv.reader(StringIO(text.lstrip('\ufeff')),strict=True)
    old = versions(db)
    changes,keys = [],set()
    try:
        check(next(reader,None)==HEADER.split(','),'表头须为 '+HEADER)
        for fields in reader:
            if not fields:
                continue
            check(len(keys)<3000 and len(fields)==6,'每行须有六列，每批最多 3000 条。')
            item = dict(zip(HEADER.split(','),[v.strip() for v in fields]))
            item.update(market=market,pool=pool if item['kind'] in SCOPED else '')
            validate(item,now)
            key = identity(item)
            check(key not in keys,'同一事实同一生效日只能有一条。')
            keys.add(key)
            previous = old.get(key,[])
            if previous:
                last = previous[-1]
                check(last['seen']<=now.isoformat(),'本机时间早于已有版本。')
                if all(last[k]==v for k,v in item.items()):
                    continue
            changes.append(dict(item=item,revision=len(previous)+1,
                                prior=previous[-1]['version'] if previous else None))
    except (csv.Error,*ERRORS) as exc:
        raise ValueError(f'样本 CSV 第 {reader.line_num} 行错误。'+
                         (str(exc) if isinstance(exc,ValueError) else '请核对字段。')) from exc
    check(keys,'缺少历史样本记录。')
    digest = fingerprint([INPUT,d['practice'],market,pool,changes])
    if d['op']=='investSampleImport':
        confirm(d,digest)
        for doc in changes:
            uid = fingerprint([INPUT,now.isoformat(),doc])
            append(db,INPUT,uid,doc['item']['date'],now,doc)
        if changes:
            check_capacity(db)
    return dict(changes=changes,digest=digest,unchanged=len(keys)-len(changes))


def selected(db,market,pool,cut):
    result = {}
    for (m,p,kind,code,dt),chain in versions(db,cut).items():
        if m!=market or p and p!=pool:
            continue
        known = [x for x in chain if x['visible']<=cut.isoformat()]
        if known:
            item = known[-1]
            if len(known)>1:
                item = dict(item,earlier=known[:-1])
            result.setdefault((kind,code),{})[dt] = item
    return result


def calendar(facts,market,cut,span):
    days,opens = [],[]
    current = cut.date()
    issues = []
    while len(opens)<span+1 and len(days)<2*span+40:
        dt = str(current)
        item = facts.get(('calendar',''),{}).get(dt)
        if not item:
            days.append(dict(date=dt,value='missing',sessions=[]))
            issues.append(dt+' 日历待核，停止向前取样')
            break
        sessions = []
        if item['value']!='closed':
            sessions.append(['09:30','12:00' if market=='HK' else '11:30'])
            if item['value']!='half':
                sessions.append(['13:00','16:00' if market=='HK' else '15:00'])
            opens.append(dt)
            if current==cut.date() and cut.strftime('%H:%M')<sessions[-1][1]:
                issues.append('信号时点尚未收盘')
        elif current==cut.date():
            issues.append('信号日休市')
        days.append(dict(item,sessions=sessions))
        current -= DAY
    if not issues and len(opens)<span+1:
        issues.append('回看期内交易日不足')
    return days[::-1],opens[::-1],issues


def prices(db,code,first,last,cut):
    """Read inactive instruments too. A correction retains the first observation of the old bar."""
    found = {}
    def add(bar):
        try:
            seen = stamp(bar['acquired'])
        except (TypeError,ValueError):
            return
        if seen<=cut:
            entry = dict(bar,version=fingerprint([code,bar]))
            prior = found.get(bar['date'])
            if prior:
                entry['earlier'] = [*prior.pop('earlier',[]),prior]
            found[bar['date']] = entry
    for r in db.execute("""SELECT * FROM notes WHERE code=? AND kind='price-revision'
                         AND asof BETWEEN ? AND ? ORDER BY rowid""",(code,first,last)):
        add(store.price_revision(r))
    for r in db.execute("""SELECT day AS date,open,high,low,close,volume,provider,fetched AS acquired
                         FROM prices WHERE code=? AND day BETWEEN ? AND ?""",(code,first,last)):
        add(dict(r))
    return found


def income(db,code,cut):
    # No other statement fields may ride along on an earlier income release.
    hk = code.endswith('.HK')
    releases = valuation.inputs(db,code) if hk else {}
    for latest in statements.history(db,code,cut):
        for doc in [latest]+latest['earlier'][::-1]:
            term = doc['term']
            if hk:
                ref = next((r for r in reversed(releases.get(('release',term,''),[]))
                            if r['seen']<=cut.isoformat() and r['published']<str(cut.date())),None)
                published = ref and ref['published']
            else:
                ref = None
                published = max(doc['dates'][0] or [],default=None)
            if published and term<=published<str(cut.date()):
                return dict(term=term,unit=doc['unit'],published=published,seen=doc['seen'],
                            version=doc['version'],revision=doc['revision'],release=ref,
                            parent=doc['values'].get('parent'),sales=doc['values'].get('sales'))


def adjustments(db,code,first,last,cut,facts):
    actions = {dt:x for dt,x in facts.get(('action',code),{}).items() if first<dt<=last}
    notices = []
    for r in db.execute("""SELECT ident,payload FROM events WHERE code=? AND ident BETWEEN ? AND ?
                           ORDER BY ident""",(code,'ex-'+first,'ex-'+last)):
        doc = as_of(store.event_versions(code,r[0],json.loads(r[1])),cut)
        if doc and first<doc['date']<=last and r[0]=='ex-'+doc['date']:
            notices.append(dict(date=doc['date'],title=doc['title'],source=doc['source'],
                                evidence=doc['evidence']))
    return actions,notices


def measure(db,code,member,facts,days,opens,cut,issues):
    statuses = sorted(facts.get(('status',code),{}).values(),key=lambda x:x['date'])
    status = statuses[-1]['value'] if statuses else 'unknown'
    reasons = []
    if member['value']=='out':
        reasons.append('已调出')
    if status!='trading':
        reasons.append({'unknown':'交易状态待核','halted':'停牌','delisted':'退市'}[status])
    history = facts['member',code]
    row = dict(code=code,member=member,previous=[history[k] for k in sorted(history)[:-1]],
               status=status,statuses=statuses,bars=[],actions=[],notices=[],income=None,signal=None,
               conflicts=[])
    if issues or reasons:
        return dict(row,reason=' · '.join(reasons or issues))
    first,last = opens[0],opens[-1]
    row['income'] = income(db,code,cut)
    prices_by_day = prices(db,code,first,last,cut)
    actions,notices = adjustments(db,code,first,last,cut,facts)
    row.update(actions=[actions[k] for k in sorted(actions)],notices=notices)
    if any(x['date'] not in actions or actions[x['date']]['value']=='none' for x in notices):
        reasons.append('除权提示缺少已核因子')
    if any(x not in opens and a['value']!='none' for x,a in actions.items()):
        reasons.append('除权日与日历冲突')
    close_times = {d['date']:d['sessions'][-1][1] for d in days if d['sessions']}
    imported = facts.get(('bar',code),{})
    for session in days:
        dt = session['date']
        if session['value']=='closed':
            raw = prices_by_day.get(dt)
            extra = imported.get(dt)
            if (raw and raw['volume']) or (extra and raw_bar(extra['value'],dt)['volume']):
                row['conflicts'].append(dict(date=dt,local=raw,input=extra))
                reasons.append(dt+' 休市日存在成交')
    factor = Decimal(1)
    for dt in reversed(opens):
        state = next((r['value'] for r in reversed(statuses) if r['date']<=dt),None)
        if state!='trading':
            reasons.append(dt+' 窗口内停牌或状态待核')
        close = dt+'T'+close_times[dt]+':00+08:00'
        local = prices_by_day.get(dt)
        extra = imported.get(dt)
        if extra:
            supplied = raw_bar(extra['value'],dt)
            if local and any(local[k]!=v for k,v in supplied.items()):
                reasons.append(dt+' 原价来源冲突')
                row['conflicts'].append(dict(date=dt,local=local,input=extra))
            local = dict(supplied,date=dt,provider=extra['source'],acquired=extra['seen'],
                         version=extra['version'],input=extra)
            if len(extra['published'])>10 and extra['published']<close:
                reasons.append(dt+' 日线发布早于收盘')
        if not local:
            reasons.append(dt+' 无当时可用原价')
        elif local['acquired']<close or not local['volume']:
            reasons.append(dt+' 收盘待核或零成交')
        else:
            row['bars'].append(dict(local,factor=float(factor),
                                    adjusted=float(Decimal(str(local['close']))*factor)))
        # A factor effective on D only rescales prices strictly before D.
        action = actions.get(dt)
        if action and action['value']!='none':
            if action['value']=='unknown':
                reasons.append(dt+' 因子待核')
            else:
                factor *= Decimal(action['value'].split(':')[1])
                check(Decimal('1e-12')<=factor<=Decimal('1e12'),'累计因子超出可计算范围。')
    row['bars'].reverse()
    if reasons:
        # Never display a plausible adjusted price across a missing or disputed input.
        for bar in row['bars']:
            bar.update(factor=None,adjusted=None)
    else:
        row['signal'] = price_signal(row['bars'])
    return dict(row,reason=' · '.join(reasons[:3]),gaps=reasons)


def price_signal(bars):
    closes = [b['adjusted'] for b in bars]
    returns = [b/a-1 for a,b in zip(closes,closes[1:])]
    mean = sum(returns)/len(returns)
    return dict(momentum=closes[-1]/closes[0]-1,
                volatility=math.sqrt(sum((x-mean)**2 for x in returns)/len(returns)))


def ranking(rows,weight):
    eligible = {r['code']:r['signal'] for r in rows if r['signal']}
    def score(code):
        x = eligible[code]
        result = 0
        for y in eligible.values():
            result += weight*((x['momentum']>y['momentum'])-(x['momentum']<y['momentum']))
            result += (100-weight)*((x['volatility']<y['volatility'])-(x['volatility']>y['volatility']))
        return -result,code
    return sorted(eligible,key=score)


def build(db,d,now):
    market,pool = d['market'],d['pool']
    span,weight = d.get('span'),d.get('weight',65)
    check(type(span) is int and 2<=span<=250 and type(weight) is int and 0<=weight<=100,
          '回看期须为 2–250 个交易日，动量权重为 0–100。')
    cut = now if d.get('until','')=='' else stamp(d['until'])
    check(1900<=cut.year<=2100 and cut<=now,'不能查询未来信号。')
    facts = selected(db,market,pool,cut)
    days,opens,issues = calendar(facts,market,cut,span)
    members = {code:records[max(records)] for (kind,code),records in facts.items() if kind=='member'}
    active = sum(x['value']=='in' for x in members.values())
    check(len(members)<=3000 and active<=500 and active*(span+1)<=30000,'样本过大，请缩短回看期或分池核验。')
    rows = [measure(db,code,members[code],facts,days,opens,cut,issues) for code in sorted(members)]
    current = [x for x in rows if x['member']['value']=='in']
    coverage = facts.get(('count',''),{}).get(str(cut.date()))
    bias = []
    if not current:
        bias.append('没有当时成分，不能用今天的自选池替代')
    if not coverage:
        bias.append('缺当日应有成分总数')
    elif int(coverage['value'])!=len(current):
        bias.append('成分数量与来源不符')
    if any(r['status']=='delisted' for r in current):
        bias.append('退市标的仍在成分中，需核对调出日')
    if not issues and any(not r['signal'] and r['status']!='halted' for r in current):
        bias.append('样本存在未核状态或计算缺口')
    ranked = [] if bias or issues else ranking(current,weight)
    sample = dict(market=market,pool=pool,until=cut.isoformat(),span=span,weight=weight,
                  calendar=days,issues=issues,coverage=coverage,count=len(current),bias=bias,
                  rows=rows,ranked=ranked)
    return dict(sample,digest=fingerprint([FROZEN,sample]))


def read(row):
    try:
        sample = json.loads(row['payload'])
        digest = sample.pop('digest')
        scope(sample['market'],sample['pool'])
        check(row['code'] is None and row['id']==digest==fingerprint([FROZEN,sample])
              and row['asof']==sample['until'][:10] and stamp(row['created'])>=stamp(sample['until'])
              and isinstance(sample['calendar'],list) and isinstance(sample['rows'],list),
              '快照不匹配。')
        return dict(id=digest,saved=row['created'],sample=dict(sample,digest=digest))
    except ERRORS as exc:
        raise ValueError('历史样本留档校验失败。') from exc


def validate_archive(db):
    versions(db)
    for row in db.execute('SELECT * FROM notes WHERE kind=?',(FROZEN,)):
        read(row)


def action(d):
    op = d['op']
    write = op in ('investSampleImport','investSampleFreeze')
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        now = store.clock()
        if op=='investSampleList':
            return dict(items=[dict(id=r['id'],day=r['asof'],saved=r['created'],market=r['market'],pool=r['pool'])
                          for r in db.execute("""SELECT id,asof,created,json_extract(payload,'$.market') AS market,
                                  json_extract(payload,'$.pool') AS pool FROM notes WHERE kind=?
                                  ORDER BY rowid DESC LIMIT 50""",(FROZEN,))])
        if op=='investSampleRead':
            check(isinstance(d.get('id'),str),'请指定留档。')
            row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(FROZEN,d['id'])).fetchone()
            check(row,'此资料区没有该样本。')
            return read(row)
        scope(d.get('market'),d.get('pool'))
        if op=='investSamplePlan':
            return plan(db,d['market'],d.get('year'))
        if op in ('investSamplePreview','investSampleImport'):
            return import_rows(db,d,now)
        sample = build(db,d,now)
        if op=='investSampleFreeze':
            uid = sample['digest']
            confirm(d,uid)
            row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(FROZEN,uid)).fetchone()
            if row:
                return read(row)
            check(len(store.encoded(sample))<=8000000,'单份快照超过 8 MB，请缩短回看期。')
            append(db,FROZEN,uid,sample['until'][:10],now,sample)
            check_capacity(db)
            return dict(id=uid,saved=now.isoformat(),sample=sample)
        return sample
