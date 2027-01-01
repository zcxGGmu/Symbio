"""R05 local editions. Import previews are stateless. An edition and its
unaltered UTF-8, EPUB or PDF source are committed in one SQLite transaction, per zone.
No file paths, HTML rendering, model calls or shared task storage here.
"""
from contextlib import closing, contextmanager
import hashlib
import json
import re
import sqlite3
import time

import desk
from . import epub, pdf


SCHEMA = 9
PARSER = 1
BYTE_LIMIT = 224 * 1024
PAPER = ('excerpt', 'retelling')
BINARY = {'epub':epub, 'pdf':pdf}
FORMATS = ('txt', 'md', *BINARY) + PAPER
_BASE = {'op', 'scene', 'practice'}
_FIELDS = {'title', 'author', 'translator', 'edition', 'format', 'heading', 'page', 'text', 'book'}
_HEADING = re.compile(r'^(?:第[〇零一二三四五六七八九十百千万两\d]+[章回节卷部篇]|chapter\s+\d+\b)', re.I)
_MARKDOWN = re.compile(r'^ {0,3}#{1,6}[ \t]+(.+?)\s*$')
_CONTROL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]')
_META = """book, version, title, author, translator, edition, format, heading, page,
           sectionCount, paragraphCount, characters, fingerprint, parser, archived, rev"""


def _check(test, message='请核对书籍版本和资料区。'):
    if not test:
        raise ValueError(message)


def _path(d):
    practice = d.get('practice')
    base = desk.root()
    _check(d.get('scene') == 'read' and type(practice) is bool
           and base == (desk.DATA / '练习区' if practice else desk.DATA))
    return _file(base)


def _file(base):
    path = base / '书籍' / 'library.sqlite3'
    for item in (base, path.parent, path, *(path.with_name(path.name+s)
                                          for s in ('-journal', '-shm', '-wal'))):
        _check(not item.is_symlink(), '书库路径异常，未打开。')
    return path


@contextmanager
def _database(d, write=False):
    with _connect(_path(d), write) as db:
        yield db


