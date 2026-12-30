"""Project-local links and dependencies over the current journal, never copies of work."""
from collections import Counter, defaultdict, deque

import desk
from . import changes, creative, evidence, relay, schema, tasks
from .schema import keys, require

LOST = '关联不可用，请重新核对。'


def source(t):
    h = t.get('handoff')
    return dict(scene=t['scene'], id=t['id'], kind='handoff' if h else 'task',
                origin=h['origin'] if h else '', parent=t['parent'] if h else '')


def lookup(journal, refs, zone, failures=None):
    # Only selected transfer pairs are eligible. Reuse P1's book pairing and authority checks.
    pairs = {r['id']: (r['scene'], r['origin'], r['parent']) for r in refs if r['kind'] == 'handoff'}
    names = {r['scene'] for r in refs} | {r['origin'] for r in refs if r['origin']}
    rows, _ = tasks.collect(journal, dict(scenes=names, transfers=pairs, zone=zone))
    wanted = {r['id']: r for r in refs}
    if failures is not None:
        for row in rows:
            if row['availability'] == 'blocked' and row['id'] in pairs:
                failures[row['id']] = row['reasonCodes'][0]
    result = {r['id']: r for r in rows if r['id'] in wanted and r['availability'] != 'blocked'
              and source(journal.tasks[r['id']]) == wanted[r['id']]}
    evidence.trace(result, zone)
    return result


def choices(scene, origin, zone, journal=None):
    require(scene in desk.SCENES and (origin == '' or origin in desk.SCENES and origin != scene))
    if journal is None:
        journal = tasks.load()
    refs = []
    for t in journal.tasks.values():
        if t['scene'] != scene:
            continue
        if origin:
            if not tasks.eligible(t, (scene, origin)) or t['handoff']['origin'] != origin:
                continue
        elif not tasks.independent(t):
            continue
        refs.append(source(t))
    rows = lookup(journal, refs, zone)
    return sorted(rows.values(), key=lambda row: tasks.order(row, journal.today))


def current(state, failures=None, projection=None):
    today = desk.date.today().isoformat()
    refs = [r['ref'] for r in state.data['items'].values() if state.grants.get(r['id'], '') >= today
            and creative.bound(state, r['projectId'], r['ref'])]
    ordinary = [r for r in refs if r['kind'] not in schema.EVIDENCE]
    result = {}
    if ordinary:
        try:
            journal = (projection or tasks.Projection()).read()
            rows = lookup(journal, ordinary, state.practice, failures)
            result.update((schema.identity(row), row) for row in rows.values())
        except evidence.ERRORS:
            pass
    for ref in refs:
        key = schema.identity(ref)
        if ref['kind'] in schema.EVIDENCE and key not in result:
            result[key] = evidence.read(ref, state.practice)
    return result


def met(card, expected):
    row = card.get('source')
    if not row or card['recheck'] or row.get('transferState') == '待接收':
        return False
    if row['kind'] in schema.EVIDENCE:
        return expected == '可用' and row['ready']
    if expected == '已接收':
        return row.get('transferState') in ('已接收', '待回执', '已回执')
    if expected == '已回执':
        return row.get('transferState') == '已回执'
    if expected == '待验收':
        return row['state'] in ('待验收', '已验收')
    if expected == '可用':
        return row['state'] != '搁置'
    return row['state'] == expected


