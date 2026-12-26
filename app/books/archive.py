"""Logical book snapshots for Symbio ZIPs. No extraction or SQL from a backup."""
import base64
from datetime import datetime
import json
import os
from pathlib import Path
import re
import tempfile

import desk
from . import SAMPLE, _blocks, _study_fields, _unique_fields
from . import library as lib, records

INDEX = '书籍/书库.json'
SOURCE = re.compile(r'书籍/原件/([0-9a-f]{16})\.(utf8|epub|pdf)')
MAX_INDEX = 16 * 1024**2
MAX_BYTES = 64 * 1024**2
MAX_FILES = 4096
FORMAT = 1
EPUB_FORMAT = 2
PDF_FORMAT = 3
OUTCOME_FORMAT = 4
ROUTE_FORMAT = 5
PAIR_FORMAT = 6
TABLE_FORMAT = 7
REPORT_FORMAT = 8
EVIDENCE_FORMAT = 9
_TABLES = {
    'editions': tuple(s.strip() for s in lib._META.split(',')),
    'sources': ('version', 'original', 'digest'),
    'marks': ('id', 'version', 'chapter', 'kind', 'anchors', 'color', 'thought', 'rev', 'updated'),
    'roundtables': ('id','rev','updated','first','second','third','payload'),
    'comparisons': ('id','rev','updated','first','second','payload'),
    'routes': ('id','rev','updated','first','second','third','payload'),
    'outcomes': ('id','version','rev','updated','due','payload'),
    'reports': ('id','version','rev','updated','payload'),
    'records': ('id', 'version', 'chapter', 'updated', 'payload'),
    'positions': ('version', 'anchor', 'ordinal', 'position', 'rev', 'updated'),
}
_INVALID = '书库备份内容不完整或格式不正确，未恢复。'


def _check(ok, message=_INVALID):
    if not ok:
        raise ValueError(message)


def _positive(value):
    return type(value) is int and 0 < value < 2**63


def _encode(value):
    try:
        return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False,
                          separators=(',', ':')).encode('utf-8')
    except (ValueError, TypeError, RecursionError):
        raise ValueError(_INVALID) from None


def _decode(raw):
    try:
        return json.loads(raw.decode('utf-8'), object_pairs_hook=_unique_fields)
    except (ValueError, RecursionError):
        raise ValueError(_INVALID) from None


def _source(version, fmt='txt'):
    suffix = fmt if fmt in lib.BINARY else 'utf8'
    return f'书籍/原件/{desk.ident(version)}.{suffix}'


def limit(name):
    """Per-entry whitelist for the public restore reader, before decompression."""
    if name == INDEX:
        return MAX_INDEX
    match = SOURCE.fullmatch(name)
    if not match:
        return 0
    return lib.BINARY[match[2]].LIMIT if match[2] in lib.BINARY else lib.BYTE_LIMIT


def _studies(root, practice):
    path = root / '书籍' / '练习研读'
    result = []
    size = 0
    _check(not path.is_symlink())
    if not path.exists():
        return result
    _check(practice and path.is_dir(), '请核对练习研读记录所属的资料区。')
    for revision in path.iterdir():
        if revision.name.startswith('.'):
            continue
        _check(revision.name == SAMPLE.revision and not revision.is_symlink() and revision.is_dir(),
               '练习书正文版本不匹配，未跳过历史记录。')
        for folder in sorted(revision.iterdir()):
            if folder.name.startswith('.'):
                continue
            key = desk.ident(folder.name)
            _check(not folder.is_symlink() and folder.is_dir())
            for file in sorted(folder.iterdir()):
                if file.name.startswith('.') or file.name.endswith('.tmp'):
                    continue
                _check(re.fullmatch(r'[0-9]{6}\.json', file.name) and not file.is_symlink()
                       and file.is_file() and file.stat().st_size <= 32768)
                size += file.stat().st_size
                _check(size <= MAX_INDEX, '研读记录超过单次备份上限。')
                item = _decode(file.read_bytes())
                _check(isinstance(item, dict) and item.get('id') == key
                       and item.get('rev') == int(file.stem))
                result.append(item)
    return result


