"""Private end-of-day valuation. Reads existing local observations only, never subscribes or fetches."""
from datetime import date, datetime, timedelta
from decimal import Decimal, localcontext
import json
import re

from desk import check
import engine
import invest_store as store
from . import fingerprint, model_json, ledger
from .ledger import ZERO, money

RULES = {'cap':'单股上限','floor':'现金下限','loss':'浮亏警戒线'}
REASONS = {
    'missing':'缺有效价格','fx':'缺折算汇率','basis':'缺资金日汇率',
    'stale':'价格跨日','loss':'浮亏触线','cap':'单股权重超限',
    'floor':'现金比例偏低','largest':'最大持仓复核'
}
SUBJECTS = {'missing':'价格|报价|行情|估值|复权','stale':'价格|交易日|停牌|行情|报价|估值',
            'fx':'汇率|折算','basis':'汇率|折算','loss':'成本|亏损|浮亏',
            'cap':'集中|权重|仓位|占比','floor':'现金|流动性','largest':'持仓|权重|仓位|集中'}


def day_of(raw):
    try:
        day = date.fromisoformat(raw)
        check(day.isoformat()==raw and date(1900,1,1)<=day<=store.clock().date(), '请核对估值日。')
        return raw
    except (ValueError,TypeError):
        raise ValueError('请选择今天或之前的估值日。') from None


def update(d,book):
    if d['op']=='investLedgerRules':
        rules = d.get('rules')
        check(isinstance(rules,dict) and rules.keys()<=RULES.keys(), '请核对风险规则。')
        parsed = {}
        for k,v in rules.items():
            if v!='':
                parsed[k] = ledger.number(v,RULES[k])
                check(Decimal(parsed[k])<=100, RULES[k]+'不能超过百分之百。')
        book['rules'] = parsed
        return
    account = ledger.select(book,d.get('account'))
    code = ledger.stock(d.get('code'),account['currency'])
    day = day_of(d.get('day'))
    pos = ledger.replay(account,day+' 23:59:59')['positions'].get(code)
    check(pos and pos['qty'], '请核对此日持仓。')
    value = ledger.number(d.get('price'),'未复权价',6) if d.get('price')!='' else None
    book.setdefault('marks',[]).append(dict(day=day, code=code, price=value,
        acquired=store.clock().isoformat(),provider='本人核对'))


def mark(db,book,code,day,since,asof=None):
    # A statement price is valid only for its explicit date. An empty correction cancels it.
    manual = next((r for r in reversed(book.get('marks',[])) if r['code']==code and r['day']==day),None)
    if manual and manual['price']:
        return manual
    floor = max(since,(date.fromisoformat(day)-timedelta(days=7)).isoformat())
    cutoff = datetime.fromisoformat(asof or day+' 23:59:59').replace(tzinfo=store.CN)
    for row in db.execute("""SELECT * FROM prices WHERE code=? AND day BETWEEN ? AND ?
                             ORDER BY day DESC""",(code,floor,day)):
        choices = [dict(date=row['day'], close=row['close'], acquired=row['fetched'], provider=row['provider'])]
        acquired = datetime.fromisoformat(row['fetched'])
        if acquired.tzinfo is None or acquired>cutoff:
            choices.extend(store.price_revision(v) for v in db.execute(
                "SELECT * FROM notes WHERE kind='price-revision' AND code=? AND asof=? ORDER BY rowid DESC",
                (code,row['day'])))
        for price in choices:
            instant = datetime.fromisoformat(price['acquired'])
            if instant.tzinfo is not None and instant<=cutoff:
                return dict(day=price['date'], price=format(Decimal(str(price['close'])),'f'), provider=price['provider'],
                            acquired=price['acquired'], code=code)
    return None


def pct(n,d):
    return money(n*100/d) if d and n is not None else None


def funding(row):
    if row['kind']=='opening':
        return money(Decimal(row['price'])*Decimal(row['qty']))+Decimal(row['fee'])
    if row['kind'] in ('initial','deposit','withdraw'):
        return Decimal(row['amount'])*(-1 if row['kind']=='withdraw' else 1)
    return ZERO


