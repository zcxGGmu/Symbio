"""H02. Test-only reader and public progress contract, independent of the live hub."""
import re
import unittest

from scenes import SCENES
from test_hub_baseline import SECRET

# Explicit paths, not automatic grants. A return to an earlier scene is a new step.
PATHS = (
    ('read', 'invest', 'media', 'video', 'review'),
    ('film', 'inspiration', 'radar', 'career', 'media', 'review'),
)
STATES = {'待处理', '进行中', '待验收', '已验收', '搁置'}
TRANSFERS = {'待接收', '已接收', '待回执', '已回执', '已退回', '已撤回', '已冻结', '已到期'}
REASONS = {'PENDING', 'RECEIPT_DUE', 'UPSTREAM', 'EXPIRED', 'RETURNED', 'WITHDRAWN',
           'NEW_EDITION', 'SOURCE_MISSING', 'UNAVAILABLE'}
FIELDS = {'scene', 'kind', 'id', 'version', 'state', 'availability', 'reasonCodes', 'openAction'}


def validate(item):
    kind = item['kind']
    extra = {'title', 'reviewAt'} if kind == 'task' else {'origin', 'transferState'}
    version = item['version']
    if not (FIELDS <= item.keys() <= FIELDS | extra
            and kind in ('task', 'handoff') and item['scene'] in SCENES
            and re.fullmatch('[a-f0-9]{16}', item['id'])
            and set(version) == {'rev', 'epoch'}
            and all(type(v) is int and v > 0 for v in version.values())
            and item['availability'] in ('available', 'blocked', 'recheck')
            and item['state'] in STATES and isinstance(item['reasonCodes'], list)
            and set(item['reasonCodes']) <= REASONS
            and item['openAction'] in ('task', 'mail', None)
            and SECRET not in str(item)):
        raise ValueError('进度字段或引用无效')
    if kind == 'handoff':
        if (item.get('transferState') not in TRANSFERS or item['openAction'] == 'task'
                or ('origin' in item and item['origin'] not in SCENES)):
            raise ValueError('协作字段无效')
    elif item['openAction'] == 'mail':
        raise ValueError('任务字段无效')
    return item


def example(scene, index, state='进行中', rev=1, **extra):
    item = dict(kind='task', scene=scene, id=format(index, '016x'), state=state,
                version=dict(rev=rev, epoch=1), availability='available',
                reasonCodes=[], openAction='task', title='同名工作')
    if 'transferState' in extra:
        del item['title']
        item.update(kind='handoff', openAction='mail')
    return dict(item, **extra)


def fixture_adapter(rows, selected):
    """Versions supersede only the same reference. Filter before returning records."""
    latest = {}
    for row in rows:
        if row['scene'] not in selected or row.get('origin', row['scene']) not in selected:
            continue
        validate(row)
        key = row['scene'], row['kind'], row['id']
        if key not in latest or row['version']['rev'] > latest[key]['version']['rev']:
            latest[key] = row
    return list(latest.values())


class Contract(unittest.TestCase):
    def test_paths_cover_each_scene_and_end_in_review(self):
        self.assertEqual(set(SCENES), set().union(*PATHS))
        for path in PATHS:
            items = [example(path[0], 0, '已验收')]
            items.extend(example(target, n, '已验收', origin=origin, transferState='已回执')
                         for n, (origin, target) in enumerate(zip(path, path[1:]), 1))
            self.assertEqual(tuple(v['scene'] for v in fixture_adapter(items, path)), path)
            self.assertEqual(path[-1], 'review')
            self.assertEqual(fixture_adapter(items, ['review']), [])

    def test_revisions_and_repeated_names(self):
        old = example('video', 1)
        new = example('video', 1, '待验收', rev=2)
        other = example('video', 2)
        self.assertEqual(fixture_adapter([new, old, new, other], ['video']), [new, other])

    def test_expiry_revocation_and_new_edition(self):
        for status, reason in [('已到期', 'EXPIRED'), ('已撤回', 'WITHDRAWN'),
                               ('已冻结', 'UPSTREAM'), ('已退回', 'RETURNED')]:
            validate(example('media', 1, transferState=status, reasonCodes=[reason],
                             availability='blocked', openAction=None))
        validate(example('media', 2, origin='read', transferState='已接收',
                         availability='recheck', reasonCodes=['NEW_EDITION']))

    def test_reject_unapproved_material_and_actions(self):
        for patch in [dict(kind='knowledge'), dict(scene='books'), dict(title=SECRET),
                      dict(summary='隐藏'), dict(fields=[]), dict(openAction='save'),
                      dict(reasonCodes=['free text']), dict(version=dict(epoch=1, rev=True))]:
            with self.assertRaises(ValueError):
                validate(dict(example('media', 1), **patch))
        with self.assertRaises(ValueError):
            validate(dict(example('media', 1, transferState='已接收'), title='含转述'))
