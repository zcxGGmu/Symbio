"""Explicit, time-limited knowledge excerpts for one ordinary workbench.

The local register is deliberately outside the backup allowlist. It stores
pointers, not bodies. Each preview, send and accepted answer resolves anew.
"""
import hashlib
import json
import time

import desk
import knowledge as lib
import knowledge_study as study
from desk import check, ident

HOURS = (1, 24, 168)
LIMIT = 6000
MAX_ROWS = 256
INVALID = '授权已撤销、过期、来源已变化或不属于本场景，请移除后重新选择。'
DAMAGED = '知识授权记录损坏或资料区不符，未读取或覆盖。'


def register():
    path = lib.base()/'sharing.json'
    check(not path.is_symlink(), DAMAGED)
    if not path.exists():
        return []
    try:
        check(path.is_file() and path.stat().st_size <= 1900000, DAMAGED)
        data = json.loads(path.read_text('utf-8'))
        rows = data['rows']
        check(data['practice'] is desk.ZONE.practice and isinstance(rows, list)
              and len(rows) <= MAX_ROWS and len({ident(r['key']) for r in rows}) == len(rows), DAMAGED)
        for r in rows:
            check(ident(r['id']) and r['target'] in desk.SCENES and isinstance(r['title'], str)
                  and all(type(r[k]) is int for k in ('start','size','version','rev','epoch','at','hours','revoked'))
                  and r['hours'] in HOURS and r['start'] >= 0 and 0 < r['size'] <= LIMIT
                  and type(r['full']) is bool and isinstance(r['digest'], str), DAMAGED)
        return rows
    except (OSError, ValueError, KeyError, TypeError, RecursionError):
        raise ValueError(DAMAGED) from None


def digest(title, quote):
    return hashlib.sha256(json.dumps([title, quote], ensure_ascii=False).encode()).hexdigest()


def material(row):
    # Also revalidate upstream evidence if this is a report.
    item = study.source(row, strict=True)
    check(item['rev'] == row['rev'], INVALID)
    v = lib.version(item)
    return v['title'], v['body']


def expires(row):
    return row['at'] + row['hours']*3600


def resolve(row):
    if row['revoked']:
        return '已撤销', ''
    if not row['at'] <= time.time() < expires(row):
        return '已过期', ''
    try:
        title, body = material(row)
        text = body[row['start']:row['start']+row['size']]
        if (len(text) == row['size'] and title == row['title']
                and row['full'] == (text == body) and digest(title, text) == row['digest']):
            return '有效', text
    except (ValueError, KeyError, TypeError, OSError, RecursionError):
        pass
    return '来源已变化', ''


def receipt(row):
    return dict(key=row['key'], title=row['title'], version=row['version'], start=row['start'],
                size=row['size'], full=row['full'], expires=expires(row))


def create(d):
    target, hours, text = d.get('target'), d.get('hours'), d.get('quote')
    check(d.get('confirm') is True and isinstance(target, str) and target in desk.SCENES
          and type(hours) is int and hours in HOURS, '请确认目标场景和授权期限。')
    check(isinstance(text, str) and text.strip() and len(text) <= LIMIT,
          '请明确选择最多 6000 字的连续正文。')
    item = lib.require(dict(id=ident(d.get('id')), rev=d.get('rev')))
    check(type(d['rev']) is int and type(d.get('version')) is int and item['version']==d['version'],
          '请选择当前版本。')
    row = dict(**study.pointer(item), key=desk.uid(), rev=item['rev'], target=target,
               hours=hours, at=int(time.time()), revoked=0)
    title, body = material(row)
    start = body.find(text)
    check(start >= 0 and start == body.rfind(text), '请从当前正文选择能唯一定位的连续选段。')
    check(d.get('full') is (text == body), '请重新核对授权范围。')
    return dict(row, title=title, start=start, size=len(text), full=text==body, digest=digest(title, text))


def action(d):
    check(d.get('scene')=='review' and d.get('practice') is desk.ZONE.practice,
          '请在当前资料区的知识收集操作。')
    with lib.writing():
        rows = register()
        if d['op'] == 'knowledgeShareGrant':
            row = create(d)
            check(not any(r['target']==row['target'] and r['id']==row['id']
                          and r['digest']==row['digest'] and resolve(r)[1] for r in rows),
                  '此场景已有相同授权，请先撤销再更改期限。')
            if len(rows) == MAX_ROWS:
                # Retain every live grant, then the most recent inactive receipts.
                old = next((r for r in reversed(rows) if not resolve(r)[1]), None)
                check(old, '有效授权已达上限，请先撤销一项。')
                rows.remove(old)
            rows.insert(0, row)
        elif d['op'] == 'knowledgeShareRevoke':
            key = ident(d.get('key'))
            row = next((r for r in rows if r['key']==key), None)
            check(row and not row['revoked'] and d.get('confirm') is True, '请核对要撤销的授权。')
            row['revoked'] = int(time.time())
        else:
            check(d['op']=='knowledgeShareList', '未知授权操作。')
            return dict(targets={k:v['name'] for k,v in desk.SCENES.items()},
                        items=[dict(receipt(r), target=r['target'], at=r['at'], revoked=r['revoked'],
                                    status=resolve(r)[0]) for r in rows])
        lib.write(lib.base()/'sharing.json', dict(practice=desk.ZONE.practice, rows=rows))
        return dict(receipt(row), revoked=row['revoked'])


def available(scene):
    check(scene in desk.SCENES, INVALID)
    return [receipt(r) for r in register() if r['target']==scene and resolve(r)[1]]


def selected(scene, key):
    key = ident(key)
    row = next((r for r in register() if r['target']==scene and r['key']==key), None)
    check(row, INVALID)
    _, quote = resolve(row)
    check(quote, INVALID)
    return receipt(row), quote
