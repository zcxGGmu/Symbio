"""Offline edition search. Only committed, verified sections can accelerate a query."""
import json
import re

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


# These are local leads, never substituted into a quotation or sent with a prompt.
_IRREGULAR = (
    ('be', 'am', 'is', 'are', 'was', 'were', 'being', 'been'),
    ('go', 'goes', 'went', 'gone', 'going'),
    ('read', 'reads', 'reading'), ('run', 'runs', 'ran', 'running'),
    ('write', 'writes', 'wrote', 'written', 'writing'),
    ('see', 'sees', 'saw', 'seen', 'seeing'), ('child', 'children'),
    ('think', 'thinks', 'thought', 'thinking'), ('find', 'finds', 'found', 'finding'),
    ('make', 'makes', 'made', 'making'), ('take', 'takes', 'took', 'taken', 'taking'),
)


def _forms(word):
    """Conservative English headword expansion. Alias spelling stays reader-controlled."""
    if not re.fullmatch('[a-z]{2,40}', word):
        return set()
    for forms in _IRREGULAR:
        if word in forms:
            return set(forms)
    if re.search('[^aeiou]y$', word):
        return {word[:-1] + suffix for suffix in ('ies', 'ied')} | {word + 'ing'}
    plural = word + ('es' if word.endswith(('s', 'x', 'z', 'ch', 'sh')) else 's')
    if word.endswith('e') and not word.endswith(('ee', 'ie')):
        return {plural, word + 'd', word[:-1] + 'ing'}
    double = re.fullmatch('[^aeiou]*[aeiou][b-df-hj-np-tv-z]', word) and word[-1] not in 'wxy'
    stem = word + word[-1] if double else word
    return {plural, stem + 'ed', stem + 'ing'}


def _matcher(d, term):
    mode = d.get('mode', 'exact')
    aliases = d.get('aliases', [])
    lib._check(mode in ('exact', 'expand') and isinstance(aliases, list) and len(aliases) <= 5
               and (not aliases or mode == 'expand'), '请核对匹配方式，最多填写 5 个别名。')
    if mode == 'exact':
        return [tuple(_pairs(term))], None, {}
    primary = term.translate(_LOWER)
    names = {word:'form' for word in _forms(primary)}
    for alias in aliases:
        lib._check(isinstance(alias, str) and 0 < len(alias.strip()) <= 40
                   and not lib._CONTROL.search(alias) and '\n' not in alias and '\r' not in alias,
                   '每个别名请填写 1 至 40 字单行文字。')
        names[alias.strip().translate(_LOWER)] = 'alias'
    names[primary] = 'form'

    def pattern(word):
        value = re.escape(word)
        return r'(?<!\w)' + value + r'(?!\w)' if re.fullmatch('[a-z]+', word) else value

    # Longest spelling wins at one position. No user-supplied regex syntax.
    words = sorted(names, key=lambda w: (-len(w), w))
    regex = re.compile('|'.join(map(pattern, words)), re.ASCII | re.IGNORECASE)
    return [tuple(_pairs(w)) for w in words], regex, names


def _ceiling(item, sections, until):
    from . import _resolve
    for section in sections:
        if section['chapter'] == until.get('chapter'):
            source = lib._chapter(item, section)
            row = _resolve(source.rows([k for k, _ in source.blocks]), until)
            return int(source.chapter[1:]), row['ordinal'], until['end']
    raise ValueError('阅读上限已失效，请重新定位。')


def _excerpt(text, start, end):
    """An optional sentence for the reading map, clipped at the already applied ceiling."""
    stops = '。！？!?；;\n'
    left = max(0, start - 96)
    right = min(len(text), end + 96)
    for i in range(start - 1, left - 1, -1):
        if text[i] in stops or (text[i] == '.' and text[i+1].isspace()):
            left = i + 1
            break
    for i in range(end, right):
        if text[i] in stops or (text[i] == '.' and (i+1 == len(text) or text[i+1].isspace())):
            right = i + (text[i] != '\n')
            break
    while left < start and text[left].isspace():
        left += 1
    return dict(start=left, end=right, text=text[left:right])


def _matches(text, term, regex, names):
    if regex:
        for m in regex.finditer(text):
            word = m.group()
            yield m.start(), m.end(), 'exact' if word == term else names[word.translate(_LOWER)]
    else:
        start = text.find(term)
        while start >= 0:
            end = start + len(term)
            yield start, end, 'exact'
            start = text.find(term, end)


def full_search(d):
    """Resolve hits in book order. The original exact search also works without an index."""
    lib._check(_KEYS | {'term'} <= set(d) <= _KEYS | {'term', 'offset', 'mode', 'aliases', 'until'})
    term = lib._text(d, 'term', 80, True)
    offset = d.get('offset', 0)
    lib._check(type(offset) is int and 0 <= offset <= 4 * 1024**2, '请核对查找位置。')
    pairs, regex, names = _matcher(d, term)
    until = d.get('until')
    lib._check('until' not in d or isinstance(until, dict), '请选择阅读上限。')

    last = None
    if until is not None:
        chapter = until.get('chapter')
        lib._check(isinstance(chapter, str) and re.fullmatch(r'c[1-9][0-9]{0,2}', chapter),
                   '阅读上限已失效，请重新定位。')
        last = int(chapter[1:])

    def accept(seq, bits):
        if last is not None and seq >= last:
            return seq == last  # Always validate this anchor, even with no hits.
        return any(_possible(bits, p) for p in pairs)

    with lib._database(d) as db:
        item, raw, binding = _source(db, d)
        status, sections = _inspect(db, item, binding, accept)
    if status['state'] != 'ready':
        sections = lib._sections(item, raw)
    limit = _ceiling(item, sections, until) if until is not None else None
    pdf = item['format'] == 'pdf'
    size = item['paragraphCount'] if pdf else item['sectionCount']
    counts = [0] * (limit[1 if pdf else 0] if limit else size)
    hits = []
    total = 0
    for section in sections:
        seq = int(section['chapter'][1:])
        if limit and seq > limit[0]:
            break
        source = lib._chapter(item, section)
        for ordinal, (block, text) in enumerate(source.blocks, 1):
            if limit and (seq, ordinal) > limit[:2]:
                break
            if limit and (seq, ordinal) == limit[:2]:
                text = text[:limit[2]]
            bucket = (ordinal if pdf else seq) - 1
            if not regex:
                count = text.count(term)
                if len(hits) == 20 or total + count <= offset:
                    total += count
                    counts[bucket] += count
                    continue
            for start, end, kind in _matches(text, term, regex, names):
                counts[bucket] += 1
                total += 1
                if total > offset and len(hits) < 20:
                    anchor = source.anchor(ordinal, block, start, end)
                    hits.append(dict(anchor=anchor, ordinal=ordinal, kind=kind, word=text[start:end],
                                     heading=f'第 {seq} 节' if limit else section['heading'],
                                     before=text[max(0, start-24):start], after=text[end:end+32],
                                     excerpt=_excerpt(text, start, end)))
    return dict(book=item['book'], version=item['version'], term=term, offset=offset,
                mode=d.get('mode', 'exact'), until=until, total=total, counts=counts, hits=hits, index=status)
