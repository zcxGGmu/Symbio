"""Public, immutable report versions and integrity checks for investment archives."""
import json

import desk
import invest_ai as ai
import invest_reading as reading
import invest_store as store
from . import fingerprint, research_evidence as evidence, research_runs as runs, statements

KIND = 'research-report-v1'
BASE = {'op','scene','practice','code'}
ERROR = '研究档案、报告版本或引用关系无效。'


def review(db,r):
    row=db.execute("SELECT * FROM notes WHERE kind='review' AND id=? AND code=?",
                   (desk.ident(r['review']),r['code'])).fetchone()
    desk.check(row, '缺少研究运行对应的研判。')
    doc=json.loads(row['payload'])
    validate_doc(r,doc)
    return dict(doc,id=row['id'],created=row['created'])


def validate_doc(r,doc):
    p=r['plan']
    result=doc['result']
    desk.check(doc['run']==r['id'] and doc['planVersion']==r['planVersion'] and
               all(doc[k]==p[k] for k in ('task','question','items','previous')) and
               reading.audited(doc) and doc['audit']['snapshot']==r['steps'][1]['output'],ERROR)
    ai.validate_agenda(p,result)
    body={k:v for k,v in result.items() if k not in ('poolVersion','figure')}
    desk.check(ai.parse(json.dumps(body),p['items'],p['code'],strict=True)==body,ERROR)
    figure=r['proof']['figure']
    if figure and figure['ref'] in result['finding']['refs']:
        desk.check(result.get('figure')==figure,ERROR)
    else:
        desk.check('figure' not in result,ERROR)


def report_id(run):
    return fingerprint([KIND,run])[:16]


def edition_id(parent,digest):
    return fingerprint([KIND,'supplement',parent,digest])[:16]


def unpack(row):
    data=json.loads(row['payload'])
    x=data['report']
    expected=report_id(x['run'])
    additions=x.get('book',{}).get('extras',{}).get('updates',[])
    desk.check(('edition' in x)==bool(additions),ERROR)
    if 'edition' in x:
        desk.check(x['edition']==fingerprint(x['book']) and additions[-1]['visible']<=x['created'],ERROR)
        expected=edition_id(x['previous'],x['edition'])
    desk.check(data['checksum']==fingerprint(x) and x['id']==expected and
               'report:'+x['id']==row['id'] and x['code']==row['code'] and
               x['created']==row['created'] and type(x['number']) is int and x['number']>=1 and
               type(x['practice']) is bool,ERROR)
    return x


def reports(db,code,practice):
    rows=db.execute('SELECT * FROM notes WHERE kind=? AND code=? ORDER BY rowid DESC',(KIND,code))
    for row in rows:
        x=unpack(row)
        desk.check(x['practice']==practice,'研究报告资料区不符。')
        yield x


def validate_report(x,r,doc):
    desk.check(r['status']=='completed' and r['id']==x['run'] and
               all(x[k]==r[k] for k in ('code','review','planVersion','practice')) and
               x['question']==r['plan']['question'] and x['snapshot']==fingerprint(doc),ERROR)


def save(db,r,doc,book=None):
    # One public snapshot per completed answer. Follow the exact reviewed predecessor,
    # never the newest answer or a version number supplied by the browser.
    parent=None
    for x in reports(db,r['code'],r['practice']):
        if 'edition' in x:
            continue
        if x['run']==r['id']:
            validate_report(x,r,doc)
            return x
        if x['review']==r['plan']['previous']:
            parent=x
    created=runs.now()
    x=dict(id=report_id(r['id']),run=r['id'],code=r['code'],practice=r['practice'],
           review=r['review'],planVersion=r['planVersion'],snapshot=fingerprint(doc),
           question=r['plan']['question'],created=created,previous=parent['id'] if parent else None,
           number=parent['number']+1 if parent else 1)
    if book:
        x['book']=book
    insert(db,x)
    return x


def insert(db,x):
    created=x['created']
    db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',('report:'+x['id'],x['code'],created[:10],
               created,KIND,store.encoded(dict(report=x,checksum=fingerprint(x))).decode()))
    runs.check_capacity(db)


