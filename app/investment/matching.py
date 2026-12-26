"""Single opening auction on a frozen INV-25 signal. Neither a broker nor a private account."""
from decimal import Decimal as D, ROUND_CEILING, ROUND_HALF_UP
import json
import re

from desk import check
import invest_store as store
from . import fingerprint, samples

KIND = 'auction-replay-v1'
START, END = '2023-04-10', '2026-12-31'
CENT = D('0.01')
ZERO = D('0.00')
BP = D('0.0001')
# Dated rules and official reference links are maintained together in the INV-26 README.
# No unsupported security is mapped to an ordinary main-board stock by default.
BOARDS = (
    (r'60[0135]\d{3}\.SH', '沪主板',100,100,1000000,10),
    (r'00[0123]\d{3}\.SZ', '深主板',100,100,1000000,10),
    (r'30[01]\d{3}\.SZ', '创业板',100,100,300000,20),
    (r'688\d{3}\.SH', '科创板',200,1,100000,20),
    (r'(?:[48]\d{5}|92\d{4})\.BJ', '北交所',100,1,1000000,30),
)


def cents(x):
    return x.quantize(CENT,rounding=ROUND_HALF_UP)


def number(x,places,maximum):
    check(type(x) in (str,int) and re.fullmatch(r'[0-9]{1,13}(?:\.[0-9]{1,'+str(places)+'})?',str(x))
          and D(x)<=maximum,'请按指定精度填写非负金额、价格或费率。')
    return D(x)


def validate_input(kind,market,dt,value,published):
    """Called on CSV ingestion and on archive restore. Never infer an auction from a daily bar."""
    hk = market=='HK'
    if kind=='terms':
        if value=='special':
            return
        parts = value.split(':')
        check((hk and len(parts)==3 and parts[0]=='pos' and re.fullmatch('[1-9][0-9]{0,6}',parts[2]))
              or (not hk and len(parts)==2 and parts[0] in ('normal','risk')),
              '请核对当日规则分类、参考价与每手股数。')
        check(number(parts[1],3 if hk else 2,9995 if hk else 1000000)>=CENT,'参考价无效。')
        return
    parts = value.split(':')
    check(len(parts)==2 and number(parts[0],3 if hk else 2,9995 if hk else 1000000)>=CENT
          and re.fullmatch('[1-9][0-9]{0,11}',parts[1]),'竞价结果须为原始成交价:竞价成交股数。')
    t = samples.stamp(published)
    check(str(t.date())==dt and ('09:20:00'<=published[11:19]<='09:22:00' if hk else
          published[11:19]=='09:25:00'),'须注明当日开盘集合竞价实际撮合时刻。')


def tick(day,price):
    """HK ordinary shares, not ETPs. Endpoints belong to the lower band."""
    for upper,step in (('0.25','.001'),('0.5','.005'),('10','.005' if day>='2026-08-03' else '.01'),
                       ('20','.01' if day>='2025-08-04' else '.02'),
                       ('50','.02' if day>='2025-08-04' else '.05'),
                       ('100','.05'),('200','.1'),('500','.2'),('1000','.5'),
                       ('2000','1'),('5000','2'),('9995','5')):
        if price<=D(upper):
            return D(step)
    raise ValueError('港股报价超出支持范围。')


def rules(code,day,terms):
    if not START<=day<=END or terms=='special':
        return None
    category,raw,*rest = terms.split(':')
    ref = D(raw)
    if code.endswith('.HK'):
        lot = int(rest[0])
        spread = '2026-08-03' if day>='2026-08-03' else '2025-08-04' if day>='2025-08-04' else START
        return dict(board='港股 POS',category=category,day=day,reference=raw,minimum=lot,step=lot,
                    maximum=3000*lot,percent=15,low=str(max(CENT,ref*D('.85'))),
                    high=str(min(D('9995'),ref*D('1.15'))),resale='同日可卖 · 券商允许时',
                    edition='港股普通股 · 价位表 '+spread,stampBp=10 if day>='2023-11-17' else 13,
                    settlementBp='0.42' if day>='2025-06-30' else '0.20')
    for pattern,board,minimum,step,maximum,pct in BOARDS:
        if not re.fullmatch(pattern,code):
            continue
        modern = day>='2026-07-06'
        if category=='risk':
            if pct!=10:
                return None
            pct = 10 if modern else 5
        width = ref*pct/100
        return dict(board=board,category=category,day=day,reference=raw,minimum=minimum,step=step,
                    maximum=maximum,percent=pct,low=str(max(CENT,min(ref-CENT,cents(ref-width)))),
                    high=str(max(ref+CENT,cents(ref+width))),resale='次交易日可卖',
                    edition='2026-07-06' if modern else START,stampBp=5 if day>='2023-08-28' else 10,
                    transferBp='0.1')
    return None


