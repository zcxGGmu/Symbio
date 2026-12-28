"""Local discovery over public material in one investment zone. Never requests a feed or AI."""
from datetime import date, datetime

import json
import re

import desk
import invest_store as store
from . import alerts, fingerprint, statements, wire


def public_source(x):
    meta = x['evidence']
    return dict(uid=x['uid'], title=x['title'], text=x['text'], source=x['source'],
                published=meta['published'], acquired=meta['acquired'], version=meta['version'],
                revision=meta['revision'], visible=meta['visible'])


def finding(stock, kind, title, question, rule, sources, refs=(), **extra):
    # E-numbers are presentation order. Reordering the pool or adding mirrors cannot reopen an item.
    code = stock['code']
    key = fingerprint([code, kind, [(s['uid'],s['version']) for s in sources]])
    return dict(id=key, code=code, name=stock['name'], market='港股' if code.endswith('.HK') else 'A 股',
                kind=kind, title=title, question=question, rule=rule, sources=sources,
                published=sources[0]['published'], acquired=sources[0]['acquired'],
                refs=[dict(id=x['id'],version=x['version']) if x.get('version') else
                      dict(id=x['id'],locator={k:x.get(k) for k in ('uid','digest','file','page','date','title','text')})
                      for x in refs],
                **extra)


def disclosures(stock, docs):
    for group in wire.groups(docs):
        members = group['members']
        primary = next(x for x in members if x['uid']==group['id'])
        # A later repost does not supersede an official notice or become its previous edition.
        revisions = [x for x in members if wire.FIX.search(x['title']) and not wire.REPRINT.search(x['title'])]
        x = revisions[-1] if revisions else primary
        previous = [*primary['earlier'],primary] if primary!=x else []
        for older in revisions[:-1]:
            if older!=primary:
                previous.extend([*older['earlier'],older])
        previous.extend(x['earlier'])
        copies = [public_source(y) for y in members if y!=primary and y not in revisions]
        corrected = bool(revisions or previous)
        if corrected:
            kind, rule, question = '更正披露','同一原件版本改变，或标题标明更正、修订。','哪些披露内容有变化？请区分已核实的改动和缺失的旧版内容。'
        elif x['uid'].startswith(('cn-','hk-')):
            kind, rule, question = '公司公告','收录本公司公开披露。','这份公告影响哪项判断？需要从原文核对哪些条件？'
        else:
            kind, rule, question = '关联事件',x['relation']+'的公开材料。','这件事与公司是否有直接关系？请核对时间和相反证据。'
        refs = [i for i in stock['research']['items'] if i.get('uid')==x['uid'] and
                i.get('version')==fingerprint([stock['code'],[x['evidence']]])]
        yield finding(stock,kind,x['title'],question,rule,[public_source(x)],refs,
                      copies=copies,previous=[public_source(y) for y in reversed(previous)])


def metrics(pair, keys):
    values = []
    for name,current,old in keys:
        entry = dict(name=name,current=current,previous=old)
        pct,why = statements.growth(current,old)
        entry.update(pct=f'{pct:+.2f}%' if pct is not None else None,gap=why)
        values.append(entry)
    return dict(unit=pair[0]['unit'],current=pair[0]['term'],previous=pair[1]['term'] if len(pair)>1 else None,
                rows=values,formula='（本期 ÷ 上年同期 − 1）× 100%。缺值或基数非正不算增速。')


