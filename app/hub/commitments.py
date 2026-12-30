"""Pure project edits and deliberately small projections of approved local goals."""
from datetime import timedelta
import re

import desk
from . import links, relay, schema, tasks
from .schema import keys, require

TRANSITIONS = {
    '草稿': ('进行中', '已归档'),
    '进行中': ('暂停', '待验收', '已归档'),
    '暂停': ('进行中', '已归档'),
    '待验收': ('进行中', '已完成', '已归档'),
    '已完成': ('进行中', '已归档'),
    '已归档': ('草稿',),
}


def draft(brief):
    """Suggestions only. Do not infer an owner, working time or a deadline from an ambiguous phrase."""
    schema.text(brief, 1200)
    today = desk.date.today()
    days = re.findall(r'\d{4}-\d\d-\d\d|(?:本周|下周)[一二三四五六日天]|今天|明天|后天', brief)
    day = ''
    if len(days) == 1:
        word = days[0]
        if '-' in word:
            schema.day(word)
            day = word
        elif word.endswith('天') and len(word) == 2:
            day = (today+timedelta(days=['今天', '明天', '后天'].index(word))).isoformat()
        else:
            delta = '一二三四五六日'.index(word[-1].replace('天', '日'))-today.weekday()
            day = (today+timedelta(days=delta+7*word.startswith('下周'))).isoformat()
    minutes = re.findall(r'(?<![\d.])(\d{1,4})\s*分钟', brief)
    n = int(minutes[0]) if len(minutes) == 1 else 0
    names = [k for k, v in desk.SCENES.items() if v['name'] in brief]
    return dict(day=day, minutes=n if 0 < n <= 1440 else None, scene=names[0] if len(names) == 1 else '')


def approved(journal, m):
    return (m and m.get('kind') == '目标' and not m.get('scope') and not m.get('basis')
            and journal.assess(m)[0] == '有效')


def memory_card(m):
    return dict(scene=m['scene'], id=m['id'], rev=m['rev'], label=m.get('topic') or m['rule'][:65])


def sources(scene):
    require(scene in desk.SCENES)
    j = tasks.load()
    return [memory_card(m) for m in j.mem.values() if m['scene'] == scene and approved(j, m)]


def authorized(state, key):
    return state.grants.get(key, '') >= desk.date.today().isoformat()


def goal_card(state, goal, journal):
    card = dict(goal)
    ref = card.pop('origin')
    if ref:
        card['source'] = dict(status='来源待复核，请重新选择或解除关联')
        if journal and authorized(state, goal['id']):
            m = journal.mem.get(ref['id'])
            if approved(journal, m) and (m['scene'], m['rev']) == (ref['scene'], ref['rev']):
                card['source'] = dict(memory_card(m), status='有效', until=state.grants[goal['id']])
    return card


def view(state, failures=None, projection=None):
    projection = projection or tasks.Projection()
    data = state.data
    journal = None
    if any(g['origin'] and authorized(state, g['id']) for g in data['goals'].values()):
        try:
            journal = projection.read()
        except (ValueError, OSError, KeyError, TypeError):
            pass
    goals = sorted(data['goals'].values(), key=lambda row: row['rank'])
    projects, workload = links.project_view(state, failures, projection)
    return dict(practice=state.practice, generation=state.generation, today=desk.date.today().isoformat(),
                goals=[goal_card(state, g, journal) for g in goals],
                projects=projects, workload=workload,
                availability=sorted(data['availability'].values(), key=lambda a: a['localDate']))


def existing(rows, key):
    schema.identifier(key)
    require(key in rows, '记录已变化，请刷新。')
    return rows[key]


def touch(row, **values):
    row.update(values, rev=row['rev']+1)


def grant(state, key, until):
    schema.day(until)
    require(until >= desk.date.today().isoformat(), '授权截止日已过。')
    state.grants[key] = until


def active_goal(goals, key):
    require(key in goals and goals[key]['status'] == '进行中', '请先选择进行中的主目标。')


