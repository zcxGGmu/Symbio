"""P5. Compare authorized projections, never saved text or raw journal records."""
from collections import defaultdict, deque, OrderedDict
import re
import secrets

import desk
from observation import fingerprint
from . import schema, store

UNAVAILABLE = ('REVOKED', 'EXPIRED', 'WITHDRAWN', 'RETURNED', 'UPSTREAM', 'MISSING')
KINDS = UNAVAILABLE + ('EVIDENCE', 'PROGRESS', 'RESTORED')
LAST = OrderedDict()


def validate(watch):
    schema.keys(watch, 'signature access kind seq at')
    schema.require(re.fullmatch('[0-9a-f]{64}', watch['signature']))
    schema.require(watch['access'] in UNAVAILABLE + ('OK',))
    schema.require(watch['kind'] in KINDS + ('',))
    schema.integer(watch['seq'], 0)
    if watch['at']:
        schema.instant(watch['at'])
    schema.require(bool(watch['at']) == bool(watch['kind']))


def signature(row):
    # A journal append without a change of content, state or transfer is silent.
    # Professional stamps include their own checked edition and attachment digests.
    reading = row.get('reading', {})
    edition = reading.get('current')
    if reading.get('state') == '原选段待核对':
        edition = [edition, 'UNVERIFIED']
    return fingerprint(row['version']['epoch'], row['state'], row.get('transferState'),
                       row.get('stamp'), row.get('reviewAt'), 'recheck' if row.get('retained') else row['availability'],
                       edition)


def bind(item, row):
    old = item.get('watch', {})
    if old.get('access') in UNAVAILABLE:
        return  # Keep the outage until a new, authorized read proves recovery.
    item['watch'] = dict(signature=signature(row), access='OK', kind='', seq=old.get('seq', 0), at='')


def observe(item, card, access, at):
    old = item.get('watch')
    row = card.get('source')
    mark = signature(row) if row else fingerprint(access)
    if old and (mark, access) == (old['signature'], old['access']):
        return False
    if not row:
        kind = access
    elif row.get('reading', {}).get('state') in ('来源已移除或归档', '原选段待核对'):
        kind = 'MISSING'
    elif card['recheck']:
        kind = 'EVIDENCE'
    elif old and (old['access'] != 'OK' or old['kind'] == 'MISSING'):
        kind = 'RESTORED'
    elif not old:
        # P4 saved the revision, but did not snapshot the transfer status.
        kind = ''
        version = item['observedVersion']['rev']
        if row['kind'] in ('task', 'handoff') and row['version']['rev'] != version:
            try:
                before = desk.read('任务', row['id'], version)
                status = before.get('handoff', {}).get('status')
                if status == '已接收' and before['state'] == '已验收':
                    status = '待回执'
                if (before['state'], status) != (row['state'], row.get('transferState')):
                    kind = 'PROGRESS'
            except (ValueError, OSError, KeyError, TypeError):
                kind = 'MISSING'
    else:
        kind = 'PROGRESS'
    item['watch'] = dict(signature=mark, access=access, kind=kind,
                         seq=(old or {}).get('seq', 0)+1, at=at if kind else '')
    return True


def graph(projects, cards, items):
    # Only authorized aliases bridge projects. A retracted grant cannot reveal
    # that another project happens to use the same source.
    aliases, edges = defaultdict(list), defaultdict(list)
    for key, card in cards.items():
        if card.get('source'):
            aliases[schema.identity(card['source'])].append(key)
    for p in projects:
        for e in p['edges']:
            edges[e['fromItem']].append((e['toItem'], e['kind']))
        # Model the original relay even if a user linked it without an edge.
        originals = {items[c['id']]['ref']['id']: c['id'] for c in p['items'] if not c.get('evidenceKind')}
        for c in p['items']:
            ref = items[c['id']]['ref']
            if ref['kind'] == 'handoff':
                parent = originals.get(ref['parent'])
            elif ref['kind'] in ('manuscript', 'quick', 'voice'):
                parent = originals.get(ref['id'])
            else:
                continue
            if parent and parent != c['id']:
                edges[parent].append((c['id'], '关联'))
    return aliases, edges


