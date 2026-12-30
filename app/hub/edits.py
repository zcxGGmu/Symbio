"""Explicit local sessions and two-step mutations, serialized by desk.LOCK."""
from copy import deepcopy
import re
import secrets
import time

import desk
from observation import fingerprint
from . import changes, commitments, decisions, evidence, links, plans, relay, schema, store
from .schema import require

FIELDS = {
    **plans.FIELDS,
    **relay.FIELDS,
    'hubChanges': {'scope'},
    'hubAttention': set(),
    'hubDecision': {'scope', 'revision', 'change'},
    'hubProjectOpen': set(),
    'hubProjectList': {'scope'},
    'hubProjectClose': {'scope'},
    'hubDraft': {'scope', 'brief'},
    'hubGoalSources': {'scope', 'scene'},
    'hubEvidenceChoices': {'scope', 'kind', 'selector'},
    'hubItemChoices': {'scope', 'scene', 'origin'},
    'hubReadingResolve': {'scope', 'revision', 'id'},
    'hubItemResolve': {'scope', 'revision', 'id'},
    'hubEditPreview': {'scope', 'revision', 'change'},
    'hubEditCommit': {'scope', 'requestId', 'ticket'},
}
SESSIONS = {}
TTL = 1800
CONFIRM_TTL = 120
STALE = '项目查看范围已失效，请关闭后重新打开。'
REFRESH = '项目或来源已变化，请刷新后重新核对。'


def snapshot(state, projection=None):
    result = commitments.view(state, projection=projection)
    result['revision'] = fingerprint(state.library, store.encode(result))
    return result


def scan(state):
    # Both interfaces consume exactly one reading of each source.
    failures = {}
    page = commitments.view(state, failures)
    report = changes.check(state, page, failures)
    page['generation'] = state.generation
    page['revision'] = fingerprint(state.library, store.encode(page))
    return decisions.inbox(state, report, page)


def simulate(state, change, request, timestamp):
    title, details = commitments.apply(state, change, request[:16], timestamp)
    schema.validate(state.data, state.grants)
    return dict(title=title, details=[v for v in details if v])


def _run(d, identity):
    op, zone = d['op'], d['practice']
    now = time.monotonic()
    for token, session in list(SESSIONS.items()):
        if now >= session['expires']:
            del SESSIONS[token]
        else:
            for key in ('pending', 'plan', 'reflection'):
                if session.get(key, {}).get('expires', 0) <= now:
                    session.pop(key, None)
    if op == 'hubAttention':
        root = identity()
        state = store.read(desk.root(), zone)
        report = scan(state)
        require(root == identity(), STALE)
        return decisions.summary(report)
    if op == 'hubProjectOpen':
        root = identity()
        state = store.read(desk.root(), zone)
        result = snapshot(state)
        if len(SESSIONS) >= 64:
            del SESSIONS[next(iter(SESSIONS))]
        token = secrets.token_hex(16)
        SESSIONS[token] = dict(root=root, zone=zone, library=state.library, expires=now+TTL)
        return dict(result, scope=token, ttl=TTL)
    token = d['scope']
    session = SESSIONS.get(token) if type(token) is str else None
    require(session and session['zone'] is zone, STALE)
    if op == 'hubProjectClose':
        del SESSIONS[token]
        return dict(closed=True)
    require(session['root'] == identity(), STALE)
    state = store.read(desk.root(), zone)
    require(state.library == session['library'], STALE)
    if op == 'hubChanges':
        return scan(state)
    if op in relay.FIELDS or op == 'reviewSave':
        return relay.action(d, session, snapshot(state), now, CONFIRM_TTL)
    if op in plans.FIELDS:
        return plans.action(d, session, state, identity, snapshot, now, CONFIRM_TTL)
    if op == 'hubProjectList':
        return snapshot(state)
    if op == 'hubDraft':
        return commitments.draft(d['brief'])
    if op == 'hubGoalSources':
        return dict(choices=commitments.sources(d['scene']))
    if op == 'hubEvidenceChoices':
        return dict(choices=evidence.choices(d['kind'], d['selector'], state))
    if op == 'hubItemChoices':
        return dict(choices=links.choices(d['scene'], d['origin'], zone))
    if op in ('hubItemResolve', 'hubReadingResolve'):
        view = snapshot(state)
        require(view['revision'] == d['revision'], REFRESH)
        return links.resolve(view, d['id'], reading=op == 'hubReadingResolve')
    if op in ('hubEditPreview', 'hubDecision'):
        if op == 'hubDecision':
            require(isinstance(d['change'], dict) and d['change'].get('action') == 'decision')
        session.pop('pending', None)
        revision = snapshot(state)['revision']
        require(d['revision'] == revision, REFRESH)
        request = secrets.token_hex(16)
        change = deepcopy(d['change'])
        timestamp = desk.datetime.now().astimezone().isoformat(timespec='seconds')
        summary = simulate(state, change, request, timestamp)
        ticket = fingerprint(secrets.token_hex(32), token, revision, request, store.encode(change))
        session['pending'] = dict(request=request, ticket=ticket, revision=revision, at=timestamp,
                                  change=change, expires=now+CONFIRM_TTL, summary=summary)
        return dict(summary, requestId=request, ticket=ticket, ttl=CONFIRM_TTL)
    require(op == 'hubEditCommit')
    request, ticket = d['requestId'], d['ticket']
    require(type(request) is str and re.fullmatch('[a-f0-9]{32}', request) and
            type(ticket) is str and re.fullmatch('[a-f0-9]{64}', ticket))
    digest = fingerprint('commitments-v1', zone, request, ticket)
    previous = store.receipt(desk.root(), zone, request, digest)
    if previous:
        return previous
    pending = session.pop('pending', None)
    require(pending and pending['request'] == request and pending['ticket'] == ticket,
            '确认已失效，请重新预览。')
    require(snapshot(state)['revision'] == pending['revision'], REFRESH)
    require(simulate(state, pending['change'], request, pending['at']) == pending['summary'], REFRESH)
    require(identity() == session['root'] and time.monotonic() < pending['expires'], STALE)
    result = store.save(desk.root(), state, request, digest)
    if not state.library:
        session.update(library=store.read(desk.root(), zone).library, root=identity())
    return result


def action(d, identity):
    if d['op'] == 'hubReviewPreview' and 'facts' not in d:
        d = dict(d, facts=[])
    if d['op'] == 'hubPlanPreview' and 'scenes' not in d:
        d = dict(d, scenes=[])
    if d['op'] == 'reviewSave':
        schema.keys(d, 'op scene practice scope confirmation')
        require(d['scene'] == 'review' and type(d['practice']) is bool)
    else:
        require(set(d) == FIELDS[d['op']] | {'op', 'practice'} and type(d['practice']) is bool,
            '请核对项目操作和资料区。')
    with desk.LOCK:
        try:
            return _run(d, identity)
        except (TypeError, KeyError, AttributeError, OverflowError, RecursionError) as exc:
            raise ValueError('请核对项目字段或来源。') from exc
