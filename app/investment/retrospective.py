"""Private calendar reviews. Reconstruct known records, keep conclusions tied to local sources."""
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal, localcontext
import json
import re

import desk
from desk import check
import engine
import invest_filings as filings
import invest_store as store
from . import CN, alerts, fingerprint, ledger, portfolio, statements, theses, thesis_review, vault
from . import personal_daily as daily

# Title, counter-hypothesis, two concrete tests. Only these controlled labels can leave the vault.
RULES = {
    'delay': ('反证已可核，复查仍逾期', '复查|逾期|反证', '当时可能在等待另一份交叉验证材料',
              '复查日前先记录已出现的反证', '对照反证可核时间与本人下一版决定'),
    'late': ('过了复查日才处理或仍未处理', '复查|期限|逾期', '线下可能已完成复查',
             '复查日前核对原件并留档', '检查期限是否早于资料发布日期'),
    'hold': ('出现反向证据后选择维持', '维持|反证|证据', '短期波动可能不影响长期判断',
             '维持前记录能推翻判断的下一项事实', '对照同一指标的支持与削弱证据'),
    'counter': ('经营数据同时出现反例', '反例|经营|现金流|目标', '季节性或口径变化可能影响比较',
                '核对经营现金流与增长是否一致', '回到原页复核管理层目标及口径'),
    'weak': ('经营结果触及削弱条件', '条件|经营|削弱', '观测期可能与原判断期限不同',
             '复核失效条件和观测周期', '核对公司经营结果与原始假设'),
    'missing': ('买入前未见在册判断', '买入|记录|判断', '可能另有独立研究或事后补录',
                '下次记录判断时写明反例和期限', '先对照交易日与资料收录时间'),
    'conflict': ('同份材料出现相反证据', '证据|分歧|相反', '不同项目可能被归到同一主题',
                 '分开核对项目主体与阶段', '逐句核对证据的适用范围'),
    'support': ('经营结果达到支持条件', '支持|条件|经营', '短期兑现不能证明长期持续',
                '寻找下一期可以否定原判断的事实', '检查增长是否依赖一次性事项'),
}
FEEDBACK = ('有用','重复','误报','证据不足','撤销反馈')
PREFERENCES = ('暂停提醒','恢复提醒','优先复查','撤销偏好')
DAY = timedelta(days=1)
CLOSED = ('结束跟踪','驳回')


def period(d,now):
    unit = d.get('unit','week')
    check(unit in ('week','month'),'请选择周报或月报。')
    today = now.date()
    day = date.fromisoformat(portfolio.day_of(d.get('day',str(today))))
    if unit=='week':
        begin = day-timedelta(days=day.weekday())
        end = begin+6*DAY
    else:
        begin = day.replace(day=1)
        end = (begin+32*DAY).replace(day=1)-DAY
    stop = min(today,end)
    cutoff = min(now,datetime.combine(stop,datetime.max.time(),CN))
    return dict(unit=unit,start=str(begin),end=str(stop),previous=str(begin-DAY),
                following=str(end+DAY) if end<today else '',partial=stop<end or today==end,
                since=str(begin-180*DAY)),cutoff


def observed(book,cut):
    """Use the effective entries as known at report end, including corrections then in force."""
    stamp = cut.strftime('%Y-%m-%d %H:%M:%S')
    accounts = []
    for a in book['accounts']:
        entries = [x for x in a['entries'] if x['recorded']<=stamp]
        if entries:
            accounts.append(dict(a,entries=entries))
    chains = {}
    for key,versions in book.get('theses',{}).items():
        series = []
        for v in versions:
            if datetime.fromisoformat(v['at'])>cut:
                break
            check(v['digest']==fingerprint({k:x for k,x in v.items() if k!='digest'}) and
                  v['id']==key and v['version']==len(series)+1 and
                  v['previous']==(series[-1]['digest'] if series else None),'判断版本无法核对。')
            if v.get('review'):
                r = v['review']
                check(series and r['stamp']==fingerprint({k:x for k,x in r.items() if k!='stamp'})
                      and r['idea']['digest']==series[-1]['digest'] and r['code']==v['code'],
                      '原复核与判断版本无法对应。')
            series.append(v)
        if series:
            chains[key] = series
    return dict(accounts=accounts,theses=chains,
                dailyPrefs=book.get('dailyPrefs',daily.DEFAULT),
                marks=[x for x in book.get('marks',[]) if datetime.fromisoformat(x['acquired'])<=cut])


