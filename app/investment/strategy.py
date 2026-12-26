"""INV-27. Deterministic strategies on frozen close signals, with INV-26 opening execution."""
from bisect import bisect_left, bisect_right
from copy import deepcopy
from decimal import Decimal as D
from hashlib import sha256
import json
from pathlib import Path

from desk import check
import invest_store as store
from . import fingerprint, matching, samples, statements, valuation

KIND = 'strategy-run-v1'
MODEL = 'close-auction-v1'
FACTORS = {
    'momentum': dict(name='动量', direction=1, formula='调整后末收盘 ÷ 调整后首收盘 − 1', source='冻结回看窗口'),
    'volatility': dict(name='低波', direction=-1, formula='调整后日收益率的总体标准差', source='冻结回看窗口'),
    'quality': dict(name='质量 · 归母利润率', direction=1, formula='年报归母净利润 ÷ 正营业收入', source='同版完整年报利润表'),
    'value': dict(name='价值 · 年报盈利收益率', direction=1, formula='年报归母净利润 ÷（原收盘 × 股数 × 汇率）',
                  source='年报利润表、已披露股本与汇率')
}
LIMITS = [
    '两组均按因子逐对比较，同分按代码。种子仅留档，无随机抽样。事后调参仍有回看偏差。',
    '年报最长 550 天。允许亏损，未做行业中性化。启用的因子缺失时暂停该期排名。',
    '初始空仓，前收限价，按目标金额向下取整。只用申报前现金，卖出回款下期可用。整笔撮合，未还原真实排队。',
    '权益按未复权收盘估值。持股调出、停牌缺价或除权待核时截断两组，不补价、不假设清仓。',
    '基准按收盘对收盘计算，不含交易成本。毛收益为同一批成交加回成本。样本外延续仓位，未自动选参。',
    '虚拟资金和模拟记录随行情库明文备份。历史成分和公告覆盖仍须核验。'
]
SIDES = ('base','trial')
ZERO = matching.ZERO


def code_version():
    # Bundles need no Git checkout. Bind runs to the actual local implementations.
    root = Path(__file__).parent
    files = [Path(__file__),root/'__init__.py'] + [
        Path(m.__file__) for m in (matching,samples,statements,valuation,store)]
    return fingerprint({p.name:sha256(p.read_bytes()).hexdigest() for p in files})


def integer(x,low,high):
    return type(x) is int and low<=x<=high


def parameters(raw):
    check(isinstance(raw,dict) and set(raw)=={'samples','base','trial','fees','capital','benchmark','test','seed'},
          '策略配置字段不完整或含未知字段。')
    ids = raw['samples']
    check(isinstance(ids,list) and 1<=len(ids)<=50 and all(isinstance(i,str) and len(i)==64 for i in ids)
          and len(set(ids))==len(ids),'请选择 1–50 份不同的冻结截面。')
    check(integer(raw['test'],1,99) and integer(raw['seed'],0,2147483647)
          and raw['benchmark'] in ('equal','index'),'请检查样本外比例、种子和基准。')
    for key in SIDES:
        spec = raw[key]
        fields = {'hold','cap','step'}
        if key=='trial':
            fields.add('weights')
        check(isinstance(spec,dict) and set(spec)==fields and integer(spec['hold'],1,20)
              and integer(spec['cap'],1,100) and integer(spec['step'],1,250),'请核对持股数、单股上限和再平衡间隔。')
    weights = raw['trial']['weights']
    check(isinstance(weights,dict) and set(weights)==set(FACTORS)
          and all(integer(v,0,100) for v in weights.values()) and sum(weights.values())==100,
          '因子仅限字典内四项，权重须为非负整数且合计 100%。')
    fees = raw['fees']
    check(isinstance(fees,dict) and set(fees)=={'commission','minimum','slip','participation'}
          and integer(fees['participation'],1,100),'请核对费率和竞价参与率。')
    capital = matching.number(raw['capital'],2,10**12)
    check(capital>0,'请填写正的虚拟本金。')
    return dict(deepcopy(raw),capital=str(matching.cents(capital)),fees=dict(
        commission=format(matching.number(fees['commission'],3,100).normalize(),'f'),
        minimum=str(matching.cents(matching.number(fees['minimum'],2,10000))),
        slip=format(matching.number(fees['slip'],3,500).normalize(),'f'),participation=fees['participation']))


