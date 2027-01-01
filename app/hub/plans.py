"""Local what-if planning. The browser can select inputs but cannot submit slots."""
from copy import deepcopy
import re
import secrets
import time

import desk
from observation import fingerprint
from . import planner, schema, store, tasks
from .schema import require

FIELDS = {
    'hubPlanCurrent': {'scope', 'snapshot', 'scenes'},
    'hubPlanHistory': {'scope', 'snapshot', 'scenes', 'cursor'},
    'hubPlanPreview': {'scope', 'snapshot', 'projects', 'minutes', 'constraints', 'scenes'},
    'hubPlanCancel': {'scope'},
    'hubPlanCommit': {'scope', 'requestId', 'expectedPlanVersion', 'confirmation'},
}
CHANGED = '规划依据已变化，请刷新后重新试算。'
EXPIRED = '规划确认已失效，请重新试算。'
TIME_MOVED = '时刻、日期或时区已变化，请重新试算后核对时段。'
HISTORY_PAGE = 10


def clock():
    return desk.datetime.now().astimezone().replace(second=0, microsecond=0)


def options(d):
    prefer, locks, estimates = '', [], {}
    selected = {}
    constraints = d['constraints']
    require(isinstance(constraints, list) and len(constraints) <= 500)
    for c in constraints:
        if c['kind'] == 'pick':
            schema.keys(c, 'kind item rev')
            schema.identifier(c['item'])
            schema.integer(c['rev'], 1)
            require(c['item'] not in selected)
            selected[c['item']] = c['rev']
        elif c['kind'] == 'prefer':
            schema.keys(c, 'kind scene')
            require(not prefer and c['scene'] in desk.SCENES)
            prefer = c['scene']
        elif c['kind'] == 'lock':
            schema.keys(c, 'kind start end')
            locks.append(dict(start=c['start'], end=c['end']))
        else:
            schema.keys(c, 'kind item minutes')
            schema.identifier(c['item'])
            require(c['kind'] == 'estimate' and c['item'] not in estimates)
            estimates[c['item']] = c['minutes']
    return dict(prefer=prefer, locks=locks, estimates=estimates, minutes=d['minutes'], selected=selected)


def inputs(d, state, snapshot):
    projection = tasks.Projection()
    page = snapshot(state, projection)
    require(page.pop('revision') == d['snapshot'], CHANGED)
    page.pop('generation')
    scenes = d['scenes']
    require(isinstance(scenes, list) and len(scenes) == len(set(scenes)) and set(scenes) <= desk.SCENES.keys())
    if scenes:
        linked = {i['ref']['id'] for i in state.data['items'].values()}
        try:
            rows, page['partial'] = tasks.collect(projection.read(), dict(scenes=scenes, transfers={}, zone=state.practice))
            page['standalone'] = [r for r in rows if r['id'] not in linked and r['state'] not in ('已验收', '搁置')]
        except (ValueError, OSError, KeyError, TypeError):
            page.update(partial=True, standalone=[])
    # Digest covers all project dependencies. A save alone advances generation, not the inputs.
    digest = fingerprint(state.library, store.encode(page))
    sources = {i['id']:dict(i['source'], project=p['id']) for p in page['projects'] for i in p['items']
               if 'source' in i and i['source']['availability'] == 'available' and not i['recheck']}
    for row in page.get('standalone', []):
        require(row['id'] not in state.data['items'])
        sources[row['id']] = row
    return page, digest, sources


def source_key(row):
    return fingerprint(*schema.identity(row))


def latest(state, day):
    return max((p for p in state.data['plans'].values() if p['asOf'][:10] == day),
               key=lambda p:p['version'], default=None)


def visible(plan, digest, sources, at, projects):
    if not plan:
        return None
    result = dict(version=plan['version'], asOf=plan['asOf'], minutes=plan['minutes'],
                  changed=digest != plan['baseDigest'], hidden=False, slots=[], alternatives=[])
    stamp = at.isoformat(timespec='minutes')
    result['timeReview'] = (stamp[:10] != plan['asOf'][:10] or stamp[-6:] != plan['asOf'][-6:]
                            or stamp < plan['asOf'] or at.hour*60+at.minute > plan['slots'][0]['start'])
    allowed = set()
    for group in ('slots', 'alternatives'):
        for row in plan[group]:
            source = sources.get(row['item'])
            if (not source or source_key(source) != row['sourceKey'] or source['version'] != row['version']
                    or not all((row['sourceKey'], pid) in projects for pid in row['projects'])
                    or not allowed.issuperset(row.get('requires', []))):
                result.update(hidden=True, changed=True)
                continue
            allowed.add(row['item'])
            result[group].append({k:v for k,v in row.items() if k != 'sourceKey'})
    return result


def access(sources):
    return {(source_key(row), row['project']) for row in sources.values() if 'project' in row}