def on_grid(policy,x):
    if x<CENT or x>1000000:
        return False
    if policy['board']=='港股 POS':
        return x<=9995 and not x%tick(policy['day'],x)
    return not x%CENT


def costs(policy,opts,side,price,qty):
    amount = price*qty
    charges = dict(commission=max(cents(amount*BP*D(opts['commission'])),D(opts['minimum'])),
                   slippage=cents(amount*BP*D(opts['slip'])))
    stamp = amount*policy['stampBp']*BP
    if policy['board']=='港股 POS':
        settlement = cents(amount*BP*D(policy['settlementBp']))
        if policy['day']<'2025-06-30':
            settlement = max(D(2),min(D(100),settlement))
        charges.update(stamp=stamp.to_integral_value(rounding=ROUND_CEILING),
                       exchange=cents(amount*D('.0000565')),sfc=cents(amount*D('.000027')),
                       afrc=cents(amount*D('.0000015')),settlement=settlement)
    else:
        charges.update(stamp=cents(stamp) if side=='sell' else ZERO,
                       transfer=cents(amount*BP*D(policy['transferBp'])))
    total = sum(charges.values())
    return dict(gross=str(cents(amount)),fees={k:str(cents(v)) for k,v in charges.items()},
                total=str(cents(total)),net=str(cents(amount)*(1 if side=='sell' else -1)-total))


def parameters(d,sample):
    orders,positions = d.get('orders'),d.get('positions')
    check(isinstance(orders,list) and 1<=len(orders)<=50 and isinstance(positions,dict)
          and len(positions)<=50,'请提交 1–50 笔模拟委托。')
    check(type(d.get('participation')) is int and 1<=d['participation']<=100,'参与率须为 1–100 的整数。')
    opts = dict(capital=str(cents(number(d.get('capital'),2,10**12))),
                commission=str(number(d.get('commission'),3,100)),
                minimum=str(cents(number(d.get('minimum'),2,10000))),
                slip=str(number(d.get('slip'),3,500)),participation=d['participation'],
                positions=positions,orders=[])
    for code,qty in positions.items():
        check(code in sample['ranked'] and type(qty) is int and 0<=qty<=10**9,'期初持仓须为本截面内证券的整数股。')
    for item in orders:
        check(isinstance(item,dict) and set(item)=={'code','side','qty','limit'}
              and item['side'] in ('buy','sell') and type(item['qty']) is int
              and 0<item['qty']<=10**9,'委托须指定代码、方向、正整数股数和限价。')
        store.symbol(item['code'])
        price = number(item['limit'],4,1000000)
        check(price>0,'限价须大于零。')
        opts['orders'].append(dict(item,limit=str(price)))
    return opts


class Evidence:
    """Resolve each fact against its own decision time, including the intervening closures."""
    def __init__(self,db,sample,now):
        self.db = db
        self.entries = {}
        self.market = sample['market']
        self.now = now.isoformat()
        for (market,pool,kind,code,dt),chain in samples.versions(db,now).items():
            if market==self.market and not pool and kind in ('calendar','status','action','terms','auction'):
                self.entries.setdefault((kind,code),{})[dt] = chain

    def at(self,kind,code,cut):
        dates = self.entries.get((kind,code),{})
        days = sorted((dt for dt in dates if dt<=cut[:10]),reverse=True) if kind=='status' else [cut[:10]]
        for dt in days:
            for x in reversed(dates.get(dt,[])):
                if x['visible']<=cut:
                    return x

    def notice(self,code,cut):
        # Apply the same publication precision and version selection as the frozen signal.
        moment = samples.stamp(cut)
        previous = str(moment.date()-samples.DAY)
        _,notices = samples.adjustments(self.db,code,previous,cut[:10],moment,{})
        if notices:
            x = notices[0]
            meta = x['evidence']
            return dict(kind='notice',date=x['date'],value=x['title'],source=x['source'],
                        seen=meta['acquired'],**meta)

    def session(self,signal):
        path = []
        current = samples.stamp(signal).date()
        for _ in range(31):
            current += samples.DAY
            submit = str(current)+('T09:10' if self.market=='HK' else 'T09:19')+':00+08:00'
            if submit>self.now:
                return path,None,('pending','尚未到下一日申报时点')
            record = self.at('calendar','',submit)
            if not record:
                return path,None,('calendar',str(current)+' 申报前日历未知，不跨日补撮合')
            if record['value']!='closed':
                # A revision to an intervening closure cannot silently move the order
                # to a later session. Keep both vintages available for inspection.
                for closed in path:
                    revisions = self.entries['calendar',''][closed['date']]
                    changed = next((x for x in revisions if closed['visible']<x['visible']<=submit
                                    and x['value']!='closed'),None)
                    if changed:
                        return path+[changed],None,('calendar','此前休市记录已更正，首次开盘待核')
                return path+[record],submit,None
            path.append(record)
        return path,None,('calendar','连续 31 日未找到可确认开市日')

    def opening(self,code,day):
        # Never substitute an end-of-day open, full-day volume or a subsequent revision.
        deadline = day+'T09:30:00+08:00'
        if deadline>self.now:
            return None
        rows = self.entries.get(('auction',code),{}).get(day,[])
        return rows[0] if rows and rows[0]['visible']<=deadline else None


