"""Daily research desk. Rank locally, send bounded public inputs, freeze cited evidence."""
from datetime import date
import hashlib
import json
import re
import threading

import desk
import engine
import invest_filings as filings
import invest_reading as reading
import invest_store as store

PROMPT = """为 A 股、港股投资者做收盘研究简报。主动挑出最值得进一步核实的 1 至 5 件事，按重要性排序。
重点找新披露与预期不符之处、报表内矛盾或经营风险，使用 PDF 时必须引用对应 PDF 选段。每项仅涉及同一证券。
注意资料日期，旧财报作为背景，禁止写成今天的变化。无新披露可核对异常量价，注明不复权，涨跌不能归因于公告。
事实和疑问中不必写证券代码。不得笼统复述行情或推断缺失信息。"""
IMPACT = re.compile(r'更正|修[订訂]|[违違][约約]|重大|[诉訴][讼訟]|[亏虧][损損]|[减減]持|'
                    r'回[购購]|收[购購]|[关關][联連]|[担擔]保|[风風][险險]|[减減]值|盈利警告|[预預]告')
CAP = 5
GENERATING = threading.Lock()


def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def market(stock):
    rows = stock['bars'][-21:]
    end = rows[-1]
    prev = rows[-2] if len(rows)>1 else None
    move = (end['close']/prev['close']-1)*100 if prev else None
    volume = sum(x['volume'] for x in rows[:-1])/20 if len(rows)==21 else 0
    ratio = end['volume']/volume if volume else None
    text = f"{end['date']} 收盘 {end['close']} {stock['currency']}，成交 {end['volume']} 股，不复权。"
    if prev:
        text += f"前收 {prev['date']} 为 {prev['close']}，变化 {move:+.3f}%。"
    if ratio is not None:
        text += f"成交量为此前 20 期均量的 {ratio:.2f} 倍。"
    return dict(code=stock['code'], name=stock['name'], source='、'.join(sorted({x['provider'] for x in rows})),
                title='收盘日线', date=end['date'], text=text, move=move, ratio=ratio, bars=rows)


def plan(stocks, day, used, cap=CAP):
    candidates = []
    for s in stocks:
        for x in s['library']:
            age = (date.fromisoformat(day)-date.fromisoformat(x['date'])).days
            if not 0 <= age <= (120 if x['report'] else 14):
                continue
            doc = next((d for d in s['filings'] if all(d.get(k)==v for k,v in x.items())),None)
            seen = doc and doc['id'] in used
            tag = '业绩披露' if x['report'] else '重点事项' if IMPACT.search(x['title']) else '近期公告'
            score = (100 if age<=3 else 0)+(40 if x['report'] else 18 if tag=='重点事项' else 0)
            score += max(0,14-age)+s['research']['priority']-(200 if seen else 0)
            candidates.append((score,dict(x,name=s['name'],file=doc['id'] if doc else '',tag=tag,
                                         seen=bool(seen))))
    ordered = sorted(candidates, key=lambda pair:(pair[0],pair[1]['date'],pair[1]['time']), reverse=True)
    # Allow a current announcement and an earnings release per issuer.
    chosen = {}
    for _,x in ordered:
        chosen.setdefault((x['code'],x['report']), x)
    return list(chosen.values())[:cap]


def overview(db, stocks):
    day = store.clock().date().isoformat()
    used, history = set(), []
    for r in db.execute("SELECT * FROM notes WHERE kind='brief' ORDER BY rowid DESC LIMIT 60"):
        doc = json.loads(r['payload'])
        history.append(dict(id=r['id'], day=r['asof'], created=r['created'], count=len(doc['findings']),
                            files=len(doc['files']), model=doc['model'], marketKey=doc.get('marketKey'),
                            scope=doc.get('scope'), automatic=doc.get('automatic',False),
                            snapshot=doc.get('snapshot')))
        used.update(x['id'] for x in doc['files'])
    import invest_schedule
    candidates = plan(stocks,day,used,None)
    return dict(day=day, picks=candidates[:CAP], candidates=candidates, history=history, clock=invest_schedule.status())


def selection(data, scope=None):
    available = {s['code']: s for s in data['stocks']}
    desk.check(available, '请先建立股票池。')
    if scope is None:
        scope = dict(codes=list(available), limit=CAP)
    desk.check(type(scope) is dict and set(scope)=={'codes', 'limit'}, '请重新确认简报范围。')
    codes, limit = scope['codes'], scope['limit']
    desk.check(type(codes) is list and 0 < len(codes) <= store.MAX_STOCKS
               and all(type(k) is str and k in available for k in codes) and len(set(codes))==len(codes),
               '范围为空、重复或证券已移出，请重新选择。')
    desk.check(type(limit) is int and 0 <= limit <= CAP, '原件上限应在 0 到 5 之间。')
    return dict(codes=sorted(codes), limit=limit)


def selected(data, scope=None):
    policy = selection(data, scope)
    codes = policy['codes']
    daily = data['daily']
    stocks = sorted((s for s in data['stocks'] if s['code'] in codes), key=lambda s:s['code'])
    picks = [x for x in daily.get('candidates',daily['picks']) if x['code'] in codes][:policy['limit']]
    return policy, stocks, picks


