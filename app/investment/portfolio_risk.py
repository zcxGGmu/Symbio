"""Private, read-only look-through. Current holdings never become watchlist subscriptions."""
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal as D
from statistics import mean, stdev

import invest_store as store
from . import fingerprint, ledger, portfolio, theses


def positions(db,book,r):
    rows={}
    for a in r['accounts']:
        hkd=a['currency']=='HKD'
        fx=(D(r['rate']['value']) if r['rate'] else None) if hkd else D(1)
        for p in a['positions']+[dict(code='',value=a['cash'],qty='1',mark=None)]:
            if not D(p['qty']) or not p['code'] and not D(p['value']):
                continue
            code=p['code']
            key=code or a['currency']
            if key not in rows:
                name=db.execute('SELECT name FROM instruments WHERE code=?',(code,)).fetchone()
                rows[key]=dict(key=key,code=code,name=(name[0] if name else code) if code else key+' 现金',
                    market=('港股' if hkd else 'A 股') if code else '现金',unit=a['currency'],
                    local=D(0),base=D(0),sources=[],ideas=[])
            x=rows[key]
            x['sources'].append(dict(account=a['id'],value=p['value'],mark=p['mark']))
            if x['local'] is not None:
                x['local']=D(p['value'])+x['local'] if p['value'] is not None else None
            x['base']=x['local']*fx if fx and x['local'] is not None else None
    for i in theses.latest(book):
        if i['code'] in rows:
            rows[i['code']]['ideas'].append(dict(id=i['id'],version=i['version'],topic=i['topic'],at=i['at'],
                                                 source=i['source']['title']))
    for x in rows.values():
        if x['base'] is not None:
            x['base']=ledger.money(x['base'])
    # Allocate HKD account-level rounding to the largest HKD line.
    if rows and r['nav'] is not None:
        delta=D(r['nav'])-sum(x['base'] for x in rows.values())
        if delta:
            target=max((x for x in rows.values() if x['unit']=='HKD'),key=lambda x:x['base'])
            target['base']+=delta
    for x in rows.values():
        x['weight']=float(x['base']/D(r['nav'])) if r['nav'] and D(r['nav']) else None
    return sorted(rows.values(),key=lambda x:-(x['weight'] or 0))


def observations(db,book,rows,end):
    """Only match exact-date closes. No forward filling a missing security price."""
    start=str(date.fromisoformat(end)-timedelta(days=45))
    codes={x['code'] for x in rows if x['code']}
    if not codes or len(codes)>80:
        return [],'需有持仓，且最多 80 只证券。'
    prices=defaultdict(dict)
    for code in sorted(codes):
        for q in db.execute('SELECT day,close,provider,fetched FROM prices WHERE code=? AND day BETWEEN ? AND ?',
                            (code,start,end)):
            if q['close']>0 and q['fetched']<=store.clock().isoformat():
                prices[q['day']][code]=dict(price=q['close'],source=q['provider'],at=q['fetched'])
    marks={(m['day'],m['code']):m for m in book.get('marks',[])}
    for m in marks.values():
        if m['code'] in codes and start<=m['day']<=end:
            if m['price']:
                prices[m['day']][m['code']]=dict(price=float(m['price']),source=m['provider'],at=m['acquired'])
    hk=any(x['unit']=='HKD' for x in rows)
    points=[]
    for day,ticks in sorted(prices.items()):
        fx=ledger.rate_at(book,day+' 23:59:59') if hk else None
        if ticks.keys()!=codes or hk and not fx:
            continue
        levels={x['key']:(ticks[x['code']]['price'] if x['code'] else 1)*
                (float(fx['value']) if x['unit']=='HKD' else 1) for x in rows}
        points.append(dict(day=day,quotes=ticks,rate=fx,levels=levels))
    if len(points)<6:
        return [],'共同收盘与有效汇率不足 6 个时点，暂停计算波动和回撤。'
    for a in book['accounts']:
        if any(e['kind'] in ('split','dividend') and e['code'] in codes and points[0]['day']<e['at'][:10]<=end
               for e in ledger.current(a['entries'])):
            return [],'区间内有已记拆并股或分红，未复权价格不可直接比较。'
    return points,''


