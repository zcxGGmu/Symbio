"""On-demand personal review reminders. Only per-event choices are persisted."""
from datetime import date, timedelta
import hashlib
import json
import re

import desk
import knowledge as lib
import knowledge_changes as changes
import knowledge_impact
import knowledge_research as research
from desk import check

DELAY = {'tomorrow': 1, 'week': 7}
CHOICES = ('tomorrow', 'week', 'ignore', 'done')
DAMAGED = '回访设置无法读取，请核对备份。'
STALE = '回访事项已变化，请刷新后再处理。'


def validate(obj):
    check(isinstance(obj, dict) and len(obj) <= 12000, DAMAGED)
    for key, value in obj.items():
        check(isinstance(key, str) and re.fullmatch('[0-9a-f]{64}', key)
              and isinstance(value, dict) and set(value) == {'choice', 'until'}
              and value['choice'] in CHOICES and isinstance(value['until'], str), DAMAGED)
        until = value['until']
        if value['choice'] in DELAY:
            check(until and desk.valid_date(until), DAMAGED)
        else:
            check(not until, DAMAGED)
    return obj


def load():
    path = lib.base()/'followup.json'
    check(not path.is_symlink(), DAMAGED)
    if not path.exists():
        return {}
    check(path.is_file() and path.stat().st_size <= 1900000, DAMAGED)
    return validate(json.loads(path.read_text('utf-8')))


def event(kind, row, *identity, **fields):
    # Bind to the edition / acceptance, not title edits or unrelated shelf revisions.
    parts = (getattr(desk.ZONE, 'practice', False), kind, row['id'], *identity)
    key = hashlib.sha256(json.dumps(parts).encode()).hexdigest()
    return dict(kind=kind, key=key, id=row['id'], title=row['title'], **fields)


def events(today):
    rows = lib.listing({})['rows']
    docs = {r['id']: r for r in rows if not r.get('trashed') and r['state'] not in ('已忽略', '已撤回')}
    journal = desk.journal()
    index = None
    counts = {}

    def impact(row):
        nonlocal index
        if index is None:
            index = knowledge_impact.ImpactIndex(rows, journal)
        key = row['id']
        if key not in counts:
            counts[key] = {name: len(items) for name, items in index.impact(row).items()}
        return counts[key]

    affected, tasks, reviews, topics = [], [], [], []
    for row in docs.values():
        due = row.get('reviewAt', '')
        if due and due > today:
            due = ''
        pending = row.get('pending')
        version, epoch = row['version'], row.get('epoch', 1)
        fields = dict(version=version, folder=row['subject'], due=due)
        if pending:
            versions = lib.require(row)['versions']
            label = changes.change_label(versions[version - 1], versions[pending - 1])
            item = event('pending', row, version, pending, epoch, due, pending=pending,
                         label=label, impact=impact(row), **fields)
            (affected if any(item['impact'].values()) else reviews).append(item)
        elif due:
            reviews.append(event('due', row, version, epoch, due, **fields))

    for task in journal.tasks.values():
        basis = task.get('basis') or {}
        if (task['scene'] != 'review' or task['state'] != '已验收'
                or basis.get('kind') != 'knowledge' or basis.get('id') not in docs
                or journal.problem(task, strict=True)):
            continue
        row = docs[basis['id']]
        tasks.append(event('task', task, task.get('epoch', 1), rev=task['rev'], at=task['at'],
                           source=row['id'], sourceTitle=row['title'], sourceRev=row['rev'],
                           folder=row['subject'], version=basis['version'], impact=impact(row),
                           question=task.get('sourceQuestion') or row.get('question', '')))

    for topic in research.topics():
        if not topic['archived'] and topic['folder'] and topic['due'] and topic['due'] <= today:
            topics.append(event('topic', topic, topic['due'], due=topic['due'], series=topic['series'],
                                folder=topic['folder'], question=topic['question']))

    affected.sort(key=lambda i: (-sum(i['impact'].values()), i['due'] or '9999-12-31', i['id']))
    tasks.sort(key=lambda i: (i['at'], i['id']), reverse=True)
    reviews.sort(key=lambda i: (i['kind'] != 'pending', i['due'] or '9999-12-31', i['id']))
    topics.sort(key=lambda i: (i['due'], i['id']))
    return affected + tasks + reviews + topics


def action(d):
    op = d.get('op')
    zone = d.get('practice', False)
    check(op in ('knowledgeFollowupList', 'knowledgeFollowupSet') and d.get('scene') == 'review'
          and type(zone) is bool and zone is getattr(desk.ZONE, 'practice', False), '请核对回访资料区。')
    change = op == 'knowledgeFollowupSet'
    with lib.writing() if change else desk.LOCK:
        today = lib.now()[:10]
        rows = events(today)
        # Keep choices for temporarily blocked tasks. A pending upstream edition
        # may later be rejected, restoring the same accepted task.
        saved = {k: v for k, v in load().items() if not v['until'] or v['until'] > today}
        if change:
            key, choice = d.get('key'), d.get('choice')
            check(d.get('confirm') is True and choice in (*CHOICES, 'restore'), '请确认本次回访操作。')
            check(isinstance(key, str) and any(item['key'] == key for item in rows)
                  and (key in saved) == (choice == 'restore'), STALE)
            if choice == 'restore':
                del saved[key]
            else:
                until = ''
                if choice in DELAY:
                    until = (date.fromisoformat(today) + timedelta(days=DELAY[choice])).isoformat()
                saved[key] = dict(choice=choice, until=until)
            lib.write(lib.base()/'followup.json', validate(saved))
        return dict(today=today, items=[r for r in rows if r['key'] not in saved],
                    hidden=[dict(r, **saved[r['key']]) for r in rows if r['key'] in saved])
