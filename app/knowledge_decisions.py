"""Private, versioned decisions. Count explicit assessments, not completions or keywords."""
from collections import Counter
import json

import desk
import knowledge as lib
import knowledge_progress as progress
import learning
from desk import check, clean, ident

LABELS=('支持','反驳','不确定')
CHOICES=('维持原判断','补充条件','修正判断','推翻原判断')
STALE='判断、任务或原文已变化，请重新打开复盘。'
INVALID='判断记录无效，请核对备份。'


def required(value,size):
    value=clean(value,size)
    check(learning.norm(value),'请完整填写判断、验证标准和本次条件。')
    return value


def positive(n):
    return type(n) is int and n>0


def validate(data):
    check(isinstance(data,dict) and len(data)<=500,INVALID)
    for k,row in data.items():
        check(isinstance(row,dict) and set(row)=={'id','title','rev','rounds'} and ident(k)==row['id']
              and positive(row['rev']) and required(row['title'],65)==row['title']
              and isinstance(row['rounds'],list) and row['rounds'],INVALID)
        rev=0
        seen=set()
        for i,r in enumerate(row['rounds']):
            check(isinstance(r,dict) and set(r)=={'at','choice','claim','criterion','reason','marks'}
                  and clean(r['at'],64) and required(r['claim'],250)==r['claim']
                  and required(r['criterion'],360)==r['criterion'] and isinstance(r['marks'],list),INVALID)
            check((i==0 and r['choice']=='初始判断' and r['reason']=='') or
                  (i>0 and r['choice'] in CHOICES and required(r['reason'],600)==r['reason']),INVALID)
            this_round=set()
            for v in r['marks']:
                check(isinstance(v,dict) and set(v)=={'task','label','condition','at'}
                      and v['label'] in LABELS and required(v['condition'],100)==v['condition']
                      and clean(v['at'],64),INVALID)
                ref=v['task']
                check(isinstance(ref,dict) and set(ref)=={'id','rev','epoch'} and ident(ref['id'])
                      and positive(ref['rev']) and positive(ref['epoch']),INVALID)
                pair=(ref['id'],ref['epoch'])
                check(pair not in seen,INVALID)
                this_round.add(pair)
            seen.update(this_round)
            rev+=1+len(r['marks'])
        check(rev==row['rev'],INVALID)
    return data


def load():
    p=lib.base()/'decisions.json'
    check(not p.is_symlink(),INVALID)
    if not p.exists():return {}
    check(p.is_file() and p.stat().st_size<=1900000,INVALID)
    return validate(json.loads(p.read_text('utf8')))


def decision_current(ref):
    try:
        row=load().get(ident(ref['id']))
        return bool(row and row['rev']==ref['rev'])
    except (OSError,KeyError,ValueError,TypeError):
        return False


def dependencies(journal,task):
    # A claim cannot verify itself through a draft that cites its own memory.
    pending=[task]
    seen=set()
    decisions=set()
    while pending:
        t=pending.pop()
        if t['id'] in seen:continue
        seen.add(t['id'])
        for ref in t.get('recall',[]):
            m=journal.mem.get(ref['id'])
            if not m:continue
            if m.get('decisionReview'):decisions.add(m['decisionReview']['id'])
            pending.extend(journal.tasks[p['id']] for p in learning.refs(m) if p['id'] in journal.tasks)
    return decisions


def eligible(journal):
    return {t['id']:dict(t,dependencies=dependencies(journal,t)) for t in journal.tasks.values()
            if t['scene']=='review' and t['state']=='已验收' and t.get('scope')=='knowledge'
            and (t.get('basis') or {}).get('kind')=='knowledge' and not journal.problem(t,strict=True)}


def summary(t):
    return dict(id=t['id'],rev=t['rev'],epoch=t.get('epoch',1),title=t['title'],
                source=t['basis']['title'],version=t['basis']['version'],at=t['at'])


def summarize(r,tasks):
    trials=[]
    latest={}
    for mark in r['marks']:
        ref=mark['task']
        t=tasks.get(ref['id'])
        valid=bool(t and learning.same(ref,t))
        item=dict(mark,valid=valid,previous=False)
        if valid:item.update(current=summary(t))
        # A new assessment after reopening also supersedes the obsolete mark.
        key=ref['id']
        if key in latest:latest[key]['previous']=True
        latest[key]=item
        trials.append(item)
    results=[v for v in latest.values() if v['valid']]
    counts={name:sum(v['label']==name for v in results) for name in LABELS}
    names={}
    conditions=Counter()
    supporting=Counter()
    for v in results:
        # Preserve meaningful punctuation in thresholds and labels, e.g. <10 vs >10.
        term=' '.join(lib.fold(v['condition']).split())
        names.setdefault(term,v['condition'])
        if v['label']=='反驳':conditions[term]+=1
        if v['label']=='支持':supporting[term]+=1
    patterns=[dict(condition=names[k],count=n,support=supporting[k]) for k,n in conditions.most_common() if n>=2]
    return dict({k:v for k,v in r.items() if k!='marks'},counts=counts,patterns=patterns,trials=trials,
                invalid=len(latest)-len(results))