def impacts(start, cards, aliases, edges):
    todo, seen, result = deque([start]), set(), {}
    while todo:
        key = todo.popleft()
        if key in seen:
            continue
        seen.add(key)
        row = cards[key].get('source')
        if row:
            for alias in aliases[schema.identity(row)]:
                if alias not in seen:
                    result[alias] = '共享'
                    todo.append(alias)
        for child, mode in edges[key]:
            if child == start:
                continue
            if mode in ('硬依赖', '关联'):
                todo.append(child)
            if mode == '硬依赖' or result.get(child, '参考') == '参考':
                result[child] = mode
    return result


def event_key(state, item):
    watch = item['watch']
    return fingerprint(state.library, state.practice, item['projectId'], item['id'],
                       item['rev'], watch['signature'], watch['seq'], watch['kind'])


def inspect(state, at, page, failures):
    from . import plans
    projects = [p for p in page['projects'] if p['status'] != '已归档']
    cards = {c['id']:c for p in projects for c in p['items']}
    items = state.data['items']
    aliases, edges = graph(projects, cards, items)
    plan = plans.latest(state, at[:10])
    scheduled = {s['item'] for s in plan['slots']} if plan else set()
    scopes, events = set(), []
    changed, unavailable = False, 0
    for key, card in cards.items():
        item = items[key]
        until = state.grants.get(key)
        if not until:
            access = 'REVOKED'
        elif until < at[:10]:
            access = 'EXPIRED'
        elif 'source' not in card:
            access = failures.get(item['ref']['id'], 'MISSING') if item['ref']['kind'] == 'handoff' else 'MISSING'
        else:
            access = 'OK'
            scopes.add(card['source']['scene'])
        changed |= observe(item, card, access, at)
        watch = item['watch']
        if access != 'OK' or watch['kind'] == 'MISSING':
            unavailable += 1
        if not watch['kind']:
            continue
        causes = impacts(key, cards, aliases, edges)
        affected = [dict(item=k, project=items[k]['projectId'], relation=v, progress=cards[k]['progress'],
                         planned=k in scheduled) for k, v in sorted(causes.items())]
        event_id = event_key(state, item)
        events.append(dict(id=event_id, project=item['projectId'], item=key, kind=watch['kind'],
                           at=watch['at'], progress=card['progress'], affected=affected,
                           planned=key in scheduled or any(i['planned'] and i['relation'] != '参考' for i in affected)))
    # Fold derived outages into the original incident. Do not hide independent changes.
    derived = {a['item'] for e in events if e['kind'] in UNAVAILABLE + ('EVIDENCE',)
               for a in e['affected'] if a['relation'] != '参考'}
    events = [e for e in events if not (e['item'] in derived and e['kind'] == 'UPSTREAM')]
    events.sort(key=lambda e: (not e['planned'], e['kind'] not in UNAVAILABLE, e['project'], e['item']))
    coverage = dict(projects=len(projects), items=len(cards), unavailable=unavailable, scenes=sorted(scopes))
    return dict(coverage=coverage, events=events, partial=bool(unavailable)), changed


def check(state, page, failures):
    at = desk.datetime.now().astimezone().isoformat(timespec='seconds')
    key = (state.library, state.practice)
    previous = LAST.get(key)
    report, changed = inspect(state, at, page, failures)
    if changed:
        request = secrets.token_hex(16)
        result = store.save(desk.root(), state, request, fingerprint('check', request))
        state.generation = result['generation']
    if state.library:
        LAST[key] = at
        LAST.move_to_end(key)
        if len(LAST) > 64:
            LAST.popitem(last=False)
    return dict(report, checkedAt=at, previousAt=previous, generation=state.generation)
