"""Versioned public research plans. Only server code can start or finish a step."""
import json
import re

import desk
import invest_ai as ai
import invest_store as store
from . import fingerprint

KIND = 'research-run-v1'
BOOT = desk.uid()
STEPS = ('materials', 'analysis', 'verify')
FINAL = ('completed', 'cancelled', 'superseded')
ERRORS = {
    'interrupted': '上次执行中断，请重新核对授权。',
    'busy': '引擎繁忙，未排队，请稍后重新预览。',
    'expired': '材料、授权或模型已变化，请重新核对。',
    'invalid': '输出结构或证据不符，未保存研判。',
    'timeout': '本次请求超时，请重新预览。',
    'empty': '材料不足，未形成研判。请补充资料。',
    'capacity': '本次结果将超出备份容量，未写入研判。请检查本机容量。',
    'failed': '本次研究未完成，请重新核对。'
}


def now():
    return store.clock().isoformat()


def scope(d):
    desk.check(d.get('scene') == 'invest' and type(d.get('practice')) is bool and
               d['practice'] == getattr(desk.ZONE, 'practice', False), '请核对投资资料区。')
    code = d.get('code')
    store.symbol(code)
    desk.check(code not in store.INDEX, '请指定股票。')
    return code


def version(d, r):
    desk.check(type(d.get('revision')) is int and d['revision'] == r['revision'],
               '研究运行已变化，请重新读取。')


class CapacityError(ValueError):
    pass


def check_capacity(db):
    # Nested JSON strings are escaped again in the logical archive.
    used=0
    for chunk in store.export_chunks(db):
        used+=len(chunk)
        if used>store.LIMIT:
            raise CapacityError(ERRORS['capacity'])


def save(db, r):
    r['revision'] += 1
    r['updated'] = now()
    body = store.encoded(dict(record=r, checksum=fingerprint(r)))
    if len(body)>1_000_000:
        raise CapacityError('单次研究记录超出容量。')
    db.execute("""INSERT INTO notes VALUES(?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET payload=excluded.payload
        WHERE notes.kind=excluded.kind AND notes.code=excluded.code""",
        ('run:'+r['id'], r['code'], r['created'][:10], r['created'], KIND, body.decode()))
    desk.check(db.execute('SELECT changes()').fetchone()[0] == 1, '研究编号冲突。')


def unpack(row):
    try:
        packet = json.loads(row['payload'])
        r = packet['record']
        desk.check(row['kind'] == KIND and row['id'] == 'run:'+desk.ident(r['id']) and
                   r['code'] == row['code'] and r['created'] == row['created'] and
                   r['planVersion'] == fingerprint(r['plan']) and packet['checksum'] == fingerprint(r),
                   '研究运行记录损坏。')
        return r
    except (KeyError, TypeError, AttributeError, ValueError) as exc:
        raise ValueError('研究运行记录无效，请核对备份。') from exc


def interrupted(db, r):
    # A process restart invalidates unfinished requests, never replays an AI ticket.
    if r.get('worker') and r['worker'] != BOOT:
        fail(db, r, 'interrupted', None)
    return r


def load(db, d):
    row = db.execute('SELECT * FROM notes WHERE kind=? AND id=? AND code=?',
                     (KIND, 'run:'+desk.ident(d.get('run')), scope(d))).fetchone()
    desk.check(row, '未找到该证券的研究运行。')
    r = unpack(row)
    desk.check(r['practice'] == d['practice'], '研究资料区不符。')
    return interrupted(db, r)


def coverage(r):
    items=r['plan']['items']
    chart=r['proof']['figure']
    gaps=[]
    if r['error']=='empty':
        gaps.append('已检查所选材料，未找到足以形成研判的依据。')
    if r['plan']['task'] in ('财报精读','公司深度研究'):
        if not any(x.get('file') for x in items):
            gaps.append('本轮未发送财报原文，不能凭摘要核实附注。')
        if not chart or chart['kind']!='consolidated':
            gaps.append('未匹配同口径三表，净现比待补。')
    if r['plan']['task']=='同行对比' or 'peers' in r['plan'].get('options',[]):
        gaps.append('仅核对本公司，同行同口径数据待补。')
    if r['plan']['task']=='产业研究':
        gaps.append('上下游关系仍需独立来源核实。')
    if 'receipts' in r['plan'].get('options',[]) and not any('期后' in x['text'] for x in items):
        gaps.append('选材中未定位期后收款明细，回款假设待核。')
    return gaps


