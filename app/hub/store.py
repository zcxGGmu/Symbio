"""Zone-local, versioned SQLite storage. No I/O on import and no creation on reads."""
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
import json
import re
import secrets
import sqlite3

from . import schema
from .schema import require

ARCHIVE = '中枢/snapshot-v1.json'
LIMIT = 16 * 1024 * 1024
VERSION = 1
CHANGED = '项目库已变化，请重新打开并核对。'
INVALID = '中枢数据库、资料区或版本不匹配。'
DDL = (
    'CREATE TABLE meta(libraryId TEXT PRIMARY KEY, practice INTEGER NOT NULL, schemaVersion INTEGER NOT NULL, generation INTEGER NOT NULL)',
    'CREATE TABLE records(id TEXT PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL)',
    'CREATE TABLE grants(id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE, untilDay TEXT NOT NULL)',
    'CREATE TABLE requests(requestId TEXT PRIMARY KEY, intentDigest TEXT NOT NULL, generation INTEGER NOT NULL, committedAt TEXT NOT NULL)',
)


@dataclass
class State:
    practice: bool
    library: str = ''
    generation: int = 0
    data: dict = field(default_factory=lambda: {k: {} for k in schema.KINDS})
    grants: dict = field(default_factory=dict)

    def key(self):
        return self.library, self.practice, self.generation


def path(base):
    folder = base/'中枢'
    file = folder/'hub.sqlite3'
    require(not base.is_symlink() and not folder.is_symlink() and
            (not folder.exists() or folder.is_dir()), INVALID)
    for p in [file, *folder.glob('hub.sqlite3-*')]:
        require(not p.is_symlink() and (not p.exists() or
                (p.is_file() and p.stat().st_nlink == 1 and p.parent == folder)), INVALID)
    return file


def _migrate(db, zone):
    """Only a file exclusively created by this process can start at version zero."""
    require(db.execute('PRAGMA user_version').fetchone() == (0,), INVALID)
    for statement in DDL:
        db.execute(statement)
    db.execute('PRAGMA user_version=1')
    db.execute('INSERT INTO meta VALUES(?,?,?,0)', (secrets.token_hex(16), int(zone), VERSION))


@contextmanager
def _transaction(base, zone, *, write=False, create=False):
    file = path(base)
    require(type(zone) is bool, INVALID)
    db = None
    created = False
    try:
        if create:
            file.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            try:
                file.touch(mode=0o600, exist_ok=False)
                created = True
            except FileExistsError:
                raise ValueError(CHANGED) from None
        mode = 'rw' if write else 'ro'
        db = sqlite3.connect(file.absolute().as_uri()+'?mode='+mode, uri=True, timeout=1,
                             isolation_level=None)
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA foreign_keys=ON')
        if write:
            require(db.execute('PRAGMA journal_mode').fetchone() == ('delete',), INVALID)
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        if created:
            _migrate(db, zone)
        require(db.execute('PRAGMA user_version').fetchone() == (VERSION,), INVALID)
        schema_sql = [r[0] for r in db.execute("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL")]
        require(sorted(schema_sql) == sorted(DDL), INVALID)
        rows = db.execute('SELECT * FROM meta').fetchmany(2)
        require(len(rows) == 1, INVALID)
        lib, practice, version, generation = rows[0]
        require(type(lib) is str and re.fullmatch('[a-f0-9]{32}', lib)
                and practice == int(zone) and version == VERSION
                and type(generation) is int and generation >= int(not created), INVALID)
        yield db, State(zone, lib, generation)
        db.commit()
        created = False
    except sqlite3.Error as exc:
        raise ValueError('中枢库忙碌、损坏或磁盘不可用，请检查后重试。') from exc
    finally:
        if db is not None:
            db.close()
        if created:
            file.unlink(missing_ok=True)


def _unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), '中枢快照有重复字段。')
    return obj


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':'))


def _snapshot(state):
    try:
        schema.validate(state.data, state.grants)
        raw = encode(dict(schemaVersion=VERSION, practice=state.practice, data=state.data)).encode()
        require(len(raw) <= LIMIT, '中枢快照超过 16 MiB，无法安全保存或备份。')
        return raw
    except (KeyError, TypeError, RecursionError, UnicodeError) as exc:
        raise ValueError(INVALID) from exc


