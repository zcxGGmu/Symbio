"""Milestones share the versioned team journal. One append publishes a whole checkpoint."""
from concurrent.futures import ThreadPoolExecutor
import threading
import desk
import firefly_team as team
from desk import check, clean


def today():
    return desk.date.today().isoformat()


def date_value(value):
    check(isinstance(value,str) and len(value)==10, '请选择推进日期。')
    return desk.valid_date(value)


def plan(spec):
    check(isinstance(spec,dict), '请填写长期目标。')
    base = team.proposal(dict(spec, outputs=['actions'], models=[]))['spec']
    check(len(base['goal'])<=240 and len(base['notes'])<=800, '目标限 240 字，项目要求限 800 字。')
    stages = spec.get('stages')
    check(isinstance(stages,list) and 2<=len(stages)<=12, '请安排 2 至 12 个里程碑。')
    rows = []
    for row in stages:
        check(isinstance(row,dict), '请核对里程碑。')
        name = clean(row.get('title'),140)
        criteria = clean(row.get('criteria'),240)
        start = date_value(row.get('date'))
        output = row.get('output')
        model = row.get('model',False)
        check(name and criteria and output in team.OUTPUTS and type(model) is bool, '请补全里程碑、交付件与验收条件。')
        check(not rows or rows[-1]['date']<=start, '推进日期应按先后排列。')
        rows.append(dict(title=name, criteria=criteria, date=start, output=output, model=model))
    result = {k:base[k] for k in ('goal','keyword','sources','scenes','notes')}
    result['stages'] = rows
    if base.get('extracts'):
        result['extracts']=base['extracts']
    return dict(spec=result, signature=team.signature(['route-v1',desk.ZONE.practice,result]))


def create_stage(route, prior=None):
    data = route['spec']
    row = data['stages'][route['index']]
    notes = [data['notes'], '本轮验收条件\n'+row['criteria']]
    if route['past']:
        notes.append('上一轮本人决策\n'+route['past'][-1]['note'])
    if route.get('revision'):
        notes.append('本轮调整\n'+route['revision'])
    step = dict(data, goal=data['goal']+'\n'+row['title'], notes='\n\n'.join(filter(None,notes)),
                outputs=[row['output']], models=[row['output']] if row['model'] else [])
    p = team.proposal(step)
    run = team.build(dict(spec=p['spec'],signature=p['signature'],confirmed=True))
    if prior:
        run.update(id=prior['id'], rev=prior['rev'], wave=prior['wave']+1, log=prior['log'])
    else:
        run.update(id=desk.uid(), rev=0)
    run['route'] = route
    team.entry(run, '第 %d 轮分工已确认'%(route['index']+1))
    return run


def due(run):
    route = run['route']
    return route['spec']['stages'][route['index']]['date']


SESSION = desk.uid()


def interrupted(run):
    if run['phase']!='running':
        return False
    if run.get('autonomous'):
        return not active(run)
    return run.get('session')!=SESSION or any(step['status']=='running' and team.job(run,key) not in team._live
                                              for key,step in run['steps'].items())


def recover(run):
    if interrupted(run):
        team.stop(run)
        run['phase']='paused'
        team.entry(run,'上轮执行中断，已保留完成的步骤')


def describe(run):
    route = run['route']
    working = run['phase']=='running' and bool(active(run))
    waiting = any(run['steps'][k]['status']=='waiting' and team.ready(run,k)
                  for k in run['spec'].get('models',[]))
    state = run['phase']
    if working:
        state = 'scheduled' if due(run)>today() else 'working'
    elif interrupted(run):
        state = 'paused'
    if state=='paused' and waiting:
        state = 'model'
    if state=='draft' and due(run)<=today():
        state = 'ready'
    return dict(index=route['index'], total=len(route['spec']['stages']), date=due(run),
                today=today(), goal=route['spec']['goal'], active=working, state=state)


# An in-process grant lives only for this exact local wave. Restarting the
# service never re-arms a future read or repeats a provider request.
_drivers = {}


def active(run):
    return _drivers.get(team.job(run,''))


def interrupt(run):
    token = active(run)
    if token:
        token.set()


def local_step(args, token):
    desk.ZONE.practice = args['practice']
    try:
        return team.run_step(args, worker=token)
    finally:
        del desk.ZONE.practice


def wait_for_date(token):
    return token.wait(60)


def drive(start, token):
    desk.ZONE.practice = start['practice']
    identity = team.job(start,'')
    try:
        while due(start)>today():
            if wait_for_date(token):
                return
        with ThreadPoolExecutor(4) as pool:
            while not token.is_set():
                with desk.LOCK:
                    run = team.load(start['id'])
                    if team.job(run,'')!=identity or run['phase']!='running' or token.is_set():
                        return
                    keys = [k for k,s in run['steps'].items() if s['status']=='waiting'
                            and team.ready(run,k) and k not in run['spec'].get('models',[])]
                    if not keys:
                        team.stop(run)
                        run['phase']='paused'
                        team.entry(run,'轮到模型步骤，等待本人预览与确认')
                        team.save(run)
                        return
                futures = [pool.submit(local_step, dict(practice=start['practice'],id=run['id'],
                                                       wave=run['wave'],key=k),token) for k in keys]
                for future in futures:
                    future.result()
    except Exception:
        # Losing a worker must never allow a partial batch to advance.
        with desk.LOCK:
            run = team.load(start['id'])
            if team.job(run,'')==identity and run['phase']=='running':
                team.stop(run)
                run['phase']='paused'
                team.entry(run,'本机执行中断，请检查并继续')
                team.save(run)
    finally:
        with desk.LOCK:
            _drivers.pop(identity,None)
        del desk.ZONE.practice