def view(row,tasks):
    rounds=[summarize(r,tasks) for r in row['rounds']]
    earlier={(v['task']['id'],v['task']['epoch']) for r in rounds[:-1] for v in r['trials']}
    options=[t for t in tasks.values() if (t['id'],t.get('epoch',1)) not in earlier]
    available=[summary(t) for t in options if row['id'] not in t['dependencies']]
    available.sort(key=lambda t:(t['at'],t['id']),reverse=True)
    signature=progress.digest([getattr(desk.ZONE,'practice',False),row['id'],row['rev'],
                               [(v['task']['id'],v['valid']) for r in rounds for v in r['trials']]])
    return dict(row,rounds=rounds,available=available,dependent=len(options)-len(available),signature=signature)


def overview(data,tasks):
    rows=[]
    for row in data.values():
        r=summarize(row['rounds'][-1],tasks)
        rows.append(dict(id=row['id'],rev=row['rev'],title=row['title'],claim=r['claim'],
                         counts=r['counts'],invalid=r['invalid'],patterns=r['patterns'],number=len(row['rounds']),
                         at=r['trials'][-1]['at'] if r['trials'] else r['at']))
    rows.sort(key=lambda r:(bool(r['patterns']),bool(r['invalid']),r['at']),reverse=True)
    return dict(rows=rows,attention=sum(bool(r['patterns'] or r['invalid']) for r in rows))


def checked(data,d,tasks):
    row=data.get(ident(d['id']))
    check(row,STALE)
    s=view(row,tasks)
    check(d.get('rev')==row['rev'] and d.get('signature')==s['signature'],STALE)
    return row,s


def verify_memory(j,d):
    ref=d.get('decisionReview')
    check(isinstance(ref,dict) and d.get('scene')=='review' and not d.get('task')
          and not d.get('basis') and not d.get('pattern'),STALE)
    _,s=checked(load(),ref,eligible(j))
    rated={v['current']['id']:v for v in s['rounds'][-1]['trials'] if v['valid'] and not v['previous']}
    sources=d.get('sources')
    check(isinstance(sources,list) and 1<=len(sources)<=5 and all(
        isinstance(p,dict) and isinstance(p.get('id'),str) and p['id'] in rated and p.get('rev')==rated[p['id']]['current']['rev']
        for p in sources),STALE)
    if any(v['label']=='反驳' for v in rated.values()):
        check(any(rated[p['id']]['label']=='反驳' for p in sources),'请至少保留一条反例作为依据。')
    return dict(id=s['id'],rev=s['rev'])


def new_round(d,first):
    choice='初始判断' if first else d.get('choice')
    check(first or choice in CHOICES,'请选择本次决定。')
    return dict(claim=required(d.get('claim'),250),criterion=required(d.get('criterion'),360),
                choice=choice,reason='' if first else required(d.get('reason'),600),marks=[],at=lib.now())


def action(d):
    op=d['op']
    write=op in ('knowledgeDecisionCreate','knowledgeDecisionRate','knowledgeDecisionRevise')
    with lib.writing() if write else desk.LOCK:
        data=load()
        if write:check(d.get('confirm') is True,'请确认判断记录。')
        if op=='knowledgeDecisionCreate':
            title=required(d.get('title'),65)
            check(all(lib.fold(title)!=lib.fold(t['title']) for t in data.values()),'同名判断已存在，请继续原记录。')
            row=dict(id=desk.uid(),title=title,rev=0,rounds=[new_round(d,True)])
        else:
            if op=='knowledgeDecisionList' and not data:return overview(data,{})
            tasks=eligible(desk.journal())
            if op=='knowledgeDecisionList':return overview(data,tasks)
            if op=='knowledgeDecisionRead':
                row=data.get(ident(d['id']))
                check(row,STALE)
                return view(row,tasks)
            row,s=checked(data,d,tasks)
            current=row['rounds'][-1]
            if op=='knowledgeDecisionRevise':
                check(sum(s['rounds'][-1]['counts'].values()),'请先标记至少一次仍然有效的验证。')
                row['rounds'].append(new_round(d,False))
            else:
                ref=d.get('task')
                available=s['available']
                if op=='knowledgeDecisionTrial' and d.get('history') is True:
                    available=[v['current'] for r in s['rounds'] for v in r['trials'] if v['valid']]
                check(isinstance(ref,dict) and any(t['id']==ref.get('id') and t['rev']==ref.get('rev')
                      for t in available),STALE)
                t=tasks[ref['id']]
                if op=='knowledgeDecisionTrial':
                    return dict(summary(t),question=t.get('sourceQuestion',''),quote=t['basis']['quote'],
                                sourceId=t['basis']['id'],result=t['text'],proof=t['proof'],signal=t['signal'],fix=t['fix'])
                check(op=='knowledgeDecisionRate' and d.get('label') in LABELS,'请选择本次结果。')
                mark=dict(task=learning.pointer(t),label=d['label'],condition=required(d.get('condition'),100),at=lib.now())
                prior=next((a for a in reversed(current['marks']) if learning.same(a['task'],t)),None)
                check(not prior or (prior['label'],prior['condition'])!=(mark['label'],mark['condition']),
                      '相同记录已经保存。')
                current['marks'].append(mark)
        row['rev']+=1
        data[row['id']]=row
        lib.write(lib.base()/'decisions.json',validate(data))
        return dict(id=row['id'],rev=row['rev'])
