"""Local decision inbox. Reminders never change a plan or operate a source."""
from datetime import datetime, timedelta
import re

import desk
from observation import fingerprint
from . import changes, planner, plans, schema
from .schema import require

STALE = '提醒、项目或授权已变化，请刷新后核对。'
ACTIONS = {'read':'标为已阅', 'later':'推迟提醒', 'dismiss':'不再提示本次变化',
           'keep':'继续引用已核对的旧转述', 'pending':'恢复待处理'}
REASONS = {'historical':'用于历史对照', 'unchanged':'核对后原结论仍适用'}
LABELS = dict(EVIDENCE='依据有变化', PROGRESS='任务进度已更新', RESTORED='关联重新可用',
              REVOKED='已撤销查看', EXPIRED='授权已到期', WITHDRAWN='移交已撤回',
              RETURNED='移交已退回', UPSTREAM='上游已变化', MISSING='来源暂不可用',
              VERIFY='项目等待验收', REVIEW='交付需要复核', DUE='已到复查日', PENDING='协作待接收',
              RECEIPT='等待回执', GOAL='目标来源待复核', DEADLINE='交付时间有风险',
              BUDGET='今日可用时间已变化', ACCEPT='工作等待验收')


def validate(records):
    for row in records.values():
        schema.keys(row, 'id rev event project item kind choice reason at until seq')
        require(row['rev'] == 1 and re.fullmatch('[0-9a-f]{64}', row['event']))
        schema.integer(row['seq'])
        schema.instant(row['at'])
        require(row['kind'] in LABELS and row['choice'] in ACTIONS)
        for key in ('item', 'project'):
            if row[key] != '':
                schema.identifier(row[key])
        if row['choice'] == 'later':
            schema.instant(row['until'])
            require(datetime.fromisoformat(row['until']) > datetime.fromisoformat(row['at']))
        else:
            require(row['until'] == '')
        require(row['reason'] in REASONS if row['choice'] == 'keep' else row['reason'] == '')
    require(sorted(r['seq'] for r in records.values()) == list(range(1, len(records)+1)))


def latest(state):
    return {r['event']:r for r in sorted(state.data['decisions'].values(), key=lambda r:r['seq'])}


def can_keep(item, row):
    return bool(row and row.get('reading', {}).get('traceable') and row['reading'].get('current')
                and row['reading']['state'] == '来源有新版' and row.get('transferState') != '待接收'
                and row['version']['epoch'] == item['observedVersion']['epoch'])


def retained(state, history, item, row):
    watch = item.get('watch')
    if not watch or not can_keep(item, row) or watch['signature'] != changes.signature(row):
        return False
    entry = history.get(changes.event_key(state, item))
    return bool(entry and entry['choice'] == 'keep')


