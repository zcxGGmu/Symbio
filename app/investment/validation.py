"""Strict admission of point-in-time sample freezes. Never read the current watch list."""
from datetime import datetime
import hashlib
import json
from pathlib import Path

import desk
import invest_store as store
from . import event_study, factors, fingerprint, samples, simulation, stability, statements, strategy, valuation

KIND='experiment-frozen-v1'
MARKETS={'CN':'A 股','HK':'港股'}
CHECKS=('历史成分','停退市','交易日历','公司行动','原始来源','披露时点')


def algorithm(mode):
    parts=[KIND,strategy.code_version(),hashlib.sha256(Path(__file__).read_bytes()).hexdigest()]
    if mode=='factor':
        parts.extend([factors.source_id(),hashlib.sha256(Path(simulation.__file__).read_bytes()).hexdigest()])
    if mode in ('cash','factor'):
        parts.append(hashlib.sha256(Path(stability.__file__).read_bytes()).hexdigest())
    if mode=='event':
        parts.append(hashlib.sha256(Path(event_study.__file__).read_bytes()).hexdigest())
    return fingerprint(parts)


def annual(db,code,year,cut):
    docs=[x for x in statements.history(db,code,cut) if x['report']=='年报' and int(x['term'][:4])==year]
    desk.check(len(docs)==1,'缺少当时可见的唯一年报')
    x=docs[0]
    if code.endswith('.HK'):
        releases=valuation.inputs(db,code).get(('release',x['term'],''),[])
        ref=next((r for r in reversed(releases) if r['seen']<=cut.isoformat()),None)
        published=ref and ref['published']
    else:
        ref=None
        published=max(x['dates'][0]+x['dates'][2]) if x['dates'][0] and x['dates'][2] else None
    desk.check(published and x['term']<=published<str(cut.date()),'年报披露时点待核')
    return dict(x,published=published,release=ref)


def account_period(db,code,signal,now):
    year=int(signal[:4])
    prior=annual(db,code,year-1,samples.stamp(signal))
    cutoff=min(now,datetime(year+1,12,31,23,59,59,tzinfo=store.CN))
    following=annual(db,code,year,cutoff)
    issue=statements.comparable(following,prior)
    desk.check(not issue,issue)
    desk.check(following['published']>signal[:10],'结果期需晚于信号')
    net=prior['values'].get('net')
    a,b=[x['values'].get('cfo') for x in (prior,following)]
    desk.check(net is not None and net>0 and a is not None and a>0 and b is not None,
               '净利润或基期经营现金流非正，或缺少次年经营现金流')
    def source(x):
        return {k:x[k] for k in ('term','start','unit','standard','published','release','seen','version')}
    return dict(code=code,net=net,cfo=a,next=b,base=source(prior),outcome=source(following))


def select(db,plan,now):
    p,w=plan['settings'],plan['window']
    cash=p['mode']=='cash'
    markets=list(MARKETS) if p['market']=='BOTH' else [p['market']]
    first,last=(str(w['start'])+'-01-01',str(w['end'])+'-12-31') if cash else (w['first'],w['last'])
    slices={}
    for row in db.execute("""SELECT id,asof,json_extract(payload,'$.market') market FROM notes
           WHERE kind=? AND asof BETWEEN ? AND ? AND created<=? AND json_extract(payload,'$.pool')=?
           ORDER BY asof DESC,rowid DESC""",(samples.FROZEN,first,last,now.isoformat(),plan['pool'])):
        if row['market'] not in markets:
            continue
        key=(row['market'],row['asof'][:4] if cash else row['asof'])
        slices.setdefault(key,[]).append((row['asof'],row['id']))
        desk.check(len(slices)<=50,'一次最多检查 50 份截面，请缩短日期范围。')
    if cash:
        for m in markets:
            for y in range(w['start'],w['end']+1):
                slices.setdefault((m,str(y)),[])
    if not slices:
        slices[(markets[0],first)]=[]
    return sorted(slices.items())