def action(d):
    code=runs.scope(d)
    op=d['op']
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE' if op=='investReportSave' else 'BEGIN')
        if op=='investReportList':
            desk.check(set(d)<=BASE|{'offset','limit'},ERROR)
            start,size=d.get('offset',0),d.get('limit',20)
            desk.check(type(start) is int and type(size) is int and 0<=start<=1_000_000 and
                       1<=size<=50,'请核对报告范围。')
            from itertools import islice
            items=[{k:v for k,v in x.items() if k!='book'} for x in
                   islice(reports(db,code,d['practice']),start,start+size+1)]
            return dict(items=items[:size],more=len(items)>size)
        from . import research_reports as paper
        if op in ('investReportSave','investReportDraft'):
            keys=BASE|{'run','revision'}
            choices={'peers'} if op=='investReportDraft' else {'peers','digest'}
            desk.check(set(d)==keys or set(d)==keys|choices,'只可将已核验的公开研判存为报告。')
            r=runs.load(db,d)
            runs.version(d,r)
            desk.check(r['status']=='completed','请先完成研判核验。')
            doc=review(db,r)
            row=db.execute('SELECT * FROM notes WHERE kind=? AND id=? AND code=?',
                           (KIND,'report:'+report_id(r['id']),code)).fetchone()
            if row:
                x=unpack(row)
                validate_report(x,r,doc)
                if 'digest' in d:
                    desk.check(d['digest']==fingerprint(x.get('book')),'本轮已有另一份保存版本，请重开核对。')
            else:
                evidence.validate(r['proof'],r['plan'])
                packet=paper.draft(db,d,r,doc)
                if op=='investReportDraft':
                    return packet
                if 'digest' in d:
                    desk.check(packet['digest']==d['digest'],'报告材料已变化，请重读草稿。')
                x=save(db,r,doc,packet['book'])
        else:
            desk.check(set(d)==BASE|{'id'},ERROR)
            row=db.execute('SELECT * FROM notes WHERE kind=? AND code=? AND id=?',
                           (KIND,code,'report:'+desk.ident(d['id']))).fetchone()
            desk.check(row,'未找到该证券的研究报告。')
            x=unpack(row)
            r=runs.load(db,dict(d,run=x['run']))
            doc=review(db,r)
            validate_report(x,r,doc)
        if 'book' in x:
            paper.validate(db,r,doc,x['book'])
        book=x.pop('book',None)
        if not book:
            book=paper.assemble(r,doc,dict(tables=[],peers=[],plans=[],gaps=['早期存档仅保留当时研判和引文。']))
        return dict(report=x,book=book,review=doc,references=runs.view(r)['references'])


