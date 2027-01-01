"""Deterministic single-person daily planning over already-authorized P2 projections.

No clock, file, journal or model access here. Times are minute offsets in the
given local day. Only ready and conditional slots consume the daily budget.
"""
from collections import defaultdict
from datetime import datetime, timedelta
import heapq
import re

from scenes import SCENES
from .schema import identity, integer, keys, require

POLICY = 1
ORDER = {key: i for i, key in enumerate(SCENES)}
STATES = {'待验收': 0, '进行中': 1, '待处理': 2, '已验收': 3, '搁置': 4}
FAR = 10**10


def clock(value):
    require(isinstance(value, str) and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', value),
            '请填写本地时刻，格式为 HH:MM。')
    return int(value[:2])*60+int(value[3:])


def windows(start, locks):
    require(isinstance(locks, list) and len(locks) <= 48, '请核对锁定时段。')
    spans = []
    for block in locks:
        keys(block, 'start end')
        a, b = clock(block['start']), clock(block['end'])
        require(a < b, '锁定时段的结束时间应晚于开始时间。')
        spans.append((a, b))
    result = []
    for a, b in sorted(spans):
        if start < a:
            result.append((start, a))
        start = max(b, start)
    if start < 1440:
        result.append((start, 1440))
    return result


def _capacity(end, now, free, net, daily):
    """Return known capacity and whether any of the intervening days is uncertain."""
    limit = 1440 if end.date() > now.date() else (end.hour*60+end.minute if end.date() == now.date() else 0)
    known = min(net, sum(max(0, min(b, limit)-a) for a, b in free))
    days = (end.date()-now.date()).days
    if days <= 0:
        return known, False
    # No inference about unregistered days or when tomorrow's working hours start.
    full = [n for day, n in daily.items() if now.date().isoformat() < day < end.date().isoformat()]
    uncertain = len(full) != days-1 or bool(end.hour or end.minute)
    return known+sum(full), uncertain


def _graph(view, today, result):
    goals = {g['id']:g for g in view['goals']}
    groups, aliases, relations = defaultdict(list), {}, []
    decisions = result['decisions']
    for p in sorted(view['projects'], key=lambda p: p['id']):
        g = goals.get(p['goalId'])
        if p['status'] != '进行中' or not g or g['status'] != '进行中':
            if p['status'] == '待验收':
                decisions.append(dict(project=p['id'], kind='VERIFY_PROJECT'))
            continue
        if g.get('source', {}).get('status', '有效') != '有效':
            decisions.append(dict(project=p['id'], kind='GOAL_REVIEW'))
        if not p['items']:
            decisions.append(dict(project=p['id'], kind='NO_WORK'))
        for item in sorted(p['items'], key=lambda x: x['id']):
            row = item.get('source')
            if not row or row.get('availability') == 'blocked' or item.get('until', today) < today:
                result['partial'] = True
                decisions.append(dict(item=item['id'], kind='UNAVAILABLE'))
                continue
            key = identity(row)
            aliases[item['id']] = key
            groups[key].append((item, p, g))
        relations.extend(p['edges'])
    # Ungrouped tasks arrive only from explicitly selected fallback scenes.
    for row in view.get('standalone', []):
        key = identity(row)
        if key not in groups and row.get('availability') == 'available':
            item = dict(id=row['id'], source=row, role='工作', estimateMin=None, progress='可推进')
            groups[key].append((item, dict(id=''), dict(rank=FAR)))
    nodes = {}
    for key, entries in sorted(groups.items()):
        work = [(i,p,g) for i,p,g in entries if i['role'] == '工作' and i['progress'] != '已满足']
        if not work:
            continue
        work.sort(key=lambda v: (v[2]['rank'], v[0]['id']))
        item, _, goal = work[0]
        row = item['source']
        estimates = [i['estimateMin'] for i,_,_ in work if i['estimateMin'] is not None]
        reviews = [i.get('reviewAt') or row.get('reviewAt') for i,_,_ in work]
        deadlines = [datetime.fromisoformat(d) for i,p,_ in work for d in
                     (i.get('deadlineAt'), p.get('deadlineAt')) if d]
        node = nodes[key] = dict(item=item['id'], row=row, parents=set(), children=set(), gate=None,
                                  rank=goal['rank'], estimate=max(estimates, default=None),
                                  projects=sorted({p['id'] for _,p,_ in work if p['id']}),
                                  review=min(filter(None, reviews), default=''),
                                  end=min(deadlines, default=None), latest=FAR, risk=False,
                                  waiting=any(i['progress'] == '等待' for i,_,_ in work))
        if any(i.get('recheck') for i,_,_ in work) or row['availability'] != 'available':
            node['gate'] = 'RECHECK'
            result['partial'] = True
        elif row['state'] in ('已验收', '搁置'):
            node['gate'] = 'RECEIPT' if row.get('transferState') == '待回执' else 'INACTIVE'
        elif row.get('transferState') == '待接收':
            node['gate'] = 'REVIEW_TRANSFER'
        if any(i.get('until') == today for i,_,_ in work):
            decisions.append(dict(item=item['id'], kind='EXPIRING'))
    for edge in relations:
        if edge['satisfied'] or edge['kind'] == '参考':
            continue
        a, b = aliases.get(edge['fromItem']), aliases.get(edge['toItem'])
        if b not in nodes:
            continue
        if edge['kind'] == '硬依赖' and a in nodes:
            nodes[b]['parents'].add(a)
            nodes[a]['children'].add(b)
        elif not nodes[b]['gate']:
            nodes[b]['gate'] = 'CONSTRAINT' if edge['kind'] == '约束' else 'BLOCKED'
    return nodes