def inspect(db,plan,now):
    p=plan['settings']
    cash=p['mode']=='cash'
    history=samples.versions(db,now)
    issues=[]
    batches=[]
    size=0
    reference=None
    for (market,period),choices in select(db,plan,now):
        group=MARKETS[market]+' · '+period
        def fail(i,reason):
            item=dict(group=group,check=CHECKS[i],reason=reason)
            if item not in issues and len(issues)<150:
                issues.append(item)
        if not choices:
            fail(0,'缺少冻结截面，请在历史样本库核对该池当时的成分。')
            continue
        day,uid=choices[0]
        if len(choices)>1 and choices[1][0]==day:
            fail(0,'同日存在多个截面，请分池核对信号版本。')
            continue
        row=db.execute('SELECT * FROM notes WHERE id=?',(uid,)).fetchone()
        size+=len(row['payload'])
        desk.check(size<=32_000_000,'样本过大，请缩小区间。')
        s=samples.read(row)['sample']
        signal=s['until']
        desk.check(signal<=now.isoformat() and s['pool']==plan['pool'],'资料区或信号时点错误。')
        rebuilt=samples.build(db,dict(market=market,pool=s['pool'],until=signal,span=s['span'],weight=s['weight']),now)
        if rebuilt['digest']!=uid:
            fail(4,'历史原始记录缺失或与冻结版本不符，请核对原始截面。')
        if not cash and reference and reference!=(s['span'],s['weight']):
            fail(0,'因子截面的回看期或对照权重不同。')
        reference=(s['span'],s['weight'])
        if s['bias'] or not s['count'] or not s['coverage']:
            fail(0,'、'.join(s['bias']) or '缺少权威成分总数')
        if s['issues']:
            fail(2,'、'.join(s['issues']))
        days=[x['date'] for x in s['calendar'] if x['sessions']]
        if len(days)!=s['span']+1 or days[-1:]!=[day]:
            fail(2,'回看窗口交易日不完整')
        exits=next((v for v in reversed(history.get((market,s['pool'],'exits','',day),[]))
                    if v['visible']<=now.isoformat()),None)
        # The coverage register can be supplemented later. It never participates in signal construction.
        lost=[r['code'] for r in s['rows'] if r['status']=='delisted']
        if not exits or int(exits['value'])!=len(lost):
            fail(1,'退市历史缺失或数量不符，请补核 '+day+' 的 exits 来源及调出记录。')
        pack=dict(market=market,period=period,until=signal,id=uid,exits=exits,delisted=lost,
                  count=s['count'],weight=s['weight'],span=s['span'],rows=[],coverage=s['coverage'])
        if not cash:
            pack['baseline']=s['ranked']
            if s['count']<2:
                fail(0,'每个截面至少需要两家可比公司。')
        for r in s['rows']:
            code=r['code']
            if r['status']=='unknown' or (r['status']=='delisted' and r['member']['value']!='out'):
                fail(1,code+' 停退市或调出状态不完整')
            if r['member']['value']=='out':
                continue
            if r['status']!='trading':
                fail(1,code+' 信号日停牌或状态待核')
            actions={a['date'] for a in r['actions'] if a['value']!='unknown'}
            if not set(days[1:])<=actions:
                fail(3,code+' 缺少逐日公司行动核验，未发生也须标记 none')
            if not r['signal'] or not r['bars'] or any(not b.get('version') or not b.get('provider') or
                                                       b['acquired']>signal for b in r['bars']):
                fail(4,code+' '+(r.get('reason') or '原价、版本或收录时间缺失'))
                continue
            try:
                if cash:
                    pack['rows'].append(account_period(db,code,signal,now))
                else:
                    values,proof,error=strategy.financial(db,code,signal,r['bars'][-1]['close'],p)
                    desk.check(not error,error)
                    pack['rows'].append(dict(code=code,proof=proof,values=dict(r['signal'],**values),
                                             closes=[b['adjusted'] for b in r['bars']],price=r['bars'][-1]['close']))
                    if 'simulation' in plan:
                        pack['rows'][-1]['bars']=[{k:b[k] for k in ('date','close','version','provider','acquired')}
                                                   for b in r['bars'][-2:]]
            except ValueError as exc:
                fail(5,code+' · '+str(exc))
        batches.append(pack)
    if not cash and len(batches)<2:
        issues.append(dict(group='因子与成本',check=CHECKS[0],reason='至少需要两个不同信号日。'))
    snapshot=dict(plan=plan,batches=batches,algorithm=algorithm(p['mode']))
    if not cash:
        snapshot['catalog']=factors.catalog()
    checks=list(CHECKS)
    if 'simulation' in plan:
        checks.append('竞价与基准')
        if not issues:
            try:
                snapshot['tape']=simulation.freeze(db,plan,batches)
            except ValueError as exc:
                issues.append(dict(group='逐日模拟',check=checks[-1],reason=str(exc)))
    audit=dict(stamp=fingerprint(snapshot),checks=checks,issues=issues,
               count=sum(x['count'] for x in batches),dates=len(batches),
               periods=[{k:b[k] for k in ('market','period','until','count','id')} for b in batches])
    return snapshot,audit