def guard(ev,code,at,proof):
    status = ev.at('status',code,at)
    terms = ev.at('terms',code,at)
    action = ev.at('action',code,at)
    proof.update(status=status,terms=terms,action=action)
    if not status:
        return 'status','交易状态未知'
    if status['value']!='trading':
        return ('halted','已停牌') if status['value']=='halted' else ('delisted','已退市')
    notice = ev.notice(code,at)
    if notice:
        proof['notice'] = notice
    if notice or (action and action['value']!='none'):
        return 'action','执行日有公司行动，须另核除权价格和可用股数'
    if not terms:
        return 'terms','缺当日申报前可见的品种、参考价或每手资料'


def preflight(trade,frame,ev,free,available,sides,reserved):
    """First pass only sees the signal, account assumptions and pre-order information."""
    code,qty,side = (trade[k] for k in ('code','qty','side'))
    limit = D(trade['limit'])
    cut = frame['submit']
    if code.endswith('.HK')!=(frame['market']=='HK'):
        return 'market','证券与信号市场不一致'
    if not trade['rank']:
        return 'outside','不在本次冻结的有效排名中'
    reason = guard(ev,code,cut,trade['proof'])
    if reason:
        return reason
    policy = rules(code,cut[:10],trade['proof']['terms']['value'])
    trade['rule'] = policy
    if not policy:
        return 'unsupported','日期、板块或特殊交易安排未验证'
    if D(policy['reference'])!=D(trade['priorClose']):
        return 'reference','当日参考价与冻结原始收盘不一致，需核对除权或更正'
    if frame['market']=='CN':
        trade['tick'] = '0.01'
    elif limit<=9995:
        trade['tick'] = str(tick(cut[:10],limit))
    if not on_grid(policy,limit):
        return 'tick','委托限价不符合当日最小价位'
    if not D(policy['low'])<=limit<=D(policy['high']):
        return 'band','限价超出交易日申报范围'
    if qty>policy['maximum']:
        return 'maximum','超过单笔申报上限'
    if code in sides and sides[code]!=side:
        return 'cross','同场不模拟相反方向的自成交'
    if side=='sell' and qty>available.get(code,0):
        return 'unavailable','期初可卖股数不足或已被其他委托占用'
    # Mainland odd residuals must leave the book together. HK odd lots are a separate market.
    remaining = available.get(code,0)-qty
    odd = frame['market']=='CN' and side=='sell' and (remaining==0 or
           (policy['step']==100 and remaining%100==0))
    if not odd and (qty<policy['minimum'] or qty%policy['step']):
        return 'lot','不满足最小数量、递增单位或零股卖出条件'
    if side=='buy':
        if policy['category']=='risk' and reserved.get(code,0)+qty>500000:
            return 'riskCap','主板风险警示股累计委托买入超过 50 万股'
        required = -D(costs(policy,frame['input'],side,limit,qty)['net'])
        trade['required'] = str(required)
        if required>free:
            return 'cash','按限价预留的本金与费用超过可用现金'


