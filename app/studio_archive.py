"""Stream logical content-video records. No media, workers, SQL or active grants in ZIPs."""
from contextlib import closing, contextmanager
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile

import desk
import studio_content as content
import studio_schedule as schedule
import studio_sources as sources
import studio_topics as topics

ARCHIVE = '内容视频/工程.jsonl'
LIMIT = 512 * 1024**2
_ROW = 16 * 1024**2
_INVALID = '内容视频工程备份不完整、版本错误或资料区不符。'
# SQL is always local. Read-only snapshots and staged restores use the same schema checks.
_TABLES = {
    'revisions': 'project TEXT NOT NULL, rev INTEGER NOT NULL, state TEXT NOT NULL, '
                 'event TEXT NOT NULL, part TEXT NOT NULL, payload TEXT, PRIMARY KEY(project, rev)',
    'actions': 'action TEXT PRIMARY KEY, request TEXT NOT NULL, project TEXT NOT NULL, rev INTEGER NOT NULL',
    'research': 'rev INTEGER PRIMARY KEY, value TEXT NOT NULL, action TEXT UNIQUE, request TEXT NOT NULL',
    'topic_runs': 'id TEXT PRIMARY KEY, action TEXT UNIQUE NOT NULL, rev INTEGER, started TEXT, '
                  'state TEXT, data TEXT, day TEXT',
    'topic_marks': 'run TEXT, item TEXT, mark TEXT, PRIMARY KEY(run,item)',
    'topic_schedule': 'id INTEGER PRIMARY KEY, data TEXT NOT NULL',
}


def _check(condition):
    if not condition:
        raise ValueError(_INVALID)


@contextmanager
def _errors():
    try:
        yield
    except (sqlite3.Error, KeyError, IndexError, TypeError, AttributeError, RecursionError,
            OverflowError, ValueError):
        raise ValueError(_INVALID) from None


def _ddl(table):
    return f'CREATE TABLE {table} ({_TABLES[table]})'


def _check_schema(db):
    _check(db.execute('PRAGMA user_version').fetchone()[0] == content.SCHEMA == 1)
    tables = []
    for kind, name, sql in db.execute('SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL'):
        _check(kind == 'table' and name in _TABLES and ''.join(sql.split()) == ''.join(_ddl(name).split()))
        tables.append(name)
    _check('revisions' in tables and 'actions' in tables and
           ('topic_runs' in tables) == ('topic_marks' in tables))
    _check(db.execute('PRAGMA integrity_check(1)').fetchone()[0] == 'ok')
    return tables


def _object(raw):
    value = json.loads(raw)
    _check(content.encode(value) == raw)
    return value


def _hex(value, length):
    _check(isinstance(value, str) and re.fullmatch('[0-9a-f]{%d}' % length, value))


def _source(base, source):
    """Bind an import to its historic task. Live permissions remain checked by content.get."""
    content.fields(source, 'id rev epoch version')
    key = desk.ident(source['id'])
    rev = content.integer(source['rev'], 1, 999999)
    content.integer(source['version'])
    path = base / '任务' / key / ('%06d.json' % rev)
    _check(path.resolve() == base.resolve() / path.relative_to(base) and path.is_file()
           and path.stat().st_size <= 2000000)
    task = json.loads(path.read_bytes())
    _check(task['id'] == key and task['scene'] == 'video' and task['rev'] == rev
           and task.get('epoch', 1) == content.integer(source['epoch']))


def _topic(db, run, item):
    _hex(item, 24)
    row = db.execute('SELECT data FROM topic_runs WHERE id=?', (desk.ident(run),)).fetchone()
    data = _object(row[0])
    _check(data['state'] in topics.FINISHED and any(t['id'] == item for t in data['topics']))
    return data


