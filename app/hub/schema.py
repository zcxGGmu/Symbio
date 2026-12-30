"""Logical records shared by local edits and the strict backup reader."""
from collections import defaultdict
from datetime import date, datetime
import re

from scenes import SCENES

KINDS = ('goals', 'projects', 'availability', 'items', 'edges', 'plans', 'decisions')
EVIDENCE = {'knowledge':'review', 'research':'invest', 'manuscript':'media',
            'quick':'video', 'voice':'video', 'demo':'video', 'film':'video'}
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
        keys(p, 'id rev goalId title ownerScene brief deadlineAt criteria status' +
             (' acceptances' if 'acceptances' in p else ''))
        require(isinstance(p.get('acceptances', []), list))
        previous = 0
        for receipt in p.get('acceptances', []):
            keys(receipt, 'rev at total digest')
            integer(receipt['rev'], previous+1, p['rev'])
            previous = receipt['rev']
            instant(receipt['at'])
            integer(receipt['total'], 0)
            require(re.fullmatch('[a-f0-9]{64}', receipt['digest']))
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
            keys(c, 'label confirmedAt' + (' basis' if 'basis' in c else ''))
            if 'basis' in c:
                require(c['confirmedAt'] and re.fullmatch('[a-f0-9]{64}', c['basis']))
            text(c['label'], 200)
            require(c['label'] not in labels, '验收条件不能重复。')
            labels.add(c['label'])
            if c['confirmedAt'] != '':
                instant(c['confirmedAt'])
            else:
                require(p['status'] != '已完成', '还有验收条件尚未确认。')
    dates = set()
    for a in data['availability'].values():
        keys(a, 'id rev localDate tz minutes reservedMin'+(' careerLimitMin' if 'careerLimitMin' in a else ''))
        if 'careerLimitMin' in a:
            integer(a['careerLimitMin'], 0, 1440)
        day(a['localDate'])
        require(a['localDate'] not in dates)
        dates.add(a['localDate'])
        require(type(a['tz']) is str and re.fullmatch(r'[+-](?:0\d|1[0-4]):[0-5]\d', a['tz']))
        integer(a['minutes'], 0, 1440)
        integer(a['reservedMin'], 0, a['minutes'])
    validate_links(data)
    validate_plans(data['plans'])
    if data['decisions']:
        from . import decisions
        decisions.validate(data['decisions'])
    eligible.update(data['items'])
    require(isinstance(grants, dict) and grants.keys() <= eligible)
    for until in grants.values():
        day(until)


def identity(ref):
    return ref['scene'], ref['kind'], ref['id']


def target(ref, state):
    if ref['kind'] in EVIDENCE:
        require(state == '可用', '专业依据只支持核对可用状态。')
        return
    require(state in TARGETS and (ref['kind'] == 'handoff' or state not in ('已接收', '已回执')),
            '接收和回执状态仅适用于协作。')


def validate_links(data):
    items = data['items']
    linked, relations = set(), set()
    for item in items.values():
        keys(item, 'id rev projectId ref role requiredState estimateMin reviewAt deadlineAt observedVersion' +
             (' watch' if 'watch' in item else ''))
        if 'watch' in item:
            from . import changes
            changes.validate(item['watch'])
        require(item['projectId'] in data['projects'] and item['role'] in ('工作', '依据', '约束'))
        ref = item['ref']
        if ref['kind'] in EVIDENCE:
            keys(ref, 'scene kind id stamp')
            require(ref['scene'] == EVIDENCE[ref['kind']] and re.fullmatch('[a-f0-9]{64}', ref['stamp'])
                    and item['role'] == '依据' and item['estimateMin'] is None
                    and item['reviewAt'] == item['deadlineAt'] == '')
        else:
            keys(ref, 'scene kind id origin parent')
        identifier(ref['id'])
        require(ref['scene'] in SCENES)
        if ref['kind'] == 'handoff':
            require(ref['origin'] in SCENES and ref['origin'] != ref['scene'])
            identifier(ref['parent'])
        elif ref['kind'] not in EVIDENCE:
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


PLAN_REASONS = frozenset("""
    DEADLINE_RISK UNVERIFIED PREFERRED GOAL_RANK UNBLOCKS_REQUIRED REVIEW_DUE SHARED
    ESTIMATE_OVERRIDE ALTERNATIVE LATE_SLOT TASK_STATE RECHECK RECEIPT INACTIVE
    REVIEW_TRANSFER CONSTRAINT BLOCKED NO_ESTIMATE NO_BUDGET SHORTFALL
""".split())


def validate_plans(plans):
    """Historical references need not exist today. Reject payloads and invalid schedules."""
    versions = defaultdict(list)
    for plan in plans.values():
        keys(plan, 'id rev version policyVersion baseDigest asOf minutes slots alternatives')
        integer(plan['version'])
        versions[plan['asOf'][:10]].append(plan['version'])
        integer(plan['policyVersion'], 1, 1)
        require(plan['rev'] == 1 and re.fullmatch('[a-f0-9]{64}', plan['baseDigest']))
        instant(plan['asOf'])
        at = datetime.fromisoformat(plan['asOf'])
        integer(plan['minutes'], 1, 1440)
        slots, other = plan['slots'], plan['alternatives']
        require(isinstance(slots, list) and slots and isinstance(other, list))
        end, total = at.hour*60+at.minute, 0
        used = set()
        for row in slots + other:
            allocated = 'start' in row
            keys(row, 'item scene projects sourceKey version reasonCodes minutes' +
                 (' start end requires' if allocated else ''))
            identifier(row['item'])
            require(row['item'] not in used and row['scene'] in SCENES)
            require(re.fullmatch('[a-f0-9]{64}', row['sourceKey']))
            keys(row['version'], 'rev epoch')
            for n in row['version'].values():
                integer(n)
            require(isinstance(row['projects'], list))
            for k in row['projects']:
                identifier(k)
            codes = row['reasonCodes']
            require(isinstance(codes, list) and codes and set(codes) <= PLAN_REASONS)
            require(allocated == (len(used) < len(slots)))
            if allocated:
                integer(row['start'], end, 1439)
                integer(row['end'], row['start']+1, 1440)
                integer(row['minutes'], 1, 1440)
                require(row['minutes'] == row['end']-row['start'])
                require(isinstance(row['requires'], list) and set(row['requires']) <= used)
                end = row['end']
                total += row['minutes']
            elif row['minutes'] is not None:
                integer(row['minutes'], 1, 525600)
            used.add(row['item'])
        require(total <= plan['minutes'])
    for values in versions.values():
        require(sorted(values) == list(range(1, len(values)+1)))
