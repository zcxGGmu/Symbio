"""Milestones share the versioned team journal. One append publishes a whole checkpoint."""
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


def describe(run):
    route = run['route']
    return dict(index=route['index'], total=len(route['spec']['stages']), date=due(run),
                today=today(), goal=route['spec']['goal'])


def checkpoint(run, index):
    route = run['route']
    check(type(index) is int and 0<=index<len(route['past']), '找不到已通过的里程碑。')
    ref = route['past'][index]
    old = desk.read(team.GROUP,run['id'],ref['rev'])
    check(old['practice'] is desk.ZONE.practice and old['id']==run['id'] and old['rev']==ref['rev']<run['rev']
          and old['route']['index']==index and old['phase']=='review', '历史记录不完整。')
    return old


def decide(run, d):
    route = run['route']
    index = route['index']
    cmd = d.get('choice')
    check(d.get('confirmed') is True and run['phase'] in ('draft','review','paused','failed'), '请暂停后确认本轮决定。')
    note = clean(d.get('note',''),360)
    if cmd=='defer':
        date = date_value(d.get('date'))
        check(date>=today(), '请选择今天或之后的日期。')
        for stage in route['spec']['stages'][index:]:
            stage['date'] = max(stage['date'],date)
        route['spec']['stages'][index]['date'] = date
        team.entry(run,'第 %d 轮改期至 %s'%(index+1,date))
    elif cmd=='revise':
        check(note, '请写下调整要求。')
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


def action(d):
    op = d['op']
    if op=='teamRoutePlan':
        return plan(d['spec'])
    with desk.LOCK:
        if op=='teamRouteCreate':
            p = plan(d['spec'])
            check(d.get('confirmed') is True and d.get('signature')==p['signature'], '请重新核对日期、资料范围与分工。')
            run = team.save(create_stage(dict(spec=p['spec'],index=0,past=[])))
        else:
            run = team.current(d)
            check('route' in run, '请选择长期协作。')
            if op=='teamRouteDecision':
                run = decide(run,d)
            elif op=='teamRouteHistory':
                run = checkpoint(run,d['index'])
            else:
                raise ValueError('不支持的长期协作操作。')
    return team.visible(run)
