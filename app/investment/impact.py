"""Point-in-time public event windows and private, issuer-scoped lines of inquiry."""
from collections import defaultdict
from datetime import datetime, timedelta
from itertools import islice
import json
import re

import desk
import invest_store as store
from . import CN, fingerprint, wire

# Only these public labels and competing explanations may leave the local evidence join.
PATHS = {
    '营业收入': ('需求或订单变化 → 确认收入', '核实交付与确认时点', '订单可能取消或已提前确认'),
    '归母净利润': ('成本与售价 → 盈利空间', '核实成本传导和毛利率', '一次性损益可能掩盖经营变化'),
    '经营现金流': ('销售结算 → 回款质量', '核对应收账龄和合同负债', '收付款节奏可能只在季末错位'),
    '项目投产': ('建设进度 → 可用产能', '核对验收时间和实际产量', '试运行未必能实现量产'),
    '分红': ('分配方案 → 实际派息', '核对批准、登记与到账', '特别分红可能难以持续'),
    '回购': ('回购安排 → 净股本', '核对实际回购与注销', '新增发行可能抵消注销'),
    '股权变动': ('股权变化 → 持股比例', '核对变动后总股本', '分母变化也会改变持股比例'),
    '债务': ('融资成本 → 偿债压力', '核对重定价日及到期结构', '固定利率或套保可能隔离冲击'),
    '诉讼': ('争议事项 → 或有负债', '核对诉讼阶段及计提范围', '诉求金额并不等同于实际损失'),
    '价格与成交量': ('同期波动 → 相对市场变化', '核对基准及除权日', '市场共振或除权也会引起波动'),
    '其他': ('公开线索 → 影响待定', '核对适用主体和生效范围', '该事项可能与上市主体无关'),
}
CHANNELS = {
    '营业收入':'订单|訂單|营收|營收|销量|銷量|销售额|銷售額|消费需求|营业收入|營業收入',
    '归母净利润':'原材料价格|原材料價格|毛利|利润|利潤|成本上升|盈利',
    '经营现金流':'应收账|應收賬|回款|现金流|現金流',
    '债务':'利率|加息|降息|減息|减息|违约|違約|偿债|償債|融资成本',
    '项目投产':'投产|投產|量产|量產|扩产|擴產|产线|產線|项目延期|項目延期',
}
BACKGROUND = re.compile('行业|行業|全國|全国|产业|產業|整体|整體|市场|市場|政策|宏观|宏觀|央行|金管局|加息|降息|减息|減息')


def channels(doc):
    from .personal_daily import TOPIC
    text = doc['title']+' '+doc['text']
    return [t for t in PATHS if t!='其他' and re.search(CHANNELS.get(t,TOPIC[t]),text)] or ['其他']


def leads(db,code,now,batch,held,ideas):
    """At most two contextual leads. A topic match is never an issuer disclosure."""
    from .relevance import CODE, item
    since = (now-timedelta(days=30)).date().isoformat()
    related,context = [],[]
    for x in wire.associate(batch,code,wire.links(db,code,now)):
        changed = x['evidence']['revision']>1
        at = x['evidence']['visible']
        if (at[:10] if changed else x['date'])<since:
            continue
        if not x['relation'] and (not held or not ideas):
            continue
        topics = channels(x)
        if not x['relation']:
            if not any(t['topic']!='其他' and t['topic'] in topics for t in ideas):
                continue
            # A story explicitly about a different listed issuer needs an explicit local link.
            text = x['title']+' '+x['text']
            if CODE.search(text.upper()) or (x['channel'] not in ('宏观','政策','行业') and not BACKGROUND.search(text)):
                continue
        relation = x['relation'] or '仅持仓主题相关'
        doc = {k:v for k,v in x.items() if k not in ('earlier','relation','linked')}
        cited = [dict(doc,code=code)]
        if changed and x['earlier']:
            cited.append(dict(x['earlier'][-1],code=code))
        group = related if x['relation'] else context
        group.append(item(code,'news',x['evidence']['version'],x['title'],at,
                     (44 if x['relation'] else 9)+(25 if changed else 0),cited,changed=changed,
                     wire=True,paths=topics,association=relation,linked=x.get('linked'),
                     basis=relation+(' · 同源更新' if changed else '')+' · 待核本股适用性'))
    for rows,cap in ((related,24),(context,2)):
        rows.sort(key=lambda r:(r['at'] if r['changed'] else r['evidence'][0]['date'],r['at']),reverse=True)
        yield from rows[:cap]


