"""Explicitly saved, source-bound maps and practice notes. No model calls here."""
import json
import secrets
import threading
import time

import desk
from . import (SAMPLE, _blocks, _cross_scope, _cross_selected, _map, _require, _sample, _selected, _unique_fields)
from . import library as lib

_lock = threading.Lock()
_drafts = {}
_EXPIRED = '共读草稿已过期或范围已变，请重新核对。'


def ensure(db):
    if not lib._records_ready(db):
        db.execute("""CREATE TABLE records(
            id TEXT PRIMARY KEY, version TEXT REFERENCES editions(version) ON DELETE CASCADE,
            chapter TEXT NOT NULL, updated INTEGER NOT NULL, payload TEXT NOT NULL)""")
        db.execute(f'PRAGMA user_version={lib.SCHEMA}')


def remember(result, practice):
    """Retain only the checked selection and map, privately, until explicit save."""
    guide = result['guide']
    nodes = [dict(n, refs=[dict(source=r['source'], quote=r['quote']) for r in n['refs']])
             for n in guide['nodes']]
    data = dict(question=result['question'], anchors=[p['anchor'] for p in result['paragraphs']],
                guide=dict(guide, nodes=nodes), demo=result['runtime'].get('provider') == 'mock')
    key = secrets.token_urlsafe(24)
    now = time.monotonic()
    with _lock:
        for k in [k for k,v in _drafts.items() if v[0] <= now]:
            del _drafts[k]
        if len(_drafts) >= 64:
            del _drafts[next(iter(_drafts))]
        _drafts[key] = (now+1800, practice, result.get('editionRev',1), json.dumps(data), desk.root())
    return key


def _scope(source, d):
    _require(source.revision == d.get('revision'), _EXPIRED)
    return list(source.rows(_blocks(source, d)))


def validate(source, payload, rows=None, chapters=None):
    """Rebuild citation coordinates from validated text, including after restore."""
    if rows is None:
        rows = list(source.rows([k for k,_ in source.blocks]))
    _require(isinstance(payload, dict))
    if 'text' in payload:
        _require(source == SAMPLE and set(payload) == {'text','anchor'})
        text, anchor = payload['text'], payload['anchor']
        _require(isinstance(text, str) and 0 < len(text) <= 1200 and text == text.strip()
                 and not lib._CONTROL.search(text), '摘记内容或长度不符合要求。')
        row = lib._spans(source, [anchor], True)[0]
        _require(row in rows)
        return dict(payload, ref=row['ordinal'])
    _require(set(payload) == {'question','anchors','guide','demo','doubts'}
             and type(payload['demo']) is bool)
    if _cross_scope(payload['anchors']):
        _require(chapters)
        selection = _cross_selected(source, chapters, payload)
    else:
        selection = _selected(source, rows, payload)
    _require(selection['question'] == payload['question']
             and payload['anchors'] == [p['anchor'] for p in selection['paragraphs']])
    guide = _map(json.dumps(payload['guide'], ensure_ascii=False, separators=(',', ':')), selection)
    doubts = payload['doubts']
    _require(isinstance(doubts, list) and all(isinstance(k,str) for k in doubts)
             and len(doubts) == len(set(doubts))
             and set(doubts) <= {n['id'] for n in guide['nodes'] if n['refs']})
    return dict(selection, guide=guide, doubts=doubts,
                runtime=dict(provider='mock' if payload['demo'] else 'saved', model='已保存共读'))


def _summary(row, data):
    item = dict(id=row['id'], chapter=row['chapter'], updated=row['updated'])
    if 'text' in data:
        return dict(item, **data)
    return dict(item, question=data['question'], anchors=data['anchors'], demo=data['demo'])