def _validate_studies(items, practice):
    _check(isinstance(items, list) and (practice or not items))
    latest = {}
    for item in items:
        _check(isinstance(item, dict))
        key = desk.ident(item.get('id'))
        previous = latest.get(key)
        rev = previous['rev'] + 1 if previous else 1
        _check(rev <= 999999 and len(_encode(item)) <= 32768)
        at = item.get('at')
        _check(isinstance(at, str) and len(at) <= 40)
        try:
            timestamp = datetime.fromisoformat(at)
        except ValueError:
            raise ValueError('练习研读记录的时间格式不正确。') from None
        _check(timestamp.tzinfo is not None)
        rows = list(SAMPLE.rows(_blocks(SAMPLE, item)))
        fields = _study_fields(item, rows)
        expected = dict(fields, id=key, rev=rev, schema=1, at=at, scope=[r['anchor']['block'] for r in rows])
        _check(_encode(item) == _encode(expected) and
               (not previous or all(previous[k] == item[k] for k in ('scope','initial','question'))),
               '练习研读版本不连续或原问题已改变。')
        latest[key] = item
    return len(latest)


def _check_db(db):
    _check(db.execute('PRAGMA quick_check').fetchone()[0] == 'ok'
           and not db.execute('PRAGMA foreign_key_check').fetchone(), '书库文件或关联记录损坏。')
    schema = db.execute('PRAGMA user_version').fetchone()[0]
    expected = {'editions','sources'}
    if schema >= 2:
        expected.update(('marks','positions'))
    if schema >= 3:
        expected.add('records')
    if schema >= 8:
        expected.add('reports')
    if schema >= 7:
        expected.add('roundtables')
    if schema >= 6:
        expected.add('comparisons')
    if schema >= 5:
        expected.add('routes')
    if schema >= 4:
        expected.add('outcomes')
    names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if 'search_sections' in names:
        _check(tuple(r[1] for r in db.execute('PRAGMA table_info(search_sections)'))
               == lib._INDEX_COLUMNS, '书库索引表结构不兼容。')
        names.remove('search_sections')  # Regenerate from the verified original after restore.
    _check(names == expected and all(tuple(r[1] for r in db.execute(f'PRAGMA table_info({t})'))
                                     == _TABLES[t] for t in expected), '书库表结构不兼容。')
    return expected


def _report_format(rows):
    return EVIDENCE_FORMAT if any('evidence' in h for row in rows for h in row['payload']['history']) else REPORT_FORMAT


def _snapshot(root, practice):
    path = lib._file(root)
    members = {}
    meta = dict(schema=FORMAT, practice=practice, studies=_studies(root, practice),
                editions=[], sources=[], marks=[], positions=[], records=[], outcomes=[], routes=[], comparisons=[], roundtables=[], reports=[])
    with lib._connect(path) as db:
        if db is not None:
            tables = _check_db(db)
            size = 0
            for row in db.execute('SELECT s.*, e.format FROM sources s LEFT JOIN editions e '
                                  'ON s.version=e.version ORDER BY s.rowid'):
                data = row['original']
                _check(isinstance(data, bytes) and lib._digest(data) == row['digest'],
                       '原件校验失败，请保留原书库。')
                size += len(data)
                _check(size <= MAX_BYTES and len(members) < MAX_FILES-1, '书库超过单次备份上限。')
                if row['format'] == 'pdf':
                    meta['schema'] = PDF_FORMAT
                elif row['format'] == 'epub':
                    meta['schema'] = max(meta['schema'], EPUB_FORMAT)
                members[_source(row['version'], row['format'])] = data
                meta['sources'].append(dict(version=row['version'], digest=row['digest'], size=len(data)))
            metadata_size = len(_encode(meta))
            for table in tables - {'sources'}:
                for row in db.execute(f'SELECT * FROM {table} ORDER BY rowid'):
                    item = dict(row)
                    for key in ('anchors', 'anchor', 'payload'):
                        if key in item:
                            _check(isinstance(item[key], str))
                            item[key] = _decode(item[key].encode())
                    metadata_size += len(_encode(item))
                    _check(metadata_size <= MAX_INDEX, '书库记录超过单次备份上限。')
                    meta[table].append(item)
        elif path.exists():
            raise ValueError('书库文件为空或未初始化，请核对原库。')
    if not any(meta[k] for k in (*_TABLES, 'studies')):
        return {}
    if meta['outcomes']:
        meta['schema'] = OUTCOME_FORMAT
    else:
        del meta['outcomes']
    if meta['routes']:
        meta['schema'] = ROUTE_FORMAT
    else:
        del meta['routes']
    if meta['comparisons']:
        meta['schema'] = PAIR_FORMAT
    else:
        del meta['comparisons']
    if meta['roundtables']:
        meta['schema'] = TABLE_FORMAT
    else:
        del meta['roundtables']
    if meta['reports']:
        meta['schema'] = _report_format(meta['reports'])
    else:
        del meta['reports']
    if not meta['records']:
        del meta['records']
    members[INDEX] = _encode(meta)
    return members


