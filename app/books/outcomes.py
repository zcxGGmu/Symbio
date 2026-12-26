"""Local study journals for imported editions. Evidence stays anchored to the source."""
from datetime import date
import json
import time

import desk
from . import _cross_scope, _cross_selected, _question, _selected, _unique_fields
from . import library as lib, records

_check = lib._check
_ADDRESS = {'book', 'version', 'editionRev'}
_REF = _ADDRESS | {'id', 'rev'}
_INPUT = {'judgment', 'pending', 'due'}
_FIELDS = {
    'bookOutcomes': set(),
    'bookOutcomeSave': _ADDRESS | _INPUT | {'question', 'anchors', 'mapId'},
    'bookOutcomeOpen': _REF,
    'bookOutcomeEdit': _REF | _INPUT,
    'bookOutcomeRemove': _REF,
    'bookRecallPlan': _REF | {'due'},
    'bookRecallOpen': _REF,
    'bookRecallReveal': _REF | {'answer'},
    'bookRecallSave': _REF | _INPUT | {'answer'},
}
_STALE = '研读或书籍版本已变，请保留输入，重新打开后再试。'
_INVALID = '研读记录或原文位置有误，请保留原库并核对版本。'


def ensure(db):
    if not lib._outcomes_ready(db):
        records.ensure(db)
        db.execute("""CREATE TABLE outcomes(
            id TEXT PRIMARY KEY, version TEXT NOT NULL REFERENCES editions(version) ON DELETE CASCADE,
            rev INTEGER NOT NULL, updated INTEGER NOT NULL, due TEXT NOT NULL, payload TEXT NOT NULL)""")
        db.execute('PRAGMA user_version=4')


def _due(value, new=False):
    if value == '':
        return value
    try:
        day = date.fromisoformat(value)
    except (TypeError, ValueError):
        raise ValueError('请选择有效的回想日期。') from None
    _check(day.isoformat() == value and (not new or day >= date.today()), '请选择今天或以后的回想日期。')
    return value


def _text(value, required=False):
    _check(isinstance(value, str) and len(value) <= 1200 and not lib._CONTROL.search(value)
           and (not required or value.strip()), '请填写有效内容，每项最多 1,200 字。')
    return value.strip()


def _entry(d, kind, now):
    return dict(kind=kind, at=now, judgment=_text(d['judgment'], True), pending=_text(d['pending']),
                answer=_text(d['answer'], True) if kind == 'recall' else '')


def validate(row, chapters):
    """Same invariants on creation, reopening and restoring an untrusted snapshot."""
    data = row['payload']
    _check(isinstance(data, dict) and set(data) == {'anchors','question','mapId','history'}, _INVALID)
    if data['mapId'] != '':
        desk.ident(data['mapId'])
    scope = _cross_scope(data['anchors'])
    source = chapters.get(data['anchors'][0]['chapter'])
    _check(source and source.version == row['version'], _INVALID)
    if scope:
        selected = _cross_selected(source, chapters, data)
    else:
        selected = _selected(source, list(source.rows([k for k,_ in source.blocks])), data)
    _check(selected['question'] == data['question'] and
           [p['anchor'] for p in selected['paragraphs']] == data['anchors'], _INVALID)
    history = data['history']
    _check(isinstance(history, list) and 1 <= len(history) <= row['rev'] and
           type(row['rev']) is int and row['rev'] < 2**63 and type(row['updated']) is int
           and 0 < row['updated'] < 2**63, _INVALID)
    _due(row['due'])
    last = 0
    for i, entry in enumerate(history):
        _check(isinstance(entry, dict) and set(entry) == {'kind','at','judgment','pending','answer'}, _INVALID)
        at, kind = entry['at'], entry['kind']
        _check(type(at) is int and last < at <= row['updated'] and
               (kind in ('edit','recall') if i else kind == 'start') and
               _entry(entry, kind, at) == entry, _INVALID)
        last = at
    return selected['paragraphs']


def _unpack(row):
    return dict(dict(row), payload=json.loads(row['payload'], object_pairs_hook=_unique_fields))


def _brief(row):
    p = row['payload']
    return dict(id=row['id'], version=row['version'], rev=row['rev'], updated=row['updated'],
                due=row['due'], question=p['question'], count=len(p['history']),
                pending=bool(p['history'][-1]['pending']), linked=bool(p['mapId']))