def validate_state(r):
    plan=r['plan']
    if 'options' in plan or 'agenda' in plan:
        desk.check(plan.get('agenda')==ai.agenda(plan['task'],plan.get('options')),ERROR)
    steps=r['steps']
    code=r['code']
    desk.check(set(r)<=set('id proof case replaces number practice code created intent revision plan '
                           'planVersion steps status attempts error review updated grant worker pending'.split())
               and type(r['practice']) is bool and type(r['revision']) is int and r['revision']>0
               and type(r['number']) is int and r['number']>0 and code==plan['code']
               and plan['market']==store.symbol(code)[1] and plan['task'] in ai.TASKS
               and plan['cutoff']==r['created'] and plan['proofVersion']==fingerprint(r['proof'])
               and plan['items'] and steps[0]['output']==fingerprint(plan['items'])
               and [s['name'] for s in steps]==list(runs.STEPS) and steps[0]['status']=='done'
               and all(s['input']==r['planVersion'] and s['id']==r['id']+':'+s['name'] for s in steps)
               and (r['error'] is None or r['error'] in runs.ERRORS),ERROR)
    state=r['status']
    accepted={
        'awaiting': ('awaiting',),
        'running': ('running',),
        'paused': ('awaiting','running','failed','done'),
        'failed': ('failed',),
        'completed': ('done',),
        'cancelled': ('cancelled','done'),
        'superseded': ('cancelled','done'),
    }
    analysis=steps[1]['status']
    last='done' if state=='completed' else 'cancelled' if state in runs.FINAL else 'pending'
    desk.check(analysis in accepted[state] and steps[2]['status']==last and
               (state=='completed')==bool(r['review']) and steps[2]['output']==r['review'] and
               (analysis=='done')==bool(steps[1]['output']) and
               ('grant' not in r or (state=='awaiting' and desk.ident(r['grant']))) and
               ('worker' in r)==(analysis=='running') and
               ('pending' in r)==(state=='paused' and analysis=='done'),ERROR)
    attempts=r['attempts']
    desk.check(len(attempts)<=50 and type(plan['limit']) is int and 1<=plan['limit']<=3 and
               sum(a['sent'] is not False for a in attempts)<=plan['limit'] and
               sum(a['status']=='running' for a in attempts)==int('worker' in r),ERROR)
    for a in attempts:
        desk.check(set(a)=={'id','started','ended','status','route','sent','input'}
                   and a['input']==r['planVersion'] and a['status'] in
                   (*runs.ERRORS,'running','done','cancelled','superseded')
                   and (a['sent'] is None or type(a['sent']) is bool)
                   and set(a['route'])<={'provider','model','host','backend'},ERROR)
    if analysis in ('running','done'):
        desk.check(attempts and attempts[-1]['status']==analysis,ERROR)
    if 'pending' in r:
        validate_doc(r,r['pending'])
    evidence.validate(r['proof'],plan)


def verify_sources(db,r):
    for item in r['proof']['records'].values():
        if item['kind']=='statement':
            row=db.execute('SELECT * FROM notes WHERE kind=? AND id=? AND code=?',
                           (statements.KIND,item['version'],r['code'])).fetchone()
            desk.check(row,'报告缺少对应三表版本。')
            source=statements.validate(row)
            desk.check(source['values'][item['field']]==item['value'] and
                       all(item[k]==source[k] for k in ('term','start','unit')),ERROR)
        releases=list(item.get('publications',[]))
        loc=item.get('locator')
        if loc:
            row=db.execute("SELECT * FROM notes WHERE kind='filing' AND id=? AND code=?",
                           (loc['file'],r['code'])).fetchone()
            desk.check(row,'研究 '+r['id']+' 缺少原件记录 '+loc['file']+'。')
            doc=json.loads(row['payload'])
            desk.check(doc['digest']==loc['digest'] and doc['code']==r['code'] and
                       1<=loc['page']<=doc['pages'], '归档原件版本或页码不符。')
            meta=item.get('publication') or loc['publication']
            releases.append(dict(meta,uid=doc['uid']))
        for release in releases:
            row=db.execute('SELECT payload FROM events WHERE code=? AND ident=?',
                           (r['code'],release['uid'])).fetchone()
            desk.check(row and any(x['evidence']=={k:v for k,v in release.items() if k!='uid'}
                       for x in store.event_versions(r['code'],release['uid'],json.loads(row[0]))),
                       '归档披露版本不符。')


def validate_archive(db,*,restoring=False,practice=None):
    if not db.execute("""SELECT 1 FROM notes WHERE kind LIKE 'research-%'
                       OR id LIKE 'run:%' OR id LIKE 'report:%'
                       OR (kind='review' AND json_extract(payload,'$.run') IS NOT NULL) LIMIT 1""").fetchone():
        return
    try:
        _validate(db,restoring,practice)
    except (KeyError, IndexError, TypeError, AttributeError, ArithmeticError, RecursionError) as exc:
        raise ValueError(ERROR) from exc


