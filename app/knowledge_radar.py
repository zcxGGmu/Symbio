"""Match this zone's recent public inbox and new shelf entries to active research goals."""
from datetime import date, timedelta

import desk
import knowledge as lib
import knowledge_daily as daily
import knowledge_feeds as feeds
import knowledge_followup as followup
import knowledge_gaps as gaps
import knowledge_progress as progress
import knowledge_radar_compare as changes
import knowledge_research as research
import knowledge_rules as rules
import knowledge_semantic as semantic
import knowledge_web as web
from desk import check

STALE='研究方向、候选或依据有变化，请重新打开雷达。'


def active(t):
    return t['folder'] and not t['archived']


def public_rows(cfg, start, today):
    # The daily brief can retain an older snapshot. Never take its text for filing.
    skips={e['key'] for day in daily.days() if start<=day<=today for e in daily.load(day)['items']
           if e.get('skip') or e.get('filed')}
    blocked=feeds.terms(cfg['exclude'])
    latest={}
    sources={spec['name']:feeds.feed_id(spec) for spec in feeds.specs(cfg)}
    for row in feeds.inbox():
        if not start<=row['locator']<=today:continue
        name=row['author']
        if name not in sources or row.get('feedId',sources[name] if name in cfg['feeds'] else '')!=sources[name]:continue
        text=lib.fold(row['title']+' '+row['body'])
        try:
            if row['key']!=feeds.fingerprint(row) or web.public(row['url'])!=row['url']:continue
            old,known=feeds.existing(row)
            if known or (old and not semantic.usable(old)):continue
            base,pub=lib.canonical(row['url'])
            edition=int(pub[1:]) if pub else 0
            if old and any(v['publication'] and int(v['publication'][1:])>=edition for v in old['versions']):continue
            if base not in latest or edition>latest[base][0]:
                latest[base]=(edition,row,text,old)
        except (ValueError,OSError,KeyError):
            continue
    # Do not roll back to an older edition when the newest one is skipped.
    for _,row,text,old in latest.values():
        if row['key'] in skips or feeds.hits(blocked,text):continue
        yield row,text,semantic.features(text),old


def recent(rows,start,today):
    for r in rows:
        if (not start<=r['created'][:10]<=today or r.get('pending') or not gaps.eligible(r)
                or r['state'] in ('已忽略','已撤回') or r.get('markdown')):continue
        doc=lib.require(r)
        v=lib.version(doc)
        if not v['body']:continue
        yield dict(r,body=v['body'][:1801]),lib.fold(r['title']+' '+v['body'][:1600])


def verified(rows):
    journal=desk.journal()
    available={r['id']:r for r in rows if not r.get('pending') and r['state'] not in ('已忽略','已撤回')}
    for task in sorted(journal.tasks.values(),key=lambda t:t['at'],reverse=True):
        ref=task.get('basis') or {}
        if (task['scene']=='review' and task['state']=='已验收' and ref.get('kind')=='knowledge'
                and ref['id'] in available and not journal.problem(task,strict=True)):
            yield available[ref['id']],task


