"""A scheduled Codex session can drive a separate, public-only video exercise library.

Only exchange versioned JSON on stdin/stdout. No model clients, account discovery,
scheduler installation or access to production data. The caller owns its wake-ups.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import desk
from desk import check
import studio_content as content
import studio_inquiry as inquiry
import studio_schedule as schedule
import studio_sources
import studio_topics as topics
import studio_writer


def bind(folder):
    root = Path(folder)
    check(root.is_absolute() and root.resolve() == root and root.name == 'symbio-editorial-lab',
          '需要独立的公开资料练习目录。')
    root.mkdir(mode=0o700, exist_ok=True, parents=True)
    desk.DATA = root
    desk.ZONE.practice = True


def public_plan():
    with content.database() as db:
        plan = schedule.read(db)
        config = studio_sources.current(db)
    check(content.zone() and config['value'] == studio_sources.DEFAULT and config['rev'] == 0,
          '本入口仅处理默认公开来源，不自动读取自定义信息。')
    return plan


def configure(enabled):
    plan = public_plan()
    value = dict(schedule.DEFAULT, enabled=enabled, editor='codex')
    return schedule.action(dict(op='makerContentScheduleSet', scene='video', practice=True, approved=True,
                                rev=0, version=plan['version'], value=value), external=True)


def supplement(run, rows):
    """Follow-up reading in an explicitly public exercise. No HTTP API for arbitrary URLs."""
    check(run.get('phase') == 'researching' and run['state'] == topics.RUNNING, '已结束研究。')
    remaining = inquiry.MAX_PAGES-run['progress']['attempts']
    check(isinstance(rows, list) and 1 <= len(rows) <= remaining, '超出本轮正文读取上限。')
    used = {x['url'] for x in run['articles'].values()}
    by_id = {x['id']: x for x in run['pool']}
    batch = []
    for spec in rows:
        content.fields(spec, 'item title url')
        url = content.text(spec['url'], 1000)
        check(url not in used and isinstance(spec['item'], str) and spec['item'] in by_id
              and not urlsplit(url).query, '补充来源不合规。')
        used.add(url)
        row = dict(title=content.text(spec['title'], 160), url=url, sourceUrl=url,
                   source=urlsplit(url).hostname, summary='', published='', rank=None, heat='', kind='补充阅读')
        check(inquiry.allowed(row), '仅限可直接读取的公开正文。')
        batch.append((spec['item'], row))
    with content.database(create=True) as db:
        inquiry.authorized(db, run)
        current = topics.get(db, run['id'])
        check(current == run, '资料已变更。')
        first = run['progress']['attempts']+1
        run['progress']['attempts'] += len(batch)
        run['progress']['planned'] += len(batch)
        topics.save(db, run)
    with ThreadPoolExecutor(max_workers=inquiry.BATCH) as workers:
        for nth, ((item, row), data) in enumerate(zip(batch, workers.map(inquiry.read_article, [e for _, e in batch])), first):
            if data:
                ref = 'R'+str(nth)
                run['articles'][ref] = dict(data, item=item, url=row['url'], source=row['source'],
                                             title=row['title'], published='')
                row['checked'] = data['checked']
                by_id[item]['evidence'].append(row)
                run['progress']['read'] += 1
    with content.database(create=True) as db:
        inquiry.authorized(db, run)
        stored = topics.get(db, run['id'])
        check(stored['state'] == topics.RUNNING and stored['phase'] == 'researching'
              and stored['progress']['attempts'] == run['progress']['attempts'], '补充阅读已失效。')
        topics.save(db, run)


def execute(op, key='', payload=None):
    plan = public_plan()
    if op in ('enable', 'disable'):
        return configure(op == 'enable')
    check(plan['value'].get('editor') == 'codex', '尚未绑定本练习资料区。')
    if op == 'due':
        check(plan['value']['enabled'], '计划已停止。')
        key = schedule.tick(external=True)
        if not key:
            today = schedule.day_key(datetime.now(ZoneInfo(plan['value']['tz'])), plan)
            with content.database() as db:
                row = db.execute('SELECT id FROM topic_runs WHERE day=? ORDER BY rowid DESC LIMIT 1',
                                 (today,)).fetchone() if topics.exists(db) else None
            if not row:
                return dict(state='not_due')
            key = row[0]
    with content.database() as db:
        run = topics.get(db, key)
    check(run.get('editorMode') == 'codex' and run['day'], '不是本计划的记录。')
    if op == 'supplement':
        supplement(run, payload)
    elif op == 'notes':
        inquiry.study(run, payload)
    elif op == 'edit':
        check(run['state'] == 'running' and run.get('phase') == 'editing', '本轮未处于编审阶段。')
        check(inquiry.finish(run, run['notes'], payload, 'Codex · 公开来源'), '计划已停止。')
    elif op == 'fail':
        inquiry.failed(run, '本轮未完成证据检查或编审，未立项。')
    with content.database() as db:
        run = topics.get(db, key)
        if run['state'] == topics.RUNNING:
            inquiry.authorized(db, run)
    result = dict(run=key, state=run['state'], phase=run.get('phase'), counts=run.get('counts'),
                  progress=run.get('progress'), error=run.get('error'))
    if run['state'] == 'running' and run['phase'] in ('researching', 'editing'):
        result.update(instruction=inquiry.EDIT if run.get('notes') else inquiry.RESEARCH,
                      material=inquiry.packet(run, run.get('notes'), extended=True))
    elif run['state'] == 'ready':
        result.update(topics=run['topics'], started=run['started'], ended=run['ended'], editor=run['editor'])
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('operation', choices=['enable', 'disable', 'due', 'get', 'supplement', 'notes', 'edit', 'fail'])
    parser.add_argument('run', nargs='?', default='')
    args = parser.parse_args()
    bind(args.folder)
    try:
        data = json.loads(desk.clean(sys.stdin.read(85001), 85000),
                          object_pairs_hook=studio_writer.unique) if args.operation in ('supplement', 'notes', 'edit') else None
        print(content.encode(execute(args.operation, args.run, data)))
    except (ValueError, RecursionError) as exc:
        raise SystemExit(str(exc)) from None


if __name__ == '__main__':
    main()