def balance_change(docs, stock, now):
    if not docs:
        return
    stamp = max(docs[0]['dates'][1] or (),default=docs[0]['seen'][:10])
    if (now.date()-date.fromisoformat(stamp)).days>120:
        return
    current = docs[0]
    old = next((x for x in docs[1:] if not statements.comparable(current,x)),None)
    if not old:
        return
    pairs = [(statements.FIELDS[k][0],current['values'].get(k),old['values'].get(k))
             for k in ('receivable','stock','liabilities')]
    hits = [name for name,n,p in pairs if n is not None and p is not None and p>0 and abs(n-p)*5>=p]
    if not hits:
        return
    pair = [current,old]
    sources = [dict(uid=x['term'],title=x['term']+' '+x['report'],source='本机合并三表 · '+x['standard'],
                    published=max(x['dates'][1] or (),default=None),
                    acquired=x['seen'],version=x['version'],text='原币金额 · '+x['unit']) for x in pair]
    return finding(stock,'科目变动','、'.join(hits)+'同比变动达到 20%',
                   '余额变化与经营规模是否一致？是否存在重分类或合并范围变化？',
                   '同主体、币种、会计准则和财年窗口，余额较上年同期变动绝对值达到 20%。',
                   sources,metrics=metrics(pair,pairs))


def net_income(amounts, sources, pair, docs):
    """Only supplement the parent-income alert with tied-out, comparable consolidated figures."""
    if len(pair)!=2:
        return
    matches = [next((x for x in docs if all(x[k]==p[k] for k in ('term','start','unit'))),None) for p in pair]
    if not all(matches) or statements.comparable(*matches):
        return
    for doc,p in zip(matches,pair):
        v = doc['values']
        if any(v.get(k) is None for k in ('net','cfo','parent')):
            return
        if [round(v[k]/1e8,6) for k in ('parent','cfo')]!=p['data'][1:]:
            return
    current,old = [x['values']['net'] for x in matches]
    pct,why = statements.growth(current,old)
    amounts['rows'].insert(1,dict(name='合并净利润',current=current/1e8,previous=old/1e8,
                                  pct=f'{pct:+.2f}%' if pct is not None else None,gap=why))
    amounts['note'] = '合并净利润含少数股东损益，取自本机三表。计划仅预选两期累计摘要。'
    for doc in matches:
        v = doc['values']
        sources.append(dict(uid=doc['term'],title=doc['term']+' 合并利润表',source='本机合并三表 · '+doc['standard'],
                            published=max(doc['dates'][0] or (),default=None),acquired=doc['seen'],version=doc['version'],
                            text=f"净利润 {v['net']} {doc['unit']}，除以一亿换算。归母净利润和经营现金流已与摘要核对。"))


def financial(stock, reports, docs=()):
    # Use only the latest cumulative period and the same prior-year window.
    current = max(reports,key=lambda x:x['term'])
    def prior(day):
        return str(int(day[:4])-1)+day[4:]
    old = next((x for x in reports if x['term']==prior(current['term']) and
                x['start']==prior(current['start']) and x['unit']==current['unit']),None)
    pair = [current,old] if old else [current]
    sources = [public_source(x) for x in pair]
    refs = [i for i in stock['research']['items'] if i.get('uid') in {x['uid'] for x in pair}
            and i.get('version') in {fingerprint([stock['code'],[x['evidence'] for x in pair[:n]]])
                                     for n in (1,2)}]
    divergent = old and (current['data'][1]-old['data'][1])*(current['data'][2]-old['data'][2])<0
    if divergent:
        title = '归母净利润增长，经营现金流下降' if current['data'][1]>old['data'][1] else '归母净利润下降，经营现金流增长'
        question = alerts.QUESTIONS['financial']
        rule = '两期币种和起止月日相同，按累计金额比较。'
    else:
        title = current['term']+' 累计财报已收录'
        question = '哪些变化值得回到财报原文核实？'
        rule = '最新累计口径已收录。'+('' if old else '缺少同币种、同起止月日的上年同期，不推断趋势。')
    amounts = metrics(pair,[(name,current['data'][i],old['data'][i] if old else None)
                            for i,name in enumerate(('营收','归母净利润','经营现金流'))])
    amounts['unit'] = '亿 '+current['unit']
    net_income(amounts,sources,pair,docs)
    return finding(stock,'财务变化',title,question,rule,sources,refs,metrics=amounts,divergent=bool(divergent),
                   previous=[public_source(y) for y in reversed(current['earlier'])])