def financial(db,code,signal,price,weights):
    """Annual income only. INV-18's day-end acquisition filter alone is too coarse here."""
    cut = samples.stamp(signal)
    day = signal[:10]
    hk = code.endswith('.HK')
    raw = valuation.inputs(db,code) if hk or weights['value'] else {}

    def known(kind,dt,unit=''):
        return next((x for x in reversed(raw.get((kind,dt,unit),[]))
                     if dt<=day and x['published']<day and x['seen']<=signal),None)

    proof,values = {},{}
    try:
        annual = {}
        for latest in statements.history(db,code,cut):
            term = latest['term']
            release = known('release',term) if hk else None
            for row in [latest]+latest['earlier'][::-1]:
                published = (release and release['published']) if hk else max(row['dates'][0] or [],default=None)
                if published and term<=published<day:
                    annual[term] = dict(row,published=published,release=release)
                    break
        doc, = valuation.denominator(annual,'annual',day)
        unit = doc['unit']
        proof = {k:doc[k] for k in ('term','start','unit','published','seen','version','revision','release','standard')}
        schema = statements.schema(code)
        fields = ['parent']+(['sales'] if weights['quality'] else [])
        proof['fields'] = {f:dict(column=schema[f]['column'],value=doc['values'].get(f)) for f in fields}
        check(doc['values'].get('parent') is not None,'年报缺归母净利润')
        profit = D(str(doc['values']['parent']))
        if weights['quality']:
            sales = doc['values'].get('sales')
            check(sales is not None and sales>0,'年报营业收入缺失或非正')
            values['quality'] = float(profit/D(str(sales)))
        if weights['value']:
            dates = sorted((k[1] for k in raw if k[0]=='capital' and k[1]<=day),reverse=True)
            cap = proof['capital'] = next((r for r in (known('capital',dt) for dt in dates) if r),None)
            check(cap and not cap['multi'],'股本缺失或存在多类别股份')
            check(not hk or valuation.later(cap['date'],65)>=day,'港股月报股本超过 65 天')
            rate = D(1)
            if unit!=('HKD' if hk else 'CNY'):
                check(hk,'暂不支持该报表币种')
                fx = proof['fx'] = next((r for r in (known('fx',valuation.later(day,-j),unit)
                                                      for j in range(8)) if r),None)
                check(fx,'缺七天内可见的汇率')
                rate = D(str(fx['value']))
            amount = D(str(price))*cap['value']*rate
            proof['marketCap'] = str(amount)
            values['value'] = float(profit/amount)
        if not all(statements.valid(v) for v in values.values()):
            return {},proof,'因子超出数值范围'
    except ValueError as exc:
        return values,proof,str(exc)
    return values,proof,''


def scores(rows,weights):
    result = dict.fromkeys(rows,0)
    for k,w in weights.items():
        if not w:
            continue
        ordered = sorted(x[k] for x in rows.values())
        for code,x in rows.items():
            # Pairwise wins minus losses. Equal observations contribute exactly zero.
            wins = bisect_left(ordered,x[k])
            losses = len(ordered)-bisect_right(ordered,x[k])
            result[code] += w*FACTORS[k]['direction']*(wins-losses)
    return result, sorted(rows,key=lambda c:(-result[c],c))


