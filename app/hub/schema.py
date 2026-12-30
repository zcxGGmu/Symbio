"""Logical records shared by local edits and the strict backup reader."""
from collections import defaultdict
from datetime import date, datetime
import re

from scenes import SCENES

KINDS = ('goals', 'projects', 'availability', 'items', 'edges')
TARGETS = ('可用', '待验收', '已验收', '已接收', '已回执')
GOAL_STATES = ('进行中', '暂停', '已归档')
PROJECT_STATES = ('草稿', '进行中', '暂停', '待验收', '已完成', '已归档')


def require(ok, message='中枢记录格式、版本或关联不正确。'):
    if not ok:
        raise ValueError(message)


def keys(row, names):
    require(isinstance(row, dict) and set(row) == set(names.split()))


def identifier(value):
    require(isinstance(value, str) and re.fullmatch('[a-f0-9]{16}', value))


def integer(value, low=1, high=2**53-1):
    require(type(value) is int and low <= value <= high, '请核对整数范围。')


def text(value, size, optional=False):
    require(isinstance(value, str) and '\0' not in value and value == value.strip()
            and (optional or value) and len(value) <= size, '请核对必填内容与文字长度。')


def day(value):
    require(type(value) is str and date.fromisoformat(value).isoformat() == value, '日期无效。')


def instant(value):
    require(type(value) is str and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?[+-]\d\d:\d\d', value)
            and datetime.fromisoformat(value).utcoffset() is not None, '请明确截止日期、时刻和时区。')


def origin(ref):
    keys(ref, 'scene id rev')
    require(ref['scene'] in SCENES)
    identifier(ref['id'])
    integer(ref['rev'])


def validate(data, grants):
    """Reject dangling internal references. External records are resolved only with a grant."""
    require(isinstance(data, dict) and set(data) == set(KINDS))
    ids, eligible = set(), set()
    for rows in data.values():
        require(isinstance(rows, dict))
        for key, row in rows.items():
            identifier(key)
            require(key not in ids and isinstance(row, dict) and row.get('id') == key)
            integer(row.get('rev'))
            ids.add(key)
    ranks = set()
    for g in data['goals'].values():
        keys(g, 'id rev title success rank horizon status origin')
        text(g['title'], 100)
        text(g['success'], 600)
        text(g['horizon'], 80, True)
        require(g['status'] in GOAL_STATES)
        integer(g['rank'])
        ranks.add(g['rank'])
        if g['origin'] is not None:
            origin(g['origin'])
            eligible.add(g['id'])
    require(ranks == set(range(1, len(data['goals'])+1)), '目标顺序不完整。')
    for p in data['projects'].values():
        keys(p, 'id rev goalId title ownerScene brief deadlineAt criteria status')
        require(p['status'] in PROJECT_STATES)
        text(p['title'], 100)
        text(p['brief'], 1200, True)
        if p['deadlineAt'] != '':
            instant(p['deadlineAt'])
        draft = p['status'] in ('草稿', '已归档')
        require(p['goalId'] in data['goals'] or (draft and p['goalId'] == ''), '请选择主目标。')
        require(p['ownerScene'] in SCENES or (draft and p['ownerScene'] == ''), '请选择主责场景。')
        require(isinstance(p['criteria'], list) and len(p['criteria']) <= 40 and (draft or p['criteria']),
                '请填写 1 到 40 条验收条件。')
        labels = set()
        for c in p['criteria']:
            keys(c, 'label confirmedAt')
            text(c['label'], 200)
            require(c['label'] not in labels, '验收条件不能重复。')
            labels.add(c['label'])
            if c['confirmedAt'] != '':
                instant(c['confirmedAt'])
            else:
                require(p['status'] != '已完成', '还有验收条件尚未确认。')
    dates = set()
    for a in data['availability'].values():
        keys(a, 'id rev localDate tz minutes reservedMin')
        day(a['localDate'])
        require(a['localDate'] not in dates)
        dates.add(a['localDate'])
        require(type(a['tz']) is str and re.fullmatch(r'[+-](?:0\d|1[0-4]):[0-5]\d', a['tz']))
        integer(a['minutes'], 0, 1440)
        integer(a['reservedMin'], 0, a['minutes'])
    validate_links(data)
    eligible.update(data['items'])
    require(isinstance(grants, dict) and grants.keys() <= eligible)
    for until in grants.values():
        day(until)


def identity(ref):
    return ref['scene'], ref['kind'], ref['id']


def target(ref, state):
    require(state in TARGETS and (ref['kind'] == 'handoff' or state not in ('已接收', '已回执')),
            '接收和回执状态仅适用于协作。')


def validate_links(data):
    items = data['items']
    linked, relations = set(), set()
    for item in items.values():
        keys(item, 'id rev projectId ref role requiredState estimateMin reviewAt deadlineAt observedVersion')
        require(item['projectId'] in data['projects'] and item['role'] in ('工作', '依据', '约束'))
        ref = item['ref']
        keys(ref, 'scene kind id origin parent')
        identifier(ref['id'])
        require(ref['scene'] in SCENES)
        if ref['kind'] == 'handoff':
            require(ref['origin'] in SCENES and ref['origin'] != ref['scene'])
            identifier(ref['parent'])
        else:
            require(ref['kind'] == 'task' and ref['origin'] == ref['parent'] == '')
        target(ref, item['requiredState'])
        key = (item['projectId'], identity(ref))
        require(key not in linked, '此项目已关联该任务。')
        linked.add(key)
        version = item['observedVersion']
        keys(version, 'rev epoch')
        integer(version['rev'])
        integer(version['epoch'])
        if item['estimateMin'] is not None:
            integer(item['estimateMin'], 1, 525600)
        if item['reviewAt'] != '':
            day(item['reviewAt'])
        if item['deadlineAt'] != '':
            instant(item['deadlineAt'])

    # Collapse shared work before Kahn's algorithm, including during restore.
    outgoing, degree = defaultdict(set), defaultdict(int)
    for edge in data['edges'].values():
        keys(edge, 'id rev projectId fromItem toItem kind requiredState')
        left, right = items.get(edge['fromItem']), items.get(edge['toItem'])
        require(left and right and left['projectId'] == right['projectId'] == edge['projectId'],
                '关系两端必须是本项目已关联的任务。')
        a, b = identity(left['ref']), identity(right['ref'])
        require(a != b, '不能依赖自身。')
        kind = edge['kind']
        require(kind in ('硬依赖', '参考', '约束'))
        target(left['ref'], edge['requiredState'])
        key = (edge['projectId'], a, b, kind)
        require(key not in relations, '已有相同关系。')
        relations.add(key)
        if kind == '硬依赖' and b not in outgoing[a]:
            outgoing[a].add(b)
            degree.setdefault(a, 0)
            degree[b] += 1
    ready = [k for k, n in degree.items() if n == 0]
    while ready:
        for child in outgoing[ready.pop()]:
            degree[child] -= 1
            if not degree[child]:
                ready.append(child)
    require(not any(degree.values()), '硬依赖形成循环，请检查本项目和共享任务。')