def results(snapshot):
    p=snapshot['plan']['settings']
    if p['mode']=='event':
        return event_study.results(snapshot)
    w=snapshot['plan']['window']
    if p['mode']=='factor':
        report=factors.evaluate(snapshot)
        if 'tape' in snapshot:
            report['simulation']=simulation.run(snapshot,report['periods'])
            report['stability']=stability.portfolio(snapshot,report)
        return report
    groups=[[[0,0],[0,0]],[[0,0],[0,0]]]
    annuals=[]
    for batch in snapshot['batches']:
        period=int(int(batch['period'])>=w['holdout'])
        local=[[0,0],[0,0]]
        for row in batch['rows']:
            side,hit=stability.classify(row,p['threshold'],p['growth'])
            groups[period][side][0]+=int(hit)
            groups[period][side][1]+=1
            local[side][0]+=int(hit)
            local[side][1]+=1
        annuals.append(dict(period=batch['period'],market=batch['market'],counts=local))
    return dict(mode='cash',annuals=annuals,stability=stability.cash(snapshot),groups=[[dict(hits=k,count=n,rate=k*100/n if n else None)
                                    for k,n in stage] for stage in groups])


def load(db,d):
    row=db.execute('SELECT * FROM notes WHERE kind=? AND id=?',(KIND,d.get('id'))).fetchone()
    desk.check(row,'没有找到本区实验。')
    doc=json.loads(row['payload'])
    plan=doc['snapshot']['plan']
    desk.check(row['id']==fingerprint([KIND,doc]) and plan['practice'] is d['practice']
               and plan['code']==d['code'],'实验版本或证券不符。')
    entry=dict(doc,id=row['id'],at=row['created'])
    if 'stability' in entry['result']:
        # A prior result from this pool may already have revealed the holdout.
        prior=db.execute("""SELECT 1 FROM notes WHERE kind=? AND rowid<(SELECT rowid FROM notes WHERE id=?)
                 AND json_extract(payload,'$.snapshot.plan.pool')=?
                 AND json_extract(payload,'$.snapshot.plan.settings.mode')=?
                 AND json_extract(payload,'$.snapshot.plan.practice')=?
                 AND (json_type(payload,'$.result.groups')='array'
                      OR json_type(payload,'$.result.simulation.stats.outside')='object') LIMIT 1""",
                 (KIND,row['id'],plan['pool'],plan['settings']['mode'],int(plan['practice']))).fetchone()
        entry['exploratory']=bool(prior)
    return entry


def action(db,d,plan=None):
    op=d['op']
    now=store.clock()
    if op=='investExperimentList':
        return dict(items=[dict(r) for r in db.execute("""SELECT id,created,json_extract(payload,'$.snapshot.plan.pool') pool,
                    json_extract(payload,'$.snapshot.plan.settings.mode') mode FROM notes WHERE kind=?
                    AND json_extract(payload,'$.snapshot.plan.code')=? AND json_extract(payload,'$.snapshot.plan.practice')=?
                    ORDER BY rowid DESC LIMIT 50""",(KIND,d['code'],int(d['practice'])))])
    if op in ('investExperimentReplay','investExperimentRead'):
        entry=load(db,d)
        if op=='investExperimentReplay':
            desk.check(entry['snapshot']['algorithm']==algorithm(entry['snapshot']['plan']['settings']['mode']),'计算版本已变化，请保留旧结果并新建实验。')
            desk.check(results(entry['snapshot'])==entry['result'],'复算与旧结果不一致，原版已保留。')
            entry['verified']=True
        return entry
    if 'eventQuestion' in plan:
        snapshot,audit=event_study.inspect(db,d,now,plan['eventQuestion'],algorithm('event'))
    else:
        snapshot,audit=inspect(db,plan,now)
    if op=='investExperimentCheck':
        return audit
    desk.check(not audit['issues'],'历史资料未通过核对，请重新检查。')
    samples.confirm(d,audit['stamp'])
    doc=dict(snapshot=snapshot,result=results(snapshot))
    uid=fingerprint([KIND,doc])
    if not db.execute('SELECT id FROM notes WHERE id=?',(uid,)).fetchone():
        desk.check(len(store.encoded(doc))<=8_000_000,'快照超过 8 MB，请分池核对。')
        samples.append(db,KIND,uid,str(now.date()),now,doc)
        samples.check_capacity(db)
    return load(db,dict(d,id=uid))