def changes(db,book,p,cut):
    """End minus opening cumulative P&L. Never sum CNY and HKD or impute missing marks."""
    accounts,positions = [],{}
    total = defaultdict(list)
    for account in book['accounts']:
        rows = ledger.current(account['entries'])
        start = p['previous']+' 23:59:59'
        end = cut.strftime('%Y-%m-%d %H:%M:%S')
        a,b = [portfolio.value_account(db,book,account,t[:10],t,None) for t in (start,end)]
        recent = [x for x in rows if start<x['at']<=end]
        unit = b['currency']
        net = sum((portfolio.funding(x) for x in recent),ledger.ZERO)
        gain = None if None in (a['gain'],b['gain']) else b['gain']-a['gain']
        total[unit].append(gain)
        accounts.append(dict(alias=account['alias'],id=b['id'],currency=unit,before=a['nav'],after=b['nav'],
            gain=gain,flows=net,fees=b['fees']-a['fees'],dividends=b['dividends']-a['dividends'],
            expenses=b['expenses']-a['expenses'],trades=recent))
        previous = {x['code']:x for x in a['positions']}
        for x in b['positions']:
            code = x['code']
            y = previous.get(code)
            trades = [r for r in rows if r.get('code')==code and r['at']<=end]
            if not x['qty'] and not (y and y['qty']) and not any(r['at']>start for r in trades):
                continue
            before,after = y['contribution'] if y else ledger.ZERO,x['contribution']
            delta = None if before is None or after is None else after-before
            record = positions.setdefault(code,dict(currency=unit,qty=ledger.ZERO,gain=ledger.ZERO,parts=[]))
            record['qty'] += x['qty']
            record['gain'] = None if delta is None or record['gain'] is None else record['gain']+delta
            record['parts'].append(dict(alias=account['alias'],account=b['id'],before=y,after=x,
                                        gain=delta,entries=trades))
    totals = {k:None if None in values else sum(values,ledger.ZERO) for k,values in total.items()}
    return ledger.serial(dict(accounts=accounts,positions=positions,totals=totals))


def pending(db,book,cut):
    """Use the same issuer and period checks as the daily proof reader, bounded by report end."""
    active = defaultdict(list)
    for x in theses.latest(book):
        active[x['code']].append(x)
    watched = {r[0]:r[0] for r in db.execute("SELECT code FROM instruments WHERE active=1 AND kind='stock'")}
    muted = {code for code in active if alerts.tracker(db,code)['rules']['mute']>store.clock().isoformat()}
    return thesis_review.queue(db,book,cut,active,watched,{}, {},muted)


def verified(db,code,fact,cut,cache):
    """Re-open the exact PDF, including all comparison and counterexample pages."""
    refs = fact['refs']
    if not refs or not all(r.get('page') and r.get('text') for r in refs):
        return None
    check(fact['id']==fingerprint([code,refs]),'复核证据不匹配。')
    known = [fact['at']]
    for r in refs:
        check(r['code']==code and r.get('visible') and datetime.fromisoformat(r['visible'])<=cut,
              '引用归属或时间不一致。')
        key = ('events',code,r['uid'])
        if key not in cache:
            row = db.execute('SELECT payload FROM events WHERE code=? AND ident=?',(code,r['uid'])).fetchone()
            check(row,'原披露缺失。')
            versions = store.event_versions(code,r['uid'],json.loads(row[0]))
            cache[key] = {v['evidence']['version']:v for v in versions}
        event = cache[key][r['version']]
        check(event['evidence']['visible']==r['visible'] and
              all(event[k]==r[k] for k in ('title','date','time','source')),'原披露版本不符。')
        if r['file'] not in cache:
            file = filings.read(r['file'])
            cache[r['file']] = file,filings.verified_pages(file)
        file,pages = cache[r['file']]
        check(file['code']==code and file['uid']==r['uid'] and file['digest']==r['digest']
              and file['created']<=cut.isoformat() and 1<=r['page']<=len(pages),'原件版本已经变化。')
        page = pages[r['page']-1]
        check(not page['ocr'] and r['text'] in page['text'],'原页无法定位引句。')
        known.extend((r['visible'],file['created']))
        if r.get('statement'):
            key = ('statements',code)
            if key not in cache:
                cache[key] = {v['version']:v['seen'] for x in statements.history(db,code,cut)
                              for v in [x,*x['earlier']]}
            known.append(cache[key][r['statement']])
    return max(known)