@contextmanager
def _connect(path, write=False):
    if not write and not path.exists():
        yield None
        return
    try:
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
        location = path if write else path.absolute().as_uri() + '?mode=ro'
        with closing(sqlite3.connect(location, uri=not write)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute('PRAGMA foreign_keys=ON')
            db.execute('PRAGMA secure_delete=ON')
            db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            schema = db.execute('PRAGMA user_version').fetchone()[0]
            if not schema and not db.execute('SELECT 1 FROM sqlite_master').fetchone():
                if not write:
                    yield None
                    return
                db.execute("""CREATE TABLE editions(
                  book TEXT NOT NULL, version TEXT PRIMARY KEY, title TEXT NOT NULL,
                  author TEXT, translator TEXT, edition TEXT, format TEXT, heading TEXT, page TEXT,
                  sectionCount INTEGER, paragraphCount INTEGER, characters INTEGER,
                  fingerprint TEXT UNIQUE NOT NULL, parser INTEGER NOT NULL,
                  archived INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1)""")
                db.execute("""CREATE TABLE sources(
                  version TEXT PRIMARY KEY REFERENCES editions(version) ON DELETE CASCADE,
                  original BLOB NOT NULL, digest TEXT NOT NULL)""")
                schema = 1
            if schema == 1 and write:
                _upgrade(db)
            else:
                _check(schema in (1, 2, 3, 4, 5, 6, 7, 8, SCHEMA), '书库格式不兼容，请保留原库并检查版本。')
            yield db
    except (sqlite3.Error, OSError):
        raise ValueError('本地书库暂时不可用，请检查存储空间和书库文件。') from None


# R06. Leave schema 1 untouched on reads. Create both tables and advance
# user_version within the caller's write transaction (including its first edit).
def _upgrade(db):
    db.execute("""CREATE TABLE marks(
      id TEXT PRIMARY KEY, version TEXT NOT NULL REFERENCES editions(version) ON DELETE CASCADE,
      chapter TEXT NOT NULL, kind TEXT NOT NULL, anchors TEXT NOT NULL, color TEXT NOT NULL,
      thought TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL,
      UNIQUE(version,chapter,kind,anchors))""")
    db.execute("""CREATE TABLE positions(
      version TEXT PRIMARY KEY REFERENCES editions(version) ON DELETE CASCADE,
      anchor TEXT NOT NULL, ordinal INTEGER NOT NULL, position INTEGER NOT NULL,
      rev INTEGER NOT NULL, updated INTEGER NOT NULL)""")
    db.execute('PRAGMA user_version=2')


def _records_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 3


def _outcomes_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 4


def _routes_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 5


def _reports_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 8


def _tables_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 7


def _pairs_ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 6


def _ready(db):
    return db is not None and db.execute('PRAGMA user_version').fetchone()[0] >= 2


def _position(row):
    return dict(dict(row), anchor=json.loads(row['anchor']))


def _mark(row):
    return dict(dict(row), anchors=json.loads(row['anchors']))


def _summary(db, version, sections=None):
    if not _ready(db):
        return dict(marks=[], progress=None)
    marks = db.execute('SELECT * FROM marks WHERE version=? ORDER BY updated DESC', (version,))
    pos = db.execute('SELECT * FROM positions WHERE version=?', (version,)).fetchone()
    items = [_mark(m) for m in marks]
    if sections:
        by_chapter = {c['chapter']: c['lines'] for c in sections}
        for m in items:
            a = m['anchors'][0]
            line = by_chapter[m['chapter']][int(a['block'][1:])-1]
            m['snippet'] = line[a['start']:a['end']][:100]
    return dict(marks=items, progress=_position(pos) if pos else None)


def _spans(source, anchors, whole=False):
    from . import _resolve
    _check(isinstance(anchors, list) and 1 <= len(anchors) <= (1 if whole else 6),
           '请在本节内选取连续的文字，最多跨 6 段。')
    rows = list(source.rows([k for k, _ in source.blocks]))
    picked = []
    for anchor in anchors:
        if whole and source.kind == 'pdf':
            # Page notes, bookmarks and progress need no text layer.
            match = next((r for r in rows if anchor == r['anchor']), None)
            _check(match and all(type(anchor[k]) is int for k in ('page','start','end')))
            return [match]
        row = _resolve(rows, anchor)
        if whole:
            _check(row['anchor'] == anchor, '请按段记录阅读位置。')
        if picked:
            last = picked[-1]
            _check(row['ordinal'] == last['ordinal']+1 and anchor['start'] == 0
                   and last['anchor']['end'] == len(rows[last['ordinal']-1]['text']),
                   '跨段划线必须连续。')
        picked.append(dict(row, anchor=anchor, text=row['text'][anchor['start']:anchor['end']]))
    _check(any(p['text'].strip() for p in picked) and sum(len(p['text']) for p in picked) <= 4000,
           '请选取 1 至 4,000 字有效文字。')
    return picked


def _save_mark(db, source, d, rev, now):
    kind = d.get('kind')
    _check(kind in ('highlight', 'bookmark') or (source.kind=='pdf' and kind=='pageNote'))
    picked = _spans(source, d.get('anchors'), kind != 'highlight')
    anchors = json.dumps([p['anchor'] for p in picked], sort_keys=True)
    thought, color = _annotation(d, kind)
    values = (source.version, source.chapter, kind, anchors)
    prior = db.execute('SELECT id,rev FROM marks WHERE version=? AND chapter=? AND kind=? AND anchors=?',
                       values).fetchone()
    conflict = '这条记录已经变化，请保留输入并重新打开本节。'
    if rev == 0:
        _check(not prior and 'id' not in d, conflict)
        key = desk.uid()
        db.execute('INSERT INTO marks VALUES(?,?,?,?,?,?,?,?,?)',
                   (key, *values, color, thought, 1, now))
    else:
        key = desk.ident(d.get('id'))
        _check(prior and (prior['id'], prior['rev']) == (key, rev), conflict)
        db.execute('UPDATE marks SET color=?,thought=?,rev=rev+1,updated=? WHERE id=?',
                   (color, thought, now, key))
    mark = _mark(db.execute('SELECT * FROM marks WHERE id=?', (key,)).fetchone())
    return dict(mark=dict(mark, snippet=picked[0]['text'][:100]))


def _annotation(d, kind):
    thought = d.get('thought', '')
    color = d.get('color', 'amber')
    _check(isinstance(thought, str) and len(thought) <= 1200 and not _CONTROL.search(thought)
           and color in ('amber', 'jade', 'rose') and (kind == 'highlight' or (kind=='bookmark' and not thought) or
           (kind=='pageNote' and thought.strip())),
           '请核对划线颜色和想法，最多 1,200 字。')
    return thought.strip(), color


def reading(d):
    with _database(d, True) as db:
        item, sections = _read(db, d.get('book'), d.get('version'))
        section = next((s for s in sections if s['chapter'] == d.get('chapter')), None)
        _check(section and type(d.get('editionRev')) is int and item['rev'] == d['editionRev'],
               '版本状态已变化，请重新打开本书。')
        source = _chapter(item, section)
        rev = d.get('rev')
        _check(source.revision == d.get('revision') and type(rev) is int and rev >= 0)
        now = time.time_ns() // 1000
        if d['op'] == 'bookMarkSave':
            result = _save_mark(db, source, d, rev, now)
        elif d['op'] == 'bookMarkRemove':
            key = desk.ident(d.get('id'))
            cur = db.execute('DELETE FROM marks WHERE version=? AND chapter=? AND id=? AND rev=?',
                             (source.version, source.chapter, key, rev))
            _check(cur.rowcount == 1, '记录已经变化，请重新打开本节。')
            result = dict(removed=key)
        else:
            row = _spans(source, [d.get('anchor')], True)[0]
            previous = db.execute('SELECT rev FROM positions WHERE version=?', (source.version,)).fetchone()
            _check(rev == (previous[0] if previous else 0), '续读位置在别处已更新，请重新打开本书。')
            position = sum(len(c['lines']) for c in sections[:sections.index(section)]) + row['ordinal']
            db.execute('INSERT OR REPLACE INTO positions VALUES(?,?,?,?,?,?)',
                       (source.version, json.dumps(row['anchor']), row['ordinal'], position, rev+1, now))
            result = dict(progress=_position(db.execute(
                'SELECT * FROM positions WHERE version=?', (source.version,)).fetchone()))
        return dict(source.identity(), **result)



def _meta(row):
    return dict(row, archived=bool(row['archived']))


def shelf(d):
    with _database(d) as db:
        rows = [] if db is None else db.execute(f'SELECT {_META} FROM editions ORDER BY rowid DESC')
        positions = db.execute('SELECT * FROM positions') if _ready(db) else ()
        result = dict(items=[_meta(row) for row in rows],
                      positions={r['version']: _position(r) for r in positions})
        if _outcomes_ready(db):
            result['dueCount'] = db.execute("""SELECT COUNT(*) FROM outcomes JOIN editions USING(version)
                WHERE archived=0 AND due!='' AND due<=date('now','localtime')""").fetchone()[0]
        return result


def _thoughts(db):
    """Reader-authored thoughts only. Never load source text, anchors or a generated map."""
    if _ready(db):
        yield from db.execute("""SELECT e.book,e.version,e.title,e.edition,e.rev AS editionRev,
            m.chapter,m.id,m.rev,m.thought,m.updated FROM marks m JOIN editions e USING(version)
            WHERE e.archived=0 AND m.kind IN ('highlight','pageNote') AND trim(m.thought)<>''
            ORDER BY m.updated DESC,m.rowid DESC""")


def find_thoughts(d, *, today=False):
    _check(set(d) == (_BASE if today else _BASE | {'q'}))
    query = [] if today else _text(d, 'q', 160, required=True).casefold().split()
    day = time.localtime()[:3]
    rows = []
    with _database(d) as db:
        for row in _thoughts(db):
            if today and time.localtime(row['updated']//1000000)[:3] != day:
                continue
            body = (row['title']+' '+row['thought']).casefold()
            if all(term in body for term in query):
                if len(rows) == 40:
                    return dict(items=rows, more=True)
                text = row['thought']
                start = 0 if today else max(0, text.casefold().find(query[0])-26)
                snippet = ('…' if start else '')+text[start:start+126]+('…' if start+126 < len(text) else '')
                rows.append(dict({k:row[k] for k in row.keys() if k!='thought'}, snippet=snippet))
    return dict(items=rows, more=False)


def _text(d, name, size, required=False):
    value = d.get(name, '')
    _check(isinstance(value, str) and len(value) <= size and (not required or value.strip())
           and not _CONTROL.search(value) and '\n' not in value and '\r' not in value,
           '请核对书名、版次和书目信息的长度。')
    return value.strip()


def _parse(text, fmt, heading):
    """Split without interpreting markup. Offsets always refer to original blocks.
    Bound each view even for books with no headings or extremely long lines.
    """
    sections, rows = [], []
    name = heading or ('手录片段' if fmt in PAPER else '正文')
    part = 1

    def flush():
        nonlocal rows, part
        if rows:
            label = name if part == 1 else f'{name} · {part}'
            sections.append(dict(chapter=f'c{len(sections)+1}', heading=label, lines=rows))
            rows = []
            part += 1

    for line in text.removeprefix('\ufeff').replace('\r\n', '\n').replace('\r', '\n').split('\n'):
        if not line.strip():
            continue
        md = _MARKDOWN.match(line) if fmt == 'md' and len(line) <= 100 else None
        if md or (fmt == 'txt' and len(line) <= 90 and _HEADING.match(line.strip())):
            flush()
            name = md.group(1).strip() if md else line.strip()
            part = 1
        # Include headings as addressable original lines too.
        for start in range(0, len(line), 1600):
            if len(rows) == 48:
                flush()
            rows.append(line[start:start+1600])
    flush()
    _check(0 < len(sections) <= 640 and sum(len(c['lines']) for c in sections) <= 15000,
           '没有可读正文或分段过多，请选取较短的章节。')
    return sections


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _stamp(data):
    return _digest(json.dumps(data, sort_keys=True, ensure_ascii=False).encode())


def _prepare(d):
    _check(not set(d) - _BASE - _FIELDS - {'confirmation', 'synthetic'}, '请只提交书目和文本。')
    _check(d.get('synthetic') is True, '试用书库仅限合成材料，请先确认材料来源。')
    fmt, text = d.get('format'), d.get('text')
    _check(fmt in FORMATS and isinstance(text, str) and not _CONTROL.search(text),
           '请提供 UTF-8 纯文本、Markdown 或纸书短摘。')
    fields = dict(title=_text(d, 'title', 100, True), author=_text(d, 'author', 60),
                  translator=_text(d, 'translator', 60), edition=_text(d, 'edition', 60, True),
                  format=fmt, heading=_text(d, 'heading', 80), page=_text(d, 'page', 24))
    _check(fmt in PAPER or not (fields['heading'] or fields['page']))
    if fmt in BINARY:
        raw = BINARY[fmt].decode(text)
        result = BINARY[fmt].parse(raw)
        sections = result['sections']
        fields.update(sectionCount=len(sections), paragraphCount=sum(len(c['lines']) for c in sections),
                      characters=result['characters'], fingerprint=_digest(raw), parser=PARSER)
        return fields, raw, sections
    raw = text.encode()
    _check(len(raw) <= BYTE_LIMIT and (fmt not in PAPER or len(text) <= 4000),
           '文本上限为 224 KiB，纸书短摘限 4,000 字。')
    sections = _parse(text, fmt, fields['heading'])
    normalized = text.removeprefix('\ufeff').replace('\r\n', '\n').replace('\r', '\n')
    # Identical notes on different paper sources are distinct reader entries.
    fingerprint = _stamp([fields if fmt in PAPER else 'file', normalized])
    fields.update(sectionCount=len(sections), paragraphCount=sum(len(c['lines']) for c in sections),
                  characters=len(normalized), fingerprint=fingerprint, parser=PARSER)
    return fields, raw, sections


def ingest(d):
    write = d['op'] == 'bookImport'
    fields, raw, sections = _prepare(d)
    book = desk.ident(d['book']) if 'book' in d else None
    digest = _digest(raw)
    confirmation = _stamp([d['practice'], book, fields, digest])
    if write:
        _check(confirmation == d.get('confirmation'), '内容已变动，请重新预览。')
    with _database(d, write) as db:
        if book:
            existing = db and db.execute('SELECT title FROM editions WHERE book=?', (book,)).fetchone()
            _check(existing and existing['title'] == fields['title'], '原书已变化，请重新选择。')
        duplicate = db and db.execute(f'SELECT {_META} FROM editions WHERE fingerprint=?',
                                      (fields['fingerprint'],)).fetchone()
        if duplicate:
            return dict(duplicate=_meta(duplicate))
        if not write:
            first = sections[0]
            return dict(confirmation=confirmation, item=fields, first=first['heading'],
                        sample='\n'.join(first['lines'][:4])[:420])
        item = dict(fields, book=book or desk.uid(), version=desk.uid(), archived=False, rev=1)
        keys = ','.join(item)
        db.execute(f"INSERT INTO editions({keys}) VALUES({','.join('?' for _ in item)})",
                   tuple(item.values()))
        db.execute('INSERT INTO sources VALUES(?,?,?)', (item['version'], raw, digest))
        return dict(item=item)


def _edition(db, book, version):
    row = db and db.execute(f'SELECT {_META} FROM editions WHERE book=? AND version=?',
                            (desk.ident(book), desk.ident(version))).fetchone()
    _check(row, '未找到指定的书籍版本。')
    return _meta(row)


def original(db, book, version):
    item = _edition(db, book, version)
    _check(not item['archived'], '此版本已归档，请先恢复在读。')
    source = db.execute('SELECT original,digest FROM sources WHERE version=?', (version,)).fetchone()
    _check(source and item['parser'] == PARSER and _digest(source['original']) == source['digest'],
           '本地原件或解析版本已变化，请保留原库并重新核对。')
    return item, source['original']


def _read(db, book, version, *, layout=False):
    item, raw = original(db, book, version)
    return item, _sections(item, raw, layout=layout)


def _sections(item, raw, *, layout=False):
    if item['format'] == 'pdf':
        return pdf.parse(raw, layout=layout)['sections']
    if item['format'] == 'epub':
        return epub.parse(raw)['sections']
    return _parse(raw.decode(), item['format'], item['heading'])


def _chapter(item, section):
    from . import Chapter
    blocks = tuple((f'p{i}', line) for i, line in enumerate(section['lines'], 1))
    return Chapter(item['book'], item['version'], section['chapter'], blocks,
                   item['format'], item['rev'])


def selected_chapters(item, sections, anchors):
    ids = {a['chapter'] for a in anchors}
    return {s['chapter']:_chapter(item,s) for s in sections if s['chapter'] in ids}


def chapter(d):
    with _database(d) as db:
        opened = d.get('op') == 'bookOpen' and 'scope' not in d
        item, sections = _read(db, d.get('book'), d.get('version'), layout=opened)
        # Scoped material lookups and AI calls never fetch personal annotations.
        extra = _summary(db, item['version'], sections) if d.get('op') == 'bookOpen' and 'scope' not in d else {}
    section = next((c for c in sections if c['chapter'] == d.get('chapter')), None)
    _check(section, '未找到这一章。')
    index = [dict(chapter=c['chapter'], heading=c['heading']) for c in sections]
    if opened:
        extra.update({key:section[key] for key in ('layout','sheets') if key in section})
    return _chapter(item, section), dict(item=item, title=item['title'], edition=item['edition'],
                                         heading=section['heading'], contents=index, **extra)


def plates(sections, rows):
    """First illustration per selected section, for local orientation only."""
    ids = {r['anchor']['chapter'] for r in rows}
    images = {}
    for section in sections:
        if section['chapter'] in ids:
            for block in section.get('layout', ()):
                if block['role'] == 'image':
                    images[section['chapter']] = block['src']
                    break
    return images


def epub_clues(d):
    """One text candidate per section, with a local illustration. No annotations or model calls."""
    _check(set(d) == _BASE | {'book','version','editionRev','question'})
    question = _text(d, 'question', 160)
    with _database(d) as db:
        item, sections = _read(db, d['book'], d['version'])
    _check(item['format'] == 'epub' and type(d['editionRev']) is int and item['rev']==d['editionRev'])
    def pairs(text):
        return {text[i:i+2] for i in range(len(text)-1) if text[i:i+2].isalnum()}
    terms = pairs(question.lower()) - {'什么','怎么','哪些','如何','是否','一个','这个'}
    candidates = []
    for index, section in enumerate(sections):
        best = None
        for block in section['layout']:
            if block['role'] not in ('body','quote','list'):
                continue
            i = block['ordinal']
            text = section['lines'][i-1]
            if len(text) < 2:
                continue
            hit = len(terms & pairs(text.lower())) if terms else 0
            score = (hit, int(len(text) >= 12), -i)
            if best is None or best[0] < score:
                best = (score, i)
        if best:
            candidates.append((-best[0][0], index, best[1]))
    top = sorted(candidates)[:3]
    rows = []
    for _, index, i in top:
        source = _chapter(item, sections[index])
        row = next(source.rows([f'p{i}']))
        rows.append(row)
    while sum(len(r['text']) for r in rows) > 4000:
        rows.pop()
    rows.sort(key=lambda r:int(r['anchor']['chapter'][1:]))
    return dict(book=item['book'], version=item['version'], editionRev=item['rev'], paragraphs=rows,
                plates=plates(sections, rows), matched=sum(n < 0 for n,_,_ in top[:len(rows)]))


# Optional derived cache, independent of the logical book schema and backups.
_INDEX_COLUMNS = ('version', 'seq', 'mask', 'body', 'digest')


def _has_index(db):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='search_sections'").fetchone()


def _discard_index(db, version):
    if _has_index(db):
        db.execute('DELETE FROM search_sections WHERE version=?', (version,))


def relocate(d):
    """A suggestion only. Never inherit a page or silently attach ambiguous text."""
    from . import _resolve
    with _database(d) as db:
        old, sections = _read(db, d.get('book'), d.get('version'))
        target, other = _read(db, old['book'], d.get('target'))
    _check(old['version'] != target['version'])
    section = next((c for c in sections if c['chapter'] == d.get('chapter')), None)
    _check(section)
    source = _chapter(old, section)
    anchor = d.get('anchor')
    row = _resolve(source.rows([k for k, _ in source.blocks]), anchor)
    text = row['text']
    start, end = anchor['start'], anchor['end']
    excerpt = text[start:end]
    if 'retelling' in (old['format'], target['format']):
        return dict(status='manual')
    candidates = []
    for c in other:
        for i, line in enumerate(c['lines']):
            pos = line.find(excerpt)
            if pos < 0:
                continue
            if pos != line.rfind(excerpt):
                return dict(status='manual')
            candidates.append((c, i, pos))
            if len(candidates) > 1:
                return dict(status='manual')
    if not candidates:
        return dict(status='manual')
    c, i, pos = candidates[0]
    line = c['lines'][i]
    before, after = text[max(0, start-16):start], text[end:end+16]
    if not line[:pos].endswith(before) or not line[pos+len(excerpt):].startswith(after):
        return dict(status='manual')
    match = _chapter(target, c).anchor(i+1, f'p{i+1}', pos, pos+len(excerpt))
    return dict(status='unique', anchor=match, ordinal=i+1, heading=c['heading'])


def manage(d):
    op = d['op']
    with _database(d, op != 'bookDeletePreview') as db:
        item = _edition(db, d.get('book'), d.get('version'))
        rev, version = d.get('rev'), item['version']
        _check(type(rev) is int and rev == item['rev'], '版本状态已变化，请刷新书库。')
        if op == 'bookArchive':
            archived = d.get('archived')
            _check(type(archived) is bool and archived != item['archived'])
            _discard_index(db, version)
            db.execute('UPDATE editions SET archived=?,rev=rev+1 WHERE version=?', (archived, version))
            return dict(item=dict(item, archived=archived, rev=rev+1))
        _check(item['archived'], '请先归档这个版本。')
        remaining = db.execute('SELECT COUNT(*) FROM editions WHERE book=?', (item['book'],)).fetchone()[0]-1
        info = _summary(db, version)
        impact = dict(bookmarks=sum(m['kind'] == 'bookmark' for m in info['marks']),
                      highlights=sum(m['kind'] == 'highlight' for m in info['marks']),
                      thoughts=sum(bool(m['thought']) for m in info['marks']),
                      progress=bool(info['progress']))
        if _records_ready(db):
            count = db.execute('SELECT COUNT(*) FROM records WHERE version=?', (version,)).fetchone()[0]
            if count:
                impact['maps'] = count
        if _outcomes_ready(db):
            journals = list(db.execute('SELECT rev,due FROM outcomes WHERE version=?', (version,)))
            if journals:
                impact.update(outcomes=len(journals), plans=sum(bool(j['due']) for j in journals),
                              journalChanges=sum(j['rev'] for j in journals))
        if _routes_ready(db):
            count = db.execute('SELECT COUNT(*) FROM routes WHERE ? IN (first,second,third)', (version,)).fetchone()[0]
            if count:
                impact['routes'] = count
        if _pairs_ready(db):
            pairs = db.execute('SELECT COUNT(*),SUM(rev) FROM comparisons WHERE ? IN (first,second)',(version,)).fetchone()
            if pairs[0]:
                impact.update(comparisons=pairs[0],pairRevisions=pairs[1])
        if _tables_ready(db):
            tables = db.execute('SELECT COUNT(*),SUM(rev) FROM roundtables WHERE ? IN (first,second,third)',(version,)).fetchone()
            if tables[0]:
                impact.update(roundtables=tables[0],tableRevisions=tables[1])
        if _reports_ready(db):
            n, revisions = db.execute('SELECT COUNT(*),SUM(rev) FROM reports WHERE version=?', (version,)).fetchone()
            if n:
                impact.update(reports=n, reportRevisions=revisions)
        confirmation = _stamp(['delete', d['practice'], item, remaining, impact])
        if op == 'bookDeletePreview':
            return dict(item=item, remaining=remaining, impact=impact, confirmation=confirmation)
        _check(d.get('confirmation') == confirmation, '请重新核对删除范围。')
        db.execute('DELETE FROM editions WHERE version=?', (version,))
        return dict(deleted=version)