def cross(trade,frame,ev,used,exhausted,*,partial=False):
    """Second pass observes the opening print, never the later continuous session."""
    code,side,qty = (trade[k] for k in ('code','side','qty'))
    day = frame['submit'][:10]
    if ev.now<day+'T09:30:00+08:00':
        return 'pending','竞价观测窗口尚未结束'
    auction = ev.opening(code,day)
    proof = trade['proof']
    at = auction['published'] if auction else day+('T09:22:00+08:00' if frame['market']=='HK' else 'T09:25:00+08:00')
    if auction:
        proof['auction'] = auction
    trade['checked'] = at
    checked = proof['execution'] = dict(calendar=ev.at('calendar','',at))
    if checked['calendar']['value']!=frame['calendar'][-1]['value']:
        return 'calendar','申报后日历发生变化'
    reason = guard(ev,code,at,checked)
    if reason:
        return reason
    if checked['terms']['version']!=proof['terms']['version']:
        return 'changed','申报后交易参数发生变化'
    if not auction:
        return 'noPrint','截至 09:30:00 无可核竞价价量，不用日线代替'
    raw,volume = auction['value'].split(':')
    price,limit,rule = D(raw),D(trade['limit']),trade['rule']
    low,high = D(rule['low']),D(rule['high'])
    if not on_grid(rule,price) or not low<=price<=high:
        return 'badPrint','竞价成交价越界或最小价位不符'
    buy = side=='buy'
    if (buy and price>limit) or (not buy and price<limit):
        return 'limit','开盘价未满足委托限价'
    if frame['market']=='CN' and ((buy and price==high) or (not buy and price==low)):
        return 'queue','涨停买入或跌停卖出，无法核实排队优先级'
    capacity = int(volume)*frame['input']['participation']//100
    trade.update(capacity=capacity,used=used.get(code,0))
    if code in exhausted:
        return 'capacity','优先委托已超过容量，不跨单分配余量'
    if trade['used']+qty>capacity:
        exhausted.add(code)
        if not partial:
            return 'capacity','超过竞价量参与上限，整笔未成交'
        # Paper orders get one allocation. Never recycle a sub-lot to bypass priority.
        qty = (capacity-trade['used'])//rule['step']*rule['step']
        if qty<rule['minimum']:
            return 'capacity','剩余竞价容量不足一个可分配单位'
    settlement = costs(rule,frame['input'],side,price,qty)
    if not buy and D(settlement['net'])<0:
        return 'fee','卖出金额不足以覆盖费用'
    if partial:
        trade.update(executed=qty,expired=trade['qty']-qty)
    trade.update(settlement,at=at,price=raw)
    used[code] = trade['used']+qty


def replay(db,sample,opts,now,*,evidence=None):
    ev = evidence or Evidence(db,sample,now)
    check(ev.db is db and ev.market==sample['market'] and ev.now==now.isoformat(),'交易证据范围不一致。')
    return settle(prepare(sample,opts,ev),ev)


def prepare(sample,opts,ev):
    """Reserve all orders before accessing an auction print."""
    path,submit,blocked = ev.session(sample['until'])
    hk = sample['market']=='HK'
    frame = dict(sample=sample['digest'],market=sample['market'],unit='HKD' if hk else 'CNY',
                 pool=sample['pool'],signal=sample['until'],input=opts,calendar=path,submit=submit,orders=[])
    rows = {r['code']:r for r in sample['rows']}
    ranks = {code:n for n,code in enumerate(sample['ranked'],1)}
    if submit:
        check(sample['until']<submit,'申报时点须晚于信号。')
    free = D(opts['capital'])
    available = dict(opts['positions'])
    reserved,sides = {},{}
    for n,item in enumerate(opts['orders'],1):
        code,qty = item['code'],item['qty']
        rank = ranks.get(code)
        bar = rows[code]['bars'][-1] if rank else None
        trade = dict(item,index=n,rank=rank,priorClose=str(bar['close']) if bar else None,
                     proof=dict(closeVersion=bar['version'] if bar else None),
                     free=str(free),sellable=available.get(code,0),rule=None,at=None)
        reason = blocked or preflight(trade,frame,ev,free,available,sides,reserved)
        if reason:
            trade['result'],trade['reason'] = reason
        else:
            sides[code] = item['side']
            if item['side']=='sell':
                available[code] -= qty
            else:
                free -= D(trade['required'])
                reserved[code] = reserved.get(code,0)+qty
        frame['orders'].append(trade)
    return frame


