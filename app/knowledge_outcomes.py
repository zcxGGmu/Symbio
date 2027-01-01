"""Convert one checked excerpt into one local review record, after confirmation."""
import secrets
import time

import desk
import knowledge as library
import knowledge_study as study
from desk import check, clean
from hub import api as hub

# Never send the Hub ticket, mutable record or other projects to the reader.
PENDING = {}
TTL = 120


def material(d):
    row = library.require(d)
    version = library.version(row)
    check(type(d['rev']) is int and type(d['version']) is int and d['version'] == row['version'] and
          row['state'] not in ('已撤回', '已忽略') and not version.get('origin', {}).get('archive'),
          '请打开有效材料的当前版本。')
    if d.get('run'):
        run=study.run_for(row,d['run'],strict=True)
        check(run.get('bridge'),'请从跨领域推演选择验证依据。')
        return study.bind(dict(study.pointer(row),run=run['id']),strict=True)
    ref = dict(study.pointer(row), kind='knowledge', quote=clean(d['quote'], 3200), offset=d.get('offset'))
    return study.bind(ref, strict=True)


def source_key(basis):
    return f"知识收集 · {basis['id']} · v{basis['version']} · "


def location(basis):
    if basis.get('run'):return source_key(basis)+'跨领域推演 · '+basis['title'][:160]
    return source_key(basis) + f"第 {basis['line']} 行 · {basis['title'][:160]}"


def required(values, key, size):
    value = clean(values.get(key, ''), size)
    check(value, '请补全标题、下一步或验收条件。')
    return value


def check_task(task):
    for item in desk.journal().tasks.values():
        if task['scene'] == 'video':
            if (item['scene'] == 'video' and item.get('source') == task['source']
                    and desk.norm(item['title']) == desk.norm(task['title'])):
                raise ValueError('此处原文已有同名视频选题，请查看已有任务或修改标题。')
            continue
        basis = item.get('basis') or {}
        if (item['scene'] == 'review' and basis.get('kind') == 'knowledge'
                and basis.get('id') == task['basis']['id']
                and basis.get('version') == task['basis']['version']
                and desk.norm(item['title']) == desk.norm(task['title'])):
            raise ValueError('这版资料已有同名复盘任务。请查看已有任务，或为另一项行动重新命名。')


def close_project(scope):
    # A discarded preview must not evict another open Hub window. This only
    # releases our process-local handle, even if write access just changed.
    try:
        hub.edits.action(dict(op='hubProjectClose', practice=scope['practice'], scope=scope['scope']), hub.identity)
    except (ValueError, OSError):
        pass  # An expired handle cannot invalidate a successful save.


def release(pending):
    if pending['target'] == 'project':
        close_project(pending['record'])


def project(zone, values, basis):
    title = required(values, 'title', 100)
    brief = required(values, 'brief', 600)
    criteria = [s.strip() for s in clean(values.get('criteria', ''), 4000).splitlines() if s.strip()]
    check(criteria, '请至少写一条验收条件。')
    source = location(basis)
    quote = basis['quote']
    excerpt = quote if len(quote) <= 300 else quote[:300] + '…（仅保留前 300 字）'
    change = dict(action='project', id='', goalId='', ownerScene='review', title=title,
                  brief='\n\n'.join((brief, source, excerpt)), deadlineAt='', criteria=criteria)
    page = hub.action(dict(op='hubProjectOpen', practice=zone))
    scope = dict(practice=zone, scope=page['scope'])
    try:
        for item in page['projects']:
            check(not (item['ownerScene'] == 'review' and desk.norm(item['title']) == desk.norm(title)
                       and source_key(basis) in item['brief']),
                  '这版资料已有同名项目，请在个人中枢查看或更换标题。')
        review = hub.action(dict(scope, op='hubEditPreview', revision=page['revision'], change=change))
    except Exception:
        close_project(scope)
        raise
    commit = dict(scope, op='hubEditCommit', requestId=review['requestId'], ticket=review['ticket'])
    return commit, [title, change['brief'], '验收条件\n'+'\n'.join(criteria)]


