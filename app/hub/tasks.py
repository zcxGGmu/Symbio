"""Small projections only. Do not expose the journal, prompts or editor state."""
import desk


def load():
    for group in ('任务', '经验', '评价'):
        base = desk.root()/group
        desk.check(not base.is_symlink() and not any(p.is_symlink() for p in base.glob('*'))
                   and not any(p.is_symlink() for p in base.glob('*/*.json')), '本地记录路径异常。')
    return desk.journal()


def reference(t):
    key = desk.ident(t['id'])
    rev, epoch = t['rev'], t.get('epoch', 1)
    desk.check(all(type(v) is int and v > 0 for v in (rev, epoch))
               and t['state'] in desk.STATES, '进度记录格式异常。')
    return dict(scene=t['scene'], id=key, version=dict(rev=rev, epoch=epoch),
                state=t['state'], availability='available', reasonCodes=[])


def independent(t):
    return not any(t.get(k) for k in ('parent', 'handoff', 'grants', 'basis', 'scope'))


def collect(journal, scope):
    rows = []
    for t in journal.tasks.values():
        if t['scene'] not in scope['scenes'] or not independent(t):
            continue
        item = dict(reference(t), kind='task', title=desk.clean(t['title'], 110),
                    reviewAt=desk.valid_date(t.get('due', '')), openAction='task')
        rows.append(item)
    return rows, False


def order(item, today):
    review = item.get('reviewAt', '')
    state = item['state']
    rank = {'待验收': 1, '进行中': 2, '待处理': 3, '搁置': 4, '已验收': 5}[state]
    if review and review <= today and rank < 4:
        rank = 0
    return rank, review or '9999-12-31', item['scene'], item['id']
