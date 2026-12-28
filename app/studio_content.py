"""Content video projects. Revisioned documents, separate from quick maker records.

The caller is the video workbench, inside desk's zone and lock. No engine,
external media, user-supplied file paths or arbitrary task bodies are accepted.
"""
from contextlib import contextmanager
from datetime import datetime
import hashlib
import json
import re
import sqlite3

import desk
from desk import check, clean, ident, uid

SCHEMA = 1
PARTS = ('topic', 'interview', 'brief', 'copy', 'script', 'selection', 'demo', 'film')
EDITABLE = PARTS[:6]
GATES = ('topic', 'copy', 'script', 'demo', 'film')
REQUIRES = {'interview': 'topic', 'brief': 'topic', 'copy': 'topic', 'script': 'copy',
            'selection': 'script', 'demo': 'script', 'film': 'demo'}
PLATFORMS = ('B 站', 'YouTube')
FPS = 30
DEMO_FRAMES = 120 * FPS
MAX_FRAMES = 24 * 3600 * FPS
CONFLICT = '工程已更新，请保留当前草稿并重新读取。'


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def integer(value, low=1, high=2**53-1):
    check(type(value) is int and low <= value <= high, '版本号、时长或帧范围无效。')
    return value


def fields(obj, keys):
    check(isinstance(obj, dict) and set(obj) == set(keys.split()), '字段不完整或包含未知参数。')


def text(value, limit):
    value = clean(value, limit)
    check(value and '\0' not in value, '请填写有效内容。')
    return value


def source_count(research, docs):
    return (sum(bool(x.get('readAt')) for x in research.get('evidence', []))
            + len(docs.get('interview', {}).get('notes', [])))


def manuscript(value, docs, sources):
    """Plain drafts remain readable. Structured drafts keep annotations out of speech."""
    check('brief' in docs, '请先记录创作简报。')
    structured = isinstance(value, dict) and 'blocks' in value
    fields(value, 'body blocks' if structured else 'body')
    body = text(value['body'], 120000)
    lines = [x.strip() for x in body.splitlines() if x.strip()]
    result = dict(body=body)
    blocks = value.get('blocks', [])
    if structured:
        check(isinstance(blocks, list) and 0 < len(blocks) == len(lines) <= 2000
              and all(len(x) <= 4000 for x in lines), '每段口播需对应一组标注，单段不超过 4000 字。')
        result = dict(body='\n'.join(lines), blocks=[])
        for row in blocks:
            fields(row, 'chapter kind refs locked')
            kind, refs = row['kind'], row['refs']
            check(kind in ('事实', '分析', '观点', '假设', '提问') and type(row['locked']) is bool,
                  '请核对段落类别和锁定状态。')
            check(isinstance(refs, list) and all(type(i) is int and 1 <= i <= sources for i in refs)
                  and len(set(refs)) == len(refs) and (kind != '事实' or refs), '请核对事实段的来源编号。')
            result['blocks'].append(dict(chapter=text(row['chapter'], 120), kind=kind,
                                         refs=refs, locked=row['locked']))
    old = docs.get('copy', {})
    for i, (row, line) in enumerate(zip(old.get('blocks', []), old.get('body', '').splitlines())):
        if row['locked']:
            check(i < len(blocks) and lines[i] == line and dict(blocks[i], locked=True) == row,
                  '锁定段落不能改写或移动，请先单独保存解锁。')
    return result


