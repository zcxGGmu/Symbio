"""Append-only personal accounts. Decimal arithmetic stays here, outside simulation and public feeds."""
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP, localcontext
import re
import secrets

import desk
from desk import check
import invest_store as store
from . import fingerprint, vault

ZERO = Decimal('0.00')
CASH = ('initial','deposit','withdraw','fee','refund')
STOCK = ('opening','buy','sell','dividend','split')


def money(value):
    return value.quantize(Decimal('.01'), rounding=ROUND_HALF_UP)


def number(raw, field, digits=2, zero=False):
    check(isinstance(raw,str) and re.fullmatch(r'[0-9]{1,12}(?:\.[0-9]{1,'+str(digits)+'})?', raw),
          field+'须为非负数字，最多 '+str(digits)+' 位小数。')
    value = Decimal(raw)
    check(zero or value>0, field+'须大于零。')
    return format(value.normalize(),'f')


def stamp(raw):
    try:
        value = datetime.strptime(raw, '%Y-%m-%d %H:%M:%S').replace(tzinfo=store.CN)
    except (TypeError, ValueError):
        raise ValueError('时间请填写年-月-日 时:分:秒。') from None
    check(value<=store.clock(), '时间不能晚于当前时间。')
    return value.strftime('%Y-%m-%d %H:%M:%S')


def stock(code, currency):
    check(code not in store.INDEX, '证券代码须为股票。')
    _, market = store.symbol(code)
    check(currency==('HKD' if market=='HK' else 'CNY'), '证券代码与账户币种不匹配。')
    return code


def normalize(row, currency):
    check(isinstance(row,dict), '流水格式有误。')
    kind = row.get('kind')
    check(kind in CASH+STOCK, '类型不支持，请核对交易方向。')
    item = dict(kind=kind, at=stamp(row.get('at')))
    if kind in CASH:
        item['amount'] = number(row.get('amount'), '金额')
    elif kind=='dividend':
        item.update(code=stock(row.get('code'),currency),
                    amount=number(row.get('amount'),'税前分红'),
                    tax=number(row.get('tax','0'),'股息税',zero=True))
        check(Decimal(item['amount'])>=Decimal(item['tax']), '股息税不能超过税前分红。')
    elif kind=='split':
        item.update(code=stock(row.get('code'),currency),
                    old=number(row.get('old'),'原股数',6), new=number(row.get('new'),'新股数',6))
        check(item['old']!=item['new'], '拆并股前后股数必须不同。')
    else:
        item.update(code=stock(row.get('code'), currency),
                    qty=number(row.get('qty'), '股数', 6),
                    price=number(row.get('price'), '单价', 6, kind=='opening'),
                    fee=number(row.get('fee','0'), '费用', zero=True))
    return item


def current(entries):
    replaced = {e['replaces'] for e in entries if 'replaces' in e}
    return sorted((e for e in entries if e['id'] not in replaced and e['kind']!='void'),
                  key=lambda e:(e['at'], e['order']))


def append(account, raw):
    check(isinstance(raw,dict), '流水格式有误。')
    entries = account['entries']
    index = len(entries)+1
    target = raw.get('replaces')
    old = None
    if target is not None:
        old = next((e for e in current(entries) if e['id']==target), None)
        check(old, '请选择本账户仍生效的原流水。')
    if raw.get('kind')=='void':
        check(old, '冲销需要选择原流水。')
        item = dict(kind='void', at=old['at'])
    else:
        item = normalize(raw, account['currency'])
    item.update(id=desk.uid(), order=old['order'] if old else index,
                version=old['version']+1 if old else 1,
                recorded=store.clock().strftime('%Y-%m-%d %H:%M:%S'))
    if old:
        item['replaces'] = target
    entries.append(item)
    return item