def _list(db):
    items, links = [], []
    if lib._outcomes_ready(db):
        items = [_brief(_unpack(r)) for r in db.execute('SELECT * FROM outcomes ORDER BY updated DESC')]
    if lib._records_ready(db):
        for r in db.execute('SELECT * FROM records WHERE version IS NOT NULL ORDER BY updated DESC'):
            links.append(dict(records._summary(r, json.loads(r['payload'])), version=r['version'], kind='map'))
    if lib._ready(db):
        for r in db.execute("SELECT * FROM marks WHERE kind!='bookmark' ORDER BY updated DESC"):
            links.append(lib._mark(r))
    return dict(items=items, links=sorted(links, key=lambda x:x['updated'], reverse=True),
                today=date.today().isoformat())


def _row(db, d):
    item = lib._edition(db, d['book'], d['version'])
    _check(not item['archived'] and type(d['editionRev']) is int and item['rev'] == d['editionRev'], _STALE)
    row = lib._outcomes_ready(db) and db.execute('SELECT * FROM outcomes WHERE version=? AND id=?',
                                                 (item['version'], desk.ident(d['id']))).fetchone()
    _check(row and type(d['rev']) is int and row['rev'] == d['rev'], _STALE)
    return _unpack(row)


def _detail(db, d, row, creating=False):
    item, sections = lib._read(db, d['book'], d['version'])
    _check(type(d['editionRev']) is int and item['rev'] == d['editionRev'], _STALE)
    data = row['payload']
    _cross_scope(data['anchors'])
    chapters = lib.selected_chapters(item, sections, data['anchors'])
    rows = validate(row, chapters)
    headings = {s['chapter']:s['heading'] for s in sections}
    for p in rows:
        p['heading'] = headings[p['anchor']['chapter']]
    linked = None
    if data['mapId']:
        record = lib._records_ready(db) and db.execute('SELECT * FROM records WHERE id=? AND version=?',
                                                      (data['mapId'], item['version'])).fetchone()
        if record:
            payload = json.loads(record['payload'], object_pairs_hook=_unique_fields)
            _check(payload['anchors'] == data['anchors'], _INVALID)
            checked = records.validate(chapters[record['chapter']], payload, chapters=chapters)
            linked = dict(question=payload['question'], demo=payload['demo'], doubts=checked['doubts'],
                          nodes=checked['guide']['nodes'])
        else:
            _check(not creating, '共读记录已移除，请重新选择依据。')
    return dict(_brief(row), item=item, paragraphs=rows, history=data['history'], mapId=data['mapId'],
                companion=linked)


def _now(after=0):
    return max(after+1, time.time_ns()//1000)


def action(d):
    op = d['op']
    _check(set(d) == lib._BASE | _FIELDS[op], '请核对研读请求。')
    write = op.endswith(('Save','Edit','Remove','Plan'))
    with lib._database(d, write) as db:
        if op == 'bookOutcomes':
            return _list(db)
        creating = op == 'bookOutcomeSave'
        if creating:
            now = _now()
            row = dict(id=desk.uid(), version=d['version'], rev=1, updated=now, due=_due(d['due'], True),
                       payload=dict(question=_question(d), anchors=d['anchors'], mapId=d['mapId'],
                                    history=[_entry(d,'start',now)]))
        else:
            row = _row(db,d)
            if op == 'bookRecallOpen':
                # Deliberately exclude title, passages, past answers and AI hints.
                return dict(id=row['id'], rev=row['rev'], question=row['payload']['question'])
            if op == 'bookOutcomeRemove':
                db.execute('DELETE FROM outcomes WHERE id=?', (row['id'],))
                return dict(removed=row['id'])
            if write:
                row['rev'] += 1
                row['updated'] = _now(row['updated'])
                if row['due'] != d['due'] or op == 'bookRecallSave':
                    row['due'] = _due(d['due'], True)
                if op != 'bookRecallPlan':
                    kind = 'recall' if op == 'bookRecallSave' else 'edit'
                    row['payload']['history'].append(_entry(d,kind,row['updated']))
        result = _detail(db, d, row, creating)
        if op == 'bookRecallReveal':
            result['answer'] = _text(d['answer'], True)
        if write:
            ensure(db)
            payload = json.dumps(row['payload'], ensure_ascii=False)
            params = (row['rev'], row['updated'], row['due'], payload, row['id'], row['version'])
            if creating:
                db.execute('INSERT INTO outcomes(rev,updated,due,payload,id,version) VALUES(?,?,?,?,?,?)', params)
            else:
                db.execute('UPDATE outcomes SET rev=?,updated=?,due=?,payload=? WHERE id=? AND version=?', params)
        return result