def inventory(db,book,p,cut,checks):
    """One check belongs to the prior decision. The subsequent decision must stay separate."""
    facts,items,chains,gaps = {},[],{},[]
    cache = {}
    waiting = {x['idea']['id']:x for x in checks}
    for key,series in book['theses'].items():
        code = series[0]['code']
        chain = []
        for i,idea in enumerate(series):
            next_version = series[i+1] if i+1<len(series) else None
            instance = {k:v for k,v in idea.items() if k!='review'}
            chain.append(instance)
            if idea['decision'] in CLOSED:
                continue
            base = dict(idea=key,version=i+1,code=code,reviewed=next_version['at'][:10] if next_version else '')
            overdue = (idea['due'] and idea['at'][:10]<=idea['due']<p['end'] and
                       (not next_version or next_version['at'][:10]>idea['due']))
            if overdue:
                missed = str(date.fromisoformat(idea['due'])+DAY)
                items.append(dict(base,kind='late',day=missed,
                    pending=not next_version,action=next_version and next_version['version']))
            check_row = next_version.get('review') if next_version else waiting.get(key)
            if not check_row or next_version and next_version['at'][:10]<p['since']:
                continue
            if check_row.get('gap') and not check_row['facts']:
                gaps.append(dict(base,reason=check_row['gap']))
            for fact in check_row['facts']:
                try:
                    instant = verified(db,code,fact,cut,cache)
                except statements.ERRORS:
                    instant = None
                if not instant:
                    gaps.append(dict(base,reason='缺少可核验的原页或版本',title=fact['refs'][0]['title']))
                    continue
                if not next_version and instant[:10]<p['since'] and not overdue:
                    continue
                fid = fingerprint([key,i+1,fact['id']])
                facts[fid] = dict(at=instant,state=fact['state'],reason=fact['reason'],counter=fact['counter'],
                                  observations=fact['observations'],refs=fact['refs'],published=fact['at'])
                record = dict(base,fact=fid,day=instant[:10],action=next_version and next_version['version'])
                kinds = {'削弱':'weak','支持':'support','分歧':'conflict'}
                if fact['state'] in kinds:
                    items.append(dict(record,kind=kinds[fact['state']]))
                if fact['counter']:
                    items.append(dict(record,kind='counter'))
                if fact['state'] in ('削弱','分歧'):
                    if next_version and next_version['decision']=='维持':
                        items.append(dict(record,kind='hold',day=next_version['at'][:10]))
                    if overdue and instant[:10]<=idea['due']:
                        items.append(dict(record,kind='delay',day=missed,pending=not next_version))
                if fact['state']=='未知':
                    gaps.append(dict(base,reason=fact['reason'],fact=fid))
        chains[key] = chain
    for account in book['accounts']:
        for trade in ledger.current(account['entries']):
            if trade['kind']!='buy' or not p['since']<=trade['at'][:10]<=p['end']:
                continue
            code = trade['code']
            at = datetime.fromisoformat(trade['at']).replace(tzinfo=CN).isoformat()
            prior = [next((v for v in reversed(c) if v['at']<=at),None) for c in chains.values()
                     if c[0]['code']==code]
            if not any(v and v['decision'] not in CLOSED for v in prior):
                items.append(dict(code=code,kind='missing',day=trade['at'][:10],trade=trade,
                                  backfill=trade['recorded'][:10]>trade['at'][:10],account=account['alias']))
    return items,chains,facts,gaps


def preferences(book):
    labels,options = {},{}
    for record in book.get('retroFeedback',[]):
        tag = record['tag']
        if tag in FEEDBACK:
            labels[record['target']] = '' if tag=='撤销反馈' else tag
        else:
            options[record['target']] = '' if tag in ('撤销偏好','恢复提醒') else tag
    return labels,options