def snapshot(base, *, practice):
    """Read all revisions under the desk lock and all tables in one read transaction."""
    _check(type(practice) is bool and base == (desk.DATA / '练习区' if practice else desk.DATA)
           and not desk.DATA.is_symlink(), '书库资料区不匹配。')
    with desk.LOCK:
        members = _snapshot(base, practice)
    if members:
        _validated(members, practice)
    return members


def _chapters(meta, members, paths):
    # Many short lines can expand a small ZIP into millions of Python objects.
    # Parse and verify every source, retaining only chapters used by saved anchors.
    needed = {(row['version'], row['chapter']) for key in ('marks', 'records')
              for row in meta.get(key, []) if row['version'] is not None}
    needed.update((row['version'], row['anchor']['chapter']) for row in meta['positions'])
    for row in meta.get('records', []) + meta.get('outcomes', []) + meta.get('reports', []):
        needed.update((row['version'], a['chapter']) for a in row['payload'].get('anchors', []))
    for row in meta.get('reports', []):
        for h in row['payload']['history']:
            needed.update((row['version'], v['anchor']['chapter']) for v in h.get('evidence', []))
    for row in meta.get('routes', []):
        for s in row['payload']['stops']:
            a = s['anchor']
            needed.add((a['version'],a['chapter']))
    for row in meta.get('comparisons', []):
        for e in row['payload']['history']:
            for i,v in enumerate((row['first'],row['second'])):
                needed.add((v,e['positions'][i]['chapter']))
                needed.update((v,a['chapter']) for a in e['anchors'][i])
    for row in meta.get('roundtables', []):
        for e in row['payload']['history']:
            for group in e['anchors']:
                needed.update((a['version'], a['chapter']) for a in group)
    editions, titles, fingerprints = {}, {}, set()
    for item in meta['editions']:
        _check(isinstance(item, dict) and set(item) == set(_TABLES['editions']))
        book, version = desk.ident(item['book']), desk.ident(item['version'])
        _check(version not in editions and _positive(item['rev']) and type(item['archived']) is int
               and item['archived'] == (item['rev']-1) % 2)
        raw = members[paths[version]]
        text = base64.b64encode(raw).decode('ascii') if item['format'] in lib.BINARY else raw.decode('utf-8')
        fields, _, sections = lib._prepare(dict({k:item[k] for k in lib._FIELDS - {'book','text'}},
                                                synthetic=True, text=text))
        _check(_encode(fields) == _encode({k:item[k] for k in fields})
               and titles.setdefault(book, item['title']) == item['title']
               and item['fingerprint'] not in fingerprints, '书目与原件不符或版本重复。')
        fingerprints.add(item['fingerprint'])
        offset = 0
        chapters = {}
        for section in sections:
            if (version, section['chapter']) in needed:
                chapters[section['chapter']] = (lib._chapter(item, section), offset)
            offset += len(section['lines'])
        editions[version] = chapters
    _check(set(members) == {INDEX, *paths.values()})
    return editions