def consolidate(cards):
    """Keep issuer originals and corrections. Suppress secondary copies as separate budget items."""
    by_code = defaultdict(list)
    for card in cards:
        if card['kind'] in ('event','news'):
            by_code[card['code']].append(card)
    skip = set()
    for rows in by_code.values():
        if not any(x['kind']=='news' for x in rows):
            continue
        idx = {x['evidence'][0]['uid']:x for x in rows}
        docs = [dict(x['evidence'][0],relation='关联',channel=x['kind'],earlier=x['evidence'][1:])
                for x in rows]
        for g in wire.groups(docs):
            lead = idx[g['id']]
            for x in g['members']:
                card = idx[x['uid']]
                if card is lead or card['kind']!='news' or card['changed'] or wire.FIX.search(x['title']):
                    continue
                lead.setdefault('copies',[]).append(card['evidence'][0])
                skip.add(card['id'])
    return [c for c in cards if c['id'] not in skip]


def connect(cards,checks,book):
    """Resolve private evidence per issuer *after* preferences and original-page validation."""
    by_topic = defaultdict(list)
    for check in checks:
        by_topic[check['code'],check['idea']['topic']].append(check)
    linked = defaultdict(list)
    for c in cards:
        if c['kind'] not in ('news','event','report') or not c.get('key'):
            continue
        event = c['evidence'][0]
        themes = c.get('paths') or list(c.get('verified',{})) or c['topics']
        matches = [t for t in c['theses'] if t['topic'] in themes and t['topic']!='其他']
        topic = matches[0]['topic'] if matches else themes[0]
        paths,proofs = [],[]
        for t in matches:
            initial = book['theses'][t['id']][0]
            paths.append(dict(id=t['id'],version=t['version'],initial=initial['logic'],at=initial['at'],topic=t['topic']))
            for row in by_topic[c['code'],t['topic']]:
                if row['idea']['id']!=t['id']:
                    continue
                for fact in row['facts']:
                    refs = fact['refs']
                    if not refs or not all(r['code']==c['code'] and r.get('digest') and r.get('page') for r in refs):
                        continue
                    if not c.get('wire') and refs[0]['version']!=event['evidence']['version']:
                        continue
                    proofs.append(dict(check=row['id'],topic=t['topic'],at=fact['at'],state=fact['state'],
                        reason=fact['reason'],counter=fact['counter'],refs=refs,idea=t['id']))
        proofs.sort(key=lambda x:(x['state'] in ('削弱','分歧'),bool(x['counter']),x['at']),reverse=True)
        plan = dict(topic=topic,version=event['evidence']['version'],ideas=paths,proofs=proofs[:4],
                    scenarios={t:list(PATHS[t]) for t in themes})
        if c.get('wire'):
            if matches:
                c['score'] += 28 if c['association']=='仅持仓主题相关' else 64
                c['reasons'].append('命中原判断 · '+topic)
            if proofs:
                c['score'] += 35 if proofs[0]['state'] in ('分歧','削弱') else 15
                c['reasons'].append('有同主题本股原页')
            c['headline'] = topic+'待核 · '+c['title']
            linked[c['key']].append(c)
        c['path'] = plan
    for same in linked.values():
        for c in same:
            c['path']['others'] = [dict(code=x['code'],card=x['id'],proofs=len(x['path']['proofs']))
                                   for x in same if x['code']!=c['code']]


def offer(card,ref):
    """Share only fixed alternatives derived from the public story, identical across companies."""
    topics = card['paths']
    return dict(kind='公开事件线索',topics=topics,paths={f'{ref}.P{i}':dict(topic=t,route=PATHS[t][0],
                test=PATHS[t][1],alternative=PATHS[t][2]) for i,t in enumerate(topics,1)})


def prices(db,code,day,until):
    start = str(datetime.fromisoformat(day).date()-timedelta(days=30))
    end = min(until.date(),datetime.fromisoformat(day).date()+timedelta(days=55)).isoformat()
    out = {}
    for row in db.execute("""SELECT * FROM notes WHERE code=? AND kind='price-revision'
                           AND asof BETWEEN ? AND ? ORDER BY rowid""",(code,start,end)):
        x = store.price_revision(row)
        if x['acquired']<=until.isoformat():
            out[x['date']] = x
    for row in db.execute("""SELECT day AS date,close,provider,fetched AS acquired FROM prices
                           WHERE code=? AND day BETWEEN ? AND ? AND fetched<=?""",(code,start,end,until.isoformat())):
        out[row['date']] = dict(row)
    close = '16:00' if code.endswith('.HK') else '15:00'
    return {d:dict(date=d,close=x['close'],source=x['provider'],acquired=x['acquired'])
            for d,x in sorted(out.items()) if d+'T'+close<=until.isoformat()[:16]}