def market_change(db, stock, now):
    bars = stock['bars'][-21:]
    if len(bars)<2 or any(not b['acquired'] or datetime.fromisoformat(b['acquired'])>now for b in bars):
        return
    last = bars[-1]
    # Evaluate the existing watch thresholds without consuming notification flags.
    state = dict(rules=alerts.tracker(db,stock['code'])['rules'],flags={})
    facts = alerts.market_facts(db,stock['code'],state,now,None,None)
    if not facts or any(x['date']!=last['date'] for x in facts):
        return
    evidence = []
    for x in facts:
        if any(not b['fetched'] or datetime.fromisoformat(b['fetched'])>now for b in x['inputs']):
            return
        evidence.append(dict(uid=x['kind'],title=x['title'],text=x['text'],source=x['source'],
                             published=x['date'],acquired=x['at'],version=fingerprint(x),
                             formula=x['formula'],inputs=[f"{b['code']} · {b['day']} · 收盘 {b['close']} · {b['volume']} 股"
                                                          for b in x['inputs']]))
    refs = [i for i in stock['research']['items'] if i['title']=='收盘快照' or
            i['title']=='量价变化' and any(x['kind']=='volume' for x in facts)]
    if any(x['kind']=='gap' for x in facts):
        # The discovery uses the previous close, not AI's 20-day benchmark.
        refs = []
    units = dict(price='%',volume=' 倍',gap=' 个百分点')
    title = ' · '.join(f"{x['title']} {x['value']:+.2f}{units[x['kind']]}" for x in facts)
    rule = '按本机不复权日线核对。'+'，'.join(f"{x['title']}阈值 {x['threshold']}{units[x['kind']]}" for x in facts)+'。'
    return finding(stock,'量价变化',title,'如何排除除权或市场共同波动的影响？',rule,evidence,refs)


def followups(stock, db):
    packet = stock['research']
    lead = packet.get('lead')
    if lead:
        refs = [i for i in packet['items'] if i['id'] in lead['refs']]
        # daily_leads() has already checked the audit, security, digest and most recent edition.
        sources = [dict(uid=lead['id'],title=i['title'],text=i['text'],source=i['source'],
                        published=i['date'],acquired=None,version=fingerprint({k:v for k,v in i.items() if k!='id'}))
                   for i in refs]
        if refs:
            brief = db.execute("SELECT created,payload FROM notes WHERE id=? AND kind='brief'",(lead['id'],)).fetchone()
            doc = json.loads(brief['payload'])
            answer = doc['findings'][lead['rank']-1]
            summary = dict(fact=answer['fact'],why=answer['why'],model=doc['model'],created=brief['created'])
            yield finding(stock,'AI 简报',answer['fact'],lead['question'],'来自今日已授权简报，所引原件仍可匹配。',
                          sources,refs,summary=summary,brief=lead['id']+'/'+str(lead['rank']))
    if packet['changed'] and packet['history']:
        old = packet['history'][0]
        refs = packet['items']
        changed = [i for i in refs if i not in old['items']]
        source = dict(uid=old['id'],title='上次研究',text='当前材料集合与上次保存时不同。',source='本机研究记录',
                      published=old['created'],acquired=old['created'],version=fingerprint([old['id'],refs]))
        yield finding(stock,'待复核','上次研判的资料已变化','新材料是否影响原先判断？哪些证据能推翻它？',
                      '本机已保存研究的材料集合变化，不代表原判断已经失效。',[source],changed or refs)


STATE = 'discovery-state-v1'
PREFIX = 'finding:'
ACTIONS = {'read':'已读','later':'稍后','done':'已处理','ignore':'忽略重复','falsePositive':'误报','reset':'未读'}
EMPTY = dict(status='未读',followed=False,revision=0)


