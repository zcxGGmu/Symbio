"""INV-29. Isolated paper accounts, advanced manually through frozen opening auctions."""
from copy import deepcopy
from decimal import Decimal as D
import json
import re

from desk import check
import invest_store as store
from . import fingerprint, matching, samples, strategy

ACCOUNT = 'paper-account-v1'
EVENT = 'paper-event-v1'
POLICY = 'opening-partial-v1'
ZERO = matching.ZERO
money = strategy.money


def uid(value):
    check(isinstance(value,str) and re.fullmatch('[0-9a-f]{64}',value),'模拟账户或版本编号无效。')
    return value


def origin(db,run,side,slot):
    check(side in strategy.SIDES and strategy.integer(slot,1,999),'请选择策略和 1–999 的模拟账户序号。')
    report = strategy.read(db,uid(run))['report']
    meta,config = report['meta'],report['input']
    version = fingerprint([meta,dict(config[side],weights=report['weights'][side]),config['fees'],
                           config['seed'],config['capital'],config['benchmark'],config['test']])
    check(version==report['versions'][side] and meta['rules']==matching.KIND and meta['model']==strategy.MODEL,
          '策略或撮合规则版本不一致。')
    return dict(run=run,side=side,slot=slot,version=version,code=meta['code'],rules=meta['rules'],
                policy=POLICY,market=meta['market'],pool=meta['pool'],capital=config['capital'],
                fees=config['fees'],config=config[side],weights=report['weights'][side],samples=config['samples'])


def initial(spec):
    # Never adopt a backtest's balances, fills or selected securities.
    return dict(sample=spec['samples'][0],day=0,phase='ready',submit=None,cash=spec['capital'],
                positions={},available={},pending=[],fees=money(ZERO))


def reserves(state):
    free = D(state['cash'])
    sellable = dict(state['available'])
    for item in state['pending']:
        order = item['order']
        if order['side']=='buy':
            free -= D(item['required'])
        else:
            sellable[order['code']] -= order['qty']
    check(free>=0 and all(q>=0 for q in sellable.values()),'模拟委托预留不守恒。')
    return dict(free=money(free),reserved=money(D(state['cash'])-free),sellable=sellable)


def valuation(s,state):
    prices = strategy.closes(s)
    equity = D(state['cash'])+sum(q*prices[c] for c,q in state['positions'].items())
    return dict(equity=money(equity),prices={c:str(p) for c,p in prices.items()})


def plan(ev,s,state,spec,submit):
    check(not state['pending'],'请先处理已有虚拟委托。')
    cfg = spec['config']
    check(state['day']%cfg['step']==0,'当前信号未到本策略调仓日。')
    baseline = dict(momentum=s['weight'],volatility=100-s['weight'],quality=0,value=0)
    ranks = strategy.factors(ev.db,s,baseline,spec['weights'])
    check(not ranks['issues'],'调仓依据不全。'+'、'.join(ranks['issues'][:3]))
    book = dict(state,equity=valuation(s,state)['equity'])
    batch = strategy.plan_orders(ev,s,submit,book,ranks[spec['side']],cfg,spec['fees'])
    check('error' not in batch,batch.get('error',''))
    batch.update(signal=s['digest'],submit=submit,version=spec['version'],factors=fingerprint(ranks))
    return dict(batch,digest=fingerprint(batch))


def packet(state,spec,s,orders):
    return matching.parameters(dict(spec['fees'],capital=state['cash'],positions=state['positions'],orders=orders),s)


