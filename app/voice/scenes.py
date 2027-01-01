"""Small, read-only voice cards from the current workspace. Never trust client summaries."""
from contextlib import closing, contextmanager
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


@contextmanager
def database(relative):
    path = desk.root()/relative
    for file in [path.parent, path, *(path.with_name(path.name+s) for s in ('-journal', '-shm', '-wal'))]:
        desk.check(not file.is_symlink(), '工作台资料路径异常。')
    if not path.exists():
        yield None
        return
    # The writer also creates and migrates stores. Keep even the first lookup read-only.
    with closing(sqlite3.connect(path.absolute().as_uri()+'?mode=ro', uri=True, timeout=2)) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        db.row_factory = sqlite3.Row
        db.execute('BEGIN')
        yield db


def research(zone):
    import invest_store
    with database(invest_store.PATH) as db:
        if db is None:
            return
        invest_store.study_zone(db, zone)
        count, latest = db.execute(
            "SELECT count(*),max(asof) FROM notes WHERE kind='research-report-v1'").fetchone()
        if count:
            yield row('本地研究报告', f'{count} 份，最近一期 {latest}', count)
        for code, name, fetched in db.execute(
                "SELECT code,name,fetched FROM instruments WHERE active=1 AND kind='stock' ORDER BY fetched DESC,code"):
            yield row(name, '自选 · '+code, fetched)


def videos(journal):
    import studio_content
    stages = dict(research='调研', writing='撰稿', demo='样片', production='制作')
    with database('内容视频/工程.sqlite3') as db:
        if db is None:
            return
        desk.check(db.execute('PRAGMA user_version').fetchone()[0] == studio_content.SCHEMA, '工程库版本不匹配。')
        for project in studio_content.projects(db, journal)['projects']:
            if project['stage'] not in stages:
                continue
            state = studio_content.get(db, project['projectId'], journal)
            if state['source'] and not independent(journal.tasks[state['source']['id']]):
                continue
            yield row(project['title'], '内容视频 · '+stages[project['stage']], (project['projectId'], project['rev']))


def notebook():
    import review
    for note in review.action(dict(op='reviewList', scene='review'))['notes']:
        if not note['archived'] and note.get('evidenceCurrent', True) and not note.get('research'):
            yield row(note['title'] or '未命名笔记', '复盘笔记 · '+note['date'], (note['id'], note['rev']))


def checklist(scene):
    import boards
    folder = desk.root()/'布局'
    path = folder/(scene+'.json')
    desk.check(not folder.is_symlink() and not path.is_symlink(), '场景清单路径异常。')
    board = boards.action(dict(op='boardOpen', scene=scene))
    for i, (title, done) in enumerate(board['checks']):
        if not done:
            yield row(title, LABELS[scene]+' · 清单待办', (board['rev'], i))


def independent(task):
    return not any(task.get(k) for k in ('parent', 'handoff', 'grants', 'basis', 'scope'))


def task_row(task):
    scene = task['scene']
    detail = [LABELS[scene], task['step'], task['state']]
    revision = [task['id'], task['rev']]
    if task.get('due'):
        detail.append('复查 '+task['due'])
    if scene in ('video', 'media'):
        import production
        progress = production.load(task['id'])
        if progress['rev'] and progress.get('epoch', 1) == task.get('epoch', 1):
            revision.append(progress['rev'])
            if scene == 'video':
                detail.append(str(len(progress.get('shots', [])))+' 个分镜')
            else:
                detail.append(str(len(progress.get('channels', {})))+' 份平台稿')
    return dict(row(task['title'], ' · '.join(detail), revision), due=task.get('due', ''), state=task['state'])


def preference(m):
    # A voice draft initially uses the beginning of the rule as its topic.
    # Keep distinct user-authored topics, but don't read the same rule twice.
    title = LABELS[m['scene']]
    topic = m.get('topic', '')
    if topic and not m['rule'].startswith(topic.rstrip('…')):
        title += ' · '+topic
    return row(title, short(m['rule'], 38)+' · 例外 '+short(m['except'], 27), (m['id'], m['rev']))


def load_journal():
    root = desk.root()
    for group in ('任务', '经验', '评价'):
        base = root/group
        desk.check(not base.is_symlink() and all(not p.is_symlink() for p in base.glob('*'))
                   and all(not p.is_symlink() for p in base.glob('*/*.json')), '本地记录路径异常。')
    return desk.journal()