def prepare(d, basis, zone):
    target, values = d['target'], d['values']
    check(isinstance(values, dict), '请核对要保存的内容。')
    source = location(basis)
    if target == 'project':
        return project(zone, values, basis)
    if target == 'video':
        title = required(values, 'title', 110)
        hook = required(values, 'hook', 600)
        step = required(values, 'next', 600)
        # The selected passage verifies provenance here. It is not a grant to the video scene.
        task = dict(scene='video', title=title, state='待处理', step=desk.SCENES['video']['steps'][0],
                    source=source, fields=[hook, '素材授权待核', '', ''], next=step)
        check_task(task)
        return task, [title, hook, step, task['fields'][1]]
    if target == 'task':
        title = required(values, 'title', 110)
        step = required(values, 'next', 600)
        due = desk.valid_date(clean(values.get('due', ''), 10))
        task = dict(scene='review', basis=basis, title=title, step='设计小实验', state='待处理',
                    fields=[basis['quote'], '', '', ''], source=source, next=step, due=due)
        check_task(task)
        return task, [title, '下一步\n'+step, '复查日 · '+(due or '未设置')]
    check(target == 'memory', '请选择任务、视频选题、项目或记忆候选。')
    memory = desk.memory_values(dict(kind=values.get('kind', '经验'), topic=values.get('topic', ''),
                                     rule=values.get('rule', ''), pin=False, **{'except': values.get('except', '')}))
    memory.update(scene='review', basis=basis, evidence=source)
    desk.unique(desk.journal(), dict(memory, id='', scope='knowledge'))
    return memory, [memory['kind']+' · '+(memory['topic'] or '未设主题'), memory['rule'],
                    '例外或失效条件\n'+memory['except'], '复查日 · '+memory['until']]


def action(d):
    zone = d.get('practice')
    check(type(zone) is bool and zone is desk.ZONE.practice, '请核对资料区。')
    with library.writing():
        now = time.monotonic()
        for key in list(PENDING):
            if PENDING[key]['expires'] <= now:
                release(PENDING.pop(key))
        root = hub.identity()
        if d['op'] == 'knowledgeOutcomePreview':
            basis = material(d)
            check(not basis.get('run') or d['target']=='task','推演只能转为验证任务。')
            record, lines = prepare(d, basis, zone)
            ticket = secrets.token_hex(16)
            if len(PENDING) >= 32:
                release(PENDING.pop(next(iter(PENDING))))
            PENDING[ticket] = dict(zone=zone, root=root, expires=now+TTL, rev=d['rev'], basis=basis,
                                   target=d['target'], record=record)
            return dict(ticket=ticket, lines=lines, source=location(basis), quote=basis['quote'])
        ticket = d.get('ticket')
        if d['op'] == 'knowledgeOutcomeDiscard':
            pending = PENDING.get(ticket) if isinstance(ticket, str) else None
            if pending and pending['zone'] is zone and pending['root'] == root:
                release(PENDING.pop(ticket))
            return dict(discarded=True)
        check(set(d) == {'op', 'scene', 'practice', 'ticket', 'confirmed'} and d.get('confirmed') is True
              and isinstance(ticket, str), '请核对预览后确认保存。')
        pending = PENDING.get(ticket)
        check(pending and pending['zone'] is zone and pending['root'] == root,
              '确认已失效或资料区已变化，请重新预览。')
        del PENDING[ticket]
        basis = pending['basis']
        target, record = pending['target'], pending['record']
        try:
            check(material(dict(basis, rev=pending['rev'])) == basis, '原文依据已变化，请重新预览。')
            if target == 'project':
                hub.action(record)
                return dict(id=record['requestId'][:16], status='草稿')
        finally:
            release(pending)
        if target in ('task','video'):
            check_task(record)
            saved = desk.save(record)
            return dict(id=saved['id'], status=saved['state'])
        saved = desk.propose(record)
        return dict(id=saved['id'], status=saved['status'])