def read_plans(d, state, snapshot):
    page, digest, sources = inputs(d, state, snapshot)
    at, projects = clock(), access(sources)
    labels = {r['id']:r['title'] for r in page.get('standalone', [])}
    if d['op'] == 'hubPlanCurrent':
        return dict(current=visible(latest(state, page['today']), digest, sources, at, projects),
                    labels=labels, asOf=at.isoformat(timespec='minutes'), basis=digest)
    cursor = d['cursor']
    rows = sorted(state.data['plans'].values(), key=lambda p:(p['asOf'][:10], p['version']), reverse=True)
    schema.integer(cursor, 0, len(rows))
    end = cursor+HISTORY_PAGE
    return dict(history=[visible(p, digest, sources, at, projects) for p in rows[cursor:end]],
                labels=labels, next=end if end < len(rows) else None)


def calculate(d, state, snapshot, at):
    page, digest, sources = inputs(d, state, snapshot)
    projects = d['projects']
    require(isinstance(projects, list) and len(set(projects)) == len(projects) and
            set(projects) <= {p['id'] for p in page['projects']}, CHANGED)
    page['projects'] = [p for p in page['projects'] if p['id'] in projects]
    config = options(d)
    selected = config.pop('selected')
    if selected:
        rows = {row['id']:row for row in page.get('standalone', []) if row['availability']=='available'}
        require(all(k in rows and rows[k]['version']['rev']==rev for k,rev in selected.items()),
                '独立任务已变化或已关联项目，请返回简报刷新后重选。')
        page['standalone'] = [rows[k] for k in selected]
        page['selection'] = {k:i for i,k in enumerate(selected)}
    proposal = planner.build(page, at, **config)
    current = latest(state, page['today'])
    version = current['version'] if current else 0
    record = dict(version=version+1, rev=1, baseDigest=digest, slots=[], alternatives=[],
                  **{k:proposal[k] for k in ('policyVersion', 'asOf', 'minutes')})
    for row in proposal['ready'] + proposal['conditional'] + proposal['deferred']:
        if row['item'] not in sources:
            continue
        entry = {k:v for k,v in row.items() if k not in ('reviewAt', 'deadlineAt', 'rank', 'shortfall')}
        entry['sourceKey'] = source_key(sources[row['item']])
        record['slots' if 'start' in row else 'alternatives'].append(entry)
    record['slots'].sort(key=lambda r:r['start'])
    labels = {r['id']:r['title'] for r in page.get('standalone', [])}
    return dict(proposal, practice=state.practice, scope=d['scope'], snapshot=d['snapshot'],
                planVersion=version, labels=labels, basis=digest,
                current=visible(current, digest, sources, at, access(sources))), record


def action(d, session, state, identity, snapshot, now, ttl):
    op = d['op']
    if op == 'hubPlanCancel':
        session.pop('plan', None)
        return dict(cancelled=True)
    if op in ('hubPlanCurrent', 'hubPlanHistory'):
        return read_plans(d, state, snapshot)
    if op == 'hubPlanPreview':
        session.pop('plan', None)
        proposal, record = calculate(d, state, snapshot, clock())
        if not record['slots']:
            return proposal
        request = secrets.token_hex(16)
        confirmation = fingerprint(secrets.token_hex(32), request, store.encode(record), store.encode(d))
        session['plan'] = dict(request=request, token=confirmation, expires=min(now+ttl, session['expires']),
                               intent=deepcopy(d), record=record)
        return dict(proposal, confirmation=confirmation, requestId=request, ttl=ttl)
    require(op == 'hubPlanCommit')
    request, token, version = d['requestId'], d['confirmation'], d['expectedPlanVersion']
    schema.integer(version, 0)
    require(re.fullmatch('[a-f0-9]{32}', request) and re.fullmatch('[a-f0-9]{64}', token))
    digest = fingerprint('daily-plan-v1', state.practice, request, version, token)
    previous = store.receipt(desk.root(), state.practice, request, digest)
    if previous:
        return dict(previous, planVersion=version+1)
    pending = session.get('plan')
    require(pending and pending['request'] == request and pending['token'] == token
            and now < pending['expires'], EXPIRED)

    def check_time():
        if time.monotonic() >= pending['expires']:
            session.pop('plan', None)
            raise ValueError(EXPIRED)
        if clock().isoformat(timespec='minutes') != pending['record']['asOf']:
            session.pop('plan', None)
            raise ValueError(TIME_MOVED)

    try:
        check_time()
        at = clock()
        current = latest(state, at.date().isoformat())
        require((current['version'] if current else 0) == version == pending['record']['version']-1,
                '已有其他版本，请刷新后重新试算。')
        _, record = calculate(pending['intent'], state, snapshot, at)
        require(pending['record'] == record and identity() == session['root'], CHANGED)
        key = request[:16]
        require(key not in state.data['plans'])
        state.data['plans'][key] = dict(record, id=key)
    except ValueError:
        session.pop('plan', None)
        raise
    # A transient I/O error can be retried with this exact request, never a new write intent.
    try:
        result = store.save(desk.root(), state, request, digest, check_time=check_time)
    except (ValueError, OSError):
        if not state.library and store.receipt(desk.root(), state.practice, request, digest):
            session.update(library=store.read(desk.root(), state.practice).library, root=identity())
        raise
    session.pop('plan', None)
    if not state.library:
        session.update(library=store.read(desk.root(), state.practice).library, root=identity())
    return dict(result, planVersion=version+1)