def _validate(members, practice):
    _check(type(practice) is bool and INDEX in members and len(members) <= MAX_FILES
           and all(isinstance(v, bytes) and 0 < len(v) <= limit(k) for k,v in members.items())
           and sum(map(len, members.values())) <= MAX_BYTES)
    meta = _decode(members[INDEX])
    _check(isinstance(meta, dict) and set(meta) | {'records','outcomes','routes','comparisons','roundtables','reports'} == {'schema','practice','studies', *_TABLES}
           and type(meta['schema']) is int and meta['schema'] in (FORMAT, EPUB_FORMAT, PDF_FORMAT, OUTCOME_FORMAT, ROUTE_FORMAT, PAIR_FORMAT, TABLE_FORMAT, REPORT_FORMAT, EVIDENCE_FORMAT)
           and all(isinstance(meta.get(k, []), list) for k in _TABLES), '书库备份版本不兼容或缺少记录。')
    _check(meta['practice'] is practice, '备份与当前资料区不匹配。')
    _check(len(meta['sources']) == len(meta['editions']) == len(members)-1)
    paths = {item['version']:_source(item['version'], item['format']) for item in meta['editions']}
    _check('outcomes' not in meta or meta['outcomes'])
    _check('routes' not in meta or meta['routes'])
    _check('comparisons' not in meta or meta['comparisons'])
    _check('roundtables' not in meta or meta['roundtables'])
    _check('reports' not in meta or meta['reports'])
    _check(meta['schema'] == (_report_format(meta['reports']) if meta.get('reports') else
                              TABLE_FORMAT if meta.get('roundtables') else PAIR_FORMAT if meta.get('comparisons') else
                              ROUTE_FORMAT if meta.get('routes') else OUTCOME_FORMAT if meta.get('outcomes') else PDF_FORMAT if any(k.endswith('.pdf') for k in paths.values()) else
                              EPUB_FORMAT if any(k.endswith('.epub') for k in paths.values()) else FORMAT))
    seen = set()
    for row in meta['sources']:
        _check(isinstance(row, dict))
        version = desk.ident(row.get('version'))
        raw = members.get(paths[version])
        _check(raw and version not in seen and _positive(row.get('size'))
               and row == dict(version=version, size=len(raw), digest=lib._digest(raw)),
               '原件长度或摘要不匹配。')
        seen.add(version)
    editions = _chapters(meta, members, paths)
    ids, spans, positions = set(), set(), set()
    for table in ('marks', 'positions'):
        for row in meta[table]:
            _check(isinstance(row, dict) and set(row) == set(_TABLES[table])
                   and _positive(row['rev']) and _positive(row['updated']))
            version = desk.ident(row['version'])
            mark = table == 'marks'
            chapter = row['chapter'] if mark else row['anchor']['chapter']
            source, offset = editions[version][chapter]
            if mark:
                key, kind = desk.ident(row['id']), row['kind']
                _check(key not in ids and (kind in ('highlight','bookmark') or
                       (kind=='pageNote' and source.kind=='pdf'))
                       and lib._annotation(row, kind)[0] == row['thought'])
                lib._spans(source, row['anchors'], kind != 'highlight')
                span = (kind, _encode(row['anchors']))
                _check(span not in spans)
                ids.add(key)
                spans.add(span)
            else:
                ordinal = lib._spans(source, [row['anchor']], True)[0]['ordinal']
                _check(version not in positions and _positive(row['ordinal']) and _positive(row['position'])
                       and row['ordinal'] == ordinal and row['position'] == ordinal + offset)
                positions.add(version)
    notes = maps = 0
    for row in meta.get('records', []):
        _check(isinstance(row, dict) and set(row) == set(_TABLES['records'])
               and _positive(row['updated']) and desk.ident(row['id']) not in ids)
        ids.add(row['id'])
        if row['version'] is None:
            _check(practice and row['chapter'] == SAMPLE.chapter)
            source = SAMPLE
        else:
            source, _ = editions[row['version']][row['chapter']]
        chapters = {}
        if row['version'] is not None:
            chapters = {a['chapter']:editions[row['version']][a['chapter']][0]
                        for a in row['payload'].get('anchors', [])}
        records.validate(source, row['payload'], chapters=chapters)
        if 'text' in row['payload']:
            notes += 1
        else:
            maps += 1
    journals = meta.get('outcomes', [])
    if journals:
        from . import outcomes
        links = {r['id']:r for r in meta.get('records', [])}
        for row in journals:
            _check(isinstance(row, dict) and set(row) == set(_TABLES['outcomes'])
                   and desk.ident(row['id']) not in ids and _positive(row['rev']))
            ids.add(row['id'])
            chapters = {k:v[0] for k,v in editions[row['version']].items()}
            outcomes.validate(row, chapters)
            linked = links.get(row['payload']['mapId'])
            if linked:
                _check(linked['version'] == row['version'] and
                       linked['payload']['anchors'] == row['payload']['anchors'])
    plans = meta.get('routes',[])
    if plans:
        from . import routes
        chapters = {(v,k):source for v,sections in editions.items() for k,(source,_) in sections.items()}
        for row in plans:
            _check(isinstance(row,dict) and set(row)==set(_TABLES['routes']) and
                   desk.ident(row['id']) not in ids and _positive(row['rev']) and
                   _positive(row['updated']) and row['updated']<253402128000000000)
            ids.add(row['id'])
            routes.validate(row,chapters)
    pairs = meta.get('comparisons',[])
    if pairs:
        from . import comparison
        chapters = {(v,k):source for v,sections in editions.items() for k,(source,_) in sections.items()}
        for row in pairs:
            _check(isinstance(row,dict) and set(row)==set(_TABLES['comparisons']) and
                   desk.ident(row['id']) not in ids and _positive(row['rev']) and _positive(row['updated']))
            ids.add(row['id'])
            comparison.validate(row,chapters)
    tables = meta.get('roundtables', [])
    if tables:
        from . import roundtable
        chapters = {(v,k):source for v,sections in editions.items() for k,(source,_) in sections.items()}
        for row in tables:
            _check(isinstance(row, dict) and set(row) == set(_TABLES['roundtables']) and
                   desk.ident(row['id']) not in ids and _positive(row['rev']) and _positive(row['updated']))
            ids.add(row['id'])
            roundtable.validate(row, chapters)
    saved = meta.get('reports', [])
    if saved:
        from . import reports
        for row in saved:
            _check(isinstance(row, dict) and set(row) == set(_TABLES['reports'])
                   and desk.ident(row['id']) not in ids and _positive(row['rev']))
            ids.add(row['id'])
            chapters = {k: v[0] for k, v in editions[row['version']].items()}
            reports.validate(row, chapters)
    studies = _validate_studies(meta['studies'], practice)
    counts = dict(maps=maps, notes=notes, versions=len(editions), archived=sum(e['archived'] for e in meta['editions']),
                  highlights=sum(r['kind']=='highlight' for r in meta['marks']),
                  thoughts=sum(bool(r['thought']) for r in meta['marks']),
                  bookmarks=sum(r['kind']=='bookmark' for r in meta['marks']),
                  progress=len(positions), studies=studies, revisions=len(meta['studies']))
    if journals:
        counts.update(outcomes=len(journals), plans=sum(bool(r['due']) for r in journals),
                      entries=sum(len(r['payload']['history']) for r in journals),
                      recalls=sum(e['kind']=='recall' for r in journals for e in r['payload']['history']))
    if plans:
        counts['routes'] = len(plans)
    if pairs:
        counts.update(comparisons=len(pairs),pairRevisions=sum(p['rev'] for p in pairs))
    if tables:
        counts.update(roundtables=len(tables), tableRevisions=sum(r['rev'] for r in tables))
    if saved:
        counts.update(reports=len(saved), reportRevisions=sum(r['rev'] for r in saved))
    _check(any(counts.values()) and _encode(meta) == members[INDEX])
    return meta, counts


