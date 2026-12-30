"""Read-only professional projections. No scene writes or AI work on project refresh."""
from contextlib import closing
from datetime import datetime
import re
import sqlite3

import desk
from observation import fingerprint
from . import changes, creative, schema
from .schema import require

ERRORS = (ValueError, OSError, TypeError, AttributeError, IndexError, KeyError, sqlite3.Error)
LOST = '专业记录不可用或版本已变化，请回原处核对。'


def trace(rows, zone):
    """Revalidate only selected, authorized reading letters against the original excerpt."""
    from books import dispatch
    selected = [r for r in rows.values() if r.get('origin') == 'read']
    if not selected:
        return
    ctx = dict(scene='read', practice=zone)
    try:
        page = dispatch.action(dict(ctx, op='bookDispatches'))
        letters = {h['id']:h for h in page['letters']}
        editions = {(i['kind'], i['id']): i['rev'] for i in page['items']}
    except ERRORS:
        letters = None
    for r in selected:
        try:
            require(letters is not None)
            h = letters.get(r['id'])
            if not h:  # Ordinary task handoff, not a book dispatch.
                continue
            ref = h['originRef']
            r['reading'] = dict(label=ref['label'], part=ref['field'], entry=ref['entry'],
                                rev=ref['rev'], current=editions.get((ref['kind'], ref['id'])), state=h['sourceState'])
            require(h['rev'] == r['version']['rev'] and h['sourceState'] in ('来源在库', '来源有新版'))
            dispatch.action(dict(ctx, op='bookLetterTrace', id=h['id'], rev=h['rev']))
            if h['sourceState'] == '来源有新版':
                r['reading']['traceable'] = True
        except ERRORS:
            r['availability'] = 'recheck'
            if 'reading' in r and r['reading']['state'] in ('来源在库', '来源有新版'):
                r['reading']['state'] = '原选段待核对'


def projection(kind, key, rev, epoch, state, title, ready, stamp, **values):
    schema.integer(rev)
    schema.integer(epoch)
    return dict(kind=kind, scene=schema.EVIDENCE[kind], id=key, title=title, state=state,
                version=dict(rev=rev, epoch=epoch), stamp=stamp, ready=ready, availability='available',
                reasonCodes=[], openAction=kind, **values)


def material(key):
    import knowledge
    item = knowledge.read(key)
    body = knowledge.version(item)
    require(not item.get('trashed') and not item.get('pending') and item['version'] == len(item['versions'])
            and item['state'] in ('收件箱', '研读中', '稍后') and body['body'].strip()
            and body['coverage'] != '仅标题', LOST)
    return projection('knowledge', key, item['rev'], item['version'], '已选正文第 %d 版' % item['version'],
                      (item.get('displayTitle') or body['title'])[:100], True,
                      fingerprint(item['rev'], item['version'], body))


def research(zone, *, code=None, key=None):
    import invest_store as store
    from investment import research_archive, research_evidence, research_runs as runs, fingerprint as digest
    labels = {'completed':'研判已核验', 'awaiting':'待研究授权', 'running':'研究中',
              'failed':'研究中断', 'paused':'研究暂停'}
    path = desk.root()/store.PATH
    require(not path.parent.is_symlink() and not path.is_symlink() and
            not any(p.is_symlink() for p in path.parent.glob(path.name+'-*')), LOST)
    if not path.exists():
        return []
    require(path.is_file() and path.stat().st_nlink == 1, LOST)
    with closing(sqlite3.connect(path.absolute().as_uri()+'?mode=ro', uri=True, timeout=.3)) as db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        query = ('SELECT n.* FROM notes n JOIN instruments i ON n.code=i.code '
                 'WHERE i.active=1 AND n.kind=? AND ')
        if key:
            records = db.execute(query+'n.id=?', (runs.KIND, 'run:'+key))
        else:
            store.symbol(code)
            records = db.execute(query+'n.code=? ORDER BY n.rowid DESC', (runs.KIND, code))
        results = []
        for row in records:
            r = runs.unpack(row)
            if r['practice'] is not zone or r['status'] in ('superseded', 'cancelled'):
                continue
            plan = r['plan']
            require(r['code'] == plan['code'] and digest(r['proof']) == plan['proofVersion'], LOST)
            research_evidence.validate(r['proof'], plan)
            cutoff = datetime.fromisoformat(plan['cutoff'])
            require(cutoff.utcoffset() is not None, LOST)
            done = r['status'] == 'completed'
            if done:
                research_archive.review(db, r)
            status = labels[r['status']]
            if r.get('worker') and r['worker'] != runs.BOOT:
                status = '研究中断'
            results.append(projection('research', r['id'], r['revision'], r['number'], status,
                                      '投资研究 · '+r['id'][-6:], done, digest(r),
                                      cutoff=cutoff.isoformat(timespec='seconds')))
        return results


def choices(kind, selector, state):
    require(kind in schema.EVIDENCE and type(selector) is str)
    try:
        if kind == 'research':
            return research(state.practice, code=selector)
        if kind in creative.BOUND + creative.CONTENT:
            return creative.choices(kind, selector, state)
        require(not selector)
        import knowledge
        result = []
        for path in sorted(knowledge.base().glob('*.json')):
            if re.fullmatch('[a-f0-9]{16}', path.stem):
                try:
                    result.append(material(path.stem))
                except ERRORS:
                    continue
        return result
    except ERRORS as exc:
        raise ValueError('请核对所选资料区、研究代码和专业记录。') from exc


def read(ref, zone):
    key, kind = ref['id'], ref['kind']
    try:
        if kind == 'knowledge':
            return material(key)
        if kind == 'research':
            return next(iter(research(zone, key=key)), None)
        return creative.read(kind, key)
    except ERRORS:
        return None


def apply(state, change, new_id):
    schema.keys(change, 'action projectId id kind key stamp until checked')
    kind, key, pid = change['kind'], change['key'], change['projectId']
    require(kind in schema.EVIDENCE and change['checked'] is True, '请先在原处核对这一版记录。')
    schema.identifier(key)
    schema.day(change['until'])
    require(change['until'] >= desk.date.today().isoformat(), '授权截止日已过。')
    p = state.data['projects'].get(pid)
    require(p and p['status'] not in ('已完成', '已归档'), '请先重开项目。')
    ref = dict(kind=kind, scene=schema.EVIDENCE[kind], id=key, stamp=change['stamp'])
    require(creative.bound(state, pid, ref), '请先在本项目关联对应的任务或协作。')
    row = read(ref, state.practice)
    require(row and row['stamp'] == ref['stamp'], LOST)
    items = state.data['items']
    if change['id']:
        item = items.get(change['id'])
        require(item and item['projectId'] == pid and schema.identity(item['ref']) == schema.identity(ref),
                '只能复核原记录。')
        item['rev'] += 1
    else:
        item = items[new_id] = dict(id=new_id, projectId=pid, rev=1, role='依据', requiredState='可用',
                                    estimateMin=None, reviewAt='', deadlineAt='')
    item.update(ref=ref, observedVersion=row['version'])
    changes.bind(item, row)
    state.grants[item['id']] = change['until']
    p['rev'] += 1
    return '核对专业依据', [p['title'], row['title'], row['state']+' · v'+str(row['version']['rev']),
                           '证据截至 '+row['cutoff'] if 'cutoff' in row else '',
                           '仅跟踪这一版至 '+change['until']+'。不复制原文，不改变原记录。']