def settle(frame,ev,*,partial=False):
    """Cross a prepared batch exactly once. Historical runs keep all-or-none allocation."""
    opts,submit = frame['input'],frame['submit']
    hk = frame['market']=='HK'
    cash = D(opts['capital'])
    # Each security competes only for its own opening volume, by price then original order.
    admitted = [t for t in frame['orders'] if 'result' not in t]
    def priority(t):
        return t['code'], D(t['limit'])*(-1 if t['side']=='buy' else 1), t['index']
    used,sequence,exhausted = {},{},set()
    for trade in sorted(admitted,key=priority):
        code = trade['code']
        sequence[code] = trade['priority'] = sequence.get(code,0)+1
        reason = cross(trade,frame,ev,used,exhausted,partial=partial)
        if reason:
            trade['result'],trade['reason'] = reason
        else:
            check(frame['signal']<submit<trade['at']<=ev.now,'撮合时点无效。')
            if trade.get('expired'):
                trade.update(result='partial',reason='按剩余竞价容量部分成交，余量到期撤销')
            else:
                trade.update(result='filled',reason='限价、价位、可用量和参与率通过，按开盘集合竞价成交价记账')

    # Book outcomes by exchange time. This never changes any previously reserved amount.
    book = {code:dict(shares=n,available=n) for code,n in opts['positions'].items()}
    def posting(t):
        return t.get('checked',submit or ''),t['code'],t.get('priority',0),t['index']
    for seq,trade in enumerate(sorted(frame['orders'],key=posting),1):
        code = trade['code']
        position = book.get(code,dict(shares=0,available=0))
        trade['sequence'] = seq
        trade['before'] = dict(position,cash=str(cash))
        if trade['result'] in ('filled','partial'):
            cash += D(trade['net'])
            delta = trade.get('executed',trade['qty'])*(1 if trade['side']=='buy' else -1)
            position['shares'] += delta
            if hk or delta<0:
                position['available'] += delta
            check(cash>=0 and 0<=position['available']<=position['shares'],'模拟资金或持仓不守恒。')
            book[code] = position
        trade['after'] = dict(position,cash=str(cash))
        trade['id'] = fingerprint([KIND,frame['sample'],submit,opts,trade])
    frame.update(positions=book,cash=str(cash),
                 fees=str(sum((D(t['total']) for t in frame['orders'] if t['result'] in ('filled','partial')),ZERO)))
    return dict(frame,digest=fingerprint([KIND,frame]))


def frozen(db,uid):
    check(isinstance(uid,str) and re.fullmatch('[0-9a-f]{64}',uid),'请先选择冻结样本。')
    row = db.execute('SELECT * FROM notes WHERE id=? AND kind=?',(uid,samples.FROZEN)).fetchone()
    check(row,'此资料区没有对应的冻结样本。')
    snapshot = samples.read(row)['sample']
    check(not snapshot['bias'] and not snapshot['issues'] and snapshot['ranked'],'冻结样本没有有效排名，不能撮合。')
    return snapshot


def read(db,row):
    try:
        frame = json.loads(row['payload'])
        digest = frame.pop('digest')
        sample = frozen(db,frame['sample'])
        check(row['code'] is None and row['id']==digest==fingerprint([KIND,frame])
              and row['asof']==sample['until'][:10] and frame['signal']==sample['until']
              and frame['market']==sample['market'] and samples.stamp(row['created'])>=samples.stamp(frame['signal'])
              and parameters(frame['input'],sample)==frame['input'],'模拟记录不匹配。')
        for trade in frame['orders']:
            uid = trade.pop('id')
            check(uid==fingerprint([KIND,frame['sample'],frame['submit'],frame['input'],trade])
                  and (trade['result']!='filled' or frame['signal']<frame['submit']<trade['at']<=row['created']),
                  '委托或成交时点不匹配。')
            trade['id'] = uid
        return dict(report=dict(frame,digest=digest),saved=row['created'])
    except samples.ERRORS as exc:
        raise ValueError('模拟撮合留档或关联样本校验失败。') from exc


def validate_archive(db):
    for row in db.execute('SELECT * FROM notes WHERE kind=?',(KIND,)):
        read(db,row)


def action(d):
    op = d['op']
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if op=='investMatchSave' else 'BEGIN')
        if op=='investMatchRead':
            check(isinstance(d.get('id'),str),'请选择模拟留档。')
            row = db.execute('SELECT * FROM notes WHERE id=? AND kind=?',(d['id'],KIND)).fetchone()
            check(row,'当前资料区没有对应的模拟记录。')
            return read(db,row)
        sample = frozen(db,d.get('sample'))
        if op=='investMatchList':
            return dict(items=[dict(id=x[0],saved=x[1]) for x in db.execute(
                """SELECT id,created FROM notes WHERE kind=? AND json_extract(payload,'$.sample')=?
                   ORDER BY rowid DESC LIMIT 50""",(KIND,sample['digest']))])
        now = store.clock()
        check(sample['until']<=now.isoformat(),'信号时间早于或等于本机时间时才可回放。')
        report = replay(db,sample,parameters(d,sample),now)
        if op=='investMatchSave':
            uid = report['digest']
            samples.confirm(d,uid)
            row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(KIND,uid)).fetchone()
            if row:
                return read(db,row)
            samples.append(db,KIND,uid,sample['until'][:10],now,report)
            samples.check_capacity(db)
            return dict(report=report,saved=now.isoformat())
        return report
