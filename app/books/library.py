"""R05 local editions. Import previews are stateless. An edition and its
unaltered UTF-8 source are committed in one SQLite transaction, per zone.
No file paths, HTML rendering, model calls or shared task storage here.
"""
from contextlib import closing, contextmanager
import hashlib
import json
import re
import sqlite3

import desk


SCHEMA = 1
PARSER = 1
BYTE_LIMIT = 224 * 1024
PAPER = ('excerpt', 'retelling')
FORMATS = ('txt', 'md') + PAPER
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
    path = base / '书籍' / 'library.sqlite3'
    for item in (base, path.parent, path, *(path.with_name(path.name+s)
                                          for s in ('-journal', '-shm', '-wal'))):
        _check(not item.is_symlink(), '书库路径异常，未打开。')
    return path


@contextmanager
def _database(d, write=False):
    path = _path(d)
    if not write and not path.exists():
        yield None
        return
    try:
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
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
                db.execute(f'PRAGMA user_version={SCHEMA}')
            else:
                _check(schema == SCHEMA, '书库格式不兼容，请保留原库并检查版本。')
            yield db
    except (sqlite3.Error, OSError):
        raise ValueError('本地书库暂时不可用，请检查存储空间和书库文件。') from None


def _meta(row):
    return dict(row, archived=bool(row['archived']))


def shelf(d):
    with _database(d) as db:
        rows = [] if db is None else db.execute(f'SELECT {_META} FROM editions ORDER BY rowid DESC')
        return dict(items=[_meta(row) for row in rows])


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
    _check(d.get('synthetic') is True, '书库尚未接入备份，仅限合成样本试用。')
    fmt, text = d.get('format'), d.get('text')
    _check(fmt in FORMATS and isinstance(text, str) and not _CONTROL.search(text),
           '请提供 UTF-8 纯文本、Markdown 或纸书短摘。')
    raw = text.encode()
    _check(len(raw) <= BYTE_LIMIT and (fmt not in PAPER or len(text) <= 4000),
           '文本上限为 224 KiB，纸书短摘限 4,000 字。')
    fields = dict(title=_text(d, 'title', 100, True), author=_text(d, 'author', 60),
                  translator=_text(d, 'translator', 60), edition=_text(d, 'edition', 60, True),
                  format=fmt, heading=_text(d, 'heading', 80), page=_text(d, 'page', 24))
    _check(fmt in PAPER or not (fields['heading'] or fields['page']))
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


def _read(db, book, version):
    item = _edition(db, book, version)
    _check(not item['archived'], '此版本已归档，请先恢复在读。')
    source = db.execute('SELECT original,digest FROM sources WHERE version=?', (version,)).fetchone()
    _check(source and item['parser'] == PARSER and _digest(source['original']) == source['digest'],
           '本地原件或解析版本已变化，请保留原库并重新核对。')
    return item, _parse(source['original'].decode(), item['format'], item['heading'])


def _chapter(item, section):
    from . import Chapter
    blocks = tuple((f'p{i}', line) for i, line in enumerate(section['lines'], 1))
    return Chapter(item['book'], item['version'], section['chapter'], blocks,
                   item['format'], item['rev'])


def chapter(d):
    with _database(d) as db:
        item, sections = _read(db, d.get('book'), d.get('version'))
    section = next((c for c in sections if c['chapter'] == d.get('chapter')), None)
    _check(section, '未找到这一章。')
    index = [dict(chapter=c['chapter'], heading=c['heading']) for c in sections]
    return _chapter(item, section), dict(item=item, title=item['title'], edition=item['edition'],
                                         heading=section['heading'], contents=index)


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
    match = dict(_chapter(target, c).identity(), block=f'p{i+1}', start=pos, end=pos+len(excerpt))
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
            db.execute('UPDATE editions SET archived=?,rev=rev+1 WHERE version=?', (archived, version))
            return dict(item=dict(item, archived=archived, rev=rev+1))
        _check(item['archived'], '请先归档这个版本。')
        remaining = db.execute('SELECT COUNT(*) FROM editions WHERE book=?', (item['book'],)).fetchone()[0]-1
        confirmation = _stamp(['delete', d['practice'], item, remaining])
        if op == 'bookDeletePreview':
            return dict(item=item, remaining=remaining, confirmation=confirmation)
        _check(d.get('confirmation') == confirmation, '请重新核对删除范围。')
        db.execute('DELETE FROM editions WHERE version=?', (version,))
        return dict(deleted=version)