def factors(db,sample,base,trial):
    entries,values,issues = {},{},[]
    for row in sample['rows']:
        if not row['signal']:
            continue
        code = row['code']
        bar = row['bars'][-1]
        check(bar['date']==sample['until'][:10] and bar['acquired']<=sample['until'],'原价与冻结时点不一致。')
        fields = values[code] = samples.price_signal(row['bars'])
        check(fields==row['signal'],'动量或波动率与冻结信号不一致。')
        entry = entries[code] = dict(close=str(bar['close']),bar=bar['version'],values=fields)
        if trial['quality'] or trial['value']:
            extra,proof,issue = financial(db,code,sample['until'],bar['close'],trial)
            entry['financial'] = proof
            fields.update(extra)
            if issue:
                entry['issue'] = issue
                issues.append(code+' '+issue)
    base_points,baseline = scores(values,base)
    check(baseline==sample['ranked'],'动量低波结果与冻结排名不一致，已停止。')
    points,ranked = ({},[]) if issues else scores(values,trial)
    return dict(entries=entries,base=baseline,trial=ranked,basePoints=base_points,trialPoints=points,issues=issues)


def load_samples(db,ids,now):
    snapshots = []
    size = 0
    for uid in ids:
        s = matching.frozen(db,uid)
        check(s['until']<=now.isoformat(),'不能读取未来信号。')
        if snapshots:
            prev = snapshots[-1]
            check(all(s[k]==prev[k] for k in ('market','pool','span','weight')),
                  '请选择同市场、同池、同回看期和同动量权重的留档。')
            check(prev['until'][:10]<s['until'][:10],'冻结样本须逐日递增，每日只选一个版本。')
        size += len(store.encoded(s))
        check(size<=32_000_000,'冻结样本合计超过 32 MB，请缩短区间。')
        snapshots.append(s)
    return snapshots


def closes(s):
    return {r['code']:D(str(r['bars'][-1]['close'])) for r in s['rows'] if r['signal']}


def money(value):
    return str(matching.cents(value))


def ratio(value):
    return round(float(value),12)


def buy_size(rule,price,budget,fees):
    # Seek the largest admissible quantity including costs without learning the auction result.
    minimum,step = rule['minimum'],rule['step']
    lo,hi = -1,(int(budget/price)-minimum)//step
    while lo<hi:
        mid = (lo+hi+1)//2
        net = matching.costs(rule,fees,'buy',price,minimum+mid*step)['net']
        if -D(net)<=budget:
            lo = mid
        else:
            hi = mid-1
    return minimum+lo*step if lo>=0 else 0


