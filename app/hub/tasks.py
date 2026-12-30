"""Small projections only. Do not expose the journal, prompts or editor state."""
import desk
from books import dispatch


def load():
    for group in ('任务', '经验', '评价'):
        base = desk.root()/group
        desk.check(not base.is_symlink() and not any(p.is_symlink() for p in base.glob('*'))
                   and not any(p.is_symlink() for p in base.glob('*/*.json')), '本地记录路径异常。')
    return desk.journal()


class Projection:
    """Lazily read one journal per projection, including when a source is unavailable."""
    def __init__(self):
        self.attempted = False
        self.journal = None

    def read(self):
        if not self.attempted:
            self.attempted = True
            self.journal = load()
        desk.check(self.journal is not None, '本次任务读取不完整。')
        return self.journal


def reference(t):
    key = desk.ident(t['id'])
    rev, epoch = t['rev'], t.get('epoch', 1)
    desk.check(all(type(v) is int and v > 0 for v in (rev, epoch))
               and t['state'] in desk.STATES, '进度记录格式异常。')
    return dict(scene=t['scene'], id=key, version=dict(rev=rev, epoch=epoch),
                state=t['state'], availability='available', reasonCodes=[])


def independent(t):
    return not any(t.get(k) for k in ('parent', 'handoff', 'grants', 'basis', 'scope'))


def eligible(t, names):
    h = t.get('handoff')
    return (h and t['scene'] in names and h['origin'] in names
            and not t.get('scope') and not t.get('basis'))


def choices(names):
    # Only after explicitly requesting a selector. Neither title nor purpose is safe.
    if len(names) < 2:
        return []
    rows = [dict(id=t['id'], rev=t['rev'], origin=t['handoff']['origin'],
                 scene=t['scene'], at=t['at'])
            for t in load().tasks.values() if eligible(t, names)]
    return sorted(rows, key=lambda r: (r['at'], r['id']), reverse=True)


def select(names, picks):
    error = '协作范围或版本已变，请重新选择。'
    desk.check(isinstance(picks, list) and len(picks) <= 100, error)
    selected = {}
    if picks:
        journal = load()
        for ref in picks:
            desk.check(isinstance(ref, dict) and set(ref) == {'id', 'rev'}
                       and type(ref['rev']) is int, error)
            key = desk.ident(ref['id'])
            t = journal.tasks.get(key)
            desk.check(t and key not in selected and eligible(t, names) and t['rev'] == ref['rev'], error)
            selected[key] = (t['scene'], t['handoff']['origin'], t['parent'])
    return selected


def handoff(t, letter):
    status = letter['effective']
    if status == '已接收' and letter['accepted']:
        status = '待回执'
    item = dict(reference(t), kind='handoff', openAction='mail')
    if status in ('待接收', '已接收', '待回执', '已回执'):
        item.update(origin=letter['origin'], transferState=status)
        if status == '待接收':
            item.update(reasonCodes=['PENDING'])
        if status == '待回执':
            item.update(reasonCodes=['RECEIPT_DUE'])
    else:
        label, reason = {'已撤回': ('已撤回', 'WITHDRAWN'), '已退回': ('已退回', 'RETURNED'),
                         '授权已到期': ('已到期', 'EXPIRED')}.get(status, ('已冻结', 'UPSTREAM'))
        item.update(availability='blocked', transferState=label, reasonCodes=[reason], openAction=None)
    return item


def collect(journal, scope):
    rows, paired, books = [], set(), []
    partial = False
    pending = set(scope['transfers'])
    for t in journal.tasks.values():
        h = t.get('handoff')
        if not h:
            continue
        key = t['id']
        # A book letter creates a synthetic parent. Only collapse a verified pair.
        ref = None
        if h['origin'] == 'read' and 'read' in scope['scenes'] and t['parent'] in journal.tasks:
            source = dispatch._origin(dict(h, sender=t['parent']))
            if source:
                paired.add(t['parent'])
                ref = source[0]
        if key not in pending or not eligible(t, scope['scenes']):
            continue
        if scope['transfers'][key] != (t['scene'], h['origin'], t['parent']):
            continue
        pending.remove(key)
        item = handoff(t, journal.letter(t))
        if ref and item['availability'] == 'available':
            books.append((item, ref))
        rows.append(item)
    if books:
        try:
            versions = dispatch.progress_sources(scope['zone'], {(r['kind'], r['id']) for _, r in books})
        except (OSError, ValueError):
            versions, partial = {}, True
        for item, ref in books:
            version = versions.get((ref['kind'], ref['id']))
            if version != ref['rev']:
                item['availability'] = 'recheck'
                item['reasonCodes'].append('SOURCE_MISSING' if version is None else 'NEW_EDITION')
    for t in journal.tasks.values():
        if t['scene'] not in scope['scenes'] or t['id'] in paired or not independent(t):
            continue
        item = dict(reference(t), kind='task', title=desk.clean(t['title'], 110),
                    reviewAt=desk.valid_date(t.get('due', '')), openAction='task')
        rows.append(item)
    return rows, partial or bool(pending)


def order(item, today):
    review = item.get('reviewAt', '')
    state = item['state']
    rank = {'待验收': 1, '进行中': 2, '待处理': 3, '搁置': 4, '已验收': 5}[state]
    if item['availability'] == 'blocked':
        rank = 6
    elif item.get('transferState') in ('待接收', '待回执') or item['availability'] == 'recheck':
        rank = 1
    elif review and review <= today and rank < 4:
        rank = 0
    return rank, review or '9999-12-31', item['scene'], item['id']