def build():
    today=lib.now()[:10]
    start=(date.fromisoformat(today)-timedelta(days=6)).isoformat()
    topics=[t for t in research.topics() if active(t)]
    status=feeds.status()
    result=dict(today=today,start=start,topics=[dict(id=t['id'],series=t['series'],title=t['title'],folder=t['folder']) for t in topics],
                enabled=status['enabled'],last=status['last'],errors=sum(bool(e['error']) for e in status['results']))
    if not topics:return result,[]
    cfg=status['config']
    bindings=rules.effective(cfg)
    saved=followup.load()
    entries=progress.load()
    public=list(public_rows(cfg,start,today))
    index=lib.listing({})
    result['bad']=index['bad']
    materials=list(recent(index['rows'],start,today))
    trials=list(verified(index['rows'])) if public or materials else []
    ranked=[]
    source_scope=rules.scope(cfg)
    for t in topics:
        folder=t['folder']
        if bindings.get(folder,{}).get('mode')=='paused':continue
        entry=entries.get(t['id'],{})
        if entry.get('directory')!=t['directory']:entry={}
        intent=semantic.features(' '.join([t['question'],*t['facets']]))
        needs=semantic.features(' '.join(entry.get(k,'') for k in ('questions','gaps')))
        terms=[(w,daily.pattern(lib.fold(w))) for w in t['facets']]
        watched=feeds.terms(cfg['tracks'].get(folder,''))
        conclusions=entry.get('conclusions','')
        baselines=[('上次阶段结论',conclusions)] if conclusions else []
        baselines.extend(('已验收 · '+task['title'],task['text'][:1600])
                         for row,task in trials if gaps.inside(row,t))
        def add(row,kind,signals,points,source=None):
            body=row['body']
            diff=None
            for name,before in baselines[:5]:
                diff=changes.compare(before,body[:1600]) if body else None
                if diff:
                    diff['origin']=name
                    signals.insert(0,diff['label'])
                    points+=10
                    break
            public_item=kind=='feed'
            uid=feeds.preview_id(row) if public_item else semantic.stamp(row)
            event=progress.digest(['radar',getattr(desk.ZONE,'practice',False),t['id'],t['directory'],
                                   t['question'],t['facets'],kind,uid])
            token=progress.digest([event,t['rev'],folder,entry.get('rev'),diff,signals,
                                   source_scope,source and source['rev'],row.get('rev')])
            test=entry.get('nextStep') or ('用同一批样本和相同口径复测，记录分组、分母和反例。' if diff else
                 '先补齐正文，核对作者、日期和原始出处。' if not body else
                 '选一项可重复的操作，对比采用前后结果，保留至少一个失败样本。')
            detail=dict(body=body[:1800],cut=len(body)>1800,question=t['question'],folder=folder,
                        url=row.get('url',''),author=row.get('author',''),coverage=row['coverage'],diff=diff,
                        gap=entry.get('gaps',''),conclusion=conclusions,test=test,
                        id=row.get('id',''),version=row.get('version'),feedKey=row.get('key') if public_item else '',
                        seen=uid if public_item else '',update=bool(source))
            day=row['locator'] if public_item else row['created'][:10]
            ranked.append(dict(key=event,token=token,topic=t['title'],series=t['series'],topicId=t['id'],
                               title=row['title'],day=day,kind=kind,reasons=signals,points=points,
                               hidden=event in saved,detail=detail))
        for row,text,features,old in public:
            if old and folder in old.get('removed',{}):continue
            words=[w for w,p in terms if p.search(text)]
            tracks=feeds.hits(watched,text)
            match,reasons,exact=semantic.compare(intent,features)
            fill,aliases,common=semantic.compare(needs,features)
            useful=fill>=4 or len(common)>=3
            if not (words or tracks or useful or match>=4 or len(exact)>=3):continue
            signals=[]
            if words:signals.append('研究方向 · '+'、'.join(words[:3]))
            if tracks:signals.append('关注词 · '+'、'.join(tracks[:3]))
            if useful:signals.append('可能补足缺口 · '+'、'.join((aliases or common)[:2]))
            if reasons or not signals:signals.append('问题相关 · '+'、'.join((reasons or exact)[:3]))
            if old:signals.insert(0,'同一来源有新内容')
            if not row['body']:signals.insert(0,'仅标题，先核实原文')
            points=min(6,match)+3*bool(words)+2*bool(tracks)+4*useful+4*bool(old)-4*(not row['body'])
            add(row,'feed',signals,points,old)
        for row,text in materials:
            if not gaps.inside(row,t) or row['created']<=entry.get('at',''):continue
            hits=[w for w,p in terms if p.search(text)]
            add(row,'shelf',['专题新收 · '+gaps.CATEGORIES[gaps.category(row,True)]]+
                (['命中方向 · '+'、'.join(hits[:3])] if hits else []),2+2*bool(hits))
    ranked.sort(key=lambda r:(r['points'],r['day'],r['key']),reverse=True)
    return result,ranked


def action(d):
    change=d['op']=='knowledgeRadarSet'
    with lib.writing() if change else desk.LOCK:
        result,ranked=build()
        if d['op']=='knowledgeRadar':
            if d.get('series'):
                check(any(r['series']==d['series'] for r in result['topics']),STALE)
                ranked=[r for r in ranked if r['series']==d['series']]
            items,hidden=[],[]
            for r in ranked:
                (hidden if r['hidden'] else items).append({k:v for k,v in r.items() if k not in ('points','detail')})
            return dict(result,items=items[:30],total=len(items),hidden=hidden[:30])
        r=next((r for r in ranked if r['key']==d.get('key') and r['token']==d.get('token')),None)
        check(r,STALE)
        if not change:
            check(not r['hidden'],STALE)
            return dict(r['detail'],title=r['title'],topic=r['topic'],day=r['day'],kind=r['kind'],reasons=r['reasons'])
        choice=d.get('choice')
        check(d.get('confirm') is True and choice in ('hide','restore','save') and
              r['hidden']==(choice=='restore'),STALE)
        if choice=='save':
            detail=r['detail']
            check(r['kind']=='feed',STALE)
            doc=feeds.accept_locked(detail['feedKey'],detail['folder'],detail['seen'])
            return dict(id=doc['id'],folder=detail['folder'],pending=doc['pending'])
        saved=followup.load()
        if choice=='restore':del saved[r['key']]
        else:saved[r['key']]=dict(choice='ignore',until='')
        lib.write(lib.base()/'followup.json',followup.validate(saved))
        return dict(ok=True)