def risk(s,state,spec,trade):
    """Constrain outstanding buys without crediting any unexecuted sale."""
    if 'result' in trade or trade['side']=='sell':
        return
    code = trade['code']
    prices = strategy.closes(s)
    exposure = {c:prices[c]*n for c,n in state['positions'].items()}
    equity = D(state['cash'])+sum(exposure.values())
    for order in [x['order'] for x in state['pending']]+[trade]:
        if order['side']=='buy':
            c = order['code']
            exposure[c] = exposure.get(c,ZERO)+max(prices[c],D(order['limit']))*order['qty']
    cfg = spec['config']
    trade['risk'] = dict(exposure=money(exposure[code]),equity=money(equity),cap=cfg['cap'],hold=cfg['hold'])
    if len(exposure)>cfg['hold']:
        trade.update(result='holdCap',reason='含待买委托超过持股数量上限，未成交卖单不腾出名额')
    elif exposure[code]*100>equity*cfg['cap']:
        trade.update(result='weightCap',reason='按前收与限价较高者预估，含待买委托超过单股上限')


def signature(trade):
    # Cancellations may change sequence and free cash but cannot change a prior admission's evidence.
    return fingerprint([trade[k] for k in ('proof','rule','rank','priorClose')]+[trade.get('required')])


def prepare(ev,s,state,spec,extra=None):
    orders = [p['order'] for p in state['pending']]
    if extra is not None:
        orders.append(extra)
    frame = matching.prepare(s,packet(state,spec,s,orders),ev)
    for old,t in zip(state['pending'],frame['orders']):
        check('result' not in t and old['admission']==signature(t),
              '原委托申报依据已变或预留冲突，请撤销后重新提交。')
    return frame


def admission(event_id,trade,order):
    return dict(id=event_id,order=order,required=trade.get('required','0.00'),admission=signature(trade))


def submit_orders(ev,s,state,spec,cmd,submit):
    pending = deepcopy(state)
    batch = None
    if 'plan' in cmd:
        batch = plan(ev,s,state,spec,submit)
        check(uid(cmd['plan'])==batch['digest'] and batch['orders'],'调仓计划已变或无委托，请重新预览。')
        orders = batch['orders']
    else:
        check(isinstance(cmd['order'],dict),'请填写一笔限价委托。')
        orders = [cmd['order']]
    check(len(pending['pending'])+len(orders)<=50,'单场待撮合委托最多 50 笔。')
    rows = []
    for i,raw in enumerate(orders):
        frame = prepare(ev,s,pending,spec,raw)
        trade = frame['orders'][-1]
        order = frame['input']['orders'][-1]
        risk(s,pending,spec,trade)
        if 'result' not in trade:
            trade.update(result='queued',reason='通过申报与风险检查，已预留')
        trade['id'] = fingerprint([EVENT,cmd,i,order])
        if trade['result']=='queued':
            pending['pending'].append(admission(trade['id'],trade,order))
        rows.append(dict(order=order,trade=trade))
    return dict(submit=submit,calendar=frame['calendar'],rows=rows,plan=batch)


def process(db,s,state,spec,cmd,now):
    op = cmd['op']
    if op=='Cancel':
        key = uid(cmd['orderId'])
        check(any(x['id']==key for x in state['pending']),'找不到本账户可撤销的待撮合委托。')
        return dict(orderId=cmd['orderId'],submit=state['submit'])
    check(spec['code']==strategy.code_version(),'实现版本已变化，保留记录，仅可查阅或撤单。请用当前版本另建模拟账户。')
    ev = matching.Evidence(db,s,now)
    path,submit,reason = ev.session(s['until'])
    check(not reason,reason[1] if reason else '')
    check(not state['submit'] or state['submit']==submit,'申报日历已变化，不能将委托移至另一天。')
    if op=='Advance':
        check(state['phase']=='closed','须先结算本场开盘。')
        nxt = matching.frozen(db,uid(cmd['next']))
        index = state['day']+1
        check(index>=len(spec['samples']) or spec['samples'][index]==cmd['next'],'须按策略留档原顺序推进。')
        check(nxt['until']<=now.isoformat() and all(s[k]==nxt[k] for k in ('pool','market','span','weight')),
              '须选同市场、同池、同窗口和同动量权重的已收录截面。')
        strategy.link(ev,s,nxt)
        strategy.mark(s,nxt,state['positions'])
        return dict(sample=cmd['next'],signal=nxt['until'],equity=valuation(nxt,state)['equity'])
    check(state['phase']=='ready','本场已结算，不可重复撮合或补单。')
    if op=='Plan':
        return plan(ev,s,state,spec,submit)
    if op=='Submit':
        return submit_orders(ev,s,state,spec,cmd,submit)
    check(op=='Match' and now.isoformat()>=submit[:10]+'T09:30:00+08:00','竞价观测窗口尚未结束，请稍后再试。')
    if not state['pending']:
        return dict(submit=submit,calendar=path,report=None,orders=[])
    frame = prepare(ev,s,state,spec)
    report = matching.settle(frame,ev,partial=True)
    return dict(submit=submit,calendar=path,report=report,orders=[x['id'] for x in state['pending']])