def _revision(db, row, base, practice):
    project, rev, raw, event, part, payload = row
    desk.ident(project)
    content.integer(rev, 0)
    state = _object(raw)
    if rev == 0:
        seed = _object(payload)
        _check((event, part, state) == ('import', 'seed', {}) and isinstance(seed, list) and seed)
        for shot in seed:
            content.fields(shot, 'chapter line visual frames')
            content.integer(shot['frames'])
            _check(all(isinstance(shot[k], str) for k in ('chapter', 'line', 'visual')))
        return
    fields = 'schemaVersion projectId contentId source practice kind rev epoch refs approvals stage updated title'
    content.fields(state, fields + ''.join(' '+k for k in ('research', 'notes') if k in state))
    _check(state['practice'] is practice and state['projectId'] == project and state['kind'] == 'content'
           and content.integer(state['rev']) == rev and content.integer(state['schemaVersion']) == 1
           and part in content.PARTS and datetime.fromisoformat(state['updated']).tzinfo is not None)
    prev = db.execute('SELECT state FROM revisions WHERE project=? AND rev=?', (project, rev-1)).fetchone()
    if rev == 1:
        _check(part == 'topic' and event in ('Create', 'Pick', 'Import') and
               (event == 'Import') == bool(prev) == bool(state['source']))
        desk.ident(state['contentId'])
        if state['source']:
            _source(base, state['source'])
            _check(state['contentId'] == state['source']['id'])
        _check(('research' in state) == (event == 'Pick'))
        if event == 'Pick':
            item = state['research']
            data = _topic(db, item['run'], item['item'])
            _check(data['rev'] == item['rev'] and item['at'] == data['ended'])
        old = dict(rev=0, epoch=0, refs={}, approvals={})
    else:
        _check(prev and event in ('Edit', 'Restore', 'Confirm', 'Note', 'Render', 'Edition'))
        old = _object(prev[0])
        _check(all(state[k] == old[k] for k in ('source', 'contentId'))
               and (part == 'topic' or state['title'] == old['title'])
               and ('research' in state) == ('research' in old))
    if event == 'Note':
        _check(part == 'demo' and payload is None and part not in old['approvals']
               and state['notes'][:-1] == old.get('notes', []) and len(state['notes']) <= 100
               and state['notes'][-1]['version'] == old['refs']['demo'])
        note = state['notes'][-1]
        content.fields(note, 'version body start end shots')
        frames = content.documents(db, old)['demo']['frames']
        _check(content.text(note['body'], 1200) == note['body']
               and 0 <= content.integer(note['start'], 0) < content.integer(note['end']) <= frames)
        old['rev'] += 1
    else:
        _check((payload is None) == (event == 'Confirm'))
        if payload is not None:
            value = _object(payload)
            if part in content.EDITABLE:
                _check(event not in ('Render', 'Edition'))
                docs = content.documents(db, old) if old['rev'] else {}
                count = content.source_count(state.get('research', {}), docs)
                _check(content.document(part, value, docs, count) == value)
                if part == 'selection':
                    _check(value['scriptRev'] == old['refs']['script'])
                if part == 'topic':
                    _check(state['title'] == value['title'])
            else:
                _check(event == 'Render' or (part == 'film' and event == 'Edition'))
                _hex(value['sha256'], 64)
                if part == 'demo':
                    _hex(value['poster'], 64)
                    _check(all(value[k] == old['refs'][k] for k in ('script','selection')))
                else:
                    from studio_delivery import FILES
                    _hex(value['bundle'], 64)
                    _check(all(value['inputs'][k] == v for k, v in old['refs'].items() if k != 'film'))
                    _check(set(value['files']) == set(FILES) and value['files']['film.mp4'] == value['sha256'])
                    for digest in value['files'].values():
                        _hex(digest, 64)
        content.transition(old, part, event == 'Confirm', state['updated'])
        if event == 'Confirm' and state['approvals'][part]['actor'] == 'agent':
            _check(practice and part != 'film')
            old['approvals'][part]['actor'] = 'agent'
    _check(all(content.encode(state[k]) == content.encode(old[k])
               for k in ('rev', 'epoch', 'stage', 'refs', 'approvals')))


def _safe_row(db, table, row, base, practice):
    if table == 'revisions':
        _revision(db, row, base, practice)
    elif table == 'actions':
        action, request, key, rev = row
        _hex(action, 32)
        _hex(request, 64)
        _check(db.execute('SELECT 1 FROM revisions WHERE project=? AND rev=?',
                          (desk.ident(key), content.integer(rev))).fetchone())
    elif table == 'research':
        rev, raw, action, request = row
        content.integer(rev)
        _hex(action, 32)
        _hex(request, 64)
        config = sources.inspect(_object(raw))
        _check(config['scope'] and content.encode(config['value']) == raw)
    elif table == 'topic_marks':
        run, item, mark = row
        _check(mark in ('收藏', '稍后', '忽略', ''))
        _topic(db, run, item)
    elif table == 'topic_schedule':
        plan = _object(row[1])
        _check(row[0] == 1)
        value = schedule.validate(plan['value'])
        _check(plan['rev'] == 0 or db.execute('SELECT 1 FROM research WHERE rev=?', (plan['rev'],)).fetchone())
        # No route, authorization proof or live trigger survives restoration.
        return [1, content.encode(dict(version=content.integer(plan['version']),
                rev=content.integer(plan['rev'], 0), scope='', value=dict(value, enabled=False)))]
    elif table == 'topic_runs':
        key, action, rev, started, status, raw, day = row
        run = _object(raw)
        _hex(action, 32)
        _check(run['id'] == desk.ident(key) and run['practice'] is practice and run['day'] == day
               and run['rev'] == content.integer(rev, 0) and run['started'] == started
               and run['state'] == status and isinstance(run['topics'], list)
               and isinstance(day, str) and datetime.fromisoformat(started).tzinfo is not None
               and status in (*topics.FINISHED, 'running','failed','obsolete','empty',
                              'cancelled','interrupted','review_failed'))
        if rev:
            config = db.execute('SELECT value FROM research WHERE rev=?', (rev,)).fetchone()
            _check(config and content.encode(run['value']) == config[0])
        else:
            _check(run['value'] == sources.DEFAULT)
        for field in ('grant', 'once', 'articles', 'notes', 'ticket', 'runtime'):
            run.pop(field, None)
        if status == topics.RUNNING:
            status = 'review_failed' if run.get('sent') else 'interrupted'
            run.update(state=status, error='备份时研究尚未结束，请重新核对。')
        return [key, action, rev, started, status, content.encode(run), day]
    return list(row)