def value_account(db,book,account,day,cutoff,rate):
    b = ledger.replay(account,cutoff)
    rows = [r for r in ledger.current(account['entries']) if r['at']<=cutoff]
    positions = []
    unpriced = 0
    exposure = covered = cost = ZERO
    by_code = {}
    flows = []
    for entry in rows:
        if 'code' in entry:
            by_code.setdefault(entry['code'],[]).append(entry)
        principal = funding(entry)
        if principal and account['currency']=='HKD':
            fx = ledger.rate_at(book,entry['at'])
            flows.append(dict(id=entry['id'],amount=principal,rate=fx,
                              converted=money(principal*Decimal(fx['value'])) if fx else None))
    for code,p in b.pop('positions').items():
        trades = by_code[code]
        last_change = max((e['at'][:10] for e in trades if e['kind'] in ('opening','buy','split')),default='')
        quote = mark(db,book,code,day,last_change,cutoff) if p['qty'] else None
        value = money(p['qty']*Decimal(quote['price'])) if quote else None if p['qty'] else ZERO
        cost += p['cost']
        if value is None:
            unpriced += 1
            exposure += p['cost']
        else:
            covered += value
        unrealized = value-p['cost'] if value is not None else None
        positions.append(dict(p,code=code,mark=quote,value=value,unrealized=unrealized,
            loss=pct(unrealized,p['cost']), refs=[r['id'] for r in trades],
            contribution=p['realized']+unrealized if unrealized is not None else None))
    nav = b['cash']+covered if not unpriced else None
    unrealized = covered-cost if not unpriced else None
    gain = b['realized']+unrealized if not unpriced else None
    for p in positions:
        p['weight'] = pct(p['value'],nav)
    currency = account['currency']
    conversion = Decimal(1) if currency=='CNY' else Decimal(rate['value']) if rate else None
    base = money(nav*conversion) if nav is not None and conversion else None
    local = money(gain*conversion) if gain is not None and conversion else None
    basis = b['initial']+b['net']
    if currency=='HKD':
        basis = sum((r['converted'] for r in flows),ZERO) if all(r['rate'] for r in flows) else None
    fx_gain = base-basis-local if basis is not None and base is not None else None
    return dict(b,id=account['id'],currency=currency,positions=positions,unpriced=unpriced,
                exposure=exposure,covered=covered,cost=cost,nav=nav,unrealized=unrealized,
                gain=gain,grossPrice=gain+b['fees']-b['dividends'] if gain is not None else None,
                cashPct=pct(b['cash'],nav),base=base,local=local,basis=basis,fx=fx_gain,flows=flows)


def priorities(a, weights, rules, rate):
    cases = []
    def add(key,code='',observed=None,limit=None):
        cases.append(dict(key=key,label=REASONS[key],code=code,observed=observed,limit=limit))
    if a['currency']=='HKD':
        if not rate:
            add('fx')
        if a['basis'] is None:
            add('basis')
    for p in a['positions']:
        if not p['qty']:
            continue
        code = p['code']
        if not p['mark']:
            add('missing',code)
            continue
        if p['mark']['day']!=a['day']:
            add('stale',code)
        if 'loss' in rules and p['loss'] is not None and -p['loss']>=Decimal(rules['loss']):
            add('loss',code,-p['loss'],rules['loss'])
        weight = weights.get(code)
        if 'cap' in rules and weight is not None and weight>Decimal(rules['cap']):
            add('cap',code,weight,rules['cap'])
    if 'floor' in rules and a['cashPct'] is not None and a['cashPct']<Decimal(rules['floor']):
        add('floor','',a['cashPct'],rules['floor'])
    if not cases and a['nav']:
        top = max((p for p in a['positions'] if p['qty']), key=lambda p:p['value'],default=None)
        if top:
            add('largest',top['code'],top['weight'])
    cases.sort(key=lambda x:(list(REASONS).index(x['key']),-(x['observed'] or ZERO),x['code']))
    for i,case in enumerate(cases):
        case['id'] = 'R'+str(i+1)
    return cases