def post(state,spec,data):
    pending = state['pending']
    check([x['id'] for x in pending]==data['orders'],'委托队列与成交不一致。')
    report = data['report']
    if not pending:
        check(report is None,'空队列不能产生成交。')
        return
    body = {k:v for k,v in report.items() if k!='digest'}
    check(report['digest']==fingerprint([matching.KIND,body]) and report['sample']==state['sample']
          and report['market']==spec['market'] and report['submit']==data['submit']==state['submit']
          and report['input']==dict(spec['fees'],capital=state['cash'],positions=state['positions'],
                                    orders=[x['order'] for x in pending])
          and len(report['orders'])==len(pending),'开盘回执与当前账户不符。')
    cash = D(state['cash'])
    held,available = dict(state['positions']),dict(state['available'])
    fees = ZERO
    for i,t in enumerate(report['orders']):
        order = pending[i]['order']
        check(t['index']==i+1 and all(t[k]==v for k,v in order.items()) and t['result']!='pending',
              '委托顺序或结果无效。')
        if t['result'] not in ('filled','partial'):
            continue
        qty,code = t['executed'],t['code']
        buy = t['side']=='buy'
        check(strategy.integer(qty,1,t['qty']) and qty+t['expired']==t['qty']
              and (qty<t['qty'])==(t['result']=='partial') and report['signal']<data['submit']<t['at']
              and t['used']+qty<=t['capacity'],'成交数量或时点无效。')
        cash += D(t['net'])
        fees += D(t['total'])
        delta = qty if buy else -qty
        held[code] = held.get(code,0)+delta
        available[code] = available.get(code,0)+(delta if not buy or spec['market']=='HK' else 0)
    check(cash>=0 and money(cash)==report['cash'] and money(fees)==report['fees']
          and all(0<=available[c]<=n for c,n in held.items())
          and report['positions']=={c:dict(shares=n,available=available[c]) for c,n in held.items()},
          '现金、持仓或费用无法对平。')
    state.update(cash=money(cash),fees=money(D(state['fees'])+fees),
                 positions={c:n for c,n in held.items() if n},available={c:available[c] for c,n in held.items() if n})


def apply(state,spec,event):
    """Derive balances and all outstanding reservations solely from the ordered journal."""
    cmd,data = event['command'],event['data']
    op = cmd['op']
    check(cmd['sample']==state['sample'] and (op=='Advance')==(state['phase']=='closed'),
          '模拟场次或委托状态不匹配。')
    if op=='Submit':
        for i,row in enumerate(data['rows']):
            t = row['trade']
            check(t['id']==fingerprint([EVENT,cmd,i,row['order']]),'模拟委托编号不符。')
            if t['result']=='queued':
                state['pending'].append(admission(t['id'],t,row['order']))
                state['submit'] = data['submit']
    elif op=='Cancel':
        pending = state['pending']
        state['pending'] = [x for x in pending if x['id']!=cmd['orderId']]
        check(len(state['pending'])==len(pending)-1,'撤单记录不匹配。')
        if not state['pending']:
            state['submit'] = None
    elif op=='Match':
        post(state,spec,data)
        state.update(phase='closed',pending=[],submit=data['submit'])
    else:
        check(op=='Advance' and data['sample']==cmd['next'] and data['signal'][:10]==state['submit'][:10],
              '下一截面与开盘日期不一致。')
        state.update(day=state['day']+1,phase='ready',sample=data['sample'],submit=None,
                     available=dict(state['positions']))
    reserves(state)


