"""Single-task writes in the short-lived linked-library process."""
from datetime import datetime
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import desk
from observation import fingerprint
from voice import scenes
from voice.source import directory


def publish(entry, temp, name):
    if sys.platform == 'darwin':
        # RENAME_EXCL also works on volumes without hard links.
        import ctypes
        rename = ctypes.CDLL(None, use_errno=True).renameatx_np
        if rename(entry, os.fsencode(temp), entry, os.fsencode(name), 0x00000004):
            raise OSError(ctypes.get_errno(), '无法追加任务版本')
    else:
        os.link(temp, name, src_dir_fd=entry, dst_dir_fd=entry, follow_symlinks=False)


def append_task(group, task):
    """Publish one complete new version without replacing a concurrent save."""
    desk.check(group == '任务', '只能写入任务。')
    path = desk.ident(task['id'])
    rev = task['rev'] + 1
    desk.check(0 < rev <= 999999, '版本号超出范围。')
    task.update(rev=rev, at=datetime.now().astimezone().isoformat(timespec='seconds'))
    if rev == 1:
        Path(group).mkdir(mode=0o700, exist_ok=True)
    with directory(group) as tasks:
        if rev == 1:
            os.mkdir(path, 0o700, dir_fd=tasks)
        with directory(path, tasks) as entry:
            versions = sorted(n for n in os.listdir(entry) if n.endswith('.json'))
            desk.check(len(versions) == rev-1 and (rev == 1 or versions[-1] == f'{rev-1:06}.json'),
                       '记录已更新，请重新查询。')
            temp = desk.uid()+'.tmp'
            fd = os.open(temp, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600, dir_fd=entry)
            try:
                with os.fdopen(fd, 'w') as out:
                    json.dump(task, out, ensure_ascii=False, indent=2)
                    out.flush()
                    os.fsync(out.fileno())
                publish(entry, temp, f'{rev:06}.json')
            finally:
                try:
                    os.unlink(temp, dir_fd=entry)
                except FileNotFoundError:
                    pass
    return task


def plan(change, key, epoch):
    journal = scenes.load_journal()
    scene = change['scene']
    if change['kind'] == 'create':
        desk.check(scene in desk.SCENES, '请选择工作场景。')
        title = desk.clean(change['title'], 110)
        desk.check(title, '请填写任务标题。')
        return dict(scene=scene, title=title, text=desk.clean(change.get('text', ''), 12000),
                    state='待处理', step=desk.SCENES[scene]['steps'][0],
                    fields=['']*len(desk.SCENES[scene]['fields']))
    desk.check(change['kind'] == 'advance' and (scene in desk.SCENES or scene == 'overview'),
               '请选择可更新的任务。')
    items = scenes.collect(scene, '', False, journal)
    card = scenes.build_card(dict(scene=scene), False, journal, items=items)
    i = change['index']
    desk.check(fingerprint(key, epoch, card['revision']) == change['revision']
               and type(i) is int and 0 <= i < len(card['rows']) and card['rows'][i].get('state') in desk.STATES[:2],
               '进度已变化或任务不可更新，请重新查询。')
    row = items[i]
    task = journal.tasks[row['version'][0]]
    desk.check(scenes.independent(task) and not journal.problem(task) and scenes.task_row(task) == row,
               '任务已变更，请重新查询。')
    return dict(task, state=desk.STATES[desk.STATES.index(task['state'])+1])


def run(request):
    if 'change' in request:
        task = plan(request['change'], request['key'], request['epoch'])
        return dict(task=task, before=desk.STATES[desk.STATES.index(task['state'])-1] if task.get('id') else '')
    task = request['approved']
    journal = scenes.load_journal()
    if task.get('id'):
        old = desk.current_task(task, journal)
        desk.check(scenes.independent(old) and old['state'] in desk.STATES[:2] and
                   dict(old, state=desk.STATES[desk.STATES.index(old['state'])+1]) == task,
                   '任务已变更，请重新查询。')
    saved = desk.save(task, store=append_task)
    return dict(title=saved['title'], scene=saved['scene'], state=saved['state'], rev=saved['rev'])


if __name__ == '__main__':
    os.fchdir(int(sys.argv[1]))
    desk.DATA = Path('.')
    try:
        print(json.dumps(run(json.load(sys.stdin))))
    except ValueError as err:
        print(json.dumps(dict(error=str(err))))