def _validate(db,restoring,practice):
    desk.check(not db.execute("""SELECT 1 FROM notes WHERE (kind LIKE 'research-%' AND kind NOT IN (?,?))
        OR (id LIKE 'run:%' AND kind!=?) OR (id LIKE 'report:%' AND kind!=?) LIMIT 1""",
        (KIND,runs.KIND,runs.KIND,KIND)).fetchone(),'不支持的研究档案版本。')
    by_run={}
    reset=[]
    for row in db.execute('SELECT * FROM notes WHERE kind=? ORDER BY rowid',(runs.KIND,)):
        r=runs.unpack(row)
        validate_state(r)
        verify_sources(db,r)
        if practice is None:
            practice=r['practice']
        desk.check(r['practice'] is practice,'研究备份资料区不一致。')
        if r['replaces']:
            parent=by_run[r['replaces']]
            desk.check(parent['status']=='superseded' and parent['case']==r['case'] and
                       parent['number']+1==r['number'] and parent['code']==r['code'],ERROR)
        else:
            desk.check(r['case']==r['id'] and r['number']==1,ERROR)
        if r['plan']['previous']:
            desk.check(db.execute("SELECT 1 FROM notes WHERE kind='review' AND id=? AND code=?",
                       (r['plan']['previous'],r['code'])).fetchone(),'缺少前次研判。')
        if r['review']:
            review(db,r)
        by_run[r['id']]={k:r[k] for k in ('case','number','code','status','review')}
        if restoring and ('grant' in r or 'worker' in r):
            reset.append(r['id'])
    for row in db.execute("SELECT id,payload FROM notes WHERE kind='review'"):
        uid=json.loads(row['payload']).get('run')
        if uid:
            desk.check(by_run[uid]['review']==row['id'],ERROR)
    previous={}
    for row in db.execute('SELECT * FROM notes WHERE kind=? ORDER BY rowid',(KIND,)):
        x=unpack(row)
        r=runs.unpack(db.execute('SELECT * FROM notes WHERE id=?',('run:'+x['run'],)).fetchone())
        doc=review(db,r)
        validate_report(x,r,doc)
        if 'book' in x:
            from . import research_reports
            research_reports.validate(db,r,doc,x['book'])
        parent=previous[x['previous']] if x['previous'] else None
        extras=x.get('book',{}).get('extras',{})
        frozen=fingerprint({k:v for k,v in extras.items() if k!='updates'}) if extras else None
        if 'edition' in x:
            desk.check(parent and parent['run']==x['run'] and parent['number']+1==x['number'] and
                       parent['updates']==extras['updates'][:-1] and
                       (not parent['frozen'] or parent['frozen']==frozen) and
                       parent['created']<=x['created'],ERROR)
        else:
            desk.check((parent and parent['code']==x['code'] and parent['review']==r['plan']['previous']
                        and parent['number']+1==x['number']) or (not parent and x['number']==1),ERROR)
        previous[x['id']]=dict({k:x[k] for k in ('code','run','review','number','created')},
                               updates=extras.get('updates',[]),frozen=frozen)
    for key in reset:
        r=runs.unpack(db.execute('SELECT * FROM notes WHERE id=?',('run:'+key,)).fetchone())
        r.pop('grant',None)
        if r.get('worker'):
            runs.fail(db,r,'interrupted',None)
        else:
            runs.save(db,r)


def affected(notes,digest):
    """Identify affected versions without including a question or any private data."""
    ids=set()
    reports=[]
    directly=set()
    for row in notes:
        if row[4]==runs.KIND:
            r=json.loads(row[5])['record']
            if any((x.get('locator') or {}).get('digest')==digest for x in r['proof']['records'].values()):
                ids.add(r['id'])
        elif row[4]==KIND:
            x=json.loads(row[5])['report']
            if any((s.get('locator') or {}).get('digest')==digest for s in x.get('book',{}).get('sources',{}).values()):
                directly.add(x['id'])
            reports.append(x)
    related=[x for x in reports if x['run'] in ids or x['id'] in directly]
    ids.update(x['run'] for x in related)
    versions=[x['id']+' v'+str(x['number']) for x in related]
    if not ids:
        return ''
    label='，涉及 '+str(len(ids))+' 次研究'
    if versions:
        label+='、'+str(len(versions))+' 版报告（'+'、'.join(versions[:8])+'）'
    return label+'。'