def account_id(spec):
    return fingerprint([ACCOUNT,spec['run'],spec['side'],spec['slot']])


def seal(account,created,head,count):
    return dict(account=account,created=created,head=head,count=count,
                digest=fingerprint([ACCOUNT,account,created,head,count]))


def load(db,account,*,verify=False):
    row = db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(ACCOUNT,uid(account))).fetchone()
    check(row,'此资料区找不到该模拟账户。')
    root = json.loads(row['payload'])
    spec,created = root['account'],row['created']
    check(row['code'] is None and account==account_id(spec) and row['asof']==created[:10]
          and root==seal(spec,created,root['head'],root['count'])
          and spec==origin(db,spec['run'],spec['side'],spec['slot']),'模拟账户与策略版本不符。')
    state = initial(spec)
    history = []
    head = account
    stamp = created
    s = matching.frozen(db,state['sample'])
    check(s['until']<=created,'初始信号时间无效。')
    for r in db.execute("""SELECT * FROM notes WHERE kind=? AND json_extract(payload,'$.command.account')=?
                           ORDER BY rowid""",(EVENT,account)):
        event = json.loads(r['payload'])
        cmd = event['command']
        check(r['code'] is None and r['id']==fingerprint([EVENT,event]) and event['created']==r['created']
              and stamp<=r['created'] and r['asof']==event['signal'][:10] and cmd['expected']==head
              and cmd['account']==account and event['signal']==s['until'] and event['number']==len(history)+1,
              '模拟执行日志顺序或指纹不符。')
        if verify and spec['code']==strategy.code_version():
            actual = process(db,s,state,spec,cmd,samples.stamp(r['created']))
            check(fingerprint(actual)==fingerprint(event['data']),'模拟事件与交易依据不一致。')
        apply(state,spec,event)
        if cmd['op']=='Advance':
            s = matching.frozen(db,state['sample'])
            check(s['until']==event['data']['signal'],'模拟信号时间不符。')
        head,stamp = r['id'],r['created']
        history.append(dict(event,id=head))
    check(head==root['head'] and len(history)==root['count'],'模拟执行日志存在缺口。')
    return spec,state,history,s


def validate_archive(db):
    try:
        total = 0
        for row in db.execute('SELECT id FROM notes WHERE kind=?',(ACCOUNT,)):
            total += len(load(db,row[0],verify=True)[2])
        check(total==db.execute('SELECT count(*) FROM notes WHERE kind=?',(EVENT,)).fetchone()[0],
              '模拟账户存在孤立事件。')
    except samples.ERRORS as exc:
        raise ValueError('模拟账户、执行日志或交易回执无法核验。') from exc


def next_samples(db,s,spec,state,now):
    if state['phase']!='closed':
        return []
    index = state['day']+1
    if index<len(spec['samples']):
        ref = spec['samples'][index]
        return [dict(id=ref,signal=matching.frozen(db,ref)['until'])]
    return [dict(r) for r in db.execute("""SELECT id,json_extract(payload,'$.until') AS signal FROM notes
                WHERE kind=? AND asof=? AND json_extract(payload,'$.market')=? AND json_extract(payload,'$.pool')=?
                AND json_extract(payload,'$.span')=? AND json_extract(payload,'$.weight')=?
                AND json_extract(payload,'$.until')<=? AND json_array_length(payload,'$.ranked')>0
                ORDER BY signal DESC LIMIT 50""",
                (samples.FROZEN,state['submit'][:10],s['market'],s['pool'],s['span'],s['weight'],now.isoformat()))]


def view(db,spec,state,history,s,now,offset=0,duplicate=False):
    account = account_id(spec)
    head = history[-1]['id'] if history else account
    return dict(account=account,spec=spec,state=state,head=head,signal=s['until'],duplicate=duplicate,
                offset=offset,count=len(history),history=history[::-1][offset:offset+10],
                compatible=spec['code']==strategy.code_version(),ranked=s['ranked'],**reserves(state),
                next=next_samples(db,s,spec,state,now),**valuation(s,state))