def measure(rows,points):
    movements={x['key']:[] for x in rows}
    nav=peak=1.
    returns=[]
    for i,p in enumerate(points):
        if i:
            for k,v in movements.items():
                v.append(p['levels'][k]/points[i-1]['levels'][k]-1)
            step=sum(x['weight']*movements[x['key']][-1] for x in rows)
            returns.append(step)
            nav*=1+step
            peak=max(nav,peak)
        p.update(nav=nav,draw=nav/peak-1)
    vol=stdev(returns)
    center=mean(returns)
    for x in rows:
        v=movements[x['key']]
        avg=mean(v)
        cov=sum((a-avg)*(b-center) for a,b in zip(v,returns))/(len(v)-1)
        sigma=stdev(v)
        x.update(vol=sigma,correlation=cov/(vol*sigma) if vol and sigma else None,
                 contribution=x['weight']*cov/vol if vol else None)
    return dict(vol=vol,draw=min(p['draw'] for p in points),points=points)


def common(db,practice,rows):
    """Count both endpoints once per topic. Never infer a trade from a membership."""
    from . import industry, relationships
    held={x['code']:x for x in rows if x['code']}
    covered=set()
    links=[]
    for t in industry.topics(db,practice):
        members={n['id']:n for n in t['nodes'] if n['code'] in held}
        if not members:
            continue
        states=relationships.statuses(db,t)
        for e in t.get('edges',[]):
            if e['a'] not in members or e['b'] not in members:
                continue
            ends=[members[k] for k in (e['a'],e['b'])]
            state=states[e['id']]
            weights=[held[n['code']]['weight'] for n in ends]
            verified=state=='原文支持'
            if verified:
                covered.update(n['code'] for n in ends)
            links.append(dict(title=t['title'],rev=t['rev'],ends=ends,state=state,verified=verified,
                              kind=e['kind'],since=e['since'],until=e['until'],scope=e['scope'],
                              weight=sum(weights) if verified and None not in weights else None,
                              refs=[t['sources'][k] for k in e['refs']]))
    return dict(links=sorted(links,key=lambda x:not x['verified']),
                unknown=[x['name'] for c,x in held.items() if c not in covered])


def ledger_day(db,book,raw):
    """Reconstruct only records and corrections already known by the selected close of day."""
    from . import retrospective
    day=portfolio.day_of(raw)
    cut=min(store.clock(),datetime.fromisoformat(day+'T23:59:59').replace(tzinfo=store.CN))
    old=retrospective.observed(book,cut)
    old['rates']=[r for r in book.get('rates',[]) if r['recorded']<=cut.strftime('%Y-%m-%d %H:%M:%S')]
    if not any(e['at'][:10]<=day for a in old['accounts'] for e in ledger.current(a['entries'])):
        return dict(day=day,reason='截至此日还没有当时已录入的有效流水。')
    report=portfolio.report(db,old,day)
    return ledger.serial(dict(day=day,nav=report['nav'],rate=report['rate'],rows=positions(db,old,report)))


def build(db,book,d):
    if 'history' in d:
        return ledger_day(db,book,d['history'])
    r=portfolio.report(db,book)
    rows=positions(db,book,r)
    available=r['nav'] is not None and D(r['nav'])>0
    missing=[x['name'] for x in rows if x['local'] is None]
    gap='、'.join(missing)+' 缺价格。' if missing else ''
    if any(a['currency']=='HKD' for a in r['accounts']) and not r['rate']:
        gap+='缺有效港元汇率。'
    weights=[x['weight'] for x in rows if x['code']]
    data=dict(snapshot=fingerprint(r),rows=rows,day=r['day'],nav=r['nav'],rate=r['rate'],gap=gap,
              top=sum(weights[:3]) if available else None,
              stale=sorted({x['code'] for x in rows for s in x['sources'] if s['mark'] and s['mark']['day']!=r['day']}))
    points,reason=observations(db,book,rows,r['day']) if available else ([],gap or '暂无正资产净值。')
    data['risk']=measure(rows,points) if points else dict(reason=reason)
    if d.get('relations') is True:
        data['relations']=common(db,d['practice'],rows)
    return ledger.serial(data)
