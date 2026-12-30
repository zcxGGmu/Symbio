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
    'hubPlanPreview': {'scope', 'snapshot', 'projects', 'minutes', 'constraints', 'scenes'},
    'hubPlanCancel': {'scope'},
    'hubPlanCommit': {'scope', 'requestId', 'expectedPlanVersion', 'confirmation'},
}
CHANGED = '规划依据已变化，请刷新后重新试算。'
EXPIRED = '规划确认已失效，请重新试算。'


def clock():
    return desk.datetime.now().astimezone().replace(second=0, microsecond=0)


def options(d):
    prefer, locks, estimates = '', [], {}
    constraints = d['constraints']
    require(isinstance(constraints, list) and len(constraints) <= 500)
    for c in constraints:
        if c['kind'] == 'prefer':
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
    return dict(prefer=prefer, locks=locks, estimates=estimates, minutes=d['minutes'])


def inputs(d, state, snapshot):
    page = snapshot(state)
    require(page.pop('revision') == d['snapshot'], CHANGED)
    page.pop('generation')
    scenes = d['scenes']
    require(isinstance(scenes, list) and len(scenes) == len(set(scenes)) and set(scenes) <= desk.SCENES.keys())
    if scenes:
        linked = {i['ref']['id'] for i in state.data['items'].values()}
        try:
            rows, page['partial'] = tasks.collect(tasks.load(), dict(scenes=scenes, transfers={}, zone=state.practice))
            page['standalone'] = [r for r in rows if r['id'] not in linked and r['state'] not in ('已验收', '搁置')]
        except (ValueError, OSError, KeyError, TypeError):
            page.update(partial=True, standalone=[])
    # Digest covers all project dependencies. A save alone advances generation, not the inputs.
    digest = fingerprint(state.library, store.encode(page))
    sources = {i['id']:i['source'] for p in page['projects'] for i in p['items']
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


def visible(plan, digest, sources):
    if not plan:
        return None
    result = dict(version=plan['version'], asOf=plan['asOf'], minutes=plan['minutes'],
                  changed=digest != plan['baseDigest'], hidden=False, slots=[], alternatives=[])
    allowed = set()
    for group in ('slots', 'alternatives'):
        for row in plan[group]:
            source = sources.get(row['item'])
            if (not source or source_key(source) != row['sourceKey'] or source['version'] != row['version']
                    or not allowed.issuperset(row.get('requires', []))):
                result.update(hidden=True, changed=True)
                continue
            allowed.add(row['item'])
            result[group].append({k:v for k,v in row.items() if k != 'sourceKey'})
    return result


def calculate(d, state, snapshot, at):
    page, digest, sources = inputs(d, state, snapshot)
    projects = d['projects']
    require(isinstance(projects, list) and len(set(projects)) == len(projects) and
            set(projects) <= {p['id'] for p in page['projects']}, CHANGED)
    page['projects'] = [p for p in page['projects'] if p['id'] in projects]
    proposal = planner.build(page, at, **options(d))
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
                planVersion=version, labels=labels, current=visible(current, digest, sources)), record


def action(d, session, state, identity, snapshot, now, ttl):
    op = d['op']
    if op == 'hubPlanCancel':
        session.pop('plan', None)
        return dict(cancelled=True)
    if op == 'hubPlanCurrent':
        page, digest, sources = inputs(d, state, snapshot)
        return dict(current=visible(latest(state, page['today']), digest, sources),
                    labels={r['id']:r['title'] for r in page.get('standalone', [])})
    if op == 'hubPlanPreview':
        session.pop('plan', None)
        proposal, record = calculate(d, state, snapshot, clock())
        if not record['slots']:
            return proposal
        request = secrets.token_hex(16)
        confirmation = fingerprint(secrets.token_hex(32), request, store.encode(record), store.encode(d))
        session['plan'] = dict(request=request, token=confirmation, expires=now+ttl,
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
    require(pending['record']['version'] == version+1, CHANGED)
    _, record = calculate(pending['intent'], state, snapshot, clock())
    require(pending['record'] == record and identity() == session['root'], CHANGED)
    require(time.monotonic() < pending['expires'], EXPIRED)
    key = request[:16]
    require(key not in state.data['plans'])
    state.data['plans'][key] = dict(record, id=key)
    result = store.save(desk.root(), state, request, digest)
    session.pop('plan', None)
    if not state.library:
        session.update(library=store.read(desk.root(), state.practice).library, root=identity())
    return dict(result, planVersion=version+1)