def _risks(nodes, now, free, net, daily, result):
    # Propagate the earliest delivery instant back through the unique work DAG.
    counts = {key:len(n['children']) for key,n in nodes.items()}
    queue = [key for key in counts if not counts[key]]
    processed = 0
    while queue:
        k = queue.pop()
        processed += 1
        node = nodes[k]
        end = node['end']
        if end:
            until = int((end-now).total_seconds()//60)
            node['latest'] = min(node['latest'], until)-(node['estimate'] or 0)
        for parent in node['parents']:
            before = nodes[parent]
            if end:
                before['end'] = min(end, before['end'] or end)
                before['latest'] = min(before['latest'], node['latest'])
            counts[parent] -= 1
            if not counts[parent]:
                queue.append(parent)
    require(processed == len(nodes), '依赖存在循环，请先核对关联。')
    # Prefix demand counts shared work once, including work competing across projects.
    deadlines = defaultdict(list)
    for k, node in nodes.items():
        if node['end']:
            deadlines[node['end']].append(k)
    demand, unknown = 0, False
    for end, group in sorted(deadlines.items()):
        for k in group:
            node = nodes[k]
            demand += node['estimate'] or 0
            unknown |= node['estimate'] is None or bool(node['gate'])
        cap, missing = _capacity(end.astimezone(now.tzinfo), now, free, net or 0, daily)
        missing |= net is None
        gap = demand-cap
        risk = end <= now or (gap >= 0 and not missing)
        for k in group:
            node = nodes[k]
            node['risk'] = risk
            node['unverified'] = missing or unknown
        if risk or missing or unknown:
            kind = ('OVERDUE' if end <= now else 'UNVERIFIED' if missing else
                    'CAPACITY' if gap > 0 else 'NO_MARGIN' if risk else 'UNVERIFIED')
            result['conflicts'].append(dict(kind=kind, deadlineAt=end.isoformat(), demand=demand,
                                            available=cap, shortfall=None if missing else max(0, gap),
                                            items=sorted(nodes[k]['item'] for k in group)))


def net_minutes(row):
    return min(row['minutes']-row['reservedMin'], row.get('careerLimitMin', 1440))


def build(view, as_of, *, minutes=None, prefer='', locks=None, estimates=None):
    """Plan within remaining *net* minutes or the local saved budget less reserves."""
    require(isinstance(as_of, datetime) and as_of.utcoffset() is not None, '请明确规划时区。')
    now = as_of.replace(second=0, microsecond=0)
    today, offset = now.date().isoformat(), now.isoformat()[-6:]
    require(view['today'] == today and (prefer == '' or prefer in ORDER), '日期或优先场景已变化。')
    dates = {a['localDate']:a for a in view['availability'] if a['tz'] == offset}
    daily = {day:net_minutes(row) for day, row in dates.items()}
    limit = dates.get(today, {}).get('careerLimitMin')
    budget = daily.get(today) if minutes is None else minutes
    if budget is not None:
        integer(budget, 0, 1440)
    start = 60*now.hour+now.minute
    free = windows(start, [] if locks is None else locks)
    total = sum(b-a for a,b in free)
    clipped = limit is not None and (budget or 0) > limit
    net = min(limit if clipped else budget or 0, total)
    result = dict(policyVersion=POLICY, asOf=now.isoformat(timespec='minutes'), minutes=net,
                  ready=[], conditional=[], deferred=[], decisions=[], conflicts=[],
                  partial=bool(view.get('partial')), unallocatedMinutes=net)
    if clipped:
        result['conflicts'].append(dict(kind='CAREER_LIMIT', shortfall=budget-limit))
        budget = limit
    if budget is None:
        result['decisions'].append(dict(kind='NO_BUDGET'))
    elif budget > total:
        result['conflicts'].append(dict(kind='WINDOW_LIMIT', shortfall=budget-total))
    nodes = _graph(view, today, result)
    overrides = {} if estimates is None else estimates
    require(isinstance(overrides, dict) and overrides.keys() <= {n['item'] for n in nodes.values()},
            '调整估时的任务已变化，请刷新。')
    for node in nodes.values():
        if node['item'] in overrides:
            integer(overrides[node['item']], 1, 525600)
            node['estimate'] = overrides[node['item']]
        if node['waiting'] and not node['parents'] and not node['gate']:
            node['gate'] = 'BLOCKED'
    _risks(nodes, now, free, net if budget is not None else None, daily, result)

    def priority(key):
        node = nodes[key]
        due = bool(node['review'] and node['review'] <= today)
        return (not node['risk'], node['latest'], key[0] != prefer, node['rank'],
                -len(node['children']), view.get('selection', {}).get(node['item'], FAR),
                not due, STATES[node['row']['state']], ORDER[key[0]], key[2])

    heap, left, planned = [], {}, {}
    for key, node in nodes.items():
        left[key] = len(node['parents'])
        if not left[key]:
            heapq.heappush(heap, (priority(key), key))
    alternative = False
    while heap:
        _, key = heapq.heappop(heap)
        n = nodes[key]
        duration, row = n['estimate'], n['row']
        action = dict(item=n['item'], scene=key[0], projects=n['projects'], minutes=duration,
                      version=row['version'], reviewAt=n['review'],
                      deadlineAt=n['end'].isoformat() if n['end'] else '', reasonCodes=[])
        codes = action['reasonCodes']
        if n['risk']:
            codes.append('DEADLINE_RISK')
        if n.get('unverified'):
            codes.append('UNVERIFIED')
        if key[0] == prefer:
            codes.append('PREFERRED')
        if n['rank'] != FAR:
            codes.append('GOAL_RANK')
            action['rank'] = n['rank']
        if n['children']:
            codes.append('UNBLOCKS_REQUIRED')
        if n['review'] and n['review'] <= today:
            codes.append('REVIEW_DUE')
        if len(n['projects']) > 1:
            codes.append('SHARED')
        if n['item'] in overrides:
            codes.append('ESTIMATE_OVERRIDE')
        gate = n['gate']
        if any(parent not in planned for parent in n['parents']):
            gate = gate or 'BLOCKED'
        if not gate and duration is None:
            gate = 'NO_ESTIMATE'
        if gate or budget is None:
            codes.append(gate or 'NO_BUDGET')
            result['deferred'].append(action)
            if gate and gate != 'INACTIVE':
                result['decisions'].append(dict(item=n['item'], kind=gate))
        else:
            earliest = max((planned[p] for p in n['parents']), default=start)
            spans = [(max(a,earliest), b) for a,b in free if b > earliest]
            fit = next((a for a,b in spans if b-a >= duration), None)
            remaining = result['unallocatedMinutes']
            if duration > remaining or fit is None:
                available = min(remaining, max((b-a for a,b in spans), default=0))
                codes.append('SHORTFALL')
                action['shortfall'] = duration-available
                result['deferred'].append(action)
                alternative = True
            else:
                end = fit+duration
                planned[key] = end
                action.update(start=fit, end=end, requires=sorted(nodes[p]['item'] for p in n['parents']))
                if alternative:
                    codes.append('ALTERNATIVE')
                if n['end'] and now+timedelta(minutes=end-start) > n['end']:
                    codes.append('LATE_SLOT')
                if not codes:
                    codes.append('TASK_STATE')
                free = [(x,y) for a,b in free for x,y in ((a,min(b,fit)),(max(a,end),b)) if x < y]
                result['unallocatedMinutes'] -= duration
                result['conditional' if n['parents'] else 'ready'].append(action)
        for child in n['children']:
            left[child] -= 1
            if left[child] == 0:
                heapq.heappush(heap, (priority(child), child))
    result['highlights'] = [a['item'] for a in result['ready'][:3]]
    return result