def saved(row, practice):
    try:
        doc = json.loads(row['payload'])
        item = doc['item']
        stamp = datetime.fromisoformat(row['created'])
        desk.check(set(doc)=={'item','checksum'} and set(item)=={'code','id','practice','status','followed','revision','updated'}
                   and re.fullmatch('[a-f0-9]{64}',item['id']) and row['id']==PREFIX+item['id']
                   and item['code']==row['code'] and row['kind']==STATE and item['status'] in ACTIONS.values()
                   and type(item['followed']) is bool and type(item['revision']) is int and item['revision']>0
                   and type(item['practice']) is bool and (practice is None or item['practice'] is practice)
                   and stamp.tzinfo and row['created']==item['updated'] and row['asof']==row['created'][:10]
                   and doc['checksum']==fingerprint([STATE,item]),'发现记录或资料区不匹配。')
        store.symbol(item['code'])
        return item
    except (KeyError,TypeError,ValueError,AttributeError,OverflowError) as e:
        raise ValueError('发现记录或资料区不匹配。') from e


def validate_archive(db, practice=None):
    run = db.execute("""SELECT json_extract(payload,'$.record.practice') FROM notes
                        WHERE kind='research-run-v1' LIMIT 1""").fetchone()
    if practice is None and run is not None:
        practice = bool(run[0])
    for row in db.execute("SELECT * FROM notes WHERE kind LIKE 'discovery-%' OR id GLOB 'finding:*'"):
        item = saved(row,practice)
        practice = item['practice']


def update(db, d, items, now):
    action = d.get('change')
    desk.check(type(action) is str and action in (*ACTIONS,'follow','unfollow') and type(d.get('revision')) is int,
               '请核对发现操作。')
    row = next((x for x in items if x['id']==d.get('id')),None)
    desk.check(row and row['revision']==d['revision'],'这条发现已更新，请重新核对。')
    stamp = now.isoformat()
    state = dict(code=row['code'],id=row['id'],practice=d['practice'],status=ACTIONS.get(action,row['status']),
                 followed=action=='follow' if action in ('follow','unfollow') else row['followed'],
                 revision=row['revision']+1,updated=stamp)
    data = dict(item=state,checksum=fingerprint([STATE,state]))
    written = db.execute("""INSERT INTO notes VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        asof=excluded.asof,created=excluded.created,payload=excluded.payload
        WHERE notes.kind=excluded.kind AND notes.code=excluded.code""",
        (PREFIX+row['id'],row['code'],stamp[:10],stamp,STATE,json.dumps(data,ensure_ascii=False)))
    desk.check(written.rowcount==1,'发现记录冲突。')
    from .research_runs import check_capacity, CapacityError
    try:
        check_capacity(db)
    except CapacityError:
        raise ValueError('超出本机备份容量，未保存此次反馈。') from None
    return state


def annotate(db, item, now, health, practice):
    saved_row = db.execute('SELECT * FROM notes WHERE id=?',(PREFIX+item['id'],)).fetchone()
    state = saved(saved_row,practice) if saved_row else EMPTY
    desk.check(state.get('code',item['code'])==item['code'],'发现记录所属证券有误。')
    item.update({k:state[k] for k in EMPTY})
    kind = item['kind']
    source = item['sources'][0]
    age = (now.date()-date.fromisoformat((item['published'] or item['acquired'])[:10])).days
    feed = health.get(item['code'] if kind=='量价变化' else source['source'])
    stale = bool(feed and feed['stale'] or kind=='量价变化' and age>3)
    if feed and feed['stale']:
        freshness = '请核对时效 · 上次成功 '+(feed['good'] or '暂无记录')[:16].replace('T',' ')
    elif kind=='量价变化':
        freshness = '日线截至 '+item['published']
    elif not item['published']:
        freshness = '缺少披露时点，按本机首次收录'
    else:
        freshness = ('当日' if not age else str(age)+' 个自然日前')+('的记录' if kind=='待复核' else '披露')
    level,why = {
        '更正披露':(4,'可能改变此前引用，应先比对旧版。'),
        'AI 简报':(3,'已授权简报的引用仍匹配，结论需要自行验证。'),
        '财务变化':(3,'利润与经营现金流方向相反，尚不能确定回款是主因。') if item.get('divergent') else
                   (2,'先确认报告期及报表口径，再判断变化。'),
        '科目变动':(2,'余额变动需要结合附注和经营规模核实。'),
        '待复核':(3,'新增或换版材料可能影响上次判断。'),
        '公司公告':(2,'正式披露可能改变研究所用的事实。'),
        '关联事件':(1,'仅为潜在线索，尚未验证直接影响。'),
        '量价变化':(2,'达到本机日线阈值，仍需排查市场和除权因素。')
    }[kind]
    if stale:
        level,why = 1,'来源较早，先补查新资料。'+why
    item.update(priority=level,reason=why,freshness=freshness,stale=stale,
                scope=item['market']+' · '+item['name']+' '+item['code'])