def plan_orders(ev,s,submit,account,ranked,config,fees):
    """Size at the frozen close using only terms available at submission. No next-day bars."""
    prices = closes(s)
    holdings = account['positions']
    chosen = ranked[:config['hold']]
    free = D(account['cash'])
    target = D(account['equity'])*min(D(config['cap'])/100,D(1)/len(chosen))
    plans,orders = [],[]
    step = dict(selected=chosen,target=money(target),plans=plans)
    for code in sorted(set(holdings)-set(chosen))+chosen:
        qty = holdings.get(code,0)
        price = prices[code]
        goal = target if code in chosen else ZERO
        delta = goal-qty*price
        plan = dict(code=code,prior=qty,limit=str(price),target=money(goal),free=money(free))
        plans.append(plan)
        if not delta:
            plan['skip'] = '已达到目标'
            continue
        terms = plan['terms'] = ev.at('terms',code,submit)
        policy = terms and matching.rules(code,submit[:10],terms['value'])
        if not policy:
            step['error'] = code+' 申报前缺当日交易参数或规则不支持'
            return step
        if delta>0:
            side = 'buy'
            amount = buy_size(policy,price,min(delta,free),fees)
            if not amount:
                plan['skip'] = '目标差额或可用现金不足起报量及费用'
                continue
        else:
            side = 'sell'
            unit = policy['step']
            amount = min(qty,int(-delta/price)//unit*unit)
            if not goal:
                amount = qty
            if not amount or (amount<policy['minimum'] and amount!=qty):
                plan['skip'] = '目标差额不足起报量'
                continue
        if amount>10**9:
            step['error'] = code+' 委托量超过模拟上限'
            return step
        plan['order'] = len(orders)+1
        orders.append(dict(code=code,side=side,qty=amount,limit=str(price)))
        if side=='buy':
            free += D(matching.costs(policy,fees,side,price,amount)['net'])
    step['orders'] = orders
    return step


def execute(db,ev,s,submit,account,ranked,config,fees,now):
    step = plan_orders(ev,s,submit,account,ranked,config,fees)
    orders = step.pop('orders',[])
    holdings = account['positions']
    if orders:
        check(len(orders)<=50 and len(holdings)<=50,'超过单次撮合容量，请缩小持仓数。')
        packet = matching.parameters(dict(fees,capital=account['cash'],positions=holdings,orders=orders),s)
        report = step['match'] = matching.replay(db,s,packet,now,evidence=ev)
        for trade in report['orders']:
            if trade['result'] in ('pending','calendar','terms','reference','changed','noPrint','badPrint',
                                   'unsupported','action','status','market','outside','tick','band'):
                step['error'] = trade['code']+' '+trade['reason']
                break
    return step


def mark(prior,current,codes):
    # Require a real unadjusted close on both sides. A survivor-only intersection is invalid.
    previous = closes(prior)
    rows = {r['code']:r for r in current['rows'] if r['signal']}
    marked = {}
    for code in codes:
        row = rows.get(code)
        check(row and code in previous,code+' 调出、停牌或收盘缺失，不能移除持仓或补价')
        old,bar = row['bars'][-2:]
        check(old['date']==prior['until'][:10] and D(str(old['close']))==previous[code],
              code+' 前收与上一冻结版本不符')
        check(not any(a['date']==bar['date'] and a['value']!='none' for a in row['actions']),
              code+' 本期含公司行动，须核对股数与权益')
        marked[code] = D(str(bar['close']))
    return marked


def settle(account,step,s,nxt):
    report = step.get('match')
    holdings = {c:x['shares'] for c,x in report['positions'].items() if x['shares']} if report else account['positions']
    cash = report['cash'] if report else account['cash']
    marked = mark(s,nxt,holdings)
    equity = matching.cents(D(cash)+sum(q*marked[c] for c,q in holdings.items()))
    check(equity>0,'权益为零，停止计算。')
    trades = report['orders'] if report else []
    filled = [t for t in trades if t['result']=='filled']
    turnover = sum((D(t['gross']) for t in filled),ZERO)/D(account['equity'])
    return dict(cash=cash,positions=holdings,equity=str(equity),turnover=ratio(turnover),
                costs=report['fees'] if report else '0.00',orders=len(trades),filled=len(filled))


def reference(db,s,nxt,mode):
    if mode=='equal':
        start = closes(s)
        end = mark(s,nxt,s['ranked'])
        change = sum(end[c]/start[c] for c in s['ranked'])/len(end)
        return dict(factor=ratio(change),count=len(end))
    code = 'HSI.HK' if s['market']=='HK' else '000300.SH'
    points = []
    for snap in (s,nxt):
        date = snap['until'][:10]
        bar = samples.prices(db,code,date,date,samples.stamp(snap['until'])).get(date)
        close = snap['calendar'][-1]['sessions'][-1][1]
        check(bar and bar['acquired']>=date+'T'+close+':00+08:00',code+' '+date+' 无当时已收录的指数收盘')
        points.append({k:bar[k] for k in ('date','close','provider','acquired','version')})
    return dict(factor=ratio(D(str(points[1]['close']))/D(str(points[0]['close']))),code=code,points=points)


def metrics(points,key,start,stop):
    book = points[start][key]
    initial = peak = D(book['equity'])
    drawdown = fees = ZERO
    turnover = 0
    filled = orders = 0
    for p in points[start+1:stop+1]:
        x = p[key]
        equity = D(x['equity'])
        peak = max(peak,equity)
        drawdown = min(drawdown,equity/peak-1)
        fees += D(x['costs'])
        filled += x['filled']
        orders += x['orders']
        turnover += x['turnover']
    return dict(net=ratio(equity/initial-1),gross=ratio((equity+fees)/initial-1),fees=money(fees),
                drawdown=ratio(drawdown),turnover=ratio(turnover),filled=filled,orders=orders,
                fillRate=ratio(filled/orders) if orders else None)


def periods(points,split):
    result = {}
    last = len(points)-1
    for name,start,stop in [('all',0,last),('inside',0,min(last,split)),('outside',split,last)]:
        if start>=stop:
            continue
        values = {key:metrics(points,key,start,stop) for key in SIDES}
        ref = D(1)
        for point in points[start+1:stop+1]:
            if 'factor' not in point['reference']:
                ref = None
                break
            ref *= D(str(point['reference']['factor']))
        bench = ratio(ref-1) if ref is not None else None
        for x in values.values():
            x['excess'] = ratio(x['net']-bench) if bench is not None else None
        result[name] = dict(values,start=points[start]['day'],end=points[stop]['day'],days=stop-start,
                            benchmark=bench,difference=ratio(values['trial']['net']-values['base']['net']))
    return result


def link(ev,s,nxt):
    path,submit,reason = ev.session(s['until'])
    check(not reason,reason[1] if reason else '')
    check(submit[:10]==nxt['until'][:10],'缺少下一开市日 '+submit[:10]+' 的冻结截面，不能跳日。')
    calendar = {x['date']:x['value'] for x in nxt['calendar']}
    check(all(calendar.get(x['date'])==x['value'] for x in path),'申报与收盘日历冲突。')
    return path,submit


def data_version(ids,steps,points):
    # Track only source versions. A change to fees, weights or scores is not a data revision.
    versions = set()
    def collect(x):
        if isinstance(x,dict):
            for k,v in x.items():
                if k=='version':
                    versions.add(v)
                else:
                    collect(v)
        elif isinstance(x,list):
            for v in x:
                collect(v)
    collect(steps)
    collect(points)
    return fingerprint([ids,sorted(versions)])


def run(db,raw,now):
    config = parameters(raw)
    snapshots = load_samples(db,config['samples'],now)
    first = snapshots[0]
    header = {k:first[k] for k in ('market','pool','span','weight')}
    header.update(model=MODEL,code=code_version(),rules=matching.KIND,dictionary=deepcopy(FACTORS),
                  dictionaryVersion=fingerprint(FACTORS))
    weight = first['weight']
    weights = dict(base=dict(momentum=weight,volatility=100-weight,quality=0,value=0),
                   trial=config['trial']['weights'])
    versions = {key:fingerprint([header,dict(config[key],weights=weights[key]),config['fees'],config['seed'],
                                config['capital'],config['benchmark'],config['test']]) for key in SIDES}
    end = samples.stamp(snapshots[-1]['until'])
    ev = matching.Evidence(db,first,end)
    n = len(snapshots)-1
    split = max(1,n*(100-config['test'])//100) if n else 0
    points,steps = [],[]
    initial = dict(cash=config['capital'],equity=config['capital'],positions={})
    points.append(dict(day=first['until'][:10],base=initial,trial=initial))
    error = ''
    for i,s in enumerate(snapshots):
        day = s['until'][:10]
        ranks = factors(db,s,weights['base'],weights['trial'])
        step = dict(signal=s['until'],sample=s['digest'],ranks=ranks)
        steps.append(step)
        if i==n:
            break   # Last close is a valuation and a signal only, never a look into tomorrow.
        nxt = snapshots[i+1]
        path,submit = link(ev,s,nxt)
        step.update(calendar=path,submit=submit)
        if ranks['issues'] and i%config['trial']['step']==0:
            error = day+' 因子缺口 · '+ranks['issues'][0]
            break
        next_point = dict(day=nxt['until'][:10])
        try:
            for key in SIDES:
                rule = config[key]
                account = points[-1][key]
                trade = step[key] = (execute(db,ev,s,submit,account,ranks[key],rule,config['fees'],end)
                                     if i%rule['step']==0 else {})
                check(not trade.get('error'),trade.get('error',''))
            for key in SIDES:
                next_point[key] = settle(points[-1][key],step[key],s,nxt)
        except ValueError as exc:
            error = day+' → '+next_point['day']+' · '+str(exc)
            break
        try:
            next_point['reference'] = reference(db,s,nxt,config['benchmark'])
        except ValueError as exc:
            next_point['reference'] = dict(issue=str(exc))
        points.append(next_point)
    body = dict(meta=header,weights=weights,versions=versions,input=config,limits=list(LIMITS),
                cut=snapshots[split]['until'][:10],steps=steps,points=points,periods=periods(points,split),
                error=error,through=snapshots[-1]['until'])
    body['data'] = data_version(config['samples'],steps,points)
    result = dict(body,digest=fingerprint([KIND,body]))
    check(len(store.encoded(result))<=8_000_000,'策略记录超过 8 MB，请缩小区间或股票池。')
    return result


def read(db,uid):
    check(isinstance(uid,str),'请选择策略留档。')
    row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(KIND,uid)).fetchone()
    check(row,'当前资料区无该策略留档。')
    try:
        body = json.loads(row['payload'])
        digest = body.pop('digest')
        config = parameters(body['input'])
        check(row['code'] is None and digest==uid==fingerprint([KIND,body]) and config==body['input']
              and row['asof']==body['through'][:10] and samples.stamp(row['created'])>=samples.stamp(body['through']),
              '留档版本无效。')
        ids = config['samples']
        check(body['meta']['dictionaryVersion']==fingerprint(body['meta']['dictionary'])
              and body['data']==data_version(ids,body['steps'],body['points'])
              and 0<len(body['steps'])<=len(ids) and all(step['sample']==ids[i] for i,step in enumerate(body['steps'])),
              '策略信号与样本不符。')
        for ref in ids:
            check(db.execute('SELECT 1 FROM notes WHERE kind=? AND id=?',(samples.FROZEN,ref)).fetchone(),
                  '缺少关联的冻结样本。')
        return dict(report=dict(body,digest=digest),saved=row['created'])
    except samples.ERRORS as exc:
        raise ValueError('策略留档或关联样本校验失败。') from exc


def validate_archive(db):
    for row in db.execute('SELECT id FROM notes WHERE kind=?',(KIND,)):
        read(db,row[0])


def catalog(db,uid):
    s = matching.frozen(db,uid)
    items = db.execute("""SELECT id,json_extract(payload,'$.until') AS signal,created
        FROM notes WHERE kind=? AND json_extract(payload,'$.market')=? AND json_extract(payload,'$.pool')=?
        AND json_extract(payload,'$.span')=? AND json_extract(payload,'$.weight')=?
        AND json_extract(payload,'$.until')<=? AND json_array_length(payload,'$.ranked')>0
        ORDER BY signal DESC,rowid DESC LIMIT 50""",
        (samples.FROZEN,s['market'],s['pool'],s['span'],s['weight'],s['until']))
    choices = [dict(x) for x in items]
    return dict(dictionary=deepcopy(FACTORS),items=choices[::-1],limits=list(LIMITS),model=MODEL)


def action(d):
    op = d['op']
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if op=='investStrategySave' else 'BEGIN')
        if op=='investStrategyCatalog':
            return catalog(db,d.get('sample'))
        if op=='investStrategyList':
            return dict(items=[dict(x) for x in db.execute("""SELECT id,created,asof,
                json_extract(payload,'$.meta.pool') AS pool,json_extract(payload,'$.meta.market') AS market
                FROM notes WHERE kind=? ORDER BY rowid DESC LIMIT 50""",(KIND,))])
        now = store.clock()
        if op in ('investStrategyRead','investStrategyReplay'):
            entry = read(db,d.get('id'))
            if op=='investStrategyRead':
                return entry
            old = entry['report']
            check(old['meta']['code']==code_version(),'代码版本已变，保留原记录。请另建新版本对比。')
            result = run(db,old['input'],now)
            return dict(same=result['digest']==old['digest'],digest=result['digest'])
        result = run(db,d.get('config'),now)
        if op=='investStrategySave':
            uid = result['digest']
            samples.confirm(d,uid)
            if not db.execute('SELECT 1 FROM notes WHERE kind=? AND id=?',(KIND,uid)).fetchone():
                samples.append(db,KIND,uid,result['through'][:10],now,result)
                samples.check_capacity(db)
            return read(db,uid)
        return result