def patterns(items,p,labels,options,held):
    """Collapse same-day records and repeated citations. Only independent days count as repetition."""
    buckets = defaultdict(list)
    for x in sorted(items,key=lambda r:(r['day'],r['code']),reverse=True):
        if x['day']<p['since'] and not x.get('pending') and x.get('reviewed','')<p['start']:
            continue
        x['id'] = fingerprint([x['kind'],x['code'],x.get('idea'),x.get('version'),x.get('fact'),
                               x.get('trade',{}).get('id'),x['day']])
        x['feedback'] = labels.get(x['id'],'')
        x['current'] = x['day']>=p['start'] or x.get('pending',False) or x.get('reviewed','')>=p['start']
        buckets[x['kind']].append(x)
    groups = []
    for key,(title,_,counter,test,alternative) in RULES.items():
        rows = buckets[key]
        if not any(x['current'] for x in rows):
            continue
        rows.sort(key=lambda x:not x['current'])
        days,seen = set(),set()
        for x in rows:
            if x['feedback'] in ('重复','误报','证据不足') or x.get('backfill') or x['day']<p['since']:
                continue
            if x.get('dedup'):
                if x['dedup'] in seen:
                    continue
                seen.add(x['dedup'])
            days.add(x['day'])
            x['counted'] = True
        pref = options.get(key,'')
        active = any(r['current'] and r.get('counted') for r in rows) and pref!='暂停提醒'
        repeated = active and len(days)>1
        held_now = any(r['current'] and r['code'] in held and r.get('counted') for r in rows)
        groups.append(dict(kind=key,title=title,days=len(days),repeated=repeated,rows=rows,
             counter=counter,tests=[test,alternative],preference=pref,active=active,held=held_now,
             priority=(30 if pref=='优先复查' else 0)+(20 if repeated else 0)+(8 if held_now else 0)+
                      (5 if any(x['feedback']=='有用' for x in rows) else 0) if active else -1))
    return sorted(groups,key=lambda x:-x['priority'])


def classify(items,p,facts,book,held):
    for x in items:
        if x.get('fact'):
            x['dedup'] = facts[x['fact']]['refs'][0]['digest']
    labels,options = preferences(book)
    return patterns(items,p,labels,options,held)


def build(db,book,d,checks=None):
    now = store.clock()
    p,cut = period(d,now)
    source = observed(book,cut)
    with localcontext() as ctx:
        ctx.prec = 48
        balances = changes(db,source,p,cut)
    if checks is None:
        checks = pending(db,source,cut)
    items,chains,facts,gaps = inventory(db,source,p,cut,checks)
    held = {code for code,x in balances['positions'].items() if Decimal(x['qty'])>0}
    groups = classify(items,p,facts,book,held)
    for code,pos in balances['positions'].items():
        evidence = [r for r in items if r['day']>=p['start'] and r['code']==code]
        states = {r['kind'] for r in evidence} & {'support','weak','conflict'}
        pos['state'] = ('分歧' if 'conflict' in states or len(states)>1 else '支持' if 'support' in states
                        else '削弱' if 'weak' in states else '未知')
        pos['late'] = any(r['kind']=='late' and r['code']==code and r.get('current') for r in items)
    result = dict(period=p,groups=groups,chains=chains,facts=facts,gaps=gaps,**balances)
    result['snapshot'] = fingerprint(result)
    return result


def archive(book,report,answers=None,model=''):
    records = book.setdefault('retrospectives',{})
    key = report['snapshot']
    previous = next((v for v in records.values() if v['report']['snapshot']==key and
                     (not answers or v.get('answers'))),None)
    if previous:
        return previous['id']
    check(report['accounts'] or report['chains'],'此期没有可保存的记录。')
    ident = desk.uid()
    value = dict(id=ident,at=store.clock().isoformat(),report=report,answers=answers or [],model=model)
    value['digest'] = fingerprint(value)
    records[ident] = value
    return ident


def read_archive(book,ident):
    value = book.get('retrospectives',{}).get(desk.ident(ident))
    check(value and value['id']==ident and value['digest']==fingerprint(
        {k:v for k,v in value.items() if k!='digest'}),'本区找不到该期完整复盘。')
    return value


def note(book,d,report):
    tag = d.get('tag')
    target = desk.clean(d.get('target'),64)
    check(d.get('confirm') is True,'请确认本次反馈。')
    if tag in FEEDBACK:
        check(any(x['id']==target for g in report['groups'] for x in g['rows']),'未找到对应案例。')
    else:
        check(tag in PREFERENCES and target in RULES and
              (any(g['kind']==target for g in report['groups']) or target in preferences(book)[1]),
              '未找到对应复查偏好。')
    case = next((x for g in report['groups'] for x in g['rows'] if x['id']==target),None)
    label = (case['day']+' · '+case['code']+' · '+RULES[case['kind']][0] if case else RULES[target][0])
    book.setdefault('retroFeedback',[]).append(dict(tag=tag,target=target,label=label,at=store.clock().isoformat(),
        snapshot=report['snapshot'],period=report['period'],note=desk.clean(d.get('note',''),400)))