def report(db,book,requested=None):
    day = store.clock().date().isoformat() if requested is None else day_of(requested)
    cutoff = day+' 23:59:59'
    with localcontext() as ctx:
        ctx.prec = 48
        rate = ledger.rate_at(book,cutoff)
        accounts = [value_account(db,book,a,day,cutoff,rate) for a in book['accounts']]
        nav = sum((a['base'] for a in accounts),ZERO) if all(a['base'] is not None for a in accounts) else None
        weights = {}
        if nav:
            values = {}
            for a in accounts:
                for p in a['positions']:
                    if p['qty']:
                        conversion = Decimal(rate['value']) if a['currency']=='HKD' else Decimal(1)
                        values[p['code']] = values.get(p['code'],ZERO)+p['value']*conversion
            weights = {k:pct(v,nav) for k,v in values.items()}
        rules = book.get('rules',{})
        for a in accounts:
            a['day'] = day
            a['cases'] = priorities(a,weights,rules,rate)
        profit = fx = None
        if nav is not None and all(a['basis'] is not None for a in accounts):
            profit = nav-sum(a['basis'] for a in accounts)
            fx = sum((a['fx'] for a in accounts),ZERO)
        return ledger.serial(dict(day=day,accounts=accounts,rate=rate,nav=nav,profit=profit,
                                  fx=fx,weights=weights,rules=rules))


PROMPT = """你负责安排匿名组合的核验顺序。只根据下列类别，优先处理会影响其他判断的数据缺口。
选一至三项不同编号，按核验先后返回 JSON 数组，每项格式为
{"ref":"输入中的编号","question":"应先核对什么？","counter":"哪种其他解释可能推翻初步判断？"}。
每个问题须明确涉及该项核验对象。只写中文问句，不要数字、代码、事实断言、交易建议或额外字段。
没有可核实问题返回 []。匿名材料如下
"""


def interpret(raw,cases):
    try:
        items = model_json(raw)
        check(isinstance(items,list) and len(items)<=3,'')
        seen = set()
        for item in items:
            check(set(item)=={'ref','question','counter'} and item['ref'] in cases
                  and item['ref'] not in seen and item['question']!=item['counter'],'')
            seen.add(item['ref'])
            key = next(k for k,label in REASONS.items() if label==cases[item['ref']])
            check(isinstance(item['question'],str) and re.search(SUBJECTS[key],item['question']),'')
            for q in (item['question'],item['counter']):
                check(re.fullmatch(r'[\u4e00-\u9fff，、（）]{5,100}？',q)
                      and not re.search('买入|卖出|清仓|调仓|减仓|加仓|交易指令|目标价|必涨|必跌|下单|稳赚',q),'')
        return items
    except (ValueError,TypeError,KeyError):
        raise ValueError('模型未按匿名编号返回核验问句，已丢弃。') from None


def compose(d):
    with store.connect() as db:
        db.execute('BEGIN')
        book = ledger.read_book(d,ledger.vault.read(db))
        result = report(db,book,d.get('day'))
    check(fingerprint(result)==d.get('snapshot'), '组合或行情已更新，请刷新后重新核对。')
    account = ledger.select(result,d.get('account'))
    # Only constants and ordinal references can enter model text. Bind all private evidence locally.
    cases = {c['id']:REASONS[c['key']] for c in account['cases'][:8]}
    check(cases, '没有待核验问题。')
    context = dict(scene='invest',practice=d['practice'],op='investPortfolio',
                   snapshot=fingerprint([d['token'],book['rev'],account['id'],result]))
    return PROMPT+json.dumps(cases,ensure_ascii=False),context,cases


def review(d):
    prompt,ctx,cases = compose(d)
    if d['op']=='investLedgerAIPreview':
        return dict(engine.preview(prompt,ctx),prompt=prompt)
    trace = {}
    raw = engine.generate(prompt,ticket=d.get('ticket'),context=ctx,trace=trace)
    result = interpret(raw,cases)
    check(compose(d)==(prompt,ctx,cases), '组合发生变化，请重新核对。')
    return dict(items=result,runtime=trace)
