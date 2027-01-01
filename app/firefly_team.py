"""Versioned, user-directed coordination for the Firefly desktop."""
import hashlib
import json
import re
from datetime import datetime

import desk
from desk import check, clean

GROUP = '协作计划'
SOURCES = ('knowledge', 'reading', 'tasks')
OUTPUTS = ('report', 'video', 'actions')
ROLES = {
    'brief': ('任务规划', '拆分目标，整理限制与补充说明'),
    'knowledge': ('资料研究', '搜索本机知识库，核实资料与上游版本'),
    'reading': ('阅读研究', '整理在用书籍中由你写下的想法'),
    'tasks': ('工作追踪', '检索所选场景中的独立任务与验收进度'),
    'analysis': ('综合分析', '对照材料，区分来源、进展与证据缺口'),
    'report': ('报告撰写', '围绕目标生成带来源标记的研究简报'),
    'video': ('选题策划', '起草视频题目、开场、分段和取材清单'),
    'actions': ('行动规划', '将目标拆成待办、前提和验收条件'),
    'verify': ('独立核验', '逐条核对来源版本、引用标记和未解决问题'),
    'merge': ('流萤汇总', '汇总交付件与核验记录，交给本人验收'),
}


def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')


def signature(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def selection(values, choices):
    check(isinstance(values, list) and all(isinstance(k, str) and k in choices for k in values)
          and len(set(values)) == len(values), '请重新选择分工和资料范围。')
    return [k for k in choices if k in values]


def proposal(data):
    check(type(data) is dict, '请填写协作目标。')
    goal = clean(data.get('goal'), 600)
    check(goal, '请先写下需要完成的事情。')
    sources = selection(data.get('sources', []), SOURCES)
    scenes = selection(data.get('scenes', []), desk.SCENES) if 'tasks' in sources else []
    check('tasks' not in sources or scenes, '请明确选择允许检索的任务场景。')
    suggested = []
    for kind, pattern in [('report', '报告|研究|调查|简报|分析|总结|对比|调研|综述'),
                          ('video', '视频|口播|短片|分镜|选题|拍摄|脚本'),
                          ('actions', '计划|规划|行动|执行|安排|清单|待办|步骤|方案')]:
        if re.search(pattern, goal):
            suggested.append(kind)
    outputs = selection(data.get('outputs', suggested or ['actions']), OUTPUTS)
    check(outputs, '至少选择一件交付成果。')
    keyword = clean(data.get('keyword', ''), 80)
    check(not sources or len(keyword) >= 2, '检索本机资料需要至少两个字的关键词。')
    notes = clean(data.get('notes', ''), 2000)
    parts = [p.strip() for p in re.split(r'[。；;\n]+|[，,]\s*(?:并且?|然后|最后|再|同时)', goal) if p.strip()]
    spec = dict(goal=goal, keyword=keyword, notes=notes, sources=sources, scenes=scenes, outputs=outputs)
    graph = {}
    inputs = ['brief', *sources]
    for key in inputs:
        graph[key] = []
    graph['analysis'] = inputs
    for key in outputs:
        graph[key] = ['analysis']
    graph['verify'] = outputs
    graph['merge'] = ['verify']
    roles = [dict(key=k, label=ROLES[k][0], duty=ROLES[k][1], needs=parents) for k, parents in graph.items()]
    return dict(spec=spec, parts=parts or [goal], roles=roles,
                signature=signature([spec, graph, desk.ZONE.practice]))


def entry(run, event, key=''):
    run['log'].append(dict(at=now(), event=event, key=key))
    run['log'] = run['log'][-100:]


def build(d):
    plan = proposal(d['spec'])
    check(d.get('confirmed') is True and d.get('signature') == plan['signature'], '方案或资料区已变化，请重新预览。')
    steps = {r['key']:dict(status='waiting', attempts=0) for r in plan['roles']}
    return dict(**plan, steps=steps, practice=desk.ZONE.practice, phase='draft', wave=0, log=[])


def path_for(key):
    path = desk.folder(GROUP, key)
    check(not path.parent.is_symlink() and not path.is_symlink(), '请核对协作计划目录。')
    return path


def load(key):
    path_for(key)
    run = desk.read(GROUP, key)
    check(run['practice'] is desk.ZONE.practice and run['id'] == key, '协作计划的资料区不符。')
    return run


def current(d):
    run = load(d['id'])
    check(type(d.get('rev')) is int and run['rev'] == d['rev'], '协作进度有变化，请刷新后重试。')
    return run


def save(run):
    path_for(run['id'])
    return desk.append(GROUP, run)


def summary(run):
    steps = run['steps']
    return {**{k:run[k] for k in ('id', 'rev', 'at', 'phase', 'practice')}, 'title':run['spec']['goal'][:80],
            'count':len(steps), 'done':sum(s['status']=='done' for s in steps.values())}


def listing():
    base = desk.root()/GROUP
    check(not base.is_symlink(), '请核对协作计划目录。')
    rows = []
    bad = 0
    for path in base.glob('*'):
        if not re.fullmatch('[a-f0-9]{16}', path.name):
            continue
        try:
            rows.append(summary(load(path.name)))
        except (KeyError, TypeError, ValueError, OSError):
            bad += 1
    return dict(runs=sorted(rows, key=lambda r:r['at'], reverse=True), unreadable=bad)


def action(d):
    check(type(d.get('practice')) is bool, '请核对协作资料区。')
    op = d['op']
    if op == 'teamPlan':
        return proposal(d['spec'])
    with desk.LOCK:
        if op == 'teamList':
            return listing()
        if op == 'teamOpen':
            return load(d['id'])
        if op in ('teamCreate', 'teamRevise'):
            run = build(d)
            if op == 'teamCreate':
                run.update(id=desk.uid(), rev=0)
                entry(run, '已确认分工与资料范围')
            else:
                old = current(d)
                check(old['phase'] in ('draft', 'paused', 'review', 'failed'), '请先暂停协作再修改方向。')
                run.update(id=old['id'], rev=old['rev'], wave=old['wave']+1, log=old['log'])
                entry(run, '已修改目标或范围，重新分工')
            return save(run)
    raise ValueError('不支持的协作操作。')
