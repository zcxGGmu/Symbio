"""Read-only company index. Join by exchange-qualified identifiers, never by display name."""
from datetime import datetime, timedelta
import json
import re

import desk
import invest_filings as filings
import invest_store as store
from . import (CN, as_of, fingerprint, hypothesis, relevance, research_archive as archive,
               research_runs as runs, samples, statements, strategy)

CATEGORIES=('全部','研究报告','原始资料','研究课题','投资任务','实验档案')


LIBRARY=('全部','研究报告','原始资料','研究课题','实验档案','待补资料')
RUN_STATUS=dict(awaiting='待确认',running='分析中',failed='未完成',paused='已暂停',
                cancelled='已取消',superseded='已修改',completed='已完成')


def instant(value):
    at=datetime.fromisoformat(value)
    desk.check(at.tzinfo is not None,'无法核对资料时区。')
    return at.astimezone(CN)


def bounds(d):
    start=desk.valid_date(desk.clean(d['start'],10))
    end=desk.clean(d['until'],16)
    now=store.clock()
    if end:
        desk.check(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d',end),'请按北京时间填写截止时间。')
        try:
            limit=datetime.fromisoformat(end).replace(tzinfo=CN)
        except ValueError:
            raise ValueError('请核对截止时间。') from None
        desk.check(limit<=now,'截止时间不能晚于当前时间。')
        now=min(now,limit+timedelta(seconds=59,microseconds=999999))
    first=datetime.fromisoformat(start).replace(tzinfo=CN) if start else None
    desk.check(not first or first<=now,'起始日期晚于截止时间。')
    return first,now


def experiments(db,code,cut=None):
    # Index the actual members of each frozen universe. A shared pool name proves nothing.
    frozen={}
    for row in db.execute("SELECT * FROM notes WHERE kind=?",(samples.FROZEN,)):
        if cut and instant(row['created'])>cut:
            continue
        s=samples.read(row)['sample']
        if any(x['code']==code and x['member']['value']=='in' for x in s['rows']):
            frozen[row['id']]=s['pool']
            yield dict(type='sample',id=row['id'],title=s['pool']+' · 冻结样本',
                       at=row['created'],detail='信号时点 '+row['asof'],topic='样本')
    if not frozen:
        return
    links={}
    for row in db.execute("""SELECT id,created,asof,json_extract(payload,'$.input.samples') AS ids
                             FROM notes WHERE kind=?""",(strategy.KIND,)):
        if cut and instant(row['created'])>cut:
            continue
        keys=[k for k in json.loads(row['ids']) if k in frozen]
        if keys:
            pool=frozen[keys[0]]
            links[row['id']]=pool
            yield dict(type='strategy',id=row['id'],title=pool+' · 策略对照',at=row['created'],
                       detail=str(len(keys))+' 期样本包含本股',topic='策略')
    for row in db.execute("""SELECT id,created,json_extract(payload,'$.run') AS run,
                             json_extract(payload,'$.items[0].label') AS label FROM notes WHERE kind=?""",
                          (hypothesis.KIND,)):
        if row['run'] in links and (not cut or instant(row['created'])<=cut):
            yield dict(type='hyp',id=row['id'],title=links[row['run']]+' · '+row['label'],
                       at=row['created'],detail='已保存的假设验证',topic='假设')


def originals(db,code,links,cut=None):
    files=[f for f in filings.catalogue(db,code) if not cut or instant(f['created'])<=cut]
    # A listing can have multiple original files and revisions. Narrow the candidates
    # by issuer event first, then still compare the full version and metadata.
    by_uid={}
    for f in files:
        by_uid.setdefault(f.get('uid'),[]).append(f)
    matched={}
    for row in db.execute('SELECT ident,payload FROM events WHERE code=?',(code,)):
        for e in store.event_versions(code,row['ident'],json.loads(row['payload'])):
            if e['kind']!='公司' and not e['uid'].startswith(('hk-','cn-')):
                continue
            meta=e['evidence']
            if cut and not as_of([e],cut):
                continue
            listing=next(filings.listings(dict(code=code,events=[e])),None)
            candidates=by_uid.get(listing['uid'],()) if listing else ()
            local=[f for f in candidates if f.get('listingVersion')==listing.get('listingVersion')
                   and all(f.get(k)==v for k,v in listing.items())]
            # The model input pins a list of observations. The filing pins the original digest.
            proof=fingerprint([code,[meta]])
            if local:
                for f in local:
                    matched[f['id']]=e
            else:
                yield dict(type='event',id=meta['version'],title=e['title'],at=meta['visible'] or e['date'],
                           topic='公告',detail=e['source']+' · 披露 v'+str(meta['revision']),
                           excerpt=e.get('text','')[:600],related=links.get(proof,links.get(meta['version'],[])),
                           **(dict(proof=proof,source=e['source'],state='更正索引' if meta['revision']>1 else '仅索引',
                                   revision=meta['revision'],body=e.get('text','')) if cut else {}))
    for f in files:
        event=matched.get(f['id'])
        if cut and not event:
            continue
        meta=event['evidence'] if event else {}
        refs=links.get((f['id'],f['digest']) if cut else f['digest'],[])
        at=f['created']
        info={}
        if cut:
            at=max(instant(at),instant(meta['visible'])).isoformat()
            proof=fingerprint([code,[meta]])
            seen={r['id'] for r in refs}
            refs=refs+[r for r in links.get(proof,[]) if r['id'] not in seen]
            info=dict(proof=proof,source=f['source'],state='更正原件' if meta['revision']>1 else '原件',
                      revision=meta['revision'],body=event.get('text',''))
        yield dict(type='pdf',id=f['id'],title=f['title'],at=at,**info,topic='财报' if f['report'] else '公告',
                   detail=f['date']+' · '+str(f['pages'])+' 页'+('' if f['id'] in matched else ' · 历史原件'),
                   digest=f['digest'],related=refs,page=next((x['page'] for x in refs if x['page']),1))


def collect(db,d,cut=None):
    code=runs.scope(d)
    links={}
    for r in archive.reports(db,code,d['practice']):
        if cut and instant(r['created'])>cut:
            continue
        book=r.get('book') or {}
        cited=set()
        for key_id,s in book.get('sources',{}).items():
            loc=s['locator'] or {}
            key=(loc['file'],loc['digest']) if cut and loc.get('file') and loc.get('digest') else loc.get('digest',s['version'])
            if key not in cited:
                links.setdefault(key,[]).append(dict(id=r['id'],number=r['number'],page=loc.get('page'),ref=key_id))
                cited.add(key)
        sections=book.get('sections',[])
        extra={}
        if cut:
            extra=dict(source='本机研究',state='补充版本' if 'edition' in r else '已保存',
                       paragraphs=[(i,block.get('text','')) for i,s in enumerate(sections) for block in s['blocks']])
            for chapter,section in enumerate(sections):
                for gap in dict.fromkeys(section['gaps']):
                    yield dict(type='report',id=r['id'],title=gap,at=r['created'],topic=section['title'],
                               number=r['number'],detail='报告 v'+str(r['number'])+' · '+section['title'],
                               chapter=chapter,state='待补',source='本机研究',gap=True,excerpt=r['question'])
        yield dict(type='report',id=r['id'],title=r['question'],at=r['created'],topic='公司研究',**extra,
                   detail='v'+str(r['number'])+(' · 补充披露' if 'edition' in r else ' · 研究报告'),
                   number=r['number'],previous=r['previous'],chapters=len(book.get('sections',[])),
                   sources=len(book.get('sources',{})),gaps=sum(bool(x['gaps']) for x in book.get('sections',[])))
    from . import validation, experiment_archive
    for row in db.execute("""SELECT id,created,json_extract(payload,'$.snapshot.plan') AS plan FROM notes
            WHERE kind=? AND json_extract(payload,'$.snapshot.plan.code')=?
            AND json_extract(payload,'$.snapshot.plan.practice')=?""",(validation.KIND,code,int(d['practice']))):
        if cut and instant(row['created'])>cut:
            continue
        plan=json.loads(row['plan'])
        kind='portfolio' if plan.get('simulation') else plan['settings']['mode']
        yield dict(type='lab',id=row['id'],title=plan['question'],at=row['created'],topic=experiment_archive.TITLES[kind],
                   detail=plan['pool']+' · 实验 '+row['id'][:10],source='本机实验',state='已冻结')
    yield from originals(db,code,links,cut)
    for row in db.execute('SELECT * FROM notes WHERE kind=? AND code=?',(runs.KIND,code)):
        run=runs.unpack(row)
        if cut and instant(run['updated'])>cut:
            continue
        desk.check(run['practice']==d['practice'],'研究资料区不符。')
        r=runs.view(run,summary=True)
        yield dict(type='run',id=r['id'],title=r['question'],at=r['updated'],topic=r['task'],
                   detail=r['task']+' · '+str(r['done'])+'/3 步',revision=r['revision'],status=r['status'],
                   calls=r['budget']['calls'],**(dict(source='研究过程',state=RUN_STATUS.get(r['status'],'待核')) if cut else {}))
    if cut:
        for x in experiments(db,code,cut):
            yield dict(x,source='本机实验',state='已冻结' if x['type']=='sample' else '已保存')
        return
    for t in desk.records('任务'):
        if t['scene']!='invest':
            continue
        codes=set(relevance.CODE.findall(' '.join([t['title'],t['source'],*t['fields']]).upper()))
        if codes=={code}:
            yield dict(type='task',id=t['id'],title=t['title'],at=t['at'],topic='任务',
                       detail=t['state']+' · '+(t['due'] or '待安排'),rev=t['rev'])
    yield from experiments(db,code)


def library(db,d,company):
    code=d['code']
    start,cut=bounds(d)
    subject=desk.clean(d['subject'],80).casefold()
    source=desk.clean(d['source'],100).casefold()
    status=desk.clean(d['state'],30)
    category,offset=d['category'],d['offset']
    desk.check(category in LIBRARY and type(offset) is int and 0<=offset<=1000000,'资料筛选无效。')
    counts=dict.fromkeys(LIBRARY,0)
    rows=[]
    states=set()
    sources=set()
    for x in collect(db,d,cut):
        at=instant(x['at'])
        if at>cut:
            continue
        states.add(x['state'])
        sources.add(x['source'])
        if (start and at<start) or (source and source!=x['source'].casefold()) or (status and x['state']!=status):
            continue
        x['at']=at.isoformat()
        body=x.pop('body','')
        blocks=x.pop('paragraphs',[])
        haystack=' '.join((code,company['name'],x['title'],x['topic'],x['source'],x['state'],
                           x['detail'],x['at'],x.get('excerpt','')))
        if subject not in haystack.casefold():
            match=next(((i,text) for i,text in [(None,body),*blocks] if subject in text.casefold()),None)
            if not match:
                continue
            i,text=match
            pos=max(0,text.casefold().find(subject)-38)
            x['match']=('…' if pos else '')+text[pos:pos+170]+('…' if len(text)>pos+170 else '')
            if i is not None:
                x['chapter']=i
        key='待补资料' if x.get('gap') else dict(report='研究报告',event='原始资料',pdf='原始资料',
                                             run='研究课题').get(x['type'],'实验档案')
        counts[key]+=1
        counts['全部']+=1
        if category in ('全部',key):
            rows.append(dict(x,group=key))
    rows.sort(key=lambda x:(x['at'],not x.get('gap'),x['type']=='report',x.get('number',0),
                            x.get('revision',0),x['id']),reverse=True)
    return dict(code=code,name=company['name'],market='港股' if code.endswith('.HK') else 'A 股',
                practice=d['practice'],cutoff=cut.isoformat(),states=sorted(states),providers=sorted(sources),
                counts=counts,items=rows[offset:offset+24],more=len(rows)>offset+24)


def action(d):
    if d['op']=='investResearchLibrary':
        desk.check(set(d)==archive.BASE|{'category','subject','offset','start','until','source','state'},
                   '请仅使用公开资料筛选条件。')
        code=runs.scope(d)
        with store.connect() as db:
            db.execute('BEGIN')
            company=db.execute("SELECT name FROM instruments WHERE code=? AND kind='stock'",(code,)).fetchone()
            desk.check(company,'未找到该证券。')
            return library(db,d,company)
    desk.check(set(d)==archive.BASE|{'category','subject','offset'},'请核对公司档案范围。')
    code=runs.scope(d)
    category,offset=d['category'],d['offset']
    subject=desk.clean(d['subject'],80).strip().casefold()
    desk.check(category in CATEGORIES and type(offset) is int and 0<=offset<=1000000,'档案筛选无效。')
    with store.connect() as db:
        db.execute('BEGIN')
        company=db.execute("SELECT name,currency FROM instruments WHERE code=? AND kind='stock'",(code,)).fetchone()
        desk.check(company,'未找到该证券。')
        history=statements.history(db,code,store.clock())
        profile=history[0] if history else {}
        counts=dict.fromkeys(CATEGORIES,0)
        groups=dict(report=1,pdf=2,event=2,run=3,task=4)
        rows=[]
        for x in collect(db,d):
            if subject not in ' '.join((x['title'],x['topic'],x['detail'],x['at'],code,company['name'])).casefold():
                continue
            key=CATEGORIES[groups.get(x['type'],5)]
            counts[key]+=1
            counts['全部']+=1
            if category in ('全部',key):
                x['group']=key
                rows.append(x)
        rows.sort(key=lambda x:(x['at'],x['type']=='report',x.get('number',0),x['id']),reverse=True)
        return dict(code=code,name=company['name'],market='港股' if code.endswith('.HK') else 'A 股',
                    practice=d['practice'],issuer=profile.get('issuer'),currency=company['currency'],
                    unit=profile.get('unit'),counts=counts,items=rows[offset:offset+24],more=len(rows)>offset+24)
