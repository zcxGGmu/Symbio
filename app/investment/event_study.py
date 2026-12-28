"""Disclosure-window study. T is the first market close after the pinned material was visible."""
from datetime import timedelta
from decimal import Decimal as D

from desk import check
import invest_store as store
from . import fingerprint, industry, matching, samples, statements


def resolve(db,d,now):
    ref=d.get('event')
    check(type(ref) is dict,'请先选择带版本的披露。')
    anchor=subject=d['code']
    topic=None
    if 'id' in ref:
        t=industry.load(db,dict(ref,practice=d['practice']))
        pin=t.get('sources',{}).get(ref.get('ref'))
        node=next((n for n in t['nodes'] if n['id']==ref.get('target')),None)
        check(node and pin and industry.fresh(db,t,[pin['id']]),'课题目标或材料已变化，请重新选择。')
        anchor,subject=pin['code'],node['code']
        topic=dict(title=t['title'],id=t['id'],rev=t['rev'],target=node['id'],ref=pin['id'])
    doc=next((r for r in store.materials(db,anchor,now)
              if r['kind'] in ('公司','财报') and r['evidence']['version']==ref.get('version')),None)
    check(doc and doc['evidence']['published'],'缺少可核对的披露时点或版本已变化。')
    meta=doc['evidence']
    if topic:
        check(pin['version']==meta['version'],'课题披露版本不符。')
    else:
        pin=dict(title=doc['title'],code=anchor,source=doc['source'],text=doc['text'] or doc['title'],
                 date=doc['date'],uid=doc['uid'],index=not doc['text'],
                 **{k:meta[k] for k in ('revision','version','visible')})
    return dict(pin=pin,subject=subject,topic=topic,published=meta['published'],acquired=meta['acquired'])


def window(db,source,radius,now):
    code=source['subject']
    market='HK' if code.endswith('.HK') else 'CN'
    index='HSI.HK' if market=='HK' else '000300.SH'
    ev=matching.Evidence(db,dict(market=market),now)
    moment=samples.stamp(source['pin']['visible'])
    check(moment<=now,'事件材料尚不可见。')
    before,after,days=[],[],{}
    def session(offset):
        day=str(moment.date()+timedelta(days=offset))
        check(day<=str(now.date()),'还没有完整的事件后交易窗口。')
        cal=ev.at('calendar','',min(day+'T23:59:59+08:00',now.isoformat()))
        check(cal,day+' 交易日历缺失。')
        close='12:00' if cal['value']=='half' else '16:00' if market=='HK' else '15:00'
        stamp=day+'T'+close+':00+08:00'
        check(cal['visible']<=stamp,day+' 日历在收盘后才可见。')
        days[day]=cal
        return stamp if cal['value']!='closed' else None
    for offset in range(42):
        stamp=session(offset)
        if stamp:
            (after if stamp>moment.isoformat() else before).append(stamp)
        if len(after)>radius:
            break
    for offset in range(-1,-43,-1):
        if len(before)==radius:
            break
        stamp=session(offset)
        if stamp:
            before.insert(0,stamp)
    check(len(before)==radius and len(after)==radius+1,'交易窗口不足。')
    rows=[]
    for i,stamp in enumerate(before+after):
        day=stamp[:10]
        cutoff=min(samples.stamp(day+'T23:59:59+08:00'),now)
        if i<radius:
            cutoff=min(cutoff,moment)
        status=ev.at('status',code,stamp)
        check(status and status['value']=='trading',day+' 交易状态缺失或停退市。')
        act=ev.at('action',code,stamp)
        check(act and act['value']=='none' and not ev.notice(code,cutoff.isoformat()),
              day+' 公司行动未核清，暂停原价比较。')
        def close(symbol):
            bar=samples.prices(db,symbol,day,day,cutoff).get(day)
            check(bar and bar['acquired']>=stamp and bar['close']>0 and bar['provider'],
                  day+' '+symbol+' 缺少当时可用的收盘价。')
            return {k:bar[k] for k in ('close','acquired','provider','version')}
        rows.append(dict(day=day,offset=i-radius,stock=close(code),index=close(index),status=status,action=act))
    return dict(rows=rows,calendar=[days[k] for k in sorted(days)],index=index,market=market)


def accounting(db,source,now):
    from .validation import annual
    code=source['subject']
    visible=samples.stamp(source['pin']['visible'])
    def find(cut,after):
        for year in sorted({int(x['term'][:4]) for x in statements.history(db,code,cut)
                            if x['report']=='年报'},reverse=not after):
            try:
                x=annual(db,code,year,cut)
            except ValueError:
                continue
            if not after or x['term']>=str(visible.date()) and x['published']>str(visible.date()):
                return x
    first,last=find(visible,False),find(now,True)
    def view(doc):
        if not doc:
            return None
        return dict(term=doc['term'],unit=doc['unit'],published=doc['published'],seen=doc['seen'],
                    version=doc['version'],net=doc['values'].get('net'),cfo=doc['values'].get('cfo'))
    reason=statements.comparable(last,first) if first and last else '缺少可比的披露前年报或后续年报'
    return dict(prior=view(first),later=view(last),reason=reason)


def inspect(db,d,now,question,algorithm):
    source=resolve(db,d,now)
    radius=d.get('radius')
    check(type(radius) is int and radius in (1,3,5),'请选择事件窗口。')
    frame=window(db,source,radius,now)
    plan=dict(code=d['code'],practice=d['practice'],question=question,pool=source['subject'],
              settings=dict(mode='event',market=frame['market']),window=dict(radius=radius))
    snapshot=dict(plan=plan,source=source,frame=frame,financial=accounting(db,source,now),
                  algorithm=algorithm,batches=[])
    return snapshot,dict(stamp=fingerprint(snapshot),source=source,dates=[r['day'] for r in frame['rows']],
                         index=frame['index'],reason=snapshot['financial']['reason'],issues=[])


def results(s):
    rows=s['frame']['rows']
    start=next(r for r in rows if r['offset']==-1)
    path=[]
    for r in rows:
        def change(k):
            return float(D(str(r[k]['close']))/D(str(start[k]['close']))-1)
        a,b=change('stock'),change('index')
        path.append(dict(day=r['day'],offset=r['offset'],stock=a,index=b,spread=a-b))
    f=s['financial']
    growth=None
    if not f['reason'] and f['later']['cfo'] is not None and f['prior']['cfo'] is not None:
        growth=statements.growth(f['later']['cfo'],f['prior']['cfo'])[0]
    return dict(mode='event',path=path,growth=growth)