def project_view(state, failures=None, projection=None):
    from . import decisions
    history = decisions.latest(state)
    rows, today = current(state, failures, projection), desk.date.today().isoformat()
    projects = {p['id']: dict(p, items=[], edges=[]) for p in state.data['projects'].values()}
    cards, counts, visible, estimates = {}, Counter(), defaultdict(list), {}
    for item in state.data['items'].values():
        key, ref = item['id'], item['ref']
        card = {k: item[k] for k in ('id', 'rev', 'role', 'estimateMin', 'requiredState', 'deadlineAt', 'reviewAt')}
        cards[key] = card
        projects[item['projectId']]['items'].append(card)
        row = rows.get(schema.identity(ref))
        if ref['kind'] in schema.EVIDENCE:
            card['evidenceKind'] = ref['kind']
        if not row or state.grants.get(key, '') < today or not creative.bound(state, item['projectId'], ref):
            card.update(progress='不可用', recheck=True)
            continue
        if decisions.retained(state, history, item, row):
            row = dict(row, availability='available', retained=True, reasonCodes=[])
        card.update(source=row, until=state.grants[key],
                    recheck=row['availability'] == 'recheck' or
                    row['version']['epoch'] != item['observedVersion']['epoch'] or
                    ('stamp' in ref and row['stamp'] != ref['stamp']))
        identity = schema.identity(ref)
        counts[identity] += 1
        visible[identity].append(key)
        if item['role'] == '工作':
            known = [v for v in (estimates.get(identity), item['estimateMin']) if v is not None]
            estimates[identity] = max(known) if known else None

    # Reference edges report state only. A hard predecessor also carries its upstream blocks.
    downstream = defaultdict(set)
    blocked = set()
    for edge in state.data['edges'].values():
        a, b = edge['fromItem'], edge['toItem']
        satisfied = met(cards[a], edge['requiredState'])
        projects[edge['projectId']]['edges'].append(dict(edge, satisfied=satisfied))
        if edge['kind'] == '硬依赖':
            downstream[a].add(b)
        if not satisfied and edge['kind'] != '参考':
            blocked.add(b)
    pending = deque(blocked)
    visited = set()
    while pending:
        key = pending.popleft()
        if key in visited:
            continue
        row = cards[key].get('source')
        aliases = visible[schema.identity(row)] if row else [key]
        visited.update(aliases)
        blocked.update(aliases)
        for alias in aliases:
            for child in downstream[alias]:
                if child not in blocked:
                    blocked.add(child)
                    pending.append(child)
    for p in projects.values():
        for edge in p['edges']:
            if edge['kind'] == '硬依赖' and edge['fromItem'] in blocked:
                edge['satisfied'] = False
        for card in p['items']:
            row = card.get('source')
            if not row:
                continue
            card['shared'] = counts[schema.identity(row)]
            if card['recheck']:
                card['progress'] = '待复核'
            elif not row.get('ready', True) or card['id'] in blocked or row.get('transferState') == '待接收' or row['state'] == '搁置':
                card['progress'] = '等待'
            elif met(card, card['requiredState']):
                card['progress'] = '已满足'
            else:
                card['progress'] = '可推进'
        p['blocked'] = any(c['progress'] in ('不可用', '待复核', '等待') for c in p['items'])
        relay.decorate(p)
    return (sorted(projects.values(), key=lambda p: (p['deadlineAt'] or '~', p['id'])),
            dict(uniqueWork=len(estimates), knownMinutes=sum(n for n in estimates.values() if n is not None),
                 unknown=sum(n is None for n in estimates.values())))


def resolve(view, key, *, reading=False):
    schema.identifier(key)
    for project in view['projects']:
        for item in project['items']:
            if item['id'] == key and item.get('source'):
                row = item['source']
                if reading:
                    require(row.get('reading') and (row['reading']['state'] == '来源在库' or
                            (row['reading'].get('traceable') and row.get('transferState') != '待接收')), LOST)
                    return dict(scene='read', action='dispatch', id=row['id'], rev=row['version']['rev'])
                return dict(scene=row['scene'], action=row['openAction'], id=row['id'], rev=row['version']['rev'])
    raise ValueError(LOST)


def label(row):
    if row['kind'] in schema.EVIDENCE:
        return row['title']+' · '+row['state']
    if row['kind'] == 'task':
        return desk.SCENES[row['scene']]['name']+' · '+row['title']
    return (desk.SCENES[row['origin']]['name']+' → '+desk.SCENES[row['scene']]['name']+
            ' · '+row['transferState']+' · '+row['id'][-6:])