def coverage(db, stocks, now):
    rows = wire.health(db)
    for r in rows:
        if not r['good']:
            r['good'] = db.execute("SELECT MAX(created) FROM notes WHERE kind=? AND json_extract(payload,'$.source')=?",
                                   (wire.NOTE,r['name'])).fetchone()[0]
        r['stale'] = bool(r.get('warning') or r['good'] and (now-datetime.fromisoformat(r['good'])).days>3)
    for s in stocks:
        bar = s['bars'][-1]
        latest = db.execute("SELECT count,warning FROM updates WHERE code=? ORDER BY id DESC LIMIT 1",(s['code'],)).fetchone()
        warning = bool(latest and not latest['count'] and latest['warning'])
        rows.append(dict(name=s['name']+' '+s['code'],kind='日线',good=s['fetched'],day=bar['date'],
                         stale=warning or (now.date()-date.fromisoformat(bar['date'])).days>3,code=s['code']))
    return rows


def collect(db, now, practice):
    stocks, _ = store.research_pool(db)
    batch = wire.market(db,now)
    items = []
    for stock in stocks:
        code = stock['code']
        rows = [x for x in wire.company(db,code,now) if not x['uid'].startswith('manual-')]
        accounts = statements.history(db,code,now)
        reports = [x for x in rows if x.get('start')]
        if reports and (now.date()-date.fromisoformat(max(reports,key=lambda x:x['term'])['date'])).days<=120:
            items.append(financial(stock,reports,accounts))
        changed = balance_change(accounts,stock,now)
        if changed:
            items.append(changed)
        related = wire.associate(batch,code,wire.links(db,code,now))
        docs = [x for x in rows if not x.get('start')]+[x for x in related if x['relation']]
        for row in disclosures(stock,docs):
            # A newly received correction to an older event must still be visible.
            when = row['acquired'] if row['kind']=='更正披露' else row['published'] or row['acquired']
            if when and (now.date()-date.fromisoformat(when[:10])).days<=30:
                items.append(row)
        price = market_change(db,stock,now)
        if price:
            items.append(price)
        items.extend(followups(stock,db))
    feeds = coverage(db,stocks,now)
    health = {r.get('code',r['name']):r for r in feeds}
    for item in items:
        annotate(db,item,now,health,practice)
    items.sort(key=lambda x:(x['priority'],x['kind']=='AI 简报',x['published'] or x['acquired'] or '',x['id']),reverse=True)
    return dict(asOf=now.isoformat(),items=items,count=len(stocks),feeds=feeds)


def action(d):
    desk.check(d.get('scene')=='invest' and type(d.get('practice')) is bool and
               d['practice']==getattr(desk.ZONE,'practice',False),'请核对投资资料区。')
    with store.connect() as db:
        write = d['op']=='investDiscoveryFeedback'
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        now = store.clock()
        data = collect(db,now,d['practice'])
        return update(db,d,data['items'],now) if write else data
