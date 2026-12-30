"""Short-lived, area-specific view handles. All requests run under desk.LOCK."""
from datetime import datetime
import secrets
import time

import desk
from observation import fingerprint
from . import access, edits, links, schema, store, tasks

PAGE = 20
TTL = 600
SCOPES = {}
FIELDS = {
    'hubOpen': {'scenes'},
    'hubTransfers': {'scenes'},
    'hubSnapshot': {'scope', 'cursor'},
    'hubResolve': {'scope', 'revision', 'id'},
    'hubClose': {'scope'},
}
STALE = '查看范围已失效，请重新选择资料区和场景。'
CHANGED = '进度已变化，请刷新后重试。'


def identity():
    base = desk.root()
    desk.check(not desk.DATA.is_symlink() and not base.is_symlink(), STALE)
    try:
        stat = base.stat()
    except FileNotFoundError:
        return (str(base),)
    desk.check(base.is_dir(), STALE)
    return str(base), stat.st_dev, stat.st_ino


def begin(d, now):
    names = d['scenes']
    desk.check(isinstance(names, list) and len(names) <= len(desk.SCENES)
               and all(isinstance(k, str) and k in desk.SCENES for k in names)
               and len(set(names)) == len(names), '请明确选择不重复的场景。')
    root = identity()
    if d['op'] == 'hubTransfers':
        return dict(practice=d['practice'], choices=tasks.choices(names))
    selected = tasks.select(names, d.get('transfers', []))
    key = secrets.token_hex(16)
    if len(SCOPES) >= 64:
        SCOPES.pop(next(iter(SCOPES)))
    SCOPES[key] = dict(zone=d['practice'], root=root, expires=now+TTL,
                       scenes=tuple(names), transfers=selected)
    return dict(practice=d['practice'], scope=key, scenes=names, ttl=TTL)


def read(scope):
    if not scope['scenes']:
        return [], False, desk.date.today().isoformat()
    try:
        journal = tasks.load()
        rows, partial = tasks.collect(journal, scope)
        rows.sort(key=lambda row: tasks.order(row, journal.today))
        return rows, partial, journal.today
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        # A read failure is not evidence that there are no tasks.
        return [], True, desk.date.today().isoformat()


def progress(d, scope):
    rows, partial, today = read(scope)
    desk.check(scope['root'] == identity(), STALE)
    revision = fingerprint('hub-v1', d['scope'], today, partial, rows)
    if d['op'] == 'hubResolve':
        desk.check(d['revision'] == revision, CHANGED)
        row = next((r for r in rows if r['id'] == d['id']), None)
        desk.check(row and row['openAction'], '此记录不可打开，请重新核对。')
        return dict(practice=d['practice'], action=row['openAction'], scene=row['scene'],
                    id=row['id'], rev=row['version']['rev'])
    cursor = d['cursor']
    offset = 0
    if cursor:
        desk.check(isinstance(cursor, str) and cursor in scope.get('pages', {}), CHANGED)
        stamp, offset = scope['pages'][cursor]
        desk.check(stamp == revision, CHANGED)
    else:
        desk.check(cursor == '', CHANGED)
        scope['pages'] = {}
    next_page = ''
    if offset+PAGE < len(rows):
        next_page = fingerprint(revision, offset+PAGE)
        scope['pages'][next_page] = (revision, offset+PAGE)
    return dict(practice=d['practice'], scenes=scope['scenes'], revision=revision,
                observedAt=datetime.now().astimezone().isoformat(timespec='seconds'),
                rows=rows[offset:offset+PAGE], total=len(rows), partial=partial, cursor=next_page)


def inspect_project(d):
    """Project selection grants one minimal summary. Never scan or mutate watches here."""
    index = d['op'] == 'hubProjectIndex'
    schema.keys(d, 'op practice' if index else 'op practice id revision')
    zone = d['practice']
    with desk.LOCK:
        root = identity()
        state = store.read(desk.root(), zone)
        revision = fingerprint(state.library, state.generation, root, zone)
        data = state.data
        if index:
            return dict(revision=revision, choices=[dict(id=p['id'], title=p['title'])
                        for p in data['projects'].values()])
        pid = d['id']
        schema.identifier(pid)
        desk.check(revision == d['revision'] and pid in data['projects'], CHANGED)
        data['projects'] = {pid:data['projects'][pid]}
        for kind in ('items', 'edges'):
            data[kind] = {k:r for k,r in data[kind].items() if r['projectId'] == pid}
        project, = links.project_view(state)[0]
        desk.check(identity() == root, STALE)
        items = []
        for item in project['items']:
            row = item.get('source')
            items.append(dict(progress=item['progress'], role=item['role'], required=item['requiredState'],
                              scene=row['scene'] if row else '', title=row.get('title', '') if row else ''))
        return dict(title=project['title'], status=project['status'], needsReview=project['needsReview'],
                    items=items)


def action(d):
    op = d['op']
    level = access(d.get('practice'))
    desk.check(level != 'off', '当前资料区未开启个人中枢。')
    desk.check(type(d.get('practice')) is bool, '请核对资料区。')
    if op in ('hubProjectIndex', 'hubProjectInspect'):
        return inspect_project(d)
    desk.check(level == 'full' or op in FIELDS, '当前资料区只允许查看进度。')
    if op in edits.FIELDS or op == 'reviewSave':
        return edits.action(d, identity)
    extra = {'transfers'} if op == 'hubOpen' and 'transfers' in d else set()
    desk.check(op in FIELDS and set(d) == FIELDS[op] | {'op', 'practice'} | extra
               and type(d.get('practice')) is bool, '请核对进度操作和资料区。')
    with desk.LOCK:
        now = time.monotonic()
        for k in list(SCOPES):
            if SCOPES[k]['expires'] <= now:
                del SCOPES[k]
        if op in ('hubOpen', 'hubTransfers'):
            return begin(d, now)
        key = d['scope']
        scope = SCOPES.get(key) if isinstance(key, str) else None
        desk.check(scope and scope['zone'] is d['practice'] and scope['root'] == identity(), STALE)
        if op == 'hubClose':
            del SCOPES[key]
            return dict(closed=True)
        return progress(d, scope)