def plans(book):
    """Use the latest explicit priority note only. Historical decisions never inherit this setting."""
    _,options = preferences(book)
    result = []
    for key,option in options.items():
        if option:
            change = next(x for x in reversed(book['retroFeedback']) if x['target']==key)
            result.append(dict(kind=key,title=RULES[key][0],preference=option,
                               note=change['note'],at=change['at']))
    return result


def briefing(db,book,checks):
    """Small prompt on the unlocked daily page. Nothing copied to the public notification queue."""
    p,cut = period({'unit':'month'},store.clock())
    known = observed(book,cut)
    items,_,facts,_ = inventory(db,known,p,cut,checks)
    held = {code for a in known['accounts'] for code,x in ledger.replay(a)['positions'].items() if x['qty']}
    groups = classify(items,p,facts,book,held)
    repeated = [g for g in groups if g['repeated']]
    return dict(active=sum(g['active'] for g in groups),repeated=len(repeated),
                attention=next((g['title'] for g in repeated if g['kind']!='support'),''),
                focus=next((g['title'] for g in groups if g['active']),''))


PROMPT = """请为匿名投资复盘选择最值得复核的过程问题。材料是候选观察，不能归因或推断人格。
每组的编号各代表一个独立日期的样本。signals 只有可核对的经营变化类别，缺失表示没有提供。
选择一至三组，优先跨日出现的反向证据，按核查顺序输出。每组必须列全该组的 refs，不得混组。
对于增长和现金流方向不同、未达目标、复查逾期等情况，只能根据对应组的线索追问。
选择一个可执行的核验步骤 test，值为 A 或 B。围绕该组主题提出一个具体 question 和一个不同的
反向检验 counter。只写中文问句，不写数字、股票名称、交易指令、断言或额外事实。
仅返回 JSON 数组，格式 [{"group":"G1","refs":["G1.E1"],"test":"A","question":"复查遗漏了什么？","counter":"是否在其他地方完成了记录？"}]
"""


def material(report):
    cases,mapping = {},{}
    for g in report['groups']:
        if not g['active']:
            continue
        ref = 'G'+str(len(cases)+1)
        samples = {}
        for row in g['rows']:
            if row.get('counted'):
                samples.setdefault(row['day'],row)
            if len(samples)==4:
                break
        link,signals = {},{}
        for i,row in enumerate(samples.values(),1):
            number = ref+'.E'+str(i)
            link[number] = row['id']
            if row.get('fact'):
                labels = report['facts'][row['fact']]['observations']
                signals[number] = [s for s in labels if s in thesis_review.CHANGES]
        cases[ref] = dict(topic=g['title'],refs=list(link),signals=signals,
                          counter=g['counter'],A=g['tests'][0],B=g['tests'][1])
        mapping[ref] = dict(kind=g['kind'],ids=link)
    return cases,mapping


def compose(d,report):
    cases,mapping = material(report)
    check(cases,'没有可供匿名核验的复盘案例。')
    prompt = PROMPT+json.dumps(cases,ensure_ascii=False,separators=(',',':'))
    ctx = dict(op='investRetrospective',scene='invest',practice=d['practice'],
               snapshot=fingerprint([d['token'],d['rev'],report['snapshot'],mapping]))
    return prompt,ctx,mapping


def interpret(raw,mapping):
    try:
        chosen = set()
        result = []
        rows = json.loads(raw)
        check(isinstance(rows,list) and 1<=len(rows)<=min(len(mapping),3),'')
        for x in rows:
            check(set(x)=={'group','refs','test','question','counter'} and x['test'] in ('A','B'),'')
            group = x['group']
            entry = mapping[group]
            check(group not in chosen and isinstance(x['refs'],list) and sorted(x['refs'])==sorted(entry['ids']),'')
            chosen.add(group)
            rule = RULES[entry['kind']]
            check(re.search(rule[1],x['question']) and x['question']!=x['counter'],'')
            for phrase in (x['question'],x['counter']):
                check(re.fullmatch('[一-鿿，、（）]{5,100}？',phrase) and
                      not re.search('加仓|清仓|减仓|买入建议|建议买|建议卖|应买|应卖|卖出|下单|稳赚|必跌|必涨|目标价|保证|人格|愚蠢',phrase),'')
            result.append(dict(x,kind=entry['kind'],testText=rule[3 if x['test']=='A' else 4],ids=entry['ids']))
        return result
    except (ValueError,KeyError,TypeError,AttributeError):
        raise ValueError('模型引用、步骤或问题格式无法核验。') from None


