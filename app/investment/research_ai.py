"""Explicit, single-use authorizations for an investment research step."""
import desk
import engine
import invest_ai as ai
import invest_reading as reading
import invest_store as store
from . import fingerprint, research_runs as runs

KEYS = {'op','scene','practice','code','run','revision'}


def scope(r, ctx):
    # Public engine tickets cover the entire prompt, route and this exact plan revision.
    return dict(ctx, op='investStep', run=r['id'], planVersion=r['planVersion'],
                step=r['steps'][1]['id'], revision=r['revision'], grant=r['grant'],
                remaining=runs.view(r)['budget']['remaining'], private=False)


def public(info):
    return {k:info[k] for k in ('provider','host','model','backend') if isinstance(info.get(k),str)}


def preview(d):
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        if 'run' in d:
            desk.check(set(d)==KEYS,'预览已建立的计划时只接受运行标识。')
            r=runs.load(db,d)
            runs.version(d,r)
        else:
            r=runs.start(db,d)
        desk.check(r['status']=='awaiting','请先恢复任务或建立新计划。')
        desk.check(runs.view(r)['budget']['remaining'] and len(r['attempts'])<50,'本轮调用额度已用完。')
        _,(prompt,ctx,_)=runs.recheck(r)
        r['grant']=desk.uid()
        runs.save(db,r)
        runs.check_capacity(db)
        result=engine.preview(prompt,scope(r,ctx))
        info=public(result['runtime'])
        if not result.get('ticket'):
            info.update(configured=False,error='模型服务不可用，请检查配置后重新预览。')
            r.pop('grant')
            runs.save(db,r)
        return dict(run=runs.view(r),prompt=prompt,runtime=info,
                    instructions=result.get('instructions',''),ticket=result.get('ticket'))


def publish(db,r,stock):
    """Publish a checked draft and mark its run complete in the same transaction."""
    doc=r.pop('pending')
    plan=r['plan']
    desk.check(reading.audited(doc) and doc['items']==plan['items'] and
               doc['result']['poolVersion']==fingerprint(stock['research']['items']),
               '核对期间材料已变化，请重建计划。')
    created=runs.now()
    ident=desk.uid()
    db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
               (ident,r['code'],doc['items'][0]['date'],created,'review',store.encoded(doc).decode()))
    r['steps'][2].update(started=created,ended=created,status='done',output=ident)
    r.update(status='completed',review=ident,error=None)
    runs.save(db,r)
    runs.check_capacity(db)
    return dict(doc,id=ident,created=created)


def check_reply(reply,r,stock,model):
    plan=r['plan']
    items=plan['items']
    result=ai.parse(reply,items,r['code'],strict=True)
    if result is None:
        return None
    ai.validate_agenda(plan,result)
    result['poolVersion']=fingerprint(stock['research']['items'])
    chart=r['proof']['figure']
    if chart and chart['ref'] in result['finding']['refs']:
        result['figure']=chart
    return dict(model=model,task=plan['task'],question=plan['question'],items=items,
                previous=plan['previous'],result=result,audit=reading.audit(items,result),
                run=r['id'],planVersion=r['planVersion'])


def generate(d):
    ticket=d.get('ticket')
    desk.check(set(d)==KEYS|{'ticket'} and isinstance(ticket,str) and 0<len(ticket)<=256,
               '需要本次授权预览与确认。')
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        r=runs.load(db,d)
        runs.version(d,r)
        desk.check(r.get('grant') and r['status']=='awaiting','授权已失效，请重新预览。')
        try:
            _,(prompt,base,_)=runs.recheck(r)
            ctx=scope(r,base)
            route,_=engine.scoped_profile(ctx)
            digest=engine.digest(prompt,ctx,route)
        except (ValueError, OSError, KeyError):
            r.pop('grant')
            runs.save(db,r)
            token=None
        else:
            r.pop('grant')
            token=runs.begin(db,r,public(route['info']))
    desk.check(token,runs.ERRORS['expired'])

    # No SQLite lock during transport. The engine rechecks its one-use ticket and route.
    trace={}
    error=None
    try:
        reply=engine.generate(prompt,ticket=ticket,context=ctx,trace=trace)
    except Exception as exc:
        if isinstance(exc,TimeoutError) or '超时' in str(exc):
            error='timeout'
        elif not trace:
            error='busy' if '正在处理另一项' in str(exc) else 'expired'
        else:
            error='failed'

    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        r=runs.load(db,d)
        if not runs.owns(r,token):
            return dict(stopped=True,run=runs.view(r))
        if not error:
            try:
                stock,(current,base,_)=runs.recheck(r)
                desk.check(current==prompt and all(ctx[k]==v for k,v in base.items() if k!='op')
                           and engine.digest(prompt,ctx,engine.scoped_profile(ctx)[0])==digest,
                           '授权范围已变化。')
            except (ValueError, OSError, KeyError):
                error='expired'
        if not error:
            try:
                doc=check_reply(reply,r,stock,public(trace).get('model','DSH'))
                if doc is None:
                    error='empty'
            except (ValueError, TypeError, KeyError, RecursionError):
                error='invalid'
        if error:
            runs.fail(db,r,error,bool(trace))
        else:
            db.execute('SAVEPOINT result')
            try:
                r['pending']=doc
                runs.finish_attempt(r,'done',True)
                r['steps'][1]['output']=doc['audit']['snapshot']
                if r['status']=='paused':
                    runs.save(db,r)
                    runs.check_capacity(db)
                    return dict(paused=True,run=runs.view(r))
                return publish(db,r,stock)
            except runs.CapacityError:
                db.execute('ROLLBACK TO result')
                error='capacity'
                runs.fail(db,runs.load(db,d),error,True)
            finally:
                db.execute('RELEASE result')
    if error=='empty':
        return dict(empty=True,run=runs.view(r))
    raise ValueError(runs.ERRORS[error]) from None


def action(d):
    return preview(d) if d['op']=='investStepPreview' else generate(d)