def create(db,cmd,now):
    spec = origin(db,cmd['run'],cmd['side'],cmd['slot'])
    account = account_id(spec)
    existing = db.execute('SELECT 1 FROM notes WHERE kind=? AND id=?',(ACCOUNT,account)).fetchone()
    if not existing:
        check(spec['code']==strategy.code_version(),'原策略代码已变，请重新运行并保存当前版本。')
        check(matching.frozen(db,spec['samples'][-1])['until']<=now.isoformat(),'请勿使用未来截面。')
        samples.append(db,ACCOUNT,account,str(now.date()),now,seal(spec,now.isoformat(),account,0))
        samples.check_capacity(db)
    return view(db,*load(db,account),now,duplicate=bool(existing))


FIELDS = dict(Create={'run','side','slot'},List=set(),Read={'account'},Plan=set(),
              Cancel={'orderId'},Submit={'order'},Match=set(),Advance={'next'})


def action(d):
    op = d['op'][len('investPaper'):]
    check(op in FIELDS,'未知模拟操作。')
    write = op not in ('List','Read','Plan')
    cmd = {k:v for k,v in d.items() if k not in ('scene','practice','op','confirm')}
    fields = FIELDS[op]
    if op=='Submit' and 'plan' in cmd:
        fields = {'plan'}
    if op not in ('Create','List','Read'):
        fields = fields | {'account','sample','expected'}
    if op=='Read' and 'offset' in cmd:
        fields = fields | {'offset'}
    check(set(cmd)==fields and (not write or d.get('confirm') is True),'请核对模拟参数并明确确认本次操作。')
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        now = store.clock()
        if op=='List':
            return dict(items=[dict(id=r['id'],created=r['created'],spec=json.loads(r['payload'])['account'])
                               for r in db.execute('SELECT * FROM notes WHERE kind=? ORDER BY rowid DESC',(ACCOUNT,))])
        if op=='Create':
            return create(db,cmd,now)
        account = uid(cmd['account'])
        spec,state,history,s = load(db,account)
        if op=='Read':
            offset = cmd.get('offset',0)
            check(strategy.integer(offset,0,len(history)),'日志位置无效。')
            return view(db,spec,state,history,s,now,offset)
        cmd['op'] = op
        uid(cmd['expected'])
        uid(cmd['sample'])
        # The command (including the previous head) is its own durable idempotency key.
        # A retry after a lost response returns the latest state, never a second posting.
        if any(e['command']==cmd and fingerprint(e['command'])==fingerprint(cmd) for e in history):
            return view(db,spec,state,history,s,now,duplicate=True)
        head = history[-1]['id'] if history else account
        check(cmd['expected']==head and state['sample']==cmd['sample'],'模拟账户已变化，请刷新后重试。')
        check(s['until']<=now.isoformat() and (not history or history[-1]['created']<=now.isoformat()),
              '本机时间早于开户信号或已有事件。')
        data = process(db,s,state,spec,cmd,now)
        if op=='Plan':
            return data
        event = dict(command=cmd,data=data,number=len(history)+1,created=now.isoformat(),signal=s['until'])
        key = fingerprint([EVENT,event])
        apply(state,spec,event)
        samples.append(db,EVENT,key,s['until'][:10],now,event)
        created = db.execute('SELECT created FROM notes WHERE id=?',(account,)).fetchone()[0]
        check(created<=event['created'],'本机时间早于开户时间。')
        db.execute('UPDATE notes SET payload=? WHERE id=? AND kind=?',
                   (store.encoded(seal(spec,created,key,event['number'])).decode(),account,ACCOUNT))
        samples.check_capacity(db)
        history.append(dict(event,id=key))
        if op=='Advance':
            s = matching.frozen(db,state['sample'])
        return view(db,spec,state,history,s,now)