def budget(book):
    day = str(store.clock().date())
    limit = book.get('dailyPrefs',daily.DEFAULT)['limit']
    return dict(day=day,limit=limit,used=daily.usage(book,day))


def view(book,report):
    history = [dict(id=r['id'],at=r['at'],period=r['report']['period'],ai=bool(r['answers']))
               for r in reversed(list(book.get('retrospectives',{}).values()))]
    saved = next((r for r in reversed(list(book.get('retrospectives',{}).values()))
                  if r['report']['snapshot']==report['snapshot']),{})
    return dict(report=report,rev=book['rev'],history=history,plans=plans(book),answers=saved.get('answers',[]),
                model=saved.get('model',''),saved=saved.get('id'),usage=budget(book),
                feedback=book.get('retroFeedback',[])[-50:][::-1],
                runs=list(book.get('retroRuns',{}).values())[-10:][::-1])


def eligible(book,report):
    b = budget(book)
    check(b['used']<b['limit'],'今日个人研读预算已满或已关闭。')
    check(not any(r['answers'] and r['report']['snapshot']==report['snapshot']
                  for r in book.get('retrospectives',{}).values()),'此版已有研读，请打开记录。')


def write(db,d,book):
    book['rev'] = desk.uid()
    daily.save(db,d,book)


def checked(db,book,d):
    report = build(db,book,d)
    check(report['snapshot']==d.get('snapshot'),'账本、材料或复盘范围已变化，请刷新。')
    return report


def generate(d):
    check(daily.LOCK.acquire(False),'个人研读忙碌，未重复发送。')
    try:
        check(not engine.mutex.locked(),'模型忙碌，请稍后重新预览。')
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            book = daily.read(db,d)
            report = checked(db,book,d)
            eligible(book,report)
            prompt,ctx,mapping = compose(d,report)
            s = vault.session(d['token'])
            ticket = d.get('ticket')
            check(ticket and s.pop('retroOffer',None)==(ticket,ctx['snapshot']),'请重新预览并确认发送。')
            run = desk.uid()
            stamp = store.clock().isoformat()
            entry = dict(day=stamp[:10],at=stamp,state='已预留 · 不自动重试',snapshot=report['snapshot'])
            book.setdefault('retroRuns',{})[run] = entry
            daily.save(db,d,book)
        trace = {}
        try:
            answers = interpret(engine.generate(prompt,ticket=ticket,context=ctx,trace=trace),mapping)
        except (ValueError,RuntimeError,OSError):
            answers = []
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            book = daily.read(db,d)
            item = book['retroRuns'][run]
            check(item==entry,'本次研读状态已变化，未采纳。')
            latest = build(db,book,d)
            if latest['snapshot']!=report['snapshot']:
                item['state'] = '材料已变 · 结果已丢弃'
            elif not answers:
                item['state'] = '生成或引用校验失败'
            else:
                item['archive'] = archive(book,report,answers,trace.get('model',''))
                item['state'] = '已核验引用'
            write(db,d,book)
            return dict(view(book,latest),outcome=item['state'])
    finally:
        daily.LOCK.release()


def action(d):
    op = d['op']
    if op=='investLedgerRetroGenerate':
        return generate(d)
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if op in ('investLedgerRetroSave','investLedgerRetroFeedback') else 'BEGIN')
        book = daily.read(db,d)
        if op=='investLedgerRetroHistory':
            result = read_archive(book,d.get('id'))
        elif op=='investLedgerRetro':
            result = view(book,build(db,book,d))
        else:
            report = checked(db,book,d)
            if op=='investLedgerRetroPreview':
                eligible(book,report)
                prompt,ctx,mapping = compose(d,report)
            else:
                if op=='investLedgerRetroSave':
                    check(d.get('confirm') is True,'请本人确认保存此版。')
                    archive(book,report)
                else:
                    note(book,d,report)
                write(db,d,book)
                result = view(book,build(db,book,d))
    if op=='investLedgerRetroPreview':
        check(not daily.LOCK.locked() and not engine.mutex.locked(),'模型忙碌，未发送。')
        preview = engine.preview(prompt,ctx)
        vault.session(d['token'])['retroOffer'] = (preview.get('ticket'),ctx['snapshot'])
        return dict(preview,prompt=prompt,mapping=mapping)
    vault.session(d['token'])
    return result