def view(r, *, summary=False):
    item = {k:r[k] for k in ('id','case','code','practice','revision','planVersion','number',
                             'status','created','updated','review','error')}
    plan = r['plan']
    calls = [a for a in r['attempts'] if a['sent'] is True]
    uncertain = sum(a['sent'] is None for a in r['attempts'])
    item.update(question=plan['question'], task=plan['task'], message=ERRORS.get(r['error'],''),
                inFlight=bool(r.get('worker')), done=sum(s['status']=='done' for s in r['steps']),
                budget=dict(limit=plan['limit'], calls=len(calls), uncertain=uncertain,
                            remaining=max(0,plan['limit']-len(calls)-uncertain), cost=None))
    if not summary:
        item.update(plan=plan, steps=r['steps'], attempts=r['attempts'],gaps=coverage(r),
                    metrics=list(r['proof']['calculations'].values()),
                    references={k:{ref:x['id'] for ref,x in r['proof'][k].items()}
                                for k in ('records','calculations')})
    return item


def request(r):
    p = r['plan']
    return dict(code=r['code'], practice=r['practice'], task=p['task'], question=p['question'],
                **({'options':p['options']} if 'options' in p else {}),
                previous=p['previous'], selection=[x['id'] for x in p['items']], items=p['items'])


def recheck(r):
    stock = ai._stock(r)
    data = ai.compose(request(r), stock)
    desk.check(fingerprint(data[0]) == r['plan']['promptVersion'], '研究材料已变化，请重新建立计划。')
    from . import research_evidence
    proof = research_evidence.freeze(stock,r['plan'])
    desk.check(fingerprint(proof)==r['plan']['proofVersion'], '引用或计算来源已变化。')
    return stock, data


def start(db, d):
    code = scope(d)
    key = d.get('requestId')
    desk.check(isinstance(key,str) and re.fullmatch('[a-zA-Z0-9_-]{8,80}',key), '请提供本次请求编号。')
    limit = d.get('limit',3)
    desk.check(type(limit) is int and 1 <= limit <= 3, '每轮研究允许 1 至 3 次单独确认。')
    desk.check('selection' in d and not (set(d)-{'op','scene','practice','code','question','task','previous',
               'selection','items','requestId','limit','replaces','revision','options'}), '请只提交研究范围和选材。')
    ident = fingerprint([d['practice'],key])[:16]
    intent = fingerprint({k:v for k,v in d.items() if k not in ('requestId','op')})
    existing = db.execute('SELECT * FROM notes WHERE id=?',('run:'+ident,)).fetchone()
    if existing:
        r = unpack(existing)
        desk.check(r['intent'] == intent, '请求编号已用于另一份计划。')
        return interrupted(db,r)
    parent = None
    if d.get('replaces'):
        parent = load(db,dict(d,run=d['replaces']))
        version(d,parent)
        desk.check(parent['status'] not in FINAL, '这份计划已结束。')
    stock = ai._stock(d)
    prompt, ctx, items = ai.compose(d,stock)
    previous = desk.ident(d.get('previous')) if d['task']=='跟踪假设' else None
    desk.check(previous == d.get('previous'), '此研究方式不能附加历史判断。')
    stamp = now()
    plan = dict(question=desk.clean(d['question'],500), task=d['task'], previous=previous,
                code=code, name=stock['name'], market=code.split('.')[1], cutoff=stamp,
                items=items, limit=limit, promptVersion=fingerprint(prompt))
    from . import research_evidence
    if 'options' in d:
        plan.update(options=d['options'],agenda=ai.agenda(d['task'],d['options']))
    proof = research_evidence.freeze(stock,plan)
    plan['proofVersion'] = fingerprint(proof)
    digest = fingerprint(plan)
    steps = [dict(id=ident+':'+name, name=name, status='pending', input=digest,
                  started=None, ended=None, output=None) for name in STEPS]
    steps[0].update(started=stamp,ended=stamp,status='done',output=ctx['snapshot'])
    steps[1]['status']='awaiting'
    r = dict(id=ident, proof=proof, case=parent['case'] if parent else ident, replaces=d.get('replaces'),
             number=parent['number']+1 if parent else 1, practice=d['practice'], code=code,
             created=stamp, intent=intent, revision=0, plan=plan, planVersion=digest, steps=steps,
             status='awaiting', attempts=[], error=None, review=None)
    if parent:
        stop(db,parent,'superseded')
    save(db,r)
    check_capacity(db)
    return r


