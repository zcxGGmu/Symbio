"""Lab replay of the existing INV-26 / 27 auction model from a self-contained tape."""
from decimal import Decimal as D

from desk import check
from . import matching, samples, strategy


def options(p):
    check(type(p) is dict and set(p)=={'capital','minimum','participation','benchmark'}
          and strategy.integer(p['capital'],1,10**9) and strategy.integer(p['minimum'],0,10000)
          and strategy.integer(p['participation'],1,100) and p['benchmark'] in ('index','equal'),
          '请检查虚拟本金、最低佣金、竞价参与率和基准。')
    return p


def freeze(db,plan,batches):
    signals=strategy.load_samples(db,[b['id'] for b in batches],samples.stamp(batches[-1]['until']))
    end=samples.stamp(signals[-1]['until'])
    ev=matching.Evidence(db,signals[0],end)
    frames=[]
    for s,nxt in zip(signals,signals[1:]):
        path,submit=strategy.link(ev,s,nxt)
        day=submit[:10]
        strategy.mark(s,nxt,s['ranked'])
        bench=strategy.reference(db,s,nxt,plan['simulation']['benchmark'])
        calls={}
        prices=strategy.closes(s)
        for code in s['ranked']:
            before={}
            reason=matching.guard(ev,code,submit,before)
            check(not reason,day+' '+code+' '+(reason[1] if reason else ''))
            rule=matching.rules(code,day,before['terms']['value'])
            check(rule and D(rule['reference'])==prices[code],
                  day+' '+code+' 不支持的交易规则或参考价与前收不符。')
            check(before['action'],day+' '+code+' 申报前缺少公司行动核验。')
            auction=ev.opening(code,day)
            check(auction,day+' '+code+' 缺可核竞价价量，不以日线代替。')
            at=auction['published']
            execution=dict(calendar=ev.at('calendar','',at))
            reason=matching.guard(ev,code,at,execution)
            check(not reason and execution['terms']==before['terms'] and execution['calendar']['value']==path[-1]['value'],
                  day+' '+code+' 申报与执行时的交易资料不一致。')
            price=D(auction['value'].split(':')[0])
            check(D(rule['low'])<=price<=D(rule['high']) and matching.on_grid(rule,price),day+' '+code+' 竞价价格待核。')
            calls[code]=dict(before=before,execution=execution,auction=auction)
        frames.append(dict(submit=submit,calendar=path,reference=bench,calls=calls))
    return dict(frames=frames,model=strategy.MODEL,rules=matching.KIND,
                unit='HKD' if signals[0]['market']=='HK' else 'CNY')


class Session:
    """Expose only captured decision-time observations to the unmodified matching engine."""
    db=None

    def __init__(self,s,frame,end):
        self.market=s['market']
        self.now=end.isoformat()
        self.signal=s['until']
        self.frame=frame

    def session(self,signal):
        check(signal==self.signal,'信号时点不匹配。')
        return self.frame['calendar'],self.frame['submit'],None

    def at(self,kind,code,cut):
        if kind=='calendar':
            return self.frame['calendar'][-1]
        call=self.frame['calls'][code]
        if cut==self.frame['submit']:
            return call['before'][kind]
        check(cut==call['auction']['published'],'竞价时点不匹配。')
        return call['execution'][kind]

    def opening(self,code,day):
        check(day==self.frame['submit'][:10],'执行日不匹配。')
        return self.frame['calls'][code]['auction']

    def notice(self,code,cut):
        # freeze() rejects every notice at both checkpoints through matching.guard.
        return None


def book(batch,pool):
    return dict(digest=batch['id'],until=batch['until'],pool=pool,market=batch['market'],ranked=batch['baseline'],
                rows=[dict(code=r['code'],bars=r['bars'],signal=r['values'],actions=[]) for r in batch['rows']])


def run(snapshot,periods,*,commission=None,details=True):
    plan=snapshot['plan']
    batches=snapshot['batches']
    p,w,sim=plan['settings'],plan['window'],plan['simulation']
    frames=snapshot['tape']['frames']
    check(len(frames)+1==len(batches)==len(periods),'模拟窗口不完整。')
    fees=dict(commission=str(p['fee'] if commission is None else commission),minimum=str(sim['minimum']),
              slip=str(w['slip']),participation=sim['participation'])
    initial=dict(cash=str(sim['capital']),equity=str(sim['capital']),positions={})
    points=[dict(day=batches[0]['period'],base=initial,trial=initial)]
    end=samples.stamp(batches[-1]['until'])
    ledger=[]
    for i,frame in enumerate(frames):
        s,nxt=[book(x,plan['pool']) for x in batches[i:i+2]]
        ev=Session(s,frame,end)
        ref=frame['reference']
        if sim['benchmark']=='equal':
            check(strategy.reference(None,s,nxt,'equal')==ref,'冻结等权结果不符。')
        else:
            left,right=ref['points']
            check(strategy.ratio(D(str(right['close']))/D(str(left['close'])))==ref['factor'],'冻结基准价格不符。')
        point=dict(day=nxt['until'][:10],reference=ref)
        log=dict(day=point['day'],signal=s['until'])
        for key in strategy.SIDES:
            prev=points[-1][key]
            step=strategy.execute(None,ev,s,frame['submit'],prev,periods[i][key],w,fees,end) if i%w['step']==0 else {}
            check(not step.get('error'),point['day']+' '+step.get('error',''))
            point[key]=strategy.settle(prev,step,s,nxt)
            if details:
                trades=step.get('match',{}).get('orders',[])
                log[key]=dict(selected=step.get('selected',[]),
                              skipped=[dict(code=x['code'],reason=x['skip']) for x in step.get('plans',[]) if 'skip' in x],
                              orders=[{k:t[k] for k in ('code','qty','side','limit','result','reason','price','total','fees',
                                                       'rule','after','id') if k in t} for t in trades])
        points.append(point)
        if details:
            ledger.append(log)
    split=max(1,len(frames)*(100-w['test'])//100)
    stats=strategy.periods(points,split)
    return dict(points=points,ledger=ledger,split=split,stats=stats)