def summaries(d, source):
    version = None if source.kind == 'sample' else source.version
    maps, notes = [], []
    with lib._database(d) as db:
        if lib._records_ready(db):
            for row in db.execute('SELECT * FROM records WHERE version IS ? ORDER BY updated DESC', (version,)):
                payload = json.loads(row['payload'], object_pairs_hook=_unique_fields)
                if 'text' in payload:
                    notes.append(_summary(row, validate(source, payload)))
                else:
                    maps.append(_summary(row, payload))
    return dict(maps=maps, notes=notes)


def action(d):
    op = d['op']
    sample = d.get('book') == SAMPLE.book
    if sample:
        _sample(d)
    fields = {'bookRecordSave':{'saveKey','doubts'}, 'bookNoteSave':{'anchor','text'},
              'bookRecordOpen':{'id'}, 'bookRecordRemove':{'id'}}
    _require(set(d) == lib._BASE | {'book','version','chapter','scope','revision'} | fields[op], _EXPIRED)
    if op == 'bookNoteSave':
        _require(sample)
        payload = dict(anchor=d['anchor'], text=d['text'])
    elif op == 'bookRecordSave':
        key = d['saveKey']
        _require(isinstance(key, str), _EXPIRED)
        with _lock:
            draft = _drafts.get(key)
        _require(draft and draft[0] > time.monotonic() and draft[1] is d['practice']
                 and draft[4] == desk.root(), _EXPIRED)
        payload = dict(json.loads(draft[3]), doubts=d['doubts'])
    if op in ('bookRecordOpen','bookRecordRemove'):
        _require(lib._path(d).is_file(), '找不到这一条共读记录。')
    elif sample:
        checked = validate(SAMPLE, payload, _scope(SAMPLE, d))
    else:
        _require(lib._path(d).is_file(), _EXPIRED)
    with lib._database(d, op != 'bookRecordOpen') as db:
        if sample:
            source, version = SAMPLE, None
        else:
            item, sections = lib._read(db, d['book'], d['version'])
            section = next((s for s in sections if s['chapter'] == d['chapter']), None)
            _require(section, _EXPIRED)
            source, version = lib._chapter(item, section), item['version']
        def checked_record(data):
            scope = _cross_scope(data['anchors']) if 'anchors' in data else None
            if scope:
                _require(not sample and scope == d['scope'] and source.revision == d['revision'], _EXPIRED)
                chapters = lib.selected_chapters(item, sections, data['anchors'])
                return validate(source, data, chapters=chapters)
            return validate(source, data, _scope(source, d))

        if op in ('bookRecordOpen','bookRecordRemove'):
            key = desk.ident(d['id'])
            row = lib._records_ready(db) and db.execute(
                'SELECT * FROM records WHERE id=? AND version IS ? AND chapter=?',
                (key, version, source.chapter)).fetchone()
            _require(row, '找不到这一条共读记录。')
            payload = json.loads(row['payload'], object_pairs_hook=_unique_fields)
            result = checked_record(payload)
            if op == 'bookRecordOpen':
                if source.kind == 'epub':
                    result['plates'] = lib.plates(sections, result['paragraphs'])
                return {**source.identity(), **result, 'id':key}
            db.execute('DELETE FROM records WHERE id=?', (key,))
            return dict(source.identity(), removed=key)
        if not sample:
            _require(draft[2] == source.rev, _EXPIRED)
            checked = checked_record(payload)
        ensure(db)
        # Stable ID per generated draft prevents a retried save from duplicating a map.
        rid = desk.uid() if op == 'bookNoteSave' else lib._digest(key.encode())[:16]
        row = dict(id=rid, chapter=source.chapter, updated=time.time_ns()//1000)
        db.execute('INSERT INTO records VALUES(?,?,?,?,?)',
                   (rid, version, source.chapter, row['updated'], json.dumps(payload, ensure_ascii=False)))
        result = _summary(row, checked if 'text' in payload else payload)
    if op == 'bookRecordSave':
        with _lock:
            _drafts.pop(key, None)
    return dict(source.identity(), item=result)
