"""Issuer research dates. All user scheduling state lives inside the encrypted book."""
import desk
import invest_store as store
from . import (counter_review, financial_review, fingerprint, personal_daily, relevance,
               research_archive, research_runs, theses, wire)

ERROR='日历事项已变化，请重新打开研究日历。'


def sources(db,book,code,practice,now):
    def item(kind,key,title,due,origin,detail,**extra):
        return dict(id=fingerprint([code,kind,key]),kind=kind,title=title,original=due or '',
                    origin=origin,detail=detail,**extra)

    for idea in theses.latest(book):
        if idea['code']==code:
            yield item('判断复查',idea['digest'],idea['logic'],idea['due'],'我的判断 · v'+str(idea['version']),
                       idea['measure'],idea=idea['id'],version=idea['version'])
    for task in desk.records('任务'):
        if task['scene']!='invest':
            continue
        codes=set(relevance.CODE.findall(' '.join([task['title'],task['source'],*task['fields']]).upper()))
        if codes=={code}:
            yield item('投资任务',task['id'],task['title'],task['due'],'任务 · v'+str(task['rev']),
                       task['state'],closed=task['state'] in ('已完成','已取消','已归档'))
    reports=list(research_archive.reports(db,code,practice))
    parents={r['previous'] for r in reports}
    for r in reports:
        origin='研究报告 v'+str(r['number'])
        link=dict(report=r['id'],number=r['number'])
        yield item('报告',r['id'],r['question'],r['created'][:10],origin,'已保存本版，点击可追溯当时依据。',**link)
        if r['id'] in parents:
            continue
        for section in r.get('book',{}).get('sections',[]):
            for text in section['gaps']:
                yield item('待补材料',[r['run'],section['title'],text],text,'',origin+' · '+section['title'],
                           r['question'],**link)
    notices=[x for x in wire.company(db,code,now) if x['uid'].startswith(('cn-','hk-'))
             and not wire.REPRINT.search(x['title'])]
    for group in wire.groups(notices):
        e=group['members'][-1]
        time=e['time'] if e['evidence']['precision']=='minute' else '时间待核'
        yield item('公告',e['evidence']['version'],e['title'],e['date'],e['source']+' · '+time,
                   e.get('text','')[:400])
    packet=counter_review.history(db,code,now)
    if packet['periods']:
        financial_review.enrich(packet)
        for goal in packet['comparisons']:
            ev=goal['plan']
            pdf=next((x['pdf'] for x in packet['periods'] if x.get('pdf') and x['pdf']['id']==ev['id']),None)
            if not pdf:
                continue
            label=str(goal['due'])+' 财年' if goal['due'] else '期限待核'
            yield item('管理层目标',goal['id'],ev['quote'],goal['end'],goal['kind']+' · '+label,
                       pdf['title']+' · '+goal['stage'],page=ev['page'],
                       file={k:pdf[k] for k in ('id','pages','digest')})


def calendar(db,book,code,practice):
    now=store.clock()
    info=db.execute("SELECT name FROM instruments WHERE code=? AND kind='stock'",(code,)).fetchone()
    desk.check(info,'未找到该证券。')
    edits=book.get('researchCalendar',{}).get(code,{})
    rows={x['id']:x for x in sources(db,book,code,practice,now)}
    # Retain the link and label of a manual follow-up after its source has a newer version.
    for key,edit in edits.items():
        if key not in rows:
            rows[key]=dict(edit['source'],historical=edit['source']['kind']!='跟进')
    for key,x in rows.items():
        edit=edits.get(key,{})
        x.update(due=edit.get('due',x['original']),done=x.get('closed',False) or edit.get('done',False),
                 fixed=x['kind'] in ('公告','报告') or x.get('closed',False))
    rows=sorted(rows.values(),key=lambda x:(x['done'],x['due'] or '9999',x['id']))
    return dict(items=rows,name=info['name'],code=code,day=now.date().isoformat(),rev=book['rev'],
                snapshot=fingerprint([book['rev'],code,rows]))


def action(d):
    code=research_runs.scope(d)
    write=d['op']=='investLedgerCalendarEdit'
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        book=personal_daily.read(db,d)
        view=calendar(db,book,code,d['practice'])
        if not write:
            return view
        desk.check(view['snapshot']==d.get('snapshot'),ERROR)
        x=next((row for row in view['items'] if row['id']==d.get('item')),None)
        mode=d.get('mode')
        desk.check(x and mode in ('create','move','finish','reopen'),ERROR)
        edits=book.setdefault('researchCalendar',{}).setdefault(code,{})
        if mode=='create':
            title=desk.clean(d.get('title'),110)
            desk.check(title and x['kind']!='跟进','请选择原始来源并填写待办。')
            key=fingerprint([code,x['id'],''.join(title.split()).casefold()])
            desk.check(key not in edits,'该来源已有此待办，可直接重新安排。')
            x=dict({k:x[k] for k in ('report','number','idea','version','file','page') if k in x},
                   kind='跟进',id=key,title=title,original='',origin=x['origin'],detail=x['title'])
        else:
            desk.check(not x['fixed'] and x['done']==(mode=='reopen'),ERROR)
        edit=edits.setdefault(x['id'],dict(source={k:v for k,v in x.items()
                              if k not in ('fixed','done','due','historical')}))
        if mode in ('create','move'):
            due=desk.valid_date(desk.clean(d.get('due'),10))
            desk.check(not due or due>=view['day'],'请安排今天或之后的日期，也可以留空。')
            edit['due']=due
            if mode=='create':
                edit['source']['original']=due
        edit['done']=mode=='finish'
        edit['updated']=store.clock().isoformat()
        book['rev']=desk.uid()
        result=calendar(db,book,code,d['practice'])
        personal_daily.save(db,d,book)
        return dict(result,selected=x['id'])
