"""Video-only daily research. An active workbench and a headless wake share one claim."""
from datetime import datetime, timedelta, timezone
import json
import re
import threading
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import desk
from desk import check
from studio_content import database, encode, fields, integer, zone
import studio_sources
import studio_topics as topics

OPS = {'makerContentScheduleGet': '', 'makerContentScheduleTick': '',
       'makerContentSchedulePreview': 'value rev version', 'makerContentScheduleSet': 'value rev version approved'}
DEFAULT = dict(enabled=False, at='08:00', tz='Asia/Shanghai', days=list(range(7)))
RETRY = timedelta(minutes=30)
LEASE = timedelta(minutes=12)


def validate(value):
    fields(value, 'enabled at tz days'+(' editor' if isinstance(value, dict) and 'editor' in value else ''))
    check(value.get('editor', 'local') in ('local', 'dsh', 'codex'), '未知编审方式。')
    check(type(value['enabled']) is bool, '请确认自动研究开关。')
    at, tz, days = value['at'], value['tz'], value['days']
    check(isinstance(at, str) and re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', at), '时间格式为 HH:MM。')
    check(isinstance(tz, str) and re.fullmatch('[a-zA-Z0-9_+/-]{1,64}', tz), '时区无效。')
    try:
        ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError('请使用有效的时区，例如 Asia/Shanghai。') from None
    check(isinstance(days, list) and 0 < len(days) <= 7 and
          all(type(d) is int and 0 <= d < 7 for d in days) and len(set(days)) == len(days), '请选择每周执行日。')
    return dict(value, days=sorted(days))


def read(db):
    if db and db.execute("SELECT 1 FROM sqlite_master WHERE name='topic_schedule'").fetchone():
        row = db.execute('SELECT data FROM topic_schedule WHERE id=1').fetchone()
        if row:
            plan = json.loads(row[0])
            validate(plan['value'])
            return plan
    return dict(version=0, rev=None, scope='', value=DEFAULT)


def signature(config):
    # Includes built-ins. A changed directory must not silently expand an existing grant.
    return topics.fingerprint([zone(), config['rev'], config['value'], config['scope']])


def day_key(now, plan):
    return now.date().isoformat()+'@'+plan['value']['tz']+'#'+str(plan['rev'])


def next_slot(now, value, today):
    # Search by wall time, rolling a skipped spring hour forward and picking the first fall hour.
    for n in range(0 if today else 1, 8):
        day = now.date()+timedelta(days=n)
        if day.weekday() in value['days']:
            wall = datetime.fromisoformat(day.isoformat()+'T'+value['at'])
            for _ in range(181):
                moment = wall.replace(tzinfo=now.tzinfo)
                if datetime.fromtimestamp(moment.timestamp(), now.tzinfo).replace(tzinfo=None) == wall:
                    return moment
                wall += timedelta(minutes=1)
    raise ValueError('所选时区没有可用的执行时刻。')


def status(db, plan, config, instant):
    value = plan['value']
    stale = value['enabled'] and plan['scope'] != signature(config)
    result = dict(value=value, version=plan['version'], rev=config['rev'], stale=stale, due=False,
                  active=value['enabled'] and not stale, next='', last=None)
    if plan.get('grant'):
        result['runtime'] = plan.get('runtime', {})
    if not result['active']:
        return result
    now = instant.astimezone(ZoneInfo(value['tz']))
    slot = day_key(now, plan)
    rows = []
    if topics.exists(db):
        last = db.execute("SELECT started,state,id FROM topic_runs WHERE day!='' ORDER BY rowid DESC LIMIT 1").fetchone()
        if last:
            result.update(last=dict(last))
        rows = db.execute('SELECT id,state,started FROM topic_runs WHERE day=? ORDER BY rowid DESC', (slot,)).fetchall()
    target = next_slot(now, value, True)
    if rows:
        old = rows[0]
        retry = datetime.fromisoformat(old['started']).astimezone(timezone.utc)+RETRY
        # Once a paid call has been reserved, a crash cannot authorize another pair.
        sent = topics.get(db, old['id']).get('sent', 0)
        if (sent or len(rows) >= 2 or old['state'] not in ('failed', 'interrupted', 'running')
                or retry.astimezone(now.tzinfo).date() != now.date()):
            target = next_slot(now, value, False)
        elif retry.timestamp() > target.timestamp():
            target = retry.astimezone(now.tzinfo)
    result.update(due=target.timestamp() <= instant.timestamp(), next=target.isoformat(timespec='minutes'))
    return result


def claim(instant, external=False):
    with database() as db:
        plan = read(db)
        if not plan['value']['enabled'] or not status(db, plan, studio_sources.current(db), instant)['due']:
            return None
    with database(create=True) as db:
        plan, config = read(db), studio_sources.current(db)
        state = status(db, plan, config, instant)
        mode = plan['value'].get('editor', 'local')
        if not state['due'] or (mode == 'codex') != external:
            return None
        if topics.exists(db):
            for row in db.execute("SELECT started FROM topic_runs WHERE state='running'"):
                if instant-datetime.fromisoformat(row[0]) <= LEASE:
                    return None
        now = instant.astimezone(ZoneInfo(plan['value']['tz']))
        key, fresh = topics.reserve(db, config, uuid4().hex, now, day_key(now, plan))
        if fresh and mode != 'local':
            run = topics.get(db, key)
            run.update(editorMode=mode, scheduleVersion=plan['version'], phase='collecting', sent=0,
                       grant=plan.get('grant', ''))
            topics.save(db, run)
        return key if fresh else None


def tick(background=False, now=None, external=False):
    """At most one successful scheduled edition per configured day. Manual refresh stays independent."""
    run = claim(now or datetime.now(timezone.utc), external)
    if run:
        args = (run, zone())
        if background:
            threading.Thread(target=topics.collect, args=args, daemon=True, name='video-daily-'+run).start()
        else:
            topics.collect(*args)
    return run


def action(d, *, external=False):
    op = d['op']
    proof = ' grant' if op == 'makerContentScheduleSet' and 'grant' in d else ''
    fields(d, 'op scene practice '+OPS[op]+proof)
    now = datetime.now(timezone.utc)
    if op == 'makerContentScheduleTick':
        return dict(run=tick(background=True))
    save = op == 'makerContentScheduleSet'
    with database(create=save) as db:
        config, before = studio_sources.current(db), read(db)
        if op == 'makerContentScheduleGet':
            return status(db, before, config, now)
        check(integer(d['rev'], 0) == config['rev'] and integer(d['version'], 0) == before['version'],
              '来源或计划已经更新，请重新核对。')
        value = validate(d['value'])
        plan = dict(value=value, version=before['version']+1, rev=config['rev'], scope=signature(config))
        if value['enabled'] and value.get('editor') == 'codex':
            check(zone() and external, '仅授权的练习区 Agent 可绑定外部日程。')
        if value['enabled'] and value.get('editor') == 'dsh':
            import studio_inquiry
            grant, runtime, instructions = studio_inquiry.permission(plan)
            if not save:
                return dict(status(db, plan, config, now), grant=grant, runtime=runtime,
                            instructions=[instructions, studio_inquiry.RESEARCH, studio_inquiry.EDIT])
            check(d.get('grant') == grant, '模型、研究范围或计划已变化，请重新核对。')
            plan.update(grant=grant, runtime=runtime)
        if save:
            check(d['approved'] is True, '请先核对每日计划和来源。')
            db.execute('CREATE TABLE IF NOT EXISTS topic_schedule (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
            db.execute('INSERT OR REPLACE INTO topic_schedule VALUES (1,?)', (encode(plan),))
            if topics.exists(db):
                for row in db.execute("SELECT id FROM topic_runs WHERE state='running' AND day!=''").fetchall():
                    run = topics.get(db, row[0])
                    run.update(state='cancelled', error='每日计划已更改，停止后续读取。')
                    topics.save(db, run)
        return status(db, plan, config, now)


def run_due(practice):
    """One synchronous wake for the host. Never installs an agent or inherits daily-news settings."""
    check(type(practice) is bool, '请明确资料区。')
    previous = zone()
    desk.ZONE.practice = practice
    try:
        return tick()
    finally:
        desk.ZONE.practice = previous