def collect(scene, query, zone, journal):
    if scene == 'knowledge':
        import knowledge
        return [row(r['title'], f"{r['kind']} · 第 {r['version']} 版", (r['id'], r['rev']))
                for r in knowledge.listing(dict(q=query), research=True)['rows']]
    if scene == 'preferences':
        return [preference(m)
                for m in sorted(journal.mem.values(), key=lambda m: m['at'], reverse=True)
                if m.get('kind') == '偏好' and not m.get('scope') and journal.assess(m)[0] == '有效']
    active = [t for t in journal.tasks.values() if (scene == 'overview' or scene == t['scene'])
              and t['state'] in desk.STATES[:3] and independent(t) and not journal.problem(t)]
    active.sort(key=lambda t: t['at'], reverse=True)
    active.sort(key=lambda t: t.get('due') or '9999-12-31')
    tasks = [task_row(t) for t in active]
    if scene == 'overview':
        return tasks
    readers = dict(read=lambda: reading(zone), invest=lambda: research(zone), review=notebook,
                   video=lambda: videos(journal))
    extra = list(readers[scene]()) if scene in readers else []
    pending = list(checklist(scene))
    return tasks[:1]+extra[:2]+pending[:1]+tasks[1:]+extra[2:]+pending[1:]


def snapshot(data, zone):
    return snapshots([data], zone)[0]


def snapshots(queries, zone, *, before_read=None):
    desk.check(type(zone) is bool, '请核对资料区。')
    with desk.LOCK:
        prev = getattr(desk.ZONE, 'practice', False)
        desk.ZONE.practice = zone
        try:
            desk.check(not desk.DATA.is_symlink() and not desk.root().is_symlink(), '资料区路径异常。')
            journal = None if all(q.get('scene') == 'knowledge' for q in queries) else load_journal()
            if len(queries) == 1 and queries[0].get('study') is True:
                from . import study
                return [study.local(queries[0], zone)]
            cards = []
            for query in queries:
                if before_read:
                    before_read(len(cards))
                cards.append(build_card(query, zone, journal))
            return cards
        except (sqlite3.Error, OSError, KeyError, TypeError) as exc:
            raise ValueError('无法核对本地进度，请打开工作场景检查。') from exc
        finally:
            desk.ZONE.practice = prev


def priority(item, today):
    due = item.get('due')
    if due and due <= today:
        return (0, due), '复查已逾期' if due < today else '今天复查'
    if item.get('state') == '待验收':
        return (1, due or '9999'), '待验收'
    if item.get('state') == '进行中':
        return (2, due or '9999'), '正在进行'
    if item.get('state') or item['detail'].endswith('清单待办'):
        return (3, due or '9999'), '待处理'
    return (4, ''), '可继续查看'


def build_card(data, zone, journal, *, items=None):
    scene, query = data.get('scene'), data.get('query', '')
    desk.check(isinstance(scene, str) and scene in LABELS, '请选择当前资料区和场景。')
    desk.check(isinstance(query, str) and len(query) <= 80 and (scene == 'knowledge' or not query), '请核对检索词。')
    if items is None:
        items = collect(scene, query, zone, journal)
    if 'asOf' in data:
        items.sort(key=lambda item: priority(item, data['asOf'])[0])
    rows = items[:5]
    revision = hashlib.sha256(json.dumps([zone, scene, query, len(items), rows], sort_keys=True).encode()).hexdigest()
    return dict(scene=scene, label=LABELS[scene], query=query, revision=revision, total=len(items),
                rows=[{k:v for k,v in r.items() if k != 'version'} for r in rows])


def cards(queries, data, source=None, *, before_read=None):
    zone = data.get('practice')
    if 'source' in data:
        desk.check(source is not None, '正式工作台未连接。')
        # The isolated reader validates the entire batch before returning it.
        if before_read:
            before_read(0)
        return source.cards(queries, zone, data['source'])
    desk.check(not (source and source.key and zone is False), '请重新连接正式工作台或断开后再查询。')
    return snapshots(queries, zone, before_read=before_read)


def checked(data, source=None):
    ref = data.get('material')
    desk.check(isinstance(ref, dict) and set(ref) == {'scene', 'query', 'revision'}
               and not data.get('history') and 'forecastId' not in data, '本次仅可带入一份场景摘要。')
    card, = cards([ref], data, source)
    desk.check(card['rows'] and card['revision'] == ref['revision'], '记录已变化，请重新查询进度。')
    return card