def prepare(scope=None, guard=None):
    _, _, picks = selected(store.snapshot(), scope)
    failed = []
    for x in picks:
        if guard:
            guard()
        try:
            filings.collect(x['code'], x['uid'])
        except (ValueError, OSError):
            failed.append(x['uid'])
    return dict(failed=failed)


def packet(data, scope=None):
    policy, stocks, picks = selected(data, scope)
    daily = data['daily']
    items, files, missing = [], [], []
    for stock in stocks:
        items.append(dict(market(stock),id='M'+str(len(items)+1)))
    desk.check(items,'请先建立股票池。')
    market_key = fingerprint(items)
    for x in picks:
        if not x['file']:
            missing.append(x)
            continue
        try:
            doc = filings.read(x['file'])
            desk.check(doc['code']==x['code'] and doc['uid']==x['uid'], '文件来源不符。')
            parts, coverage = reading.excerpts(doc, limit=2350)
        except (OSError, ValueError):
            missing.append(x)
            continue
        files.append(dict(doc, coverage=coverage))
        for p in parts:
            items.append(dict(p, id='D'+str(len(items)+1), code=x['code'], name=x['name'], title=x['title'],
                              date=x['date'], source=x['source'], file=doc['id'], digest=doc['digest'], url=doc['url']))
    return dict(day=daily['day'], pool=len(stocks), scope=policy, items=items, files=files, missing=missing, marketKey=market_key)


def compose(data, scope=None):
    bundle = packet(data, scope)
    material = [{k:x[k] for k in ('id','code','name','title','date','text','page','ocr') if k in x}
                for x in bundle['items']]
    prompt = PROMPT+reading.FORMAT+'\n'+json.dumps(dict(day=bundle['day'],evidence=material),
                                                    ensure_ascii=False,separators=(',',':'))
    ctx = dict(op='investBrief',scene='invest',practice=getattr(desk.ZONE,'practice',False),
               snapshot=fingerprint(bundle))
    return bundle, prompt, ctx


def duplicate(day, snapshot):
    with store.connect() as db:
        for ident, payload in db.execute("SELECT id,payload FROM notes WHERE kind='brief' AND asof=?", (day,)):
            if json.loads(payload).get('snapshot')==snapshot:
                return ident


def generate(prepared, ticket, automatic=False, reserve=None):
    desk.check(GENERATING.acquire(False), '正在生成简报，请稍后查看历史。')
    try:
        return _generate(prepared,ticket,automatic,reserve)
    finally:
        GENERATING.release()


def _generate(prepared, ticket, automatic, reserve):
    bundle, prompt, ctx = prepared
    desk.check(not duplicate(bundle['day'],ctx['snapshot']), '相同资料已有简报，请打开今日存档。')
    if reserve:
        reserve()
    trace = {}
    reply = engine.generate(prompt, ticket=ticket, context=ctx, trace=trace)
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        desk.check(fingerprint(packet(store.snapshot(),bundle['scope']))==ctx['snapshot'],
                   '行情、原件或候选范围发生变化，已放弃过期简报。请重新预览。')
        return save(db,bundle,reply,ctx,trace,automatic)


def save(db,bundle,reply,ctx,trace,automatic):
    rows, rejected = reading.parse(reply, bundle['items'], maximum=5, daily=True)
    cited = {k for row in rows for k in row['refs']}
    compact = [x for x in bundle['items'] if x['id'] in cited]
    doc = dict(bundle, model=trace.get('model','DSH'), findings=rows, items=compact, rejected=rejected,
               automatic=automatic, incomplete=ctx.get('incomplete',[]), snapshot=ctx['snapshot'],
               audit=reading.audit(compact,rows))
    ident, created = desk.uid(), store.clock().isoformat()
    db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
               (ident,bundle['items'][0]['code'],doc['day'],created,'brief',json.dumps(doc,ensure_ascii=False)))
    return dict(doc, id=ident, created=created)


def action(d):
    if d['op']=='investBriefPrepare':
        return prepare(d.get('scope'))
    if d['op']=='investBriefOpen':
        with store.connect() as db:
            r = db.execute("SELECT * FROM notes WHERE kind='brief' AND id=?", (desk.ident(d.get('id')),)).fetchone()
        desk.check(r,'找不到该期简报。')
        doc = dict(json.loads(r['payload']),id=r['id'],created=r['created'])
        desk.check('audit' not in doc or reading.audited(doc),'简报证据或发现记录已变化，请核对备份。')
        return doc
    prepared = compose(store.snapshot(), d.get('scope'))
    if d['op']=='investBriefPreview':
        bundle, prompt, ctx = prepared
        existing = duplicate(bundle['day'],ctx['snapshot'])
        result = dict(prompt=prompt, files=bundle['files'], missing=bundle['missing'], scope=bundle['scope'])
        return dict(result, existing=existing) if existing else dict(result, **engine.preview(prompt,ctx))
    return generate(prepared, d.get('ticket'))
