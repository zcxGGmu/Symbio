"""Offline edition search. Only committed, verified sections can accelerate a query."""
import json

from . import library as lib

_BATCH = 48
_FORMAT = 1
_KEYS = lib._BASE | {'book', 'version', 'editionRev'}
_LOWER = str.maketrans('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')


def _source(db, d):
    item, raw = lib.original(db, d['book'], d['version'])
    lib._check(type(d['editionRev']) is int and item['rev'] == d['editionRev'],
               '版本状态已变化，请重新打开本书。')
    binding = lib._stamp([_FORMAT, d['practice'], item, lib._digest(raw)]).encode()
    return item, raw, binding


def _pairs(text):
    # ASCII folding keeps coordinates unchanged. Collisions only admit extra
    # candidates. Always resolve the actual text before returning any hit.
    text = text.translate(_LOWER)
    for a, b in zip(text, text[1:]):
        yield ord(a) * 1009 + ord(b)


def _mask(lines):
    size = 128
    while size < 8192 and size < sum(map(len, lines)):
        size *= 2
    bits = bytearray(size)
    for line in lines:
        for pair in _pairs(line):
            bits[(pair >> 3) % size] |= 1 << (pair & 7)
    return bytes(bits)


def _possible(bits, pairs):
    return all(bits[(n >> 3) % len(bits)] & (1 << (n & 7)) for n in pairs)


def _digest(binding, seq, mask, body):
    return lib._digest(binding + seq.to_bytes(4, 'big') + len(mask).to_bytes(4, 'big') + mask + body)


def _pack(version, binding, seq, section):
    mask = _mask(section['lines'])
    body = json.dumps([section['heading'], section['lines']], ensure_ascii=False,
                      separators=(',', ':')).encode()
    return version, seq, mask, body, _digest(binding, seq, mask, body)


def _status(item, done, damaged=False):
    total = item['sectionCount']
    state = ('repair' if damaged else 'ready' if done == total else 'partial' if done else 'empty')
    return dict(book=item['book'], version=item['version'], editionRev=item['rev'],
                done=done, total=total, state=state)


def _inspect(db, item, binding, accept=None):
    """Only a contiguous verified prefix is resumable. Do not search partial results."""
    done = 0
    candidates = []
    if not lib._has_index(db):
        return _status(item, 0), candidates
    rows = db.execute('SELECT seq,mask,body,digest FROM search_sections WHERE version=? ORDER BY seq',
                      (item['version'],))
    for seq, mask, body, digest in rows:
        if (seq != done + 1 or seq > item['sectionCount'] or not isinstance(mask, bytes)
                or not 128 <= len(mask) <= 8192 or not isinstance(body, bytes)
                or digest != _digest(binding, seq, mask, body)):
            return _status(item, done, True), []
        done = seq
        if accept and accept(seq, mask):
            heading, lines = json.loads(body)
            candidates.append(dict(chapter=f'c{seq}', heading=heading, lines=lines))
    return _status(item, done), candidates


def index(d):
    lib._check(set(d) == _KEYS)
    clear = d['op'] == 'bookIndexClear'
    with lib._database(d, clear) as db:
        item, raw, binding = _source(db, d)
        if clear:
            lib._discard_index(db, item['version'])
            return _status(item, 0)
        status, _ = _inspect(db, item, binding)
    if d['op'] == 'bookIndexStatus' or status['state'] == 'ready':
        return status

    # Parse outside the write transaction. No retained jobs, paths or credentials.
    sections = lib._sections(item, raw)
    lib._check(len(sections) == item['sectionCount'], '原书节数已变，请重新核对版本。')
    start = status['done']
    batch = [_pack(item['version'], binding, i, section)
             for i, section in enumerate(sections[start:start + _BATCH], start + 1)]
    with lib._database(d, True) as db:
        lib._check(_source(db, d)[2] == binding, '原书已变化，请重新打开。')
        current, _ = _inspect(db, item, binding)
        lib._check(current == status, '索引进度已变化，请刷新查找面板。')
        db.execute("""CREATE TABLE IF NOT EXISTS search_sections(
          version TEXT NOT NULL REFERENCES editions(version) ON DELETE CASCADE,
          seq INTEGER NOT NULL, mask BLOB NOT NULL, body BLOB NOT NULL, digest TEXT NOT NULL,
          PRIMARY KEY(version,seq)) WITHOUT ROWID""")
        if status['state'] == 'repair' and not start:
            lib._discard_index(db, item['version'])
        elif status['state'] == 'repair':
            db.execute('DELETE FROM search_sections WHERE version=? AND seq>?',
                       (item['version'], start))
        db.executemany('INSERT INTO search_sections VALUES(?,?,?,?,?)', batch)
    return _status(item, start + len(batch))


def full_search(d):
    """Keep literal, non-overlapping matches and half-open Unicode offsets."""
    lib._check(_KEYS | {'term'} <= set(d) <= _KEYS | {'term', 'offset'})
    term = lib._text(d, 'term', 80, True)
    offset = d.get('offset', 0)
    lib._check(type(offset) is int and 0 <= offset <= 4 * 1024**2, '请核对查找位置。')
    pairs = tuple(_pairs(term))
    with lib._database(d) as db:
        item, raw, binding = _source(db, d)
        status, sections = _inspect(db, item, binding, lambda seq, bits: _possible(bits, pairs))
    if status['state'] != 'ready':
        sections = lib._sections(item, raw)
    hits = []
    total = 0
    for section in sections:
        source = lib._chapter(item, section)
        for ordinal, (block, text) in enumerate(source.blocks, 1):
            count = text.count(term)
            if count and total + count > offset and len(hits) < 20:
                start = 0
                for index in range(count):
                    start = text.index(term, start)
                    end = start + len(term)
                    if total + index >= offset:
                        anchor = source.anchor(ordinal, block, start, end)
                        hits.append(dict(anchor=anchor, ordinal=ordinal, heading=section['heading'],
                                         before=text[max(0, start-24):start], after=text[end:end+32]))
                        if len(hits) == 20:
                            break
                    start = end
            total += count
    return dict(book=item['book'], version=item['version'], term=term, offset=offset,
                total=total, hits=hits, index=status)
