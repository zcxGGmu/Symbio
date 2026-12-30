"""Small, read-only voice cards from the current workspace. Never trust client summaries."""
from contextlib import closing
import hashlib
import json
import sqlite3

import desk

LABELS = dict(overview='当前任务', knowledge='知识库', preferences='个人偏好',
              **{key: scene['name'] for key, scene in desk.SCENES.items()})


def short(text, limit):
    text = ' '.join(text.split())
    return text if len(text) <= limit else text[:limit-1]+'…'


def row(title, detail, version):
    return dict(title=short(title, 45), detail=short(detail, 72), version=version)


def reading(zone):
    from books import library
    shelf = library.shelf(dict(scene='read', practice=zone))
    positions = shelf['positions']
    ordered = sorted(shelf['items'], key=lambda i: positions.get(i['version'], {}).get('updated', 0), reverse=True)
    for item in ordered:
        if item['archived']:
            continue
        pos = positions.get(item['version'])
        detail = f"读到第 {pos['position']} 段，共 {item['paragraphCount']} 段" if pos else '还没有续读位置'
        yield row(item['title'], detail, (item['version'], item['rev'], pos and pos['rev']))


def research(zone):
    import invest_store
    path = desk.root()/invest_store.PATH
    for file in [path.parent, path, *(path.with_name(path.name+s) for s in ('-journal', '-shm', '-wal'))]:
        desk.check(not file.is_symlink(), '投资资料路径异常。')
    if not path.exists():
        return
    # The writer also creates and migrates stores. Keep even the first lookup read-only.
    with closing(sqlite3.connect(path.absolute().as_uri()+'?mode=ro', uri=True, timeout=2)) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        invest_store.study_zone(db, zone)
        count, latest = db.execute(
            "SELECT count(*),max(asof) FROM notes WHERE kind='research-report-v1'").fetchone()
        if count:
            yield row('本地研究报告', f'{count} 份，最近一期 {latest}', count)
        for code, name, fetched in db.execute(
                "SELECT code,name,fetched FROM instruments WHERE active=1 AND kind='stock' ORDER BY fetched DESC,code"):
            yield row(name, '自选 · '+code, fetched)


def preference(m):
    # A voice draft initially uses the beginning of the rule as its topic.
    # Keep distinct user-authored topics, but don't read the same rule twice.
    title = LABELS[m['scene']]
    topic = m.get('topic', '')
    if topic and not m['rule'].startswith(topic.rstrip('…')):
        title += ' · '+topic
    return row(title, short(m['rule'], 38)+' · 例外 '+short(m['except'], 27), (m['id'], m['rev']))


def collect(scene, query, zone):
    if scene == 'knowledge':
        import knowledge
        return [row(r['title'], f"{r['kind']} · 第 {r['version']} 版", (r['id'], r['rev']))
                for r in knowledge.listing(dict(q=query), research=True)['rows']]
    root = desk.root()
    for group in ('任务', '经验', '评价'):
        base = root/group
        desk.check(not base.is_symlink() and all(not p.is_symlink() for p in base.glob('*'))
                   and all(not p.is_symlink() for p in base.glob('*/*.json')), '本地记录路径异常。')
    journal = desk.journal()
    if scene == 'preferences':
        return [preference(m)
                for m in sorted(journal.mem.values(), key=lambda m: m['at'], reverse=True)
                if m.get('kind') == '偏好' and not m.get('scope') and journal.assess(m)[0] == '有效']
    tasks = [row(t['title'], ' · '.join((LABELS[t['scene']], t['step'], t['state'])), (t['id'], t['rev']))
             for t in sorted(journal.tasks.values(), key=lambda t: t['at'], reverse=True)
             if (scene == 'overview' or scene == t['scene']) and t['state'] in desk.STATES[:3]
             and not (t.get('parent') or t.get('handoff') or t.get('grants') or t.get('basis') or t.get('scope') or journal.problem(t))]
    extra = list(reading(zone)) if scene == 'read' else list(research(zone)) if scene == 'invest' else []
    return extra[:2]+tasks+extra[2:]


def snapshot(data, zone):
    scene, query = data.get('scene'), data.get('query', '')
    desk.check(type(zone) is bool and isinstance(scene, str) and scene in LABELS, '请选择当前资料区和场景。')
    desk.check(isinstance(query, str) and len(query) <= 80 and (scene == 'knowledge' or not query), '请核对检索词。')
    with desk.LOCK:
        prev = getattr(desk.ZONE, 'practice', False)
        desk.ZONE.practice = zone
        try:
            desk.check(not desk.DATA.is_symlink() and not desk.root().is_symlink(), '资料区路径异常。')
            items = collect(scene, query, zone)
        except (sqlite3.Error, OSError, KeyError, TypeError) as exc:
            raise ValueError('无法核对本地进度，请打开工作场景检查。') from exc
        finally:
            desk.ZONE.practice = prev
    rows = items[:5]
    revision = hashlib.sha256(json.dumps([zone, scene, query, len(items), rows], sort_keys=True).encode()).hexdigest()
    return dict(scene=scene, label=LABELS[scene], query=query, revision=revision, total=len(items),
                rows=[dict(title=r['title'], detail=r['detail']) for r in rows])


def cards(queries, data, source=None):
    zone = data.get('practice')
    if 'source' in data:
        desk.check(source is not None, '正式工作台未连接。')
        return source.cards(queries, zone, data['source'])
    desk.check(not (source and source.key and zone is False), '请重新连接正式工作台或断开后再查询。')
    return [snapshot(query, zone) for query in queries]


def checked(data, source=None):
    ref = data.get('material')
    desk.check(isinstance(ref, dict) and set(ref) == {'scene', 'query', 'revision'}
               and not data.get('history') and 'forecastId' not in data, '本次仅可带入一份场景摘要。')
    card, = cards([ref], data, source)
    desk.check(card['rows'] and card['revision'] == ref['revision'], '记录已变化，请重新查询进度。')
    return card