def window(db,code,anchor,until):
    """Observed, unadjusted closes only. No carry forward and no retrospective peer selection."""
    ref = 'HSI.HK' if code.endswith('.HK') else '000300.SH'
    result = dict(benchmark=ref,points=[])
    close = '16:00' if code.endswith('.HK') else '15:00'
    day = anchor[:10]
    stock = prices(db,code,day,until)
    bench = prices(db,ref,day,until)
    dates = list(stock)
    index = next((i for i,d in enumerate(dates) if d+'T'+close>anchor[:16]),0)
    if index<1 or (datetime.fromisoformat(dates[index])-datetime.fromisoformat(dates[index-1])).days>10:
        return result
    use = dates[index-1:index+21]
    aligned = all(d in bench for d in use)
    for i,d in enumerate(use):
        delta = (stock[d]['close']/stock[use[0]]['close']-1)*100
        benchmark = (bench[d]['close']/bench[use[0]]['close']-1)*100 if aligned else None
        result['points'].append(dict(day=d,step=i-1,stock=stock[d],index=bench[d] if aligned else None,
            change=delta,market=benchmark,gap=delta-benchmark if aligned else None))
    return result


def moment(x):
    m = x['evidence']
    if m['revision']>1 or not m['published']:
        return m['visible']
    if m['precision']=='date':
        return (datetime.fromisoformat(m['published']).replace(tzinfo=CN)+timedelta(days=1)).isoformat()
    return datetime.fromisoformat(m['published']).replace(tzinfo=CN).isoformat()


def event_window(d):
    code = d.get('code')
    store.symbol(code)
    uid,version = desk.clean(d.get('uid'),120),desk.clean(d.get('version'),64)
    now = store.clock()
    until = datetime.fromisoformat(desk.clean(d['until'],40)) if d.get('until') else now
    desk.check(until.tzinfo and until<=now and d.get('mode') in ('then','latest'),'请核对回放范围。')
    until = until.astimezone(CN)
    with store.connect() as db:
        db.execute('BEGIN')
        desk.check(db.execute("SELECT 1 FROM instruments WHERE active=1 AND kind='stock' AND code=?",
                              (code,)).fetchone(),'标的已归档。')
        if uid.startswith('wire-'):
            row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(wire.NOTE,uid)).fetchone()
            series = wire.versions(row) if row else []
        else:
            row = db.execute('SELECT payload FROM events WHERE code=? AND ident=?',(code,uid)).fetchone()
            series = store.event_versions(code,uid,json.loads(row[0])) if row else []
        target = next((x for x in series if x['evidence']['version']==version),None)
        seen = target and target['evidence']['visible']
        desk.check(seen and seen<=until.isoformat(),'此版本在所选时点不可见，请核对收录时间。')
        if d['mode']=='then':
            until = datetime.fromisoformat(seen)
        docs = list(islice(wire.company(db,code,until),300))
        linked = wire.links(db,code,until)
        batch = wire.market(db,until)
        # Two imports may share the same second. Preserve the exact edition selected by the user.
        if d['mode']=='then':
            selected = dict(target,earlier=[],channel=target['kind'],relation='本股材料')
            if uid.startswith('wire-'):
                batch = [selected]+[x for x in batch if x['uid']!=uid]
            else:
                docs = [selected]+[x for x in docs if x['uid']!=uid]
        news = list(wire.associate(batch,code,linked))
        docs += [x for x in news if x['relation']]
        eligible = not uid.startswith('wire-') or any(x['uid']==uid and x['relation'] and
            x['evidence']['version']==version for x in news)
        anchor = moment(target)
        graph = window(db,code,anchor,until) if eligible and not target.get('start') else dict(points=[])
        stop = graph['points'][6]['day'] if len(graph['points'])>6 else min(
            until.date(),datetime.fromisoformat(anchor).date()+timedelta(days=8)).isoformat()
        series = [dict(x,at=moment(x)) for x in docs if moment(x) and
                  (datetime.fromisoformat(anchor)-timedelta(days=30)).date().isoformat()<=moment(x)[:10]<=stop]
        groups = wire.groups(series)
        events = []
        for g in groups:
            current = any(z['uid']==uid and z['evidence']['version']==version for z in g['members'])
            x = next(z for z in g['members'] if z['uid']==(uid if current else g['id']))
            events.append(dict(id=x['uid'],at=x['at'],title=x['title'],source=x['source'],url=x.get('url'),
                version=x['evidence']['version'],visible=x['evidence']['visible'],selected=current,
                overlap=not current and x['at'][:10]>=anchor[:10],count=len(g['members'])))
        events.sort(key=lambda x:x['at'])
        return dict(code=code,mode=d['mode'],asOf=until.isoformat(),target=target,anchor=anchor,stop=stop,
                    related=eligible,events=events,graph=graph,overlap=sum(x['overlap'] for x in events),
                    routes=[dict(topic=t,path=PATHS[t]) for t in channels(target)])
