"""Read-only calendar reviews of explicit judgments and verified knowledge work."""
from collections import defaultdict
from datetime import date, timedelta

import desk
import knowledge as lib
import knowledge_decisions as decisions
import knowledge_gaps as gaps
import knowledge_research as research
import knowledge_study as study
import learning
from desk import check


def shift(start,n):
    y,m=divmod(start.year*12+start.month-1+n,12)
    return date(y,m+1,1)


def period(d):
    today=date.fromisoformat(lib.now()[:10])
    unit=d.get('unit','month')
    check(unit in ('month','quarter'),'请选择月度或季度。')
    width=1 if unit=='month' else 3
    try:
        anchor=d.get('month',today.isoformat()[:7])
        point=date.fromisoformat(anchor+'-01')
        check(point.isoformat()[:7]==anchor and 2<=point.year<=9998,'请输入有效年月。')
    except (TypeError,ValueError):raise ValueError('请输入有效年月。') from None
    start=point.replace(month=1+(point.month-1)//width*width)
    check(point<=today,'请选择本期或更早的日期。')
    before=shift(start,-width)
    after=shift(start,width)
    end=min(today,after-timedelta(days=1))
    return dict(unit=unit,start=str(start),end=str(end),today=str(today),month=anchor,
                name=f'{start.year} 年 '+(f'{start.month} 月' if width==1 else f'第 {(start.month-1)//3+1} 季度'),
                previous=str(before),previousEnd=str(start-timedelta(days=1)),
                next=str(after)[:7] if after<=today else '',partial=end<after-timedelta(days=1))


def input_tasks(journal):
    return [t for t in journal.tasks.values() if t['scene']=='review' and t.get('scope')=='knowledge'
            and (t.get('basis') or {}).get('kind')=='knowledge']


def acceptances(task,end):
    # Preserve the first date of each uninterrupted acceptance. Proof edits change
    # the epoch, but are not another experiment. Only consider edits by period end.
    accepted=None
    for path in desk.versions('任务',task['id']):
        row=desk._cached(path,path.stat().st_mtime_ns)
        day=row['at'][:10]
        if day>end:continue
        if row['state']=='已验收':
            accepted=(accepted[0] if accepted else day,row.get('epoch',1))
        elif accepted:
            yield accepted
            accepted=None
    if accepted:yield accepted


def totals():
    return dict(created=0,changes=0,maintained=0,accepted=0,rechecks=0,corrected=0,
                judgments=0,invalid=0,labels={label:0 for label in decisions.LABELS})


def evaluations(rows,eligible,start,end,prior,events,marks):
    """Do not let a later relabel rewrite an earlier period. Recheck evidence now."""
    count=totals()
    grouped=defaultdict(dict)
    replaced=set()
    for row in rows.values():
        involved=False
        for n,r in enumerate(row['rounds']):
            when=r['at'][:10]
            if when>end:continue
            if when>=start:
                involved=True
                if not n:count['created']+=1
                else:
                    count['maintained' if r['choice']=='维持原判断' else 'changes']+=1
                    events.append(dict(id=row['id'],title=row['title'],at=when,choice=r['choice'],
                          before=row['rounds'][n-1]['claim'],after=r['claim'],reason=r['reason'],number=n+1))
            latest={}
            for mark in r['marks']:
                day=mark['at'][:10]
                if day>end:continue
                key=mark['task']['id']
                if day>=start:
                    involved=True
                    if key in latest and latest[key]['task']['epoch']==mark['task']['epoch']:
                        count['corrected']+=1
                latest[key]=mark
            for key,m in latest.items():
                if m['at'][:10]<start:continue
                identity=(row['id'],n,key)
                replaced.add(identity)
                task=eligible.get(key)
                if not learning.same(m['task'],task):
                    count['invalid']+=1
                    continue
                count['labels'][m['label']]+=1
                marks.append(dict(id=row['id'],title=row['title'],number=n+1,at=m['at'][:10],
                                  task=task['title'],label=m['label'],condition=m['condition']))
                normal=' '.join(lib.fold(m['condition']).split())
                group=grouped[normal].setdefault(m['label'],{})
                group.setdefault(identity,dict(condition=m['condition'],task=task['title'],id=row['id'],title=row['title']))
        if involved:count['judgments']+=1
    patterns=[]
    for term,by_label in grouped.items():
        # Keep last period's totals intact. A corrected observation must no
        # longer count as a second counterexample to the same judgment.
        against={k[-1]:v for k,v in by_label.get('反驳',{}).items()}
        then={k[-1]:v for k,v in prior.get(term,{}).items() if k not in replaced and k[-1] not in against}
        if not against or len(against)+len(then)<2:continue
        cases=list(against.values())
        patterns.append(dict(condition=cases[0]['condition'],count=len(cases),support=len({k[-1] for k in by_label.get('支持',{})}),
              previous=len(then),cases=cases,earlier=list(then.values())))
    patterns.sort(key=lambda p:-(p['count']+p['previous']))
    return count,patterns,{k:v['反驳'] for k,v in grouped.items() if v.get('反驳')}


def actions(journal,eligible,scope,now,prior):
    recent=[]
    linked=set()
    for task in input_tasks(journal):
        key=task['id']
        history=acceptances(task,scope['end'])
        if key in eligible:
            ref=task['basis']
            linked.add(ref['id'])
            if ref.get('run'):
                run=study.run_for(lib.read(ref['id']),ref['run'],strict=True)
                linked.update(p['id'] for p in run['refs'])
        last=None
        for i,(day,epoch) in enumerate(history):
            if not scope['previous']<=day<=scope['end']:continue
            which=now if day>=scope['start'] else prior
            which['rechecks' if i else 'accepted']+=1
            if which is now:last=(day,epoch)
        if last:
            current=key in eligible and task.get('epoch',1)==last[1]
            if current:
                recent.append(dict(learning.pointer(task),date=last[0],available=True,
                                   title=task['title'],source=task['basis']['title']))
            else:
                recent.append(dict(date=last[0],available=False,title='验收依据已变化，暂不展示旧内容',source=''))
    recent.sort(key=lambda t:t['date'],reverse=True)
    return recent,linked


def prompts(j,linked,today):
    # The current catalog has no historical membership log. Never backdate it.
    topics=[t for t in research.topics() if t['folder'] and not t['archived']]
    gaps_now=[]
    if topics:
        rows=lib.listing({})['rows']
        available=[r for r in rows if not r.get('pending') and r['state'] not in ('已忽略','已撤回')]
        threshold=str(date.fromisoformat(today)-timedelta(days=30))
        for t in topics:
            inside=[r for r in available if gaps.inside(r,t)]
            if any(r['id'] in linked for r in inside):continue
            originals=[r for r in inside if gaps.eligible(r) and not r.get('markdown') and r['coverage']!='仅标题']
            if not originals:continue
            earliest=min(r['created'][:10] for r in originals)
            if earliest<=threshold:
                gaps_now.append(dict(id=t['id'],title=t['title'],count=len(originals),since=earliest))
    gaps_now.sort(key=lambda g:g['since'])
    revisit=[]
    for m in j.mem.values():
        if m['scene']!='review' or m.get('scope')!='knowledge' or m['status']!='有效':continue
        status,score=j.assess(m)
        if status not in ('已到期','自动暂停','来源待核'):continue
        revisit.append(dict(title=m.get('topic') or '未命名知识记忆',state=status,useful=score['有用'],errors=score['有误'],
                            decision=(m.get('decisionReview') or {}).get('id','')))
    revisit.sort(key=lambda m:(m['state']!='已到期',-m['useful'],m['title']))
    return dict(gaps=gaps_now,revisit=revisit)


def report(d):
    span=period(d)
    rows=decisions.load()
    j=desk.journal()
    eligible=decisions.eligible(j)
    before,_,past=evaluations(rows,eligible,span['previous'],span['previousEnd'],{},[],[])
    events=[]
    marks=[]
    now,patterns,_=evaluations(rows,eligible,span['start'],span['end'],past,events,marks)
    marks.sort(key=lambda m:m['at'],reverse=True)
    events.sort(key=lambda e:(e['at'],e['number']),reverse=True)
    trials,linked=actions(j,eligible,span,now,before)
    current=prompts(j,linked,span['today']) if not span['next'] else dict(gaps=[],revisit=[])
    suggestions=[]
    if patterns:
        suggestions.append('先做一次对照。保持其他条件不变，只改变「'+patterns[0]['condition']+'」，记录支持与反驳两类结果。')
    if now['invalid'] or any(not item['available'] for item in trials):
        suggestions.append('有验收或标记的依据已经变化，先核对原文和重开的任务，再使用旧判断。')
    if current['gaps']:
        suggestions.append('从「'+current['gaps'][0]['title']+'」选一句能被推翻的判断，安排一次小实验。')
    if current['revisit']:
        suggestions.append('复查「'+current['revisit'][0]['title']+'」的依据与例外，核对后再决定是否重新提炼。')
    if not suggestions and events:
        suggestions.append('为「'+events[0]['title']+'」的新一轮判断补一条能推翻它的验证。')
    if not suggestions and trials:
        suggestions.append('回看本期验收，挑一条结果与原判断对照，记下成立的条件。')
    if not suggestions:suggestions.append('先记录一个具体判断和反驳标准，完成一次验收后再看变化。')
    return dict(span=span,counts=now,previous=before,events=events,patterns=patterns,
                trials=trials,marks=marks,suggestions=suggestions,**current)


def action(d):
    with desk.LOCK:
        if d['op']=='knowledgeReflection':return report(d)
        task=decisions.eligible(desk.journal()).get(desk.ident(d['id']))
        span=period(d)
        day=d.get('date')
        check(task and task['rev']==d.get('rev') and task.get('epoch',1)==d.get('epoch')
              and isinstance(day,str) and span['start']<=day<=span['end']
              and (day,d['epoch']) in acceptances(task,span['end']),'验收结果已变化，请重新查看报告。')
        return dict(decisions.summary(task),question=task.get('sourceQuestion',''),
                    quote=task['basis']['quote'],result=task['text'],proof=task['proof'])