def begin(db, r, route):
    """Called with a verified preview by the single-step adapter, never by an API client."""
    desk.check(r['status']=='awaiting' and not r.get('worker'), '请先恢复或核对研究任务。')
    desk.check(view(r)['budget']['remaining'] and len(r['attempts']) < 50, '本轮调用额度已用完。')
    stamp = now()
    attempt = dict(id=desk.uid(), started=stamp, ended=None, status='running',
                   route=route, sent=None, input=r['planVersion'])
    r['attempts'].append(attempt)
    r['steps'][1].update(started=stamp,ended=None,status='running')
    r.update(status='running',worker=BOOT,error=None)
    save(db,r)
    check_capacity(db)
    return attempt['id']


def owns(r, token):
    return r.get('worker') == BOOT and r['attempts'][-1]['id'] == token


def finish_attempt(r, status, sent):
    r.pop('worker')
    r['attempts'][-1].update(status=status,ended=now(),sent=sent)
    r['steps'][1].update(status='done' if status=='done' else 'failed',ended=now())


def fail(db, r, error, sent):
    finish_attempt(r,error,sent)
    r.update(status='paused' if r['status']=='paused' else 'failed',error=error)
    save(db,r)


def stop(db, r, reason):
    if r.get('worker'):
        finish_attempt(r,reason,None)
    for step in r['steps']:
        if step['status']!='done':
            step.update(status='cancelled',ended=now())
    r.pop('pending',None)
    r.pop('grant',None)
    r.update(status=reason,error=None)
    save(db,r)


def control(db, d, r):
    op = d['op']
    state = r['status']
    if (op,state) in (('investRunPause','paused'),('investRunCancel','cancelled'),
                      ('investRunResume','awaiting')):
        return
    version(d,r)
    desk.check(state not in FINAL, '研究任务已结束。')
    if op=='investRunCancel':
        return stop(db,r,'cancelled')
    r.pop('grant',None)
    if op=='investRunPause':
        r.update(status='paused')
    elif op=='investRunResume':
        desk.check(state in ('paused','failed'), '当前状态不能恢复。')
        if r.get('worker'):
            r.update(status='running')
        elif r.get('pending'):
            from . import research_ai
            stock,_=recheck(r)
            return research_ai.publish(db,r,stock)
        else:
            recheck(r)
            r.update(status='awaiting',error=None)
            r['steps'][1].update(status='awaiting',started=None,ended=None)
    else:
        if r.get('worker') or r.get('pending'):
            return stop(db,r,'cancelled')
        desk.check(state=='awaiting', '授权范围已变化。')
    save(db,r)


def action(d):
    code = scope(d)
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        if d['op']=='investRunStart':
            return view(start(db,d))
        if d['op']=='investRunList':
            limit, offset = d.get('limit',20), d.get('offset',0)
            desk.check(type(limit) is int and 1<=limit<=50 and type(offset) is int and
                       0<=offset<=1_000_000, '研究列表范围无效。')
            rows = db.execute('SELECT * FROM notes WHERE kind=? AND code=? ORDER BY rowid DESC LIMIT ? OFFSET ?',
                              (KIND,code,limit+1,offset)).fetchall()
            runs = [interrupted(db,unpack(row)) for row in rows[:limit]]
            return dict(items=[view(r,summary=True) for r in runs if r['practice']==d['practice']],
                        more=len(rows)>limit)
        r = load(db,d)
        if d['op']!='investRunRead':
            control(db,d,r)
        result=view(r)
        if r['status']=='completed':
            from . import research_archive
            result['answer']=research_archive.review(db,r)
        return result