def apply(state, change, new_id):
    data = state.data
    items, edges = data['items'], data['edges']
    action = change['action']
    p = data['projects'].get(change.get('projectId'))
    require(p, '项目不存在。')
    pid = p['id']
    if action not in ('unlink', 'revoke', 'renew'):
        require(p['status'] not in ('已完成', '已归档'), '请先重开项目。')
    p['rev'] += 1

    def local(key):
        item = items.get(key)
        require(item and item['projectId'] == pid, '请从当前项目选择任务。')
        return item

    if action in ('link', 'renew'):
        keys(change, 'action projectId id scene origin taskId rev role requiredState estimateMin reviewAt deadlineAt until')
        schema.identifier(change['taskId'])
        schema.integer(change['rev'])
        journal = tasks.load()
        rows = choices(change['scene'], change['origin'], state.practice, journal)
        row = next((r for r in rows if r['id'] == change['taskId'] and
                    r['version']['rev'] == change['rev']), None)
        require(row and row['availability'] == 'available', '任务或协作来源已变化，请重新核对。')
        ref = source(journal.tasks[row['id']])
        if action == 'link':
            require(change['id'] == '')
            item = dict(id=new_id, rev=1, projectId=pid, ref=ref)
            items[new_id] = item
        else:
            item = local(change['id'])
            require(ref == item['ref'], '请重新选择原任务。更换任务需要先解除关联。')
            item['rev'] += 1
        for k in ('role', 'requiredState', 'estimateMin', 'reviewAt', 'deadlineAt'):
            item[k] = change[k]
        item['observedVersion'] = row['version']
        changes.bind(item, row)
        schema.day(change['until'])
        require(change['until'] >= desk.date.today().isoformat(), '授权截止日已过。')
        state.grants[item['id']] = change['until']
        minutes = '估时未知' if item['estimateMin'] is None else str(item['estimateMin'])+' 分钟'
        return '关联任务' if action == 'link' else '更新关联与授权', [
            p['title'], label(row)+' · v'+str(change['rev']), item['role']+' · 需要'+item['requiredState'], minutes,
            '复查 '+(item['reviewAt'] or '未设'), '硬截止 '+(item['deadlineAt'] or '未设'),
            '本机跟踪至 '+change['until']+'，协作仅显示状态。不会更改原任务或延长原授权。']
    if action in ('unlink', 'revoke'):
        keys(change, 'action projectId id')
        key = local(change['id'])['id']
        state.grants.pop(key, None)
        if action == 'revoke':
            items[key]['rev'] += 1
            return '撤销本项目的查看权', [p['title'], '关联编号 '+key[-6:], '保留关联与原记录。']
        related = [k for k, e in edges.items() if key in (e['fromItem'], e['toItem'])]
        for k in related:
            del edges[k]
        del items[key]
        return '解除关联', [p['title'], '关联编号 '+key[-6:], f'同时移除 {len(related)} 条关系，原任务保留。']
    if action == 'edge':
        keys(change, 'action projectId fromItem toItem kind requiredState')
        left, right = local(change['fromItem']), local(change['toItem'])
        rows = current(state)
        today = desk.date.today().isoformat()
        for endpoint in (left, right):
            require(state.grants.get(endpoint['id'], '') >= today and rows.get(schema.identity(endpoint['ref'])), LOST)
        edges[new_id] = dict(id=new_id, rev=1, **{k: change[k] for k in
                              ('projectId', 'fromItem', 'toItem', 'kind', 'requiredState')})
        return '新增'+change['kind'], [p['title'], label(rows[schema.identity(left['ref'])])+' → '+label(rows[schema.identity(right['ref'])]),
                                  '前置状态 · '+change['requiredState']]
    if action == 'removeEdge':
        keys(change, 'action projectId id')
        edge = edges.get(change['id'])
        require(edge and edge['projectId'] == pid)
        del edges[edge['id']]
        return '移除关系', [p['title'], edge['kind']+' · '+edge['id'][-6:], '两个关联任务均保留。']
    raise ValueError('不支持的关联操作。')