def read(base, zone):
    require(type(zone) is bool, INVALID)
    if not path(base).exists():
        return State(zone)
    with _transaction(base, zone) as (db, state):
        size = 0
        for key, kind, body in db.execute('SELECT id,kind,body FROM records ORDER BY rowid'):
            require(kind in state.data and type(body) is str, INVALID)
            size += len(body)
            require(size <= LIMIT, INVALID)
            state.data[kind][key] = json.loads(body, object_pairs_hook=_unique)
        state.grants = dict(db.execute('SELECT id,untilDay FROM grants'))
    _snapshot(state)
    return state


def _receipt(db, request, digest):
    row = db.execute('SELECT intentDigest,generation FROM requests WHERE requestId=?', (request,)).fetchone()
    if row:
        require(row[0] == digest, '同一请求编号不能用于不同操作。')
        return dict(generation=row[1], replay=True)


def receipt(base, zone, request, digest):
    if path(base).exists():
        with _transaction(base, zone) as (db, _):
            return _receipt(db, request, digest)


def save(base, state, request, digest, *, check_time=None):
    """The caller completes external checks first. No scene access inside the transaction."""
    require(re.fullmatch('[a-f0-9]{32}', request) and re.fullmatch('[a-f0-9]{64}', digest))
    _snapshot(state)
    values = {key: (kind, encode(r)) for kind, rows in state.data.items() for key, r in rows.items()}
    create = not state.library and not path(base).exists()
    with _transaction(base, state.practice, write=True, create=create) as (db, current):
        previous = _receipt(db, request, digest)
        if previous:
            return previous
        require((create and state.generation == 0) or current.key() == state.key(), CHANGED)
        before = {k: (kind, body) for k, kind, body in db.execute('SELECT * FROM records')}
        for key, pair in before.items():
            if pair[0] in ('plans', 'decisions'):
                require(values.get(key) == pair, '已确认的计划历史只能追加。决定记录同样只可追加。')
        db.executemany('DELETE FROM records WHERE id=?', [(k,) for k in before.keys()-values.keys()])
        for key, pair in values.items():
            if key not in before:
                db.execute('INSERT INTO records VALUES(?,?,?)', (key, *pair))
            elif before[key] != pair:
                # Keep the row and its place in the project when revoking one source.
                db.execute('UPDATE records SET kind=?, body=? WHERE id=?', (*pair, key))
        if state.grants != dict(db.execute('SELECT id,untilDay FROM grants')):
            db.execute('DELETE FROM grants')
            db.executemany('INSERT INTO grants VALUES(?,?)', state.grants.items())
        # A deadline may pass during lock acquisition. Only check local clocks here.
        if check_time:
            check_time()
        generation = current.generation+1
        db.execute('UPDATE meta SET generation=?', (generation,))
        db.execute('INSERT INTO requests VALUES(?,?,?,?)',
                   (request, digest, generation, datetime.now().astimezone().isoformat()))
    return dict(generation=generation, replay=False)


def archive(base, zone):
    state = read(base, zone)
    return _snapshot(state) if state.library else None


def restore(base, raw, zone):
    require(type(zone) is bool and 0 < len(raw) <= LIMIT, INVALID)
    try:
        doc = json.loads(raw.decode(), object_pairs_hook=_unique)
        schema.keys(doc, 'schemaVersion practice data')
        require(doc['practice'] is zone and type(doc['schemaVersion']) is int
                and doc['schemaVersion'] == VERSION, INVALID)
        data = doc['data']
        # Only upgrade complete earlier P2 layouts. Preserve strict field checking.
        if isinstance(data, dict):
            if data.get('decisions') == {}:
                del data['decisions']
            if set(data) in ({'goals', 'projects', 'availability'},
                             {'goals', 'projects', 'availability', 'plans'}) and not data.get('plans'):
                data.update(items={}, edges={})
            if set(data) == {'goals', 'projects', 'availability', 'items', 'edges'}:
                data['plans'] = {}
            if set(data) == set(schema.KINDS)-{'decisions'}:
                data['decisions'] = {}
        state = State(zone, data=data)
        _snapshot(state)
    except (RecursionError, TypeError, KeyError) as exc:
        raise ValueError(INVALID) from exc
    # New identity, no old requests, preview tokens or source grants.
    require(not path(base).exists(), INVALID)
    save(base, state, secrets.token_hex(16), secrets.token_hex(32))