def launch(run,d):
    check(d.get('confirmed') is True and len(_drivers)<8, '请确认本轮自主推进，最多同时开启八轮。')
    check(describe(run)['state'] in ('paused','draft','ready'), '请先处理当前决策或执行中的步骤。')
    current = team.control(dict(id=run['id'],rev=run['rev'],command='start'),autonomous=True)
    token = threading.Event()
    _drivers[team.job(current,'')] = token
    try:
        threading.Thread(target=drive,args=(current,token),name='Firefly-local',daemon=True).start()
    except Exception:
        _drivers.pop(team.job(current,''))
        raise
    return current


def checkpoint(run, index):
    route = run['route']
    check(type(index) is int and 0<=index<len(route['past']), '找不到已通过的里程碑。')
    ref = route['past'][index]
    old = desk.read(team.GROUP,run['id'],ref['rev'])
    check(old['practice'] is desk.ZONE.practice and old['id']==run['id'] and old['rev']==ref['rev']<run['rev']
          and old['route']['index']==index and old['phase']=='review', '历史记录不完整。')
    return old


def changes(run):
    """Compare reference identities, not stale titles, notes or prior text."""
    index = run['route']['index']
    if not index:
        return ''
    previous = checkpoint(run,index-1)
    def refs(record):
        return {(c['kind'],c['ref']['id']):c['ref'] for c in team.roles.references(record)}
    old, new = refs(previous), refs(run)
    changed = sum(old[k]!=new[k] for k in old.keys() & new.keys())
    return (f'与上轮检索结果相比，新增 {len(new.keys()-old.keys())} 条，版本变化 {changed} 条，'
            f'本轮未再命中 {len(old.keys()-new.keys())} 条。')


def decide(run, d):
    route = run['route']
    index = route['index']
    cmd = d.get('choice')
    check(d.get('confirmed') is True and run['phase'] in ('draft','review','paused','failed'), '请暂停后确认本轮决定。')
    note = clean(d.get('note',''),360)
    if cmd=='defer':
        check(run['phase'] in ('draft','paused'), '待验收或失败的里程碑请先核对结果。')
        date = date_value(d.get('date'))
        check(date>=today(), '请选择今天或之后的日期。')
        for stage in route['spec']['stages'][index:]:
            stage['date'] = max(stage['date'],date)
        route['spec']['stages'][index]['date'] = date
        team.entry(run,'第 %d 轮改期至 %s'%(index+1,date))
    elif cmd=='revise':
        check(note, '请写下调整要求。')
        if d.get('dropExtracts') is True and 'extracts' in route['spec']:
            route['spec'].pop('extracts')
            route['spec']['sources'].remove('extracts')
            team.entry(run,'本人移除后续轮次的工具摘录')
        route['revision'] = note
        team.entry(run,'本人要求重做第 %d 轮'%(index+1))
        run = create_stage(route,run)
    elif cmd=='approve':
        check(run['phase']=='review' and note, '请核对成果并记录本轮结论。')
        team.roles.validate(run)
        route['past'].append(dict(rev=run['rev'],at=team.now(),note=note))
        team.entry(run,'本人通过第 %d 轮验收'%(index+1))
        if index+1==len(route['spec']['stages']):
            run['phase']='accepted'
        else:
            route['index'] += 1
            route.pop('revision',None)
            run = create_stage(route,run)
    else:
        raise ValueError('未知的里程碑操作。')
    return team.save(run)


def project(run, d):
    # Link by ID only. Progress, project titles and grants stay in the hub.
    from hub import api
    route = run['route']
    zone = run['practice']
    if d['op']=='teamRouteInspect':
        pid = route.get('project')
        check(pid, '请先关联项目。')
        index = api.action(dict(op='hubProjectIndex', practice=zone))
        return api.action(dict(op='hubProjectInspect',practice=zone,id=pid,revision=index['revision']))
    check(run['phase'] in ('draft','review','paused','failed') and d.get('confirmed') is True,
          '请暂停推进，再确认变更关联。')
    pid = d['project']
    if pid=='':
        check(route.pop('project',None), '没有关联项目。')
        team.entry(run,'本人解除项目关联')
    else:
        api.action(dict(op='hubProjectInspect',practice=zone,id=pid,revision=d['revision']))
        route['project']=pid
        team.entry(run,'本人关联中枢项目，仅存编号')
    return team.visible(team.save(run))


def action(d):
    op = d['op']
    if op=='teamRoutePlan':
        return plan(d['spec'])
    with desk.LOCK:
        if op=='teamRouteAlerts':
            return team.listing(alerts=True,excluded=team.selection(d.get('excluded',[]),desk.SCENES))
        if op=='teamRouteCreate':
            p = plan(d['spec'])
            check(d.get('confirmed') is True and d.get('signature')==p['signature'], '请重新核对日期、资料范围与分工。')
            run = team.save(create_stage(dict(spec=p['spec'],index=0,past=[])))
        else:
            run = team.current(d)
            check('route' in run, '请选择长期协作。')
            if op in ('teamRouteLink','teamRouteDecision'):
                recover(run)
            if op in ('teamRouteLink','teamRouteInspect'):
                return project(run,d)
            if op=='teamRouteRun':
                return team.visible(launch(run,d))
            elif op=='teamRouteDecision':
                run = decide(run,d)
            elif op=='teamRouteHistory':
                run = checkpoint(run,d['index'])
            else:
                raise ValueError('不支持的长期协作操作。')
    return team.visible(run)
