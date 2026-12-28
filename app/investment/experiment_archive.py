"""Read-only views over immutable experiments and separate environment receipts."""
import json
import platform
import sqlite3
import sys
from datetime import datetime

from desk import check
import invest_store as store
from . import experiment_review, fingerprint, samples, validation

KIND='experiment-environment-v1'
TITLES={'event':'事件窗口','cash':'年度分组','factor':'因子排名','portfolio':'组合回测'}


def runtime():
    return dict(python=platform.python_implementation()+' '+platform.python_version(),
                system=sys.platform,sqlite=sqlite3.sqlite_version,timezone='UTC+08:00')


def remember(db,entry,previous):
    # Never attribute today's machine to an old document, even on a deduplicated Run.
    row=db.execute('SELECT rowid FROM notes WHERE id=?',(entry['id'],)).fetchone()
    if row[0]<=previous:
        return
    now=store.clock()
    doc=dict(experiment=entry['id'],at=entry['at'],runtime=runtime())
    samples.append(db,KIND,fingerprint([KIND,doc]),str(now.date()),now,doc)
    samples.check_capacity(db)


def environment(db,e):
    rows=db.execute("SELECT id,payload FROM notes WHERE kind=? AND json_extract(payload,'$.experiment')=?",
                    (KIND,e['id'])).fetchall()
    if not rows:
        return None
    doc=json.loads(rows[0]['payload'])
    check(len(rows)==1 and doc['at']==e['at'] and fingerprint([KIND,doc])==rows[0]['id'],'运行环境记录不一致。')
    return doc['runtime']


def data_parts(s):
    if s.get('frame'):
        return dict(source=s['source'],frame=s['frame'],financial=s['financial'])
    parts={'batches':s['batches']}
    if 'tape' in s:
        parts['tape']=s['tape']['frames']
    return parts


def metadata(db,e):
    s=e['snapshot']
    mode=s['plan']['settings']['mode']
    try:
        current=validation.algorithm(mode)
    except OSError:
        current=None
    return dict(environment=environment(db,e),current=current,compatible=s['algorithm']==current,
                input=fingerprint(data_parts(s)),output=fingerprint(e['result']),
                design=fingerprint(s['plan']),kind='portfolio' if 'tape' in s else mode)


def date_limit(d):
    value=d.get('asOf')
    if 'asOf' not in d:
        return None
    check(isinstance(value,str) and len(value)<=40,'历史截止无效。')
    try:
        stamp=datetime.fromisoformat(value)
    except ValueError:
        raise ValueError('历史截止无效。') from None
    check(stamp.tzinfo and stamp<=store.clock(),'历史截止时间不可用。')
    return stamp.astimezone(store.CN).isoformat()


def entries(db,d):
    offset=d.get('offset',0)
    query=d.get('query','')
    check(type(offset) is int and 0<=offset<=1000000 and type(query) is str and len(query)<=80,'请核对检索条件。')
    query=query.strip().casefold()
    rows=db.execute("""SELECT id,created,json_extract(payload,'$.snapshot.plan') plan,
          json_extract(payload,'$.snapshot.algorithm') algorithm FROM notes WHERE kind=?
          AND json_extract(payload,'$.snapshot.plan.code')=? AND json_extract(payload,'$.snapshot.plan.practice')=?
          ORDER BY rowid DESC""",(validation.KIND,d['code'],int(d['practice'])))
    matches=[]
    for row in rows:
        p=json.loads(row['plan'])
        mode=p['settings']['mode']
        kind='portfolio' if p.get('simulation') else mode
        if query not in ' '.join((row['id'],p['question'],p['pool'],TITLES[kind],row['created'])).casefold():
            continue
        matches.append(dict(id=row['id'],created=row['created'],mode=mode,kind=kind,title=TITLES[kind],
                            pool=p['pool'],question=p['question'],settings=p['settings'],window=p['window'],
                            algorithm=row['algorithm']))
    return dict(items=matches[offset:offset+50],offset=offset,total=len(matches),more=offset+50<len(matches))