def apply(state, change, new_id, now):
    """Run on a private copy both at preview and immediately before commit."""
    data = state.data
    goals, projects = data['goals'], data['projects']
    require(isinstance(change, dict))
    action, key = change.get('action'), change.get('id')
    if action == 'decision':
        from . import decisions
        return decisions.apply(state, change, new_id, now)
    if action == 'goal':
        keys(change, 'action id title success horizon')
        values = {k: change[k] for k in ('title', 'success', 'horizon')}
        if key == '':
            goals[new_id] = dict(values, id=new_id, rev=1, rank=len(goals)+1, status='进行中', origin=None)
        else:
            g = existing(goals, key)
            require(g['status'] != '已归档', '请先重开目标。')
            touch(g, **values)
        return '保存目标', [values['title'], values['success'], values['horizon']]
    if action == 'rank':
        keys(change, 'action id rank')
        g = existing(goals, key)
        schema.integer(change['rank'], 1, len(goals))
        order = sorted(goals, key=lambda k: goals[k]['rank'])
        order.remove(key)
        order.insert(change['rank']-1, key)
        for i, k in enumerate(order, 1):
            if goals[k]['rank'] != i:
                touch(goals[k], rank=i)
        return '调整目标顺序', [goals[k]['title'] for k in order]
    if action == 'goalStatus':
        keys(change, 'action id status')
        g = existing(goals, key)
        status = change['status']
        require(status in schema.GOAL_STATES and status != g['status'])
        touch(g, status=status)
        return '更改目标状态', [g['title'], status, '保留原项目及任务。']
    if action == 'source':
        keys(change, 'action id ref until')
        g = existing(goals, key)
        ref = change['ref']
        if ref is None:
            require(g['origin'] and change['until'] == '')
            state.grants.pop(key, None)
            touch(g, origin=None)
            return '解除目标来源', [g['title'], '保留场景记忆。']
        schema.origin(ref)
        source = next((m for m in sources(ref['scene']) if m['id'] == ref['id'] and m['rev'] == ref['rev']), None)
        require(source, '来源记忆已变化，请重选。')
        grant(state, key, change['until'])
        touch(g, origin=ref)
        return '关联已批准的目标记忆', [g['title'], desk.SCENES[ref['scene']]['name'], source['label'],
                                  '仅跟踪标题、状态与版本，授权至 '+change['until']+'。不会改写原记忆。']
    if action == 'project':
        keys(change, 'action id title goalId ownerScene brief deadlineAt criteria')
        values = {k: change[k] for k in ('title', 'goalId', 'ownerScene', 'brief', 'deadlineAt')}
        labels = change['criteria']
        require(isinstance(labels, list) and len(labels) <= 40)
        values['criteria'] = [dict(label=s, confirmedAt='') for s in labels]
        if key == '':
            projects[new_id] = dict(values, id=new_id, rev=1, status='草稿')
        else:
            p = existing(projects, key)
            require(p['status'] in ('草稿', '进行中', '暂停'), '请先重开项目。')
            if p['status'] == '进行中':
                active_goal(goals, values['goalId'])
            touch(p, **values)
        goal = existing(goals, values['goalId'])['title'] if values['goalId'] else '未归类'
        scene = desk.SCENES.get(values['ownerScene'], {}).get('name', '未选主责')
        return '保存项目' if key else '保存委托草稿', [
            values['title'], goal+' · '+scene, values['brief'], values['deadlineAt'] or '未设硬截止', *labels]
    if action == 'projectStatus':
        keys(change, 'action id status')
        p = existing(projects, key)
        status = change['status']
        require(status in TRANSITIONS[p['status']], '项目状态已变化，请重新核对。')
        if status in ('进行中', '待验收', '已完成'):
            active_goal(goals, p['goalId'])
        if status == '已完成':
            current = relay.checked_project(state, key)
            require(current['satisfied'], relay.BLOCKED)
            require(all(c['confirmedAt'] for c in p['criteria']), '还有验收条件尚未确认。')
            require(not current['staleCriteria'], '验收依据已经变化，请重新确认每一项条件。')
            p.setdefault('acceptances', []).append(dict(rev=p['rev']+1, at=now,
                total=len(current['items']), digest=current['acceptanceKey']))
        if status in ('进行中', '草稿'):
            for c in p['criteria']:
                c['confirmedAt'] = ''
                c.pop('basis', None)
        touch(p, status=status)
        return '更改项目状态', [p['title'], status, '重开后需重新验收。' if status in ('进行中', '草稿') else '']
    if action == 'criterion':
        keys(change, 'action id index confirmed')
        p = existing(projects, key)
        require(p['status'] == '待验收' and type(change['confirmed']) is bool)
        schema.integer(change['index'], 0, len(p['criteria'])-1)
        criterion = p['criteria'][change['index']]
        criterion.pop('basis', None)
        if change['confirmed']:
            current = relay.checked_project(state, key)
            if relay.requires_proof(current):
                require(current['satisfied'], relay.BLOCKED)
            if current['satisfied']:
                criterion['basis'] = current['acceptanceKey']
        criterion['confirmedAt'] = now if change['confirmed'] else ''
        touch(p)
        return '确认验收条件' if change['confirmed'] else '撤销验收', [p['title'], criterion['label']]
    if action == 'time':
        has_limit = 'careerLimitMin' in change
        keys(change, 'action localDate tz minutes reservedMin'+(' careerLimitMin' if has_limit else ''))
        rows = data['availability']
        old = next((a for a in rows.values() if a['localDate'] == change['localDate']), None)
        values = {k: change[k] for k in ('localDate', 'tz', 'minutes', 'reservedMin')}
        if old:
            touch(old, **values)
        else:
            rows[new_id] = dict(values, id=new_id, rev=1)
        schema.integer(values['minutes'], 0, 1440)
        schema.integer(values['reservedMin'], 0, values['minutes'])
        row = old or rows[new_id]
        details = [values['localDate']+' UTC'+values['tz'],
                   f"总计 {values['minutes']} 分钟，预留 {values['reservedMin']} 分钟。"]
        # Older clients cannot implicitly remove a saved cap.
        if has_limit and change['careerLimitMin'] is None:
            if row.pop('careerLimitMin', None) is not None:
                details.append('解除当天工作时间上限。')
        elif has_limit:
            schema.integer(change['careerLimitMin'], 0, 1440)
            row['careerLimitMin'] = change['careerLimitMin']
        if 'careerLimitMin' in row:
            details.append(f"工作相关限制当天最多安排 {row['careerLimitMin']} 分钟，临时试排也遵守。")
        return '保存可用时间', details
    if action == 'relay':
        return relay.connect(state, change, new_id)
    if action == 'evidence':
        from . import evidence
        return evidence.apply(state, change, new_id)
    if action in ('link', 'renew', 'revoke', 'unlink', 'edge', 'removeEdge'):
        return links.apply(state, change, new_id)
    raise ValueError('不支持的项目操作。')
