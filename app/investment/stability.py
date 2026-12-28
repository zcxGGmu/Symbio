"""Locked training, rolling validation and descriptive stress tests on frozen observations."""
from decimal import Decimal as D
from . import simulation, strategy

VERSION='holdout-v1'


def candidates(center,delta,low,high):
    return sorted({max(low,min(high,center+i)) for i in (-delta,0,delta)})


def schedule(n,cut):
    # Indices of returns or company-years. All intervals half open.
    if cut<3 or n<=cut:
        return None
    train=cut*2//3
    width=max(1,cut//6)
    look=max(2,train//2)
    spans=[(i-look,i,min(i+width,cut)) for i in range(train,cut,width)]
    return train,spans


def analyze(n,cut,grid,center,measure):
    times=schedule(n,cut)
    if not times:
        return dict(reason='至少需要三个留出前区间和一个留出区间。')
    train,spans=times

    def fit(start,stop):
        tests=[dict(param=k,score=measure(start,stop,k,True)) for k in grid]
        viable=[x for x in tests if x['score']['metric'] is not None]
        best=max(viable,key=lambda x:(x['score']['metric'],-abs(x['param']-center),-x['param'])) if viable else None
        return dict(candidates=tests,chosen=best)

    # Freeze a single choice before reading validation or holdout returns.
    fixed=fit(0,train)
    if not fixed['chosen']:
        return dict(reason='训练段缺少可比较的两组完整结果，未选择参数。',fit=fixed)
    k=fixed['chosen']['param']
    validation=measure(train,cut,k,False)
    rolls=[]
    for start,pivot,stop in spans:
        selection=fit(start,pivot)['chosen']
        test=measure(pivot,stop,selection['param'],False) if selection else None
        rolls.append(dict(train=selection,validation=test))
    return dict(fit=fixed,validation=validation,rolling=rolls,holdout=measure(cut,n,k,False))


def segment(s,start,stop):
    # A block of m returns requires m+1 closes. Rebuild from cash on every split.
    return dict(plan=s['plan'],batches=s['batches'][start:stop+1],
                tape=dict(frames=s['tape']['frames'][start:stop]))


def portfolio(s,report):
    p=s['plan']['settings']
    weight=p['quality']
    grid=candidates(weight,20,0,100) if 0<weight<100 else [weight]
    n=len(s['tape']['frames'])
    cut=report['simulation']['split']
    cache={}

    def measure(start,stop,k,training,fee=p['fee']):
        key=start,stop,k,fee
        if key in cache:
            return cache[key]
        part=segment(s,start,stop)
        periods=[]
        for i,batch in enumerate(part['batches'],start):
            rows={r['code']:r['values'] for r in batch['rows']}
            _,trial=strategy.scores(rows,dict(quality=k,value=100-k))
            periods.append(dict(base=report['periods'][i]['base'],trial=trial))
        cost=simulation.run(part,periods,commission=fee,details=False)
        m=cost['stats']['all']
        t=m['trial']
        outcome=dict(start=m['start'],end=m['end'],count=m['days'],metric=t['net'],
                     drawdown=t['drawdown'],fees=t['fees'],filled=t['filled'],benchmark=m['benchmark'])
        cache[key]=outcome
        return outcome
    result=analyze(n,cut,grid,weight,measure)
    result['parameters']=[dict(param=k,score=measure(0,n,k,False)) for k in grid]
    result['costs']=[dict(param=fee,score=measure(0,n,weight,False,fee)) for fee in sorted({0,20,40,80,p['fee']})]
    result['version']=VERSION
    return result


def classify(r,threshold,growth):
    side=int(D(str(r['cfo']))*100>=D(str(r['net']))*threshold)
    hit=D(str(r['next']))*100>D(str(r['cfo']))*(100+growth)
    return side,hit


def cash(s):
    w=s['plan']['window']
    p=s['plan']['settings']
    years=list(range(w['start'],w['end']+1))
    by_year=[[b for b in s['batches'] if int(b['period'])==y] for y in years]
    cut=years.index(w['holdout'])
    n=len(years)

    def measure(start,stop,k,training):
        deadline=min(b['until'] for b in by_year[stop]) if training else None
        counts=[[0,0],[0,0]]
        skipped=0
        for batches in by_year[start:stop]:
            for b in batches:
                for r in b['rows']:
                    doc=r['outcome']
                    if deadline and (doc['seen']>deadline or doc['published']>=deadline[:10] or
                                     doc['release'] and doc['release']['seen']>deadline):
                        skipped+=1
                        continue
                    side,hit=classify(r,k,p['growth'])
                    counts[side][0]+=int(hit)
                    counts[side][1]+=1
        (a,b),(c,d)=counts
        return dict(start=str(years[start]),end=str(years[stop-1]),count=b+d,excluded=skipped,
                    metric=a/b-c/d if b and d else None,counts=counts)

    grid=candidates(p['threshold'],10,60,120)
    result=analyze(n,cut,grid,p['threshold'],measure)
    result['parameters']=[dict(param=k,score=measure(0,n,k,False)) for k in grid]
    result['version']=VERSION
    return result