def _line(record):
    line = content.encode(record).encode('utf8') + b'\n'
    _check(len(line) <= _ROW)
    return line


def _header(practice):
    _check(type(practice) is bool)
    return dict(format=1, schema=content.SCHEMA, practice=practice)


def _lines(db, base, practice):
    tables = _check_schema(db)
    counts = {}
    for table in _TABLES:
        if table not in tables:
            continue
        counts[table] = db.execute(f'SELECT count(*) FROM {table}').fetchone()[0]
    if 'research' in counts and counts['research']:
        _check(db.execute('SELECT max(rev) FROM research').fetchone()[0] == counts['research'])
    _check(not db.execute('SELECT 1 FROM revisions s WHERE rev=0 AND NOT EXISTS '
                         '(SELECT 1 FROM revisions r WHERE r.project=s.project AND r.rev=1)').fetchone())
    yield _line(dict(_header(practice), counts=counts))
    for table in counts:
        for row in db.execute(f'SELECT * FROM {table} ORDER BY rowid'):
            yield _line([table, _safe_row(db, table, row, base, practice)])


def add_to_zip(base, archive, entries, *, practice):
    """Use a single SQLite read transaction, including commits still in WAL."""
    base = Path(base)
    path = base/'内容视频'/'工程.sqlite3'
    _check(not base.is_symlink() and not path.parent.is_symlink()
           and all(not path.with_name(path.name+s).is_symlink() for s in ('', '-journal', '-wal', '-shm')))
    if not path.exists():
        return
    _check(path.is_file() and ARCHIVE not in entries)
    with _errors(), closing(sqlite3.connect(path.absolute().as_uri()+'?mode=ro', uri=True, timeout=2)) as db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        digest, size = hashlib.sha256(), 0
        with archive.open(ARCHIVE, 'w') as out:
            for chunk in _lines(db, base, practice):
                size += len(chunk)
                _check(size <= LIMIT)
                digest.update(chunk)
                out.write(chunk)
        entries[ARCHIVE] = digest.hexdigest()


def _rebuild(path, folder, src, practice, expected):
    with closing(sqlite3.connect(path)) as db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        db.execute('PRAGMA user_version=1')
        first = src.readline(_ROW+1)
        _check(len(first) <= _ROW)
        header = json.loads(first)
        counts = header['counts']
        _check(isinstance(counts, dict) and set(counts) <= set(_TABLES)
               and first == _line(dict(_header(practice), counts=counts)))
        digest = hashlib.sha256(first)
        for table in _TABLES:
            if table not in counts:
                continue
            db.execute(_ddl(table))
            for _ in range(content.integer(counts[table], 0, LIMIT//10)):
                line = src.readline(_ROW+1)
                _check(0 < len(line) <= _ROW)
                digest.update(line)
                label, row = json.loads(line)
                _check(label == table and isinstance(row, list) and 2 <= len(row) <= 7
                       and all(type(x) in (str, int, type(None)) for x in row))
                db.execute(f'INSERT INTO {table} VALUES ({",".join("?"*len(row))})', row)
        _check(not src.read(1) and digest.hexdigest() == expected)
        # Revalidate the full graph and require a byte-equivalent, inert logical snapshot.
        check = hashlib.sha256()
        for chunk in _lines(db, folder, practice):
            check.update(chunk)
        _check(check.hexdigest() == expected)
        db.commit()


def restore(folder, archive, entries, *, practice):
    """Rebuild into a private stage only. An existing or linked project folder is never replaced."""
    if ARCHIVE not in entries:
        return
    info = archive.getinfo(ARCHIVE)
    _check(info.orig_filename == ARCHIVE and 0 < info.file_size <= LIMIT and not info.flag_bits & 1
           and ((info.external_attr >> 16) & 0o170000) in (0, 0o100000))
    folder = Path(folder)
    target = folder/'内容视频'
    _check(not folder.is_symlink() and folder.is_dir() and not target.exists() and not target.is_symlink())
    with _errors(), tempfile.TemporaryDirectory(dir=folder) as tmp:
        stage = Path(tmp)/'内容视频'
        stage.mkdir(mode=0o700)
        path = stage/'工程.sqlite3'
        with archive.open(info) as src:
            _rebuild(path, folder, src, practice, entries[ARCHIVE])
        path.chmod(0o600)
        with desk.LOCK:
            _check(not target.is_symlink() and not target.exists())
            os.rename(stage, target)