def replay(account, cutoff=None):
    state = dict(cash=ZERO, net=ZERO, initial=ZERO, fees=ZERO, realized=ZERO,
                 dividends=ZERO, tax=ZERO, expenses=ZERO, positions={})
    with localcontext() as ctx:
        ctx.prec = 48
        for row in current(account['entries']):
            if cutoff and row['at']>cutoff:
                break
            try:
                apply(state, row)
            except ValueError as exc:
                raise ValueError('流水 #'+str(row['order'])+' · '+str(exc)) from None
    return state


def apply(state, row):
    k = row['kind']
    if k in CASH:
        amount = money(Decimal(row['amount']))
        change = amount if k in ('initial','deposit','refund') else -amount
        state['cash'] += change
        if k in ('fee','refund'):
            state['expenses'] -= change
            check(state['expenses']>=0, '退费超过已记独立费用，请更正原交易的费用。')
            state['fees'] -= change
            state['realized'] += change
        else:
            state['initial' if k=='initial' else 'net'] += change
    else:
        pos = state['positions'].setdefault(row['code'], dict(qty=ZERO, cost=ZERO, realized=ZERO,
                                                             fees=ZERO, dividends=ZERO, tax=ZERO))
        if k=='split':
            check(pos['qty']==Decimal(row['old']), '原股数与当时持仓不一致，请核对生效时间。')
            pos['qty'] = Decimal(row['new'])
            return
        if k=='dividend':
            tax = Decimal(row['tax'])
            net = Decimal(row['amount'])-tax
            state['cash'] += net
            for bucket in (state,pos):
                bucket['dividends'] += net
                bucket['tax'] += tax
                bucket['realized'] += net
            return
        qty, price, fee = (Decimal(row[f]) for f in ('qty','price','fee'))
        value = money(qty*price)
        check(k=='opening' or value>0, '成交金额低于一分，请核对股数与单价。')
        state['fees'] += fee
        pos['fees'] += fee
        if k=='sell':
            check(qty<=pos['qty'], '股数超过可卖余额，请检查时间和期初持仓。')
            basis = money(pos['cost']*qty/pos['qty'])
            gain = value-fee-basis
            pos['cost'] -= basis
            pos['qty'] -= qty
            pos['realized'] += gain
            state['cash'] += value-fee
            state['realized'] += gain
        else:
            pos['cost'] += value+fee
            pos['qty'] += qty
            if k=='opening':
                state['initial'] += value+fee
            else:
                state['cash'] -= value+fee
    check(state['cash']>=0, '现金不足，请检查币种、时间、费用和期初现金。')


def serial(value):
    if isinstance(value,Decimal):
        return format(value,'f')
    if isinstance(value,dict):
        return {k:serial(v) for k,v in value.items()}
    if isinstance(value,list):
        return [serial(v) for v in value]
    return value


def rate_at(book, cutoff):
    """The latest effective version wins. Never use a later observation to fill a gap."""
    at = datetime.fromisoformat(cutoff)
    lower = (at-timedelta(days=7)).isoformat(' ')
    return max((r for r in reversed(book.get('rates',[])) if lower<=r['at']<=cutoff),
               key=lambda r:r['at'], default=None)


def cash_summary(book, accounts, cutoff):
    totals = {}
    for a in accounts:
        currency = a['currency']
        totals[currency] = totals.get(currency,ZERO)+a['balance']['cash']
    rate = rate_at(book, cutoff)
    converted = totals.get('CNY',ZERO)
    if totals.get('HKD'):
        converted = converted+money(totals['HKD']*Decimal(rate['value'])) if rate else None
    return dict(at=cutoff, totals=totals, rate=rate, converted=converted)


def valuation(db, book, day=None):
    from . import portfolio
    report = portfolio.report(db,book,day)
    return dict(report=report,snapshot=fingerprint(report))


def snapshot(db, book, day=None):
    accounts = [dict(a, balance=replay(a)) for a in book['accounts']]
    now = store.clock().strftime('%Y-%m-%d %H:%M:%S')
    return serial(dict(valuation(db,book,day),rev=book['rev'], accounts=accounts, rates=book.get('rates',[]),
                       cash=cash_summary(book,accounts,now)))


