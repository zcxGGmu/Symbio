"""Project-scoped navigation, handoff reconciliation and personal acceptance."""
import secrets
import time

import desk
from observation import fingerprint
from . import schema, store, tasks
from .schema import require

FIELDS = {
    'hubRelayResolve': {'scope', 'revision', 'id', 'route'},
    'hubRelayChoices': {'scope', 'revision', 'id', 'to'},
    'hubReviewPreview': {'scope', 'revision', 'id', 'minutes', 'summary', 'includeCriteria', 'facts'},
}
STALE = '项目或接力依据已变化，请重新核对。'
BLOCKED = '请先核对未满足的关联状态和依赖。'


def digest(p):
    # No task text, observations or permissions in the acceptance record.
    rows = [(i['id'], i['rev'], i['progress'], i.get('source', {}).get('version'),
             i.get('source', {}).get('stamp'), i.get('source', {}).get('transferState'))
            for i in p['items']]
    return fingerprint(store.encode([sorted(rows), sorted(p['edges'], key=lambda e:e['id']),
                                     [c['label'] for c in p['criteria']]]))


def requires_proof(p):
    return any(i.get('evidenceKind') or i.get('source', {}).get('kind') == 'handoff'
               for i in p['items'])


def decorate(p):
    p['satisfied'] = all(i['progress'] == '已满足' for i in p['items'])
    p['acceptanceKey'] = digest(p)
    p['needsReview'] = p['status'] == '已完成' and (not p['satisfied'] or
        bool(p.get('acceptances') and p['acceptances'][-1]['digest'] != p['acceptanceKey']))
    # Legacy checkmarks and checks made before attaching evidence cannot attest to it.
    strict = requires_proof(p)
    p['staleCriteria'] = [i for i, c in enumerate(p['criteria']) if c['confirmedAt'] and
                          (strict or 'basis' in c) and c.get('basis') != p['acceptanceKey']]


def checked_project(state, pid):
    from .links import project_view
    return next(p for p in project_view(state)[0] if p['id'] == pid)


def task(view, key):
    schema.identifier(key)
    for p in view['projects']:
        for item in p['items']:
            if item['id'] == key:
                row = item.get('source')
                require(row and row['kind'] in ('task', 'handoff') and not item['recheck']
                        and row.get('transferState') != '待接收', STALE)
                return p, item, row
    raise ValueError(STALE)


def resolve(view, key, route):
    p, item, row = task(view, key)
    result = dict(scene=row['scene'], id=row['id'], rev=row['version']['rev'])
    require(route in ('deliver', 'task', 'maker'))
    if route == 'maker':
        require(row['scene'] in ('media', 'video'))
    if route == 'deliver':
        require(p['status'] == '进行中' and item['progress'] in ('已满足', '可推进'), BLOCKED)
        journal = tasks.load()
        current = journal.tasks[row['id']]
        require(current['rev'] == result['rev'], STALE)
        limits = [item['until']]
        visited = set()
        while current.get('handoff'):
            require(current['id'] not in visited, STALE)
            visited.add(current['id'])
            limits.append(current['handoff']['until'])
            current = journal.tasks[current['parent']]
        result['until'] = min(limits)
    return dict(result, action=route)


def verify_send(d):
    """Re-resolve from the project before the ordinary desk.deliver operation."""
    from . import api
    grant = d['relay']
    schema.keys(grant, 'scope revision id authorized')
    require(grant['authorized'] is True, '请先确认每一层上游用途允许本次移交。')
    result = api.action(dict(op='hubRelayResolve', practice=d['practice'], route='deliver',
                             **{k:grant[k] for k in ('scope', 'revision', 'id')}))
    require(result['id'] == d['id'] and result['rev'] == d['rev'] and d['until'] <= result['until'],
            '请核对原任务版本和上游授权期限。')


def children(view, key, to, zone):
    from . import links
    p, _, row = task(view, key)
    require(to in desk.SCENES and to != row['scene'] and p['status'] == '进行中')
    journal = tasks.load()
    linked = {i['source']['id'] for i in p['items'] if 'source' in i and i['source']['kind'] == 'handoff'}
    return [child for child in links.choices(to, row['scene'], zone, journal)
            if child['id'] not in linked and journal.tasks[child['id']]['parent'] == row['id']
            and child['availability'] == 'available']


