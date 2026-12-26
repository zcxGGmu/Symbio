"""Read-only, versioned sources for the read practice chapter.

Coordinates are half-open Unicode code point offsets in the unchanged source.
Only this module and books/entry.js are on the desktop's current manifest.
"""
from dataclasses import dataclass
from functools import cached_property
import hashlib
import json


@dataclass(frozen=True)
class Chapter:
    book: str
    version: str
    chapter: str
    blocks: tuple

    @cached_property
    def revision(self):
        body = json.dumps(self.blocks, ensure_ascii=False, separators=(',', ':'))
        return hashlib.sha256(body.encode('utf-8')).hexdigest()

    def identity(self):
        return dict(book=self.book, version=self.version, chapter=self.chapter,
                    revision=self.revision)

    def rows(self, scope):
        for ordinal, (block, text) in enumerate(self.blocks, 1):
            if block in scope:
                anchor = dict(self.identity(), block=block, start=0, end=len(text))
                yield dict(ordinal=ordinal, text=text, anchor=anchor)


SAMPLE = Chapter('shop-diary', 'v1', 'credit', (
    ('p1', '发现这个月的生意比上个月好了许多。'),
    ('p2', '老客来得更勤了，钱箱里却比上个月还空。'),
    ('p3', '卖出去的米和油，有一半还记在纸上。'),
))

# Only point to phrases present in the original. A related phrase is a lead,
# never proof that any particular amount was owed or collected.
RELATED = (
    (('欠款', '赊账', '回款', '货款', '欠账'), '记在纸上'),
    (('现金', '钱少', '收款'), '钱箱'),
    (('顾客', '客流', '熟客'), '老客'),
    (('经营', '营业'), '生意'),
)
MAX_ROWS = 6
MAX_CHARS = 4000


def _chapter(d):
    if d.get('scene') != 'read' or d.get('practice') is not True:
        raise ValueError('请在书籍阅读练习区打开这本书。')
    source = SAMPLE
    if (d.get('book'), d.get('version'), d.get('chapter')) != (
            source.book, source.version, source.chapter):
        raise ValueError('未找到指定的书籍版本或章节。')
    return source


def _open(d):
    source = _chapter(d)
    blocks = _blocks(source, d) if 'scope' in d else [key for key, _ in source.blocks]
    return dict(source.identity(), title='小店日记', edition='练习版 v1',
                heading='赊账的熟客', paragraphs=list(source.rows(blocks)))


def _blocks(source, d):
    scope = d.get('scope')
    if (not isinstance(scope, list) or not 0 < len(scope) <= len(source.blocks)
            or not all(isinstance(k, str) for k in scope) or len(set(scope)) != len(scope)
            or not set(scope).issubset(dict(source.blocks))):
        raise ValueError('请核对本轮允许查阅的段落。')
    return scope


def _scope(d):
    source = _chapter(d)
    if d.get('revision') != source.revision:
        raise ValueError('正文已经变化，请重新打开章节。')
    return source, list(source.rows(_blocks(source, d)))


def _question(d):
    q = d.get('question')
    if (not isinstance(q, str) or not 0 < len(q.strip()) <= 160
            or any(ord(c) < 32 or 0xd800 <= ord(c) <= 0xdfff for c in q)):
        raise ValueError('请输入 1 至 160 字的单行问题。')
    return q.strip()


def _resolve(rows, anchor):
    if not isinstance(anchor, dict):
        raise ValueError('缺少原文位置。')
    start, end = anchor.get('start'), anchor.get('end')
    for row in rows:
        if (type(start) is int and type(end) is int and 0 <= start < end <= len(row['text'])
                and anchor == dict(row['anchor'], start=start, end=end)):
            return row
    raise ValueError('原文位置无效或超出查阅范围，请重新选段。')


def _locate(d):
    _, rows = _scope(d)
    anchor = d.get('anchor')
    row = _resolve(rows, anchor)
    return dict(ordinal=row['ordinal'], anchor=anchor,
                text=row['text'][anchor['start']:anchor['end']])


def _match(text, question):
    phrase = question.strip('“”「」‘’"？?。！! ')
    if phrase and phrase in text:
        return 0, phrase
    # Longest literal overlap, then the first overlap in question order.
    for size in range(min(len(question), len(text), 12), 1, -1):
        for i in range(len(question) - size + 1):
            fragment = question[i:i+size]
            if fragment.isalnum() and fragment in text and fragment not in ('这个', '那个', '有多', '一个', '怎么'):
                return 1, fragment
    for terms, word in RELATED:
        if word in text and any(term in question for term in terms):
            return 2, word
    return None


def _search(d):
    source, rows = _scope(d)
    question = _question(d)
    matches = []
    for row in rows:
        result = _match(row['text'], question)
        if result:
            level, word = result
            start = row['text'].index(word)
            anchor = dict(row['anchor'], start=start, end=start + len(word))
            hit = dict(ordinal=row['ordinal'], anchor=anchor, word=word,
                       kind=('phrase', 'keyword', 'related')[level])
            matches.append(((level, -len(word), row['ordinal']), hit))
    matches.sort(key=lambda pair: pair[0])
    return dict(source.identity(), question=question, searched=len(rows),
                hits=[hit for _, hit in matches[:MAX_ROWS]], total=len(matches))


def _selection(d):
    source, rows = _scope(d)
    question = _question(d)
    anchors = d.get('anchors')
    if not isinstance(anchors, list) or not 1 <= len(anchors) <= MAX_ROWS:
        raise ValueError('请选择 1 至 6 段原文。')
    picked = set()
    for anchor in anchors:
        row = _resolve(rows, anchor)
        if anchor != row['anchor'] or row['ordinal'] in picked:
            raise ValueError('请按完整段落选材，不能重复。')
        picked.add(row['ordinal'])
    paragraphs = [row for row in rows if row['ordinal'] in picked]
    characters = sum(len(row['text']) for row in paragraphs)
    if characters > MAX_CHARS:
        raise ValueError('本轮超过 4,000 字，请减少段落。')
    return dict(source.identity(), question=question, paragraphs=paragraphs,
                characters=characters)


ACTIONS = {
    'bookOpen': _open,
    'bookLocate': _locate,
    'bookSearch': _search,
    'bookSelection': _selection,
}