def digest(db,e):
    s,r=e['snapshot'],e['result']
    meta=metadata(db,e)
    kind=meta['kind']
    metrics={}
    path=[]
    if kind=='portfolio':
        sim=r['simulation']
        all_days=sim['stats']['all']
        for key,title in [('trial','实验组'),('base','对照组')]:
            t=all_days[key]
            metrics[title+'费后']=experiment_review.pct(t['net'])
            metrics[title+'回撤']=experiment_review.pct(t['drawdown'])
            metrics[title+'费用']=t['fees']+' '+s['tape']['unit']
        metrics['同期基准']=experiment_review.pct(all_days['benchmark'])
        for point in sim['points']:
            path.append(dict(day=point['day'],value=float(point['trial']['equity'])/float(sim['points'][0]['trial']['equity'])))
    elif kind=='cash':
        for period,pair in zip(('探索','留出'),r['groups']):
            for side,x in zip(('实验组','对照组'),pair):
                rate='无样本' if x['rate'] is None else f"{x['rate']:.2f}%"
                metrics[period+' · '+side]=f"{rate}　{x['hits']}/{x['count']}"
        for i,b in enumerate(s['batches']):
            if i>=len(r.get('annuals',[])):
                break
            pairs=r['annuals'][i]['counts']
            metrics[b['market']+' · '+b['period']]=' 对 '.join(f'{k}/{n}' for k,n in pairs)
    elif kind=='event':
        metrics['披露版本']=s['source']['pin']['version']
        metrics['可见时间']=s['source']['pin']['visible']
        metrics['后续经营现金流变化']='缺少可比组' if r['growth'] is None else f"{r['growth']:.2f}%"
        for p in r['path']:
            path.append(dict(day=p['day'],value=p['stock']))
        metrics['窗口末 · 个股']=experiment_review.pct(r['path'][-1]['stock'])
        metrics['窗口末 · 基准']=experiment_review.pct(r['path'][-1]['index'])
    else:
        for b,p in zip(s['batches'],r['periods']):
            metrics[b['period']+' · 首位对照']=p['trial'][0]+' 对 '+p['base'][0]
    z=r.get('stability',{})
    if z.get('holdout'):
        metrics['训练选参']=str(z['fit']['chosen']['param'])+'%'
        for key,title in [('validation','向前验证'),('holdout','独立留出')]:
            v=z[key]['metric']
            metrics[title]=f'{v*100:+.2f} 个百分点' if kind=='cash' and v is not None else experiment_review.pct(v)
    for label,key in [('参数','parameters'),('佣金','costs')]:
        for x in z.get(key,[]):
            v=x['score']['metric']
            metrics[label+' · '+str(x['param'])+(' bp' if key=='costs' else '%')]=(
                f'{v*100:+.2f} 个百分点' if kind=='cash' and v is not None else experiment_review.pct(v))
    return dict(meta,id=e['id'],created=e['at'],plan=s['plan'],algorithm=s['algorithm'],metrics=metrics,
                exploratory=e.get('exploratory',False),
                path=path,units=len(s['frame']['rows']) if 'frame' in s else len(s['batches']),
                versions={k:fingerprint(v) for k,v in data_parts(s).items()})


def compare(db,d):
    check(isinstance(d.get('compare'),str) and d.get('id')!=d['compare'],'请选择两个不同的实验版本。')
    a,b=[digest(db,validation.load(db,dict(d,id=i))) for i in (d['id'],d['compare'])]
    same=a['kind']==b['kind'] and a['plan']['settings']['market']==b['plan']['settings']['market']
    aligned=same and a['input']==b['input'] and a['algorithm']==b['algorithm']
    return dict(left=a,right=b,same=same,aligned=aligned)


def view(db,d,e):
    cut=date_limit(d)
    check(not cut or e['at']<=cut,'此实验在所选时点尚不可见。')
    e['archive']=metadata(db,e)
    e['diagnosis']=experiment_review.latest(db,e,cut)
    if d.get('op')=='investExperimentReplay':
        # Check the cutoff first. Hash the newly computed document, not the archived one.
        check(e['archive']['compatible'],'计算版本已变化，请保留旧结果并新建实验。')
        fresh=validation.results(e['snapshot'])
        digest=fingerprint(fresh)
        check(fresh==e['result'] and digest==e['archive']['output'],'复算与旧结果不一致，原版已保留。')
        e['verified']=True
        e['verification']=dict(at=store.clock().isoformat(),runtime=runtime(),output=digest)
    return e


def validate_archive(db,practice):
    """Investment-side validator for the host's export/restore hooks."""
    check(not db.execute("""SELECT 1 FROM notes WHERE kind LIKE 'experiment-%'
          AND kind NOT IN (?,?,?) LIMIT 1""",(validation.KIND,KIND,experiment_review.KIND)).fetchone(),
          '不支持的实验档案版本。')
    ids=set()
    for row in db.execute('SELECT id,payload FROM notes WHERE kind=?',(validation.KIND,)):
        s=json.loads(row['payload'])['snapshot']
        d=dict(practice=practice,code=s['plan']['code'],id=row['id'])
        e=validation.load(db,d)
        ids.add(e['id'])
        environment(db,e)
    for row in db.execute('SELECT * FROM notes WHERE kind IN (?,?)',(KIND,experiment_review.KIND)):
        if row['kind']==experiment_review.KIND:
            doc,_=experiment_review.checked_diagnosis(row)
        else:
            doc=json.loads(row['payload'])
            check(fingerprint([KIND,doc])==row['id'],'实验附件损坏。')
        check(doc['experiment'] in ids,'实验附件或引用损坏。')