def connect(state, change, new_id):
    from . import links
    schema.keys(change, 'action projectId fromItem to taskId rev estimateMin until')
    view = dict(projects=links.project_view(state)[0])
    p, _, parent = task(view, change['fromItem'])
    require(p['id'] == change['projectId'])
    matches = children(view, change['fromItem'], change['to'], state.practice)
    require(any(r['id'] == change['taskId'] and r['version']['rev'] == change['rev'] for r in matches), STALE)
    selection = dict(action='link', id='', projectId=p['id'], scene=change['to'], origin=parent['scene'],
                     taskId=change['taskId'], rev=change['rev'], role='工作', requiredState='已回执',
                     estimateMin=change['estimateMin'], reviewAt='', deadlineAt='', until=change['until'])
    _, details = links.apply(state, selection, new_id)
    relation = dict(action='edge', projectId=p['id'], fromItem=change['fromItem'], toItem=new_id,
                    kind='硬依赖', requiredState='已验收')
    edge_id = fingerprint('relay-edge', new_id)[:16]
    require(edge_id not in state.data['edges'])
    links.apply(state, relation, edge_id)
    return '关联下一站与回执', details+['前置任务须已验收，下一站须已回执。不会再次发送协作。']


def reviewed(view, pid):
    schema.identifier(pid)
    p = next((p for p in view['projects'] if p['id'] == pid), None)
    require(p and p['status'] == '已完成' and p.get('acceptances') and not p['needsReview'],
            '请先完成项目并核对交付依据。')
    accepted = p['acceptances'][-1]
    # Reopening and completing the same project creates a distinct review opportunity.
    key = fingerprint('project-review-v1', view['practice'], pid, store.encode(accepted))[:16]
    return p, accepted, key


def review_preview(d, view, session, now, ttl):
    import review
    session.pop('reflection', None)
    p, accepted, key = reviewed(view, d['id'])
    path = review.storage()/(key+'.json')
    if path.exists():
        return dict(existing=True, id=review.load(path)['id'])
    schema.integer(d['minutes'], 0, 525600)
    schema.text(d['summary'], 2000, True)
    require(type(d['includeCriteria']) is bool)
    lines = ['## 项目验收', p['title'], '验收时间 '+accepted['at'], '实际用时 %d 分钟' % d['minutes']]
    work = [i['estimateMin'] for i in p['items'] if i['role'] == '工作']
    if work and None not in work:
        total = sum(work)
        lines.append('预计 %d 分钟，实际与预计相差 %+d 分钟' % (total, d['minutes']-total))
    else:
        lines.append('估时不完整，未计算差额')
    picks = d['facts']
    require(isinstance(picks, list) and len(set(picks)) == len(picks) <= 40)
    for pick in picks:
        item = next((i for i in p['items'] if i['id'] == pick), None)
        require(item and item.get('source') and item['progress'] == '已满足', STALE)
        row = item['source']
        lines.append('- '+desk.SCENES[row['scene']]['name']+' · '+item['role']+' · 需要'+item['requiredState']+
                     ' · 已满足 · v'+str(row['version']['rev']))
    if d['includeCriteria']:
        lines.extend('- '+c['label'] for c in p['criteria'])
    lines.extend(['', '## 结果与待改进之处', d['summary'], '', '## 下一次行动', ''])
    note = dict(topic='agents', title='项目复盘 · '+p['title'], body='\n'.join(lines),
                date=view['today'], rev=0, star=False, archived=False)
    token = secrets.token_hex(32)
    session['reflection'] = dict(token=token, key=key, pid=p['id'], revision=view['revision'],
                                 note=note, expires=min(now+ttl, session['expires']))
    return dict(existing=False, confirmation=token, title=note['title'], body=note['body'])


def save_review(d, session, view):
    import review
    pending = session.get('reflection')
    require(pending and pending['token'] == d['confirmation'] and time.monotonic() < pending['expires']
            and pending['revision'] == view['revision'], STALE)
    _, _, key = reviewed(view, pending['pid'])
    require(pending['key'] == key, STALE)
    path = review.storage()/(key+'.json')
    if path.exists():
        return dict(id=review.load(path)['id'], replay=True)
    saved = review.action(dict(op='reviewSave', scene='review', note=pending['note']), assigned_id=key)
    return dict(id=saved['id'], replay=False)


def action(d, session, view, now, ttl):
    if d['op'] == 'reviewSave':
        return save_review(d, session, view)
    require(d['revision'] == view['revision'], STALE)
    if d['op'] == 'hubRelayResolve':
        return resolve(view, d['id'], d['route'])
    if d['op'] == 'hubRelayChoices':
        return dict(choices=children(view, d['id'], d['to'], view['practice']))
    return review_preview(d, view, session, now, ttl)