def select(book, uid):
    account = next((a for a in book['accounts'] if a['id']==uid), None)
    check(account, '请先选择本区的个人账户。')
    return account


def unlock(d, db, envelope):
    creating = d.get('create') is True
    check(creating==(envelope is None), '账本状态已变化，请重新打开。')
    salt = secrets.token_bytes(16) if creating else envelope[0]
    key = vault.derive(d.get('password'), salt)
    if creating:
        book = dict(rev=desk.uid(), accounts=[])
        vault.save(db, d['practice'], key, salt, book)
    else:
        book = vault.load(d['practice'], key, envelope)
    return dict(snapshot(db,book), token=vault.start(key, salt), ttl=vault.TTL)


def read_book(d, envelope):
    s = vault.session(d.get('token'))
    check(envelope and s['salt']==envelope[0], vault.ERROR)
    book = vault.load(d['practice'], s['key'], envelope)
    check(d.get('rev')==book['rev'], '账本版本已变化，请重新解锁。')
    return book


def action(d):
    op = d['op']
    if op in ('investLedgerAIPreview','investLedgerAIGenerate'):
        from . import portfolio
        return portfolio.review(d)
    if op=='investLedgerLock':
        vault.lock(d.get('token'), d['practice'], d.get('opinionDraft'))
        return {}
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        env = vault.read(db)
        if op=='investLedgerStatus':
            return dict(exists=env is not None)
        if op=='investLedgerOpen':
            return unlock(d, db, env)
        book = read_book(d, env)
        if op in ('investLedgerIdeas','investLedgerIdeaDraft','investLedgerIdeaSave'):
            from . import theses
            if op=='investLedgerIdeas':
                return theses.history(book,d) if 'history' in d else theses.library(book)
            value = theses.edit(db,book,d)
            if op=='investLedgerIdeaDraft':
                return value
            book['rev'] = desk.uid()
            s = vault.session(d['token'])
            vault.save(db,d['practice'],s['key'],s['salt'],book)
            return dict(theses.library(book),rev=book['rev'],idea=value)
        if op=='investLedgerValue' and d.get('view')=='risk':
            from . import portfolio_risk
            return portfolio_risk.build(db,book,d)
        if op=='investLedgerValue':
            return valuation(db,book,d.get('day'))
        if op in ('investLedgerRules','investLedgerMark'):
            from . import portfolio
            portfolio.update(d,book)
        elif op=='investLedgerAccount':
            alias = desk.clean(d.get('alias'), 24)
            check(alias and not re.search(r'[\x00-\x1f]|\d{6}', alias), '请用简短别名，不填真实账号。')
            check(d.get('currency') in ('CNY','HKD'), '请选择账户币种。')
            check(all(a['alias']!=alias for a in book['accounts']), '别名已存在。')
            check(len(book['accounts'])<32, '最多支持 32 个子账户。')
            book['accounts'].append(dict(id=desk.uid(), alias=alias, currency=d['currency'], entries=[]))
        elif op=='investLedgerRate':
            rate = number(d.get('value'),'汇率',8)
            check(Decimal(rate)<100, '请按每港元折合人民币填写汇率。')
            book.setdefault('rates',[]).append(dict(at=stamp(d.get('at')), value=rate,
                recorded=store.clock().strftime('%Y-%m-%d %H:%M:%S')))
        elif op in ('investLedgerColumns','investLedgerPreview','investLedgerImport'):
            from . import broker
            preview = broker.process(d, select(book,d.get('account')))
            if preview is not None:
                return preview
        elif op=='investLedgerPost':
            account = select(book, d.get('account'))
            entries = d.get('entries')
            check(isinstance(entries,list) and 1<=len(entries)<=1000, '请提交 1 至 1000 笔流水。')
            for row in entries:
                append(account, row)
        else:
            raise ValueError('未知账本操作。')
        book['rev'] = desk.uid()
        result = snapshot(db,book,d.get('day'))  # Invalid replay aborts the whole change before writing.
        s = vault.session(d['token'])
        vault.save(db, d['practice'], s['key'], s['salt'], book)
        return result