def _validated(members, practice):
    try:
        return _validate(members, practice)
    except (KeyError, IndexError, AttributeError, TypeError, RecursionError, UnicodeError, OverflowError):
        raise ValueError(_INVALID) from None


def read_members(archive, entries, *, practice):
    """Call after checking the outer ZIP inventory. Ignore unrelated scenes."""
    files = [f for f in archive.infolist() if f.filename.startswith('书籍/')]
    expected = {k for k in entries if k.startswith('书籍/')}
    _check(len(files) == len(expected) <= MAX_FILES and {f.filename for f in files} == expected
           and sum(f.file_size for f in files) <= MAX_BYTES)
    members = {}
    for info in files:
        name = info.filename
        _check(info.orig_filename == name and 0 < info.file_size <= limit(name)
               and (info.external_attr >> 16) & 0o170000 in (0, 0o100000)
               and not info.flag_bits & 1)
        raw = archive.read(info)
        _check(len(raw) == info.file_size and lib._digest(raw) == entries[name],
               '书库备份与清单不符。')
        members[name] = raw
    if members:
        _validated(members, practice)
    return members


def _rebuild(folder, members, meta):
    if meta['editions'] or meta.get('records'):
        paths = {item['version']:_source(item['version'], item['format']) for item in meta['editions']}
        path = lib._file(folder)
        with lib._connect(path, True) as db:
            if meta.get('records'):
                records.ensure(db)
            if meta.get('outcomes'):
                from . import outcomes
                outcomes.ensure(db)
            if meta.get('routes'):
                from . import routes
                routes.ensure(db)
            if meta.get('comparisons'):
                from . import comparison
                comparison.ensure(db)
            if meta.get('roundtables'):
                from . import roundtable
                roundtable.ensure(db)
            if meta.get('reports'):
                from . import reports
                reports.ensure(db)
                if meta['schema'] == EVIDENCE_FORMAT:
                    db.execute('PRAGMA user_version=9')
            for table, columns in _TABLES.items():
                sql = f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})"
                for item in meta.get(table, []):
                    row = dict(item)
                    if table == 'sources':
                        row['original'] = members[paths[row['version']]]
                    if table in ('records','outcomes','routes','comparisons','roundtables','reports'):
                        row['payload'] = json.dumps(row['payload'], ensure_ascii=False)
                    if table == 'marks':
                        row['anchors'] = json.dumps(row['anchors'], sort_keys=True)
                    if table == 'positions':
                        row['anchor'] = json.dumps(row['anchor'])
                    db.execute(sql, tuple(row[k] for k in columns))
            _check_db(db)
        path.chmod(0o600)
    for item in meta['studies']:
        path = folder / '书籍' / '练习研读' / SAMPLE.revision / desk.ident(item['id'])
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (path / f"{item['rev']:06d}.json").open('xb') as out:
            out.write(_encode(item))
            out.flush()
            os.fsync(out.fileno())


def restore(folder, members, *, practice):
    """Publish only a complete, verified new 书籍 directory. Never merge into a live DB."""
    if not members:
        return None  # legacy whole-app ZIP without a book section
    meta, counts = _validated(members, practice)
    folder = Path(folder)
    _check(not folder.is_symlink() and folder.is_dir(), '请使用已创建的恢复目录。')
    target = folder / '书籍'
    conflict = '目标已有书库，已停止恢复，原资料未修改。'
    _check(not target.exists() and not target.is_symlink(), conflict)
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        stage = Path(temp)
        (stage / '书籍').mkdir(mode=0o700)
        _rebuild(stage, members, meta)
        _check(_snapshot(stage, practice) == members, '恢复后复核失败，原书库未修改。')
        with desk.LOCK:
            _check(not target.exists() and not target.is_symlink(), conflict)
            os.rename(stage / '书籍', target)
    return counts