def inbox(state, report, page):
    now = plans.clock()
    today = page['today']
    require(now.date().isoformat() == today, STALE)
    current = plans.latest(state, today)
    available = next((a for a in page['availability'] if a['localDate'] == today), None)
    budget = None
    if available and now.isoformat()[-6:] == available['tz']:
        budget = available['minutes'] - available['reservedMin']
    version = current['version'] if current else 0
    minute = now.hour*60 + now.minute
    if current:
        # Never infer that time already spent is still free.
        elapsed = max(0, minute - planner.clock(current['asOf'][11:16]))
        cap = min(current['minutes'], budget) if budget is not None else current['minutes']
        remaining = max(0, cap - elapsed)
    else:
        remaining = budget
    trial = planner.build(page, now, minutes=remaining)
    projects = {p['id']:p for p in page['projects'] if p['status'] != '已归档'}
    cards = {c['id']:c for p in projects.values() for c in p['items']}
    owners = {c['id']:p['id'] for p in projects.values() for c in p['items']}
    events, history = report['events'], latest(state)
    scheduled = {s['item'] for s in current['slots']} if current else set()
    seen = {e['item'] for e in events}
    blockers = {a['item'] for e in events for a in e['affected'] if a['relation'] != '参考'}

    def add(kind, pid, item, stamp, planned=False):
        key = fingerprint(state.library, state.practice, pid, item, kind, stamp)
        events.append(dict(id=key, project=pid, item=item, kind=kind, affected=[], at='',
                           progress=cards[item]['progress'] if item else '', planned=planned or item in scheduled))

    for p in projects.values():
        pid = p['id']
        if p['status'] == '待验收':
            add('VERIFY', pid, '', p['rev'])
        if p['needsReview'] and not any(e['project'] == pid for e in events):
            add('REVIEW', pid, '', p['acceptanceKey'])
        if p['status'] != '进行中':
            continue
        for c in p['items']:
            row, k = c.get('source'), c['id']
            if k in seen or k in blockers or not row or c.get('evidenceKind') or c['progress'] == '已满足':
                continue
            due = c.get('reviewAt') or row.get('reviewAt')
            kind = {'待接收':'PENDING', '待回执':'RECEIPT'}.get(row.get('transferState'))
            if not kind and row['state'] == '待验收':
                kind = 'ACCEPT'
            if not kind and due and due <= today:
                kind = 'DUE'
            if kind:
                add(kind, pid, k, [c['rev'], changes.signature(row), due])
    for decision in trial['decisions']:
        if decision['kind'] == 'GOAL_REVIEW':
            pid = decision['project']
            add('GOAL', pid, '', projects[pid]['rev'])
    risks = []
    for conflict in trial['conflicts']:
        if conflict['kind'] in ('OVERDUE', 'CAPACITY', 'NO_MARGIN'):
            risks.append(conflict)
            for pid in sorted({owners[k] for k in conflict['items'] if k in owners}):
                if not any(e['project'] == pid and e['kind'] == 'DEADLINE' for e in events):
                    add('DEADLINE', pid, '', [today, conflict['deadlineAt'], conflict['kind'], budget, version], True)
    if current and (current['asOf'][-6:] != now.isoformat()[-6:] or
                    (available and (budget is None or budget < current['minutes']))):
        add('BUDGET', '', '', [today, version, now.isoformat()[-6:], available and available['rev']], True)

    for e in events:
        entry = history.get(e['id'])
        choice = entry['choice'] if entry else 'pending'
        until = entry['until'] if entry else ''
        if choice == 'later' and datetime.fromisoformat(until) <= now:
            choice, until = 'pending', ''
        possible = e['kind'] == 'EVIDENCE' and can_keep(state.data['items'][e['item']], cards[e['item']].get('source'))
        e.update(choice=choice, until=until, label=LABELS[e['kind']], canKeep=possible,
                 reason=REASONS.get(entry['reason'], '') if entry else '')
    events.sort(key=lambda e:(e['choice'] != 'pending', not e['planned'], e['project'], e['item']))
    pending = [e for e in events if e['choice'] == 'pending']
    triggers = [e for e in pending if e['planned'] or e['kind'] in
                ('EVIDENCE', 'RESTORED', 'DUE', 'GOAL') or e['affected']]
    suggestion = None
    if triggers:
        affected = {x for e in triggers for x in [e['item']]+[a['item'] for a in e['affected']
                    if a['relation'] != '参考']}
        # Project view IDs only, with no independent task or activity data.
        ready = [dict(item=r['item'], minutes=r['minutes'], start=r['start'], end=r['end'])
                 for r in trial['ready'][:3]]
        suggestion = dict(version=version, minutes=remaining, ready=ready, asOf=trial['asOf'],
                          affectedSlots=len(scheduled & affected), riskCount=len(risks),
                          reasons=list(dict.fromkeys(e['label'] for e in triggers))[:3])
    return dict(report, pending=len(pending), suggestion=suggestion, revision=page['revision'])


def summary(report):
    """Public counts only. No source labels, item IDs, excerpts, plan slots or scopes."""
    pending = [e for e in report['events'] if e['choice'] == 'pending']
    return dict(checkedAt=report['checkedAt'], count=len(pending), partial=report['partial'],
                impacts=len({a['item'] for e in pending for a in e['affected']}),
                replan=bool(report['suggestion']),
                reasons=list(dict.fromkeys(e['label'] for e in pending))[:3])


def apply(state, change, new_id, at):
    from . import commitments
    schema.keys(change, 'action event choice minutes reason')
    require(change['choice'] in ACTIONS)
    schema.integer(change['minutes'], 0, 10080)
    now = desk.datetime.now().astimezone()
    failures = {}
    page = commitments.view(state, failures)
    report, changed = changes.inspect(state, now.isoformat(timespec='seconds'), page, failures)
    require(not changed, STALE)
    result = inbox(state, report, dict(page, revision=''))
    event = next((e for e in result['events'] if e['id'] == change['event']), None)
    require(event, STALE)
    choice, reason = change['choice'], change['reason']
    require(choice != event['choice'] and event['choice'] != 'keep', STALE)
    until = ''
    details = [event['label'], '涉及 %d 个后续关联' % len(event['affected'])]
    if choice == 'later':
        require(change['minutes'] in (30, 60, 1440, 10080))
        due = datetime.fromisoformat(at) + timedelta(minutes=change['minutes'])
        require(due > now, STALE)
        until = due.isoformat(timespec='seconds')
        details.append('推迟至 '+until.replace('T', ' ')+'，到时重新检查授权和版本。')
    else:
        require(change['minutes'] == 0)
    if choice == 'keep':
        require(event['canKeep'] and reason in REASONS, '原转述不可追溯，或未选择沿用理由。')
        details.extend([REASONS[reason], '仅限当前项目与当前新版。原选段、授权或版本再变化时需重验。'])
    else:
        require(reason == '')
        details.append('仅更改本次提醒，不会解除阻塞、验收任务或改写计划。')
    records = state.data['decisions']
    records[new_id] = dict(id=new_id, rev=1, event=event['id'], kind=event['kind'], project=event['project'],
                           item=event['item'], at=at, choice=choice, until=until, reason=reason, seq=len(records)+1)
    return ACTIONS[choice], details