def document(part, value, docs, sources=0):
    """Normalize each document before comparison. Never truncate a long manuscript."""
    if part == 'topic':
        fields(value, 'title angle seconds platforms')
        platforms = value['platforms']
        check(isinstance(platforms, list) and 0 < len(platforms) <= len(PLATFORMS)
              and all(p in PLATFORMS for p in platforms) and len(set(platforms)) == len(platforms),
              '请选择发布平台。')
        return dict(title=text(value['title'], 180), angle=clean(value['angle'], 3200),
                    seconds=integer(value['seconds'], 1, MAX_FRAMES // FPS),
                    platforms=[p for p in PLATFORMS if p in platforms])
    if part == 'interview':
        fields(value, 'turns notes' if isinstance(value, dict) and 'notes' in value else 'turns')
        check(isinstance(value['turns'], list) and 0 < len(value['turns']) <= 32, '访谈限 1 到 32 轮。')
        items = []
        for entry in value['turns']:
            fields(entry, 'question answer')
            items.append(dict(question=text(entry['question'], 600), answer=text(entry['answer'], 2400)))
        result = dict(turns=items)
        if 'notes' in value:
            import studio_sources
            rows = value['notes']
            check(isinstance(rows, list) and len(rows) <= 12, '最多补充 12 篇公开资料。')
            notes = []
            for row in rows:
                fields(row, 'title url note')
                url = studio_sources.identify(row['url'])[2]
                check(all(x['url'] != url for x in notes), '补充资料的地址重复。')
                notes.append(dict(title=text(row['title'], 240), url=url, note=text(row['note'], 1200)))
            if notes:
                result['notes'] = notes
        return result
    if part == 'brief':
        fields(value, 'audience point style')
        return {key: text(v, 4000) for key, v in value.items()}
    if part == 'copy':
        return manuscript(value, docs, sources)
    if part == 'selection':
        check('script' in docs, '请先确认脚本。')
        fields(value, 'ranges scriptRev')
        check(isinstance(value['ranges'], list), '请填写样片区间。')
        selection_plan(docs['script'], value['ranges'])
        return value
    check(part == 'script', '未知文档类型。')
    check('copy' in docs, '请先完成文案。')
    fields(value, 'shots plan' if isinstance(value, dict) and 'plan' in value else 'shots')
    shots = value['shots']
    check(isinstance(shots, list) and 0 < len(shots) <= 2000, '请提供有效的分镜表。')
    result, seen = [], set()
    for shot in shots:
        locked = isinstance(shot, dict) and 'locked' in shot
        fields(shot, 'id chapter line visual frames' + (' locked' if locked else ''))
        key = ident(shot['id'])
        check(key not in seen, '镜头编号重复。')
        seen.add(key)
        result.append(dict(id=key, chapter=text(shot['chapter'], 120),
                           line=clean(shot['line'], 4000), visual=text(shot['visual'], 2000),
                           frames=integer(shot['frames'], 1, MAX_FRAMES)))
        if locked:
            check(type(shot['locked']) is bool, '镜头锁定状态无效。')
            result[-1]['locked'] = shot['locked']
    for i, prior in enumerate(docs.get('script', {}).get('shots', [])):
        if prior.get('locked'):
            check(i < len(result) and dict(result[i], locked=True) == prior,
                  '锁定镜头不能改写或移动，请先单独保存解锁。')
    lines = ''.join(x['line'] for x in result)
    speech = docs['copy']['body'].splitlines()
    if 'blocks' in docs['copy']:
        check([x['line'] for x in result] == speech and
              [x['chapter'] for x in result] == [x['chapter'] for x in docs['copy']['blocks']],
              '镜头需逐段对应已确认的章节和口播。')
    check(''.join(line.strip() for line in lines.splitlines()) == ''.join(line.strip() for line in speech),
          '分镜口播与确认稿不一致，请检查遗漏、顺序或改动。')
    check(sum(x['frames'] for x in result) <= MAX_FRAMES, '脚本时长超出范围。')
    script = dict(shots=result)
    if 'plan' in value:
        fields(value['plan'], 'assets rights budget checks')
        script['plan'] = {k: text(v, 2400) for k, v in value['plan'].items()}
    return script


def phase(approvals):
    for part, name in [('topic', 'research'), ('script', 'writing'),
                       ('demo', 'demo'), ('film', 'production')]:
        if part not in approvals:
            return name
    return 'delivered'


def transition(state, part, approve, at):
    """A gate always binds the selected document and all upstream versions."""
    refs, approvals = state['refs'], state['approvals']
    check(part in PARTS, '无法识别该制作步骤。')
    if part in REQUIRES:
        check(REQUIRES[part] in approvals, '请先确认上一步的成果。')
    if part == 'demo':
        check('selection' in refs, '请先保存样片选段。')
    state['rev'] += 1
    if approve:
        check(part in GATES and part in refs and part not in approvals, '缺少待确认的新版本。')
        approvals[part] = dict(actor='user', at=at, revision=state['rev'],
                               inputs={k: refs[k] for k in PARTS[:PARTS.index(part)+1] if k in refs})
    else:
        for key in PARTS[PARTS.index(part):]:
            approvals.pop(key, None)
            refs.pop(key, None)
        if 'demo' not in refs:
            state.pop('notes', None)
        research = state.get('research', {})
        if part == 'topic' and research.pop('studyKey', None):
            research['evidence'] = [e for e in research['evidence'] if not e.get('followUp')]
        refs[part] = state['rev']
        state['epoch'] += 1
    state.update(stage=phase(approvals), updated=at)


def zone():
    return bool(getattr(desk.ZONE, 'practice', False))


@contextmanager
def database(create=False):
    """Revision, payload and retry record commit together, even across processes."""
    root = desk.root()
    folder = root / '内容视频'
    path = folder / '工程.sqlite3'
    check(not root.is_symlink() and not desk.DATA.is_symlink() and not folder.is_symlink()
          and all(not path.with_name(path.name + suffix).is_symlink()
                  for suffix in ('', '-journal', '-shm', '-wal')), '工程目录异常。')
    if create:
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    elif not path.exists():
        yield None
        return
    try:
        db = sqlite3.connect(path, timeout=2, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('BEGIN IMMEDIATE' if create else 'BEGIN')
            version = db.execute('PRAGMA user_version').fetchone()[0]
            if create and version == 0 and not db.execute('SELECT 1 FROM sqlite_master').fetchone():
                db.execute('''CREATE TABLE revisions (
                    project TEXT NOT NULL, rev INTEGER NOT NULL, state TEXT NOT NULL,
                    event TEXT NOT NULL, part TEXT NOT NULL, payload TEXT,
                    PRIMARY KEY(project, rev))''')
                db.execute('''CREATE TABLE actions (
                    action TEXT PRIMARY KEY, request TEXT NOT NULL,
                    project TEXT NOT NULL, rev INTEGER NOT NULL)''')
                db.execute('PRAGMA user_version=1')
            else:
                check(version == SCHEMA, '工程库版本不匹配，已保留原记录。')
            yield db
            db.commit()
        finally:
            db.close()
    except sqlite3.Error as exc:
        raise ValueError('无法读写内容视频工程库，请检查磁盘、版本或其他进程。') from exc


def source_task(source, journal):
    task = journal.tasks.get(ident(source['id']))
    check(task and task['scene'] == 'video' and task.get('epoch', 1) == source['epoch'],
          '来源任务已失效，请重新核对。')
    desk.ensure_task(task, journal)
    return task


def quick_preview(source, journal):
    """Copy only a checked quick storyboard. Never grant access to the parent manuscript."""
    import production
    fields(source, 'id rev epoch version')
    task = source_task(source, journal)
    quick = production.load(task['id'])
    check(task['rev'] == integer(source['rev']) and task.get('epoch', 1) == integer(source['epoch'])
          and quick.get('epoch', 1) == source['epoch'] and quick['rev'] == integer(source['version']),
          '快速工程已更新，请重新预览。')
    check(quick.get('shots') and quick.get('phase') != 'running', '请先保存快速分镜并等待制作结束。')
    shots = quick['shots']
    topic = dict(title=task['title'], angle='', seconds=sum(s['seconds'] for s in shots),
                 platforms=list(PLATFORMS))
    seed = [dict(chapter=s['title'], line=s['line'], visual=s['visual'] or s['title'],
                 frames=s['seconds'] * FPS) for s in shots]
    return dict(source=source, topic=topic, seed=seed)


def unpack(row, journal):
    check(row is not None, '找不到对应的工程或版本。')
    state = json.loads(row['state'])
    check(state['projectId'] == row['project'] and state['rev'] == row['rev']
          and state['schemaVersion'] == SCHEMA and state['practice'] is zone()
          and state['kind'] == 'content', '工程记录或资料区不匹配。')
    if state['source']:
        source_task(state['source'], journal)
    return state


def get(db, project, journal, revision=None):
    ident(project)
    check(db is not None, '找不到内容视频工程。')
    if revision is None:
        row = db.execute('SELECT * FROM revisions WHERE project=? ORDER BY rev DESC LIMIT 1',
                         (project,)).fetchone()
    else:
        row = db.execute('SELECT * FROM revisions WHERE project=? AND rev=?',
                         (project, integer(revision))).fetchone()
    return unpack(row, journal)


def documents(db, state):
    result = {}
    for part, revision in state['refs'].items():
        row = db.execute('SELECT payload FROM revisions WHERE project=? AND rev=? AND part=?',
                         (state['projectId'], revision, part)).fetchone()
        check(row and row[0], '工程缺少文档版本。')
        result[part] = json.loads(row[0])
    return result


def selection_plan(script, ranges=None):
    from studio_timeline import Timeline
    shots = script['shots']
    timeline = Timeline.build(shots)
    if ranges is None:
        ranges = [[0, min(timeline.frames, DEMO_FRAMES)]]
    clips = timeline.demo(ranges)
    segments, at = [], 0
    by_id = {x['id']: x for x in shots}
    for start, end in ranges:
        first, offset = timeline.locate(start)
        last, final = timeline.locate(end-1)
        segments.append(dict(start=start, end=end, output=at, first=first, last=last,
                             chapter=by_id[first]['chapter'],
                             partial=bool(offset or final+1 < by_id[last]['frames'])))
        at += end-start
    return dict(ranges=ranges, frames=clips[-1].end, filmFrames=timeline.frames,
                clips=len(clips), segments=segments)


def view(db, state):
    result = dict(state, documents=documents(db, state))
    for part, prefix in [('demo', 'content:'), ('film', 'film:')]:
        if part in state['refs']:
            import production
            import studio_demo
            import studio_delivery
            key = (zone(), state['projectId'], prefix+str(state['refs'][part]))
            result[part+'Url'] = production.access_url(key)
            # Live availability is not a revision, approval or part of the backup.
            source, names = ((studio_demo, ('demo.mp4','poster.jpg')) if part=='demo'
                             else (studio_delivery, studio_delivery.FILES))
            for name in names:
                try:
                    source.recorded(state['projectId'], result['documents'][part], name, fresh=False)
                except (ValueError, OSError, RuntimeError):
                    result.setdefault('unavailable', {}).setdefault(part, []).append(name)
        elif db.execute("SELECT 1 FROM revisions WHERE project=? AND part=? AND event='Render' AND rev<? LIMIT 1",
                        (state['projectId'], part, state['rev'])).fetchone():
            result.setdefault('archived', {})[part] = True
    if 'copy' in state['approvals']:
        import studio_materials
        study=studio_materials.cached(result)
        if study:
            result['materials']=study
    if 'script' in state['approvals']:
        docs = result['documents']
        previous = docs.get('demo',{}).get('previous')
        if previous:
            prior = get(db,state['projectId'],desk.journal(),state['refs']['demo']-1)
            if prior['refs'].get('demo') == previous and prior['refs'].get('selection') == state['refs']['selection']:
                run = 'content:%d.%d' % (state['refs']['demo'],previous)
                result['previousDemo'] = dict(url=production.access_url((zone(),state['projectId'],run)),
                                              rev=previous,notes=prior.get('notes',[]))
        result['demoPlan'] = selection_plan(docs['script'], docs.get('selection', {}).get('ranges'))
    if state['source']:
        seed = db.execute('SELECT payload FROM revisions WHERE project=? AND rev=0',
                          (state['projectId'],)).fetchone()
        check(seed is not None, '缺少迁移来源。')
        result['seed'] = json.loads(seed[0])
    return result


def projects(db, journal):
    items, blocked = [], 0
    if db is not None:
        for row in db.execute('''SELECT r.* FROM revisions r JOIN
                (SELECT project, max(rev) AS rev FROM revisions GROUP BY project)
                USING (project, rev) ORDER BY r.rowid DESC'''):
            try:
                state = unpack(row, journal)
            except ValueError:
                blocked += 1
                continue
            items.append({k: state[k] for k in ('projectId', 'title', 'rev', 'stage', 'updated')})
    return dict(projects=items, blocked=blocked)


def history(db, state, before):
    rows = db.execute('''SELECT rev, event, part, state FROM revisions
                         WHERE project=? AND rev>0 AND rev<? ORDER BY rev DESC LIMIT 50''',
                      (state['projectId'], integer(before)))
    events = []
    for row in rows:
        saved = json.loads(row['state'])
        entry = dict(rev=row['rev'], event=row['event'], part=row['part'], updated=saved['updated'])
        if row['event'] == 'Confirm':
            entry['actor'] = saved['approvals'][row['part']].get('actor')
        events.append(entry)
    return dict(revisions=events)


def new_project(db, request, journal):
    source = request.get('source')
    project = uid()
    if request['op'] == 'makerContentImport':
        preview = quick_preview(source, journal)
        topic = preview['topic']
        db.execute("INSERT INTO revisions VALUES (?, 0, '{}', 'import', 'seed', ?)",
                   (project, encode(preview['seed'])))
    else:
        topic = request['value']
    state = dict(schemaVersion=SCHEMA, projectId=project,
                 contentId=source['id'] if source else uid(), source=source,
                 practice=zone(), kind='content', rev=0, epoch=0, refs={}, approvals={})
    if request['op'] == 'makerContentPick':
        import studio_topics
        run, choice = studio_topics.topic(db, request['run'], request['item'])
        check(integer(request['edition'], 0) == run.get('edition', 0), '选题版本已更新，请重新核对。')
        state['research'] = dict(run=run['id'], item=choice['id'], rev=run['rev'],
                                 at=run['ended'], method=run['method'], evidence=choice['evidence'])
        if 'study' in choice:
            state['research'].update(study=choice['study'], editor=run['editor'], hook=choice['hook'],
                                     visual=choice['visual'], question=choice['question'])
    return state, document('topic', topic, {})


def change(db, request, state, journal):
    check(integer(request['rev']) == state['rev'] and integer(request['epoch']) == state['epoch'],
          CONFLICT)
    part, op = request['part'], request['op']
    if op == 'makerContentEdition':
        import studio_delivery
        check(part == 'film' and 'film' in state['refs'] and 'film' not in state['approvals'],
              '仅待验收的成片可以修改包装。')
        return studio_delivery.revise(state, documents(db, state)['film'], request['value'])
    check(part in EDITABLE or (part in ('demo', 'film') and op == 'makerContentConfirm'),
          '媒体阶段须由本机制作任务验证，不能手工写入。')
    if op == 'makerContentConfirm':
        check(request.get('approved') is True and part in GATES
              and integer(request['version']) == state['refs'].get(part), '请明确确认所查看的版本。')
        if part == 'demo':
            import studio_demo
            studio_demo.recorded(state['projectId'], documents(db, state)['demo'], 'demo.mp4')
        if part == 'film':
            import studio_delivery
            studio_delivery.verify_all(state['projectId'], documents(db, state)['film'])
        return None
    docs = documents(db, state)
    if op == 'makerContentRestore':
        prior = get(db, state['projectId'], journal, request['fromRev'])
        check(prior['rev'] < state['rev'] and part in prior['refs'], '此历史版本没有可恢复的内容。')
        value = documents(db, prior)[part]
        if part == 'script' and 'blocks' in docs.get('copy', {}):
            check(prior['refs'].get('copy') == state['refs'].get('copy'),
                  '文案版本已变，请按当前章节和资料重新编排。')
        if part == 'copy' and 'blocks' in value:
            check(prior.get('research', {}).get('studyKey') == state.get('research', {}).get('studyKey')
                  and prior['refs'].get('interview') == state['refs'].get('interview'),
                  '访谈及资料版本已变，请先重新核对引用。')
    else:
        value = request['value']
    if part == 'selection':
        fields(value, 'ranges scriptRev')
        check(integer(value['scriptRev']) == state['refs'].get('script'),
              '选段对应的脚本已改变，请按当前脚本重新选段。')
    return document(part, value, docs, source_count(state.get('research', {}), docs))


LOCAL_COMMISSION = object()


def mutate(db, d, journal, *, delegated=False, study=None):
    # Only a local video director with a specific mandate may attest to its own review.
    # HTTP commands never take an actor, mandate or override.
    if delegated:
        allowed = ('topic','copy','script','demo') if delegated is LOCAL_COMMISSION else ('script','demo')
        check(zone() and d['op']=='makerContentConfirm' and d['part'] in allowed,
              '委托仅限当前练习区工程，最终验收须本人确认。')
    action = d.get('actionId')
    check(isinstance(action, str) and re.fullmatch('[a-f0-9]{32}', action), '缺少有效的操作编号。')
    fingerprint = hashlib.sha256(encode(['director',d] if delegated else d).encode()).hexdigest()
    prior = db.execute('SELECT * FROM actions WHERE action=?', (action,)).fetchone()
    if prior:
        check(fingerprint == prior['request'], '操作编号已用于其他请求。')
        current = get(db, prior['project'], journal)
        return dict(view(db, current), appliedRev=prior['rev'], replayed=True)
    op = d['op']
    if op in ('makerContentCreate', 'makerContentImport', 'makerContentPick'):
        check(integer(d['rev'], 0) == 0 and integer(d['epoch'], 0) == 0, CONFLICT)
        state, value = new_project(db, d, journal)
        part = 'topic'
    else:
        state = get(db, d['projectId'], journal)
        if op == 'makerContentNote':
            import studio_demo
            studio_demo.note(db, state, d)
            part, value = 'demo', None
        else:
            part = d['part']
            value = change(db, d, state, journal)
    if value is None or op == 'makerContentRestore' or value != documents(db, state).get(part):
        if op != 'makerContentNote':
            transition(state, part, value is None, datetime.now().astimezone().isoformat(timespec='seconds'))
        if study:
            check(zone() and op=='makerContentEdit' and part=='brief' and not state['research'].get('studyKey'),
                  '只能为本机练习工程的首份简报追加追查出处。')
            state['research']['studyKey'] = study['key']
            state['research']['evidence'].extend(study['sources'])
        if delegated:
            state['approvals'][part]['actor']='agent'
        if part == 'topic' and value is not None:
            state['title'] = value['title']
        db.execute('INSERT INTO revisions VALUES (?,?,?,?,?,?)',
                   (state['projectId'], state['rev'], encode(state), op[len('makerContent'):], part,
                    encode(value) if value is not None else None))
    db.execute('INSERT INTO actions VALUES (?,?,?,?)',
               (action, fingerprint, state['projectId'], state['rev']))
    return dict(view(db, state), appliedRev=state['rev'], replayed=False)


# These commands travel via the existing maker dispatch. Additional parameters,
# including client-provided stages, receipts and user approvals on save, are rejected.
WRITES = {
    'makerContentPick': 'run item edition value',
    'makerContentCreate': 'value',
    'makerContentImport': 'source',
    'makerContentEdition': 'projectId part value',
    'makerContentEdit': 'projectId part value',
    'makerContentConfirm': 'projectId part approved version',
    'makerContentNote': 'projectId version start end body',
    'makerContentRestore': 'projectId part fromRev',
}
READS = {
    'makerContentList': '',
    'makerContentPreview': 'source',
    'makerContentOpen': 'projectId',
    'makerContentExport': 'projectId rev epoch',
    'makerContentReels': 'projectId rev epoch part before',
    'makerContentCompare': 'projectId rev epoch part left right',
    'makerContentHistory': 'projectId before',
    'makerContentRead': 'projectId revision',
}


def action(d):
    op = d['op']
    check(d.get('practice') is zone() and d.get('scene') == 'video', '请核对视频工作台和资料区。')
    if op.startswith('makerContentJob'):
        import studio_jobs
        return studio_jobs.action(d)
    import studio_sources
    if op in studio_sources.OPS:
        return studio_sources.action(d)
    if op.startswith('makerContentSchedule'):
        import studio_schedule
        check(op in studio_schedule.OPS, '未知的每日选题操作。')
        return studio_schedule.action(d)
    if op.startswith('makerContentResearch'):
        import studio_topics
        check(op in studio_topics.OPS, '未知的选题操作。')
        return studio_topics.action(d)
    write = op in WRITES
    check(write or op in READS, '未识别的内容视频操作。')
    keys = 'actionId rev epoch ' + WRITES[op] if write else READS[op]
    fields(d, 'op scene practice ' + keys)
    journal = desk.journal()
    if op == 'makerContentPreview':
        return quick_preview(d['source'], journal)
    with database(create=write) as db:
        if write:
            return mutate(db, d, journal)
        if op == 'makerContentList':
            return projects(db, journal)
        project = d['projectId']
        if op in ('makerContentReels', 'makerContentCompare'):
            import studio_versions
            return studio_versions.action(db, d, journal)
        if op == 'makerContentExport':
            import studio_delivery
            state = get(db, project, journal)
            check(integer(d['rev']) == state['rev'] and integer(d['epoch']) == state['epoch'], CONFLICT)
            check('film' in state['approvals'], '请先验收当前成片。')
            return studio_delivery.export(state, documents(db, state)['film'])
        if op == 'makerContentHistory':
            return history(db, get(db, project, journal), d['before'])
        revision = integer(d['revision']) if op == 'makerContentRead' else None
        return view(db, get(db, project, journal, revision))
