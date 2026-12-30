"""H08. Real tasks, handoffs and transactional graph checks, including restore."""
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

import desk
import restore_backup
from hub import store
from test_hub_baseline import SECRET
from test_hub_projects import Editor, goal, project


def link(pid, task, **values):
    return dict(dict(action='link', projectId=pid, id='', scene=task['scene'], origin=task.get('handoff', {}).get('origin', ''),
                     taskId=task['id'], rev=task['rev'], role='工作', requiredState='已验收',
                     estimateMin=None, reviewAt='', deadlineAt='', until='2026-02-01'), **values)


def edge(pid, a, b, kind='硬依赖', required='已验收'):
    return dict(action='edge', projectId=pid, fromItem=a, toItem=b, kind=kind, requiredState=required)


class Graph(Editor):
    def projects(self):
        g = self.save(goal())
        return self.save(project(g)), self.save(project(g, title='下游'))

    def items(self):
        return {i['id']:i for p in self.page()['projects'] for i in p['items']}

    def test_shared_source_changes_once_in_two_projects_and_revocation_is_local(self):
        a, b = self.projects()
        original = self.task('film', title='同一镜头')
        first = self.save(link(a, original, estimateMin=25))
        second = self.save(link(b, original, estimateMin=25))
        with self.assertRaisesRegex(ValueError, '已关联'):
            self.preview(link(a, original))
        page = self.page()
        self.assertEqual(page['workload'], dict(uniqueWork=1, knownMinutes=25, unknown=0))
        self.assertNotIn(SECRET, str(page))
        updated = desk.action(dict(original, op='save', title='改过的标题'))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.call('hubItemResolve', id=first, revision=page['revision'])
        for item in self.items().values():
            self.assertEqual(item['source']['version']['rev'], updated['rev'])
            self.assertEqual(item['source']['title'], updated['title'])
            self.assertEqual(item['progress'], '待复核')
            self.assertEqual(item['shared'], 2)
        self.save(link(a, updated, action='renew', id=first))
        self.assertEqual(self.items()[first]['progress'], '可推进')
        self.save(dict(action='revoke', projectId=a, id=first))
        self.assertNotIn('source', self.items()[first])
        self.assertEqual(self.items()[second]['shared'], 1)
        with self.assertRaises(ValueError):
            self.call('hubItemResolve', id=first, revision=self.page()['revision'])
        self.save(dict(action='unlink', projectId=b, id=second))
        self.assertNotIn(updated['title'], str(self.page()))
        self.assertEqual(desk.read('任务', original['id'])['rev'], updated['rev'])

    def test_cycle_across_projects_including_backup(self):
        a, b = self.projects()
        x, y = self.task('career'), self.task('radar')
        ax, ay = self.save(link(a, x)), self.save(link(a, y))
        bx, by = self.save(link(b, x)), self.save(link(b, y))
        self.save(edge(a, ax, ay))
        for bad in (edge(a, ax, ax), edge(a, ax, by), edge(a, ax, ay), edge(a, ay, ax), edge(b, by, bx)):
            with self.assertRaises(ValueError):
                self.preview(bad)
        self.save(edge(b, by, bx, '参考'))
        self.save(edge(a, ay, ax, '约束', '可用'))
        state = store.read(desk.DATA, False)
        relation = next(e for e in state.data['edges'].values() if e['kind'] == '参考')
        relation['kind'] = '硬依赖'
        bad = dict(data=state.data, practice=False, schemaVersion=1)
        with self.assertRaisesRegex(ValueError, '循环'):
            store.restore(desk.DATA.parent/'bad', store.encode(bad).encode(), False)
        relation['fromItem'] = 'e'*16
        with self.assertRaises(ValueError):
            store.restore(desk.DATA.parent/'bad', store.encode(bad).encode(), False)
        self.save(dict(action='unlink', projectId=a, id=ax))
        self.assertEqual(len(store.read(desk.DATA, False).data['edges']), 1)
        self.assertEqual(len(desk.journal().tasks), 2)

    def test_dependency_propagation_and_status_checks(self):
        p, _ = self.projects()
        x, y, z, other = [self.task(k) for k in ('video', 'media', 'inspiration', 'radar')]
        a,b,c,d = [self.save(link(p,t)) for t in (x,y,z,other)]
        self.save(edge(p,a,b))
        self.save(edge(p,b,c,required='可用'))
        self.save(edge(p,a,d,kind='参考'))
        items = self.items()
        self.assertEqual([items[i]['progress'] for i in (a,b,c,d)], ['可推进','等待','等待','可推进'])
        with self.assertRaises(ValueError):
            self.preview(edge(p,b,d,required='已回执'))
        t = self.preview(edge(p,a,d,kind='约束'))
        desk.action(dict(x, op='save', state='已验收', text=SECRET, proof=SECRET, checks=[0,1,2], audited=True))
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **t)
        self.assertEqual(self.items()[b]['progress'], '可推进')
        self.assertEqual(self.items()[c]['progress'], '可推进')

    def test_missing_source_and_restored_permission(self):
        p, _ = self.projects()
        t = self.task('read', title='受限书名')
        record = self.save(link(p,t))
        archive = desk.action(dict(op='backup', practice=False))
        folder = restore_backup.restore(Path(archive['path']), desk.DATA.parent/'out', practice=False)
        with patch.object(desk, 'DATA', folder):
            page = self.open()
            self.assertNotIn('受限书名', str(page))
            self.assertNotIn(t['id'], str(page))
            self.save(link(p, t, action='renew', id=record))
            self.assertIn('受限书名', str(self.page()))
            (folder/'任务').rename(folder/'missing')
            self.assertNotIn('受限书名', str(self.page()))
            self.assertEqual(self.items()[record]['progress'], '不可用')

    def test_shared_chain_blocks_downstream_but_leaves_references_alone(self):
        first, second = self.projects()
        x, y, z = self.task('career'), self.task('inspiration'), self.task('radar')
        a = self.save(link(first, x))
        b = self.save(link(first, y))
        alias = self.save(link(second, y))
        c = self.save(link(second, z))
        relation = self.save(edge(first, a, b))
        self.save(edge(second, alias, c, required='可用'))
        cards = self.items()
        self.assertEqual([cards[i]['progress'] for i in (b, alias, c)], ['等待']*3)
        self.save(dict(action='removeEdge', projectId=first, id=relation))
        self.assertEqual(self.items()[c]['progress'], '可推进')
        self.save(edge(first, a, b, '参考'))
        self.assertEqual(self.items()[c]['progress'], '可推进')

    def test_revoking_one_link_preserves_sibling_identity_and_order(self):
        p, _ = self.projects()
        a = self.save(link(p, self.task('film')))
        b = self.save(link(p, self.task('media')))
        self.save(dict(action='revoke', projectId=p, id=a))
        rows = self.items()
        self.assertEqual(list(rows), [a, b])
        self.assertNotIn('source', rows[a])
        self.assertEqual(rows[b]['source']['scene'], 'media')

    def test_completed_work_needs_review_on_content_change(self):
        p, _ = self.projects()
        t = self.task('film')
        self.save(link(p,t))
        self.status(p, '进行中')
        self.status(p, '待验收')
        for i in range(2):
            self.save(dict(action='criterion', id=p, index=i, confirmed=True))
        with self.assertRaisesRegex(ValueError, '关联状态'):
            self.status(p, '已完成')
        verified = desk.action(dict(t,op='save',state='已验收',proof=SECRET,checks=[0,1,2],audited=True))
        self.status(p, '已完成')
        desk.action(dict(verified, op='save', title='改版'))
        record = next(row for row in self.page()['projects'] if row['id'] == p)
        self.assertTrue(record['needsReview'])
        self.assertEqual(record['status'], '已完成')

    def test_handoff_permissions_receipt_and_book_revocation(self):
        book = self.reading()
        self.open()
        p, _ = self.projects()
        letter = book.send(to='media')
        t = desk.read('任务', letter['id'])
        self.assertFalse(self.call('hubItemChoices', scene='read', origin='')['choices'])
        self.assertFalse(self.call('hubItemChoices', scene='media', origin='')['choices'])
        result = self.call('hubItemChoices', scene='media', origin='read')
        self.assertEqual(result['choices'][0]['transferState'], '待接收')
        r = self.save(link(p, t, requiredState='已回执'))
        self.assertEqual(self.items()[r]['progress'], '等待')
        taken = self.accept(letter, 'media')
        self.assertEqual(self.items()[r]['source']['transferState'], '已接收')
        book.edit()
        self.assertEqual(self.items()[r]['progress'], '待复核')
        book.call('bookLetterWithdraw', id=taken['id'], rev=taken['rev'], reason=SECRET)
        self.assertNotIn('source', self.items()[r])
        for private in ('隐去的书名', SECRET, '区分客流', '回传一个实验', taken['id']):
            self.assertNotIn(private, str(self.page()))

    def test_all_scenes_expiry_and_spoofed_links(self):
        p, _ = self.projects()
        for t in self.nine():
            self.assertEqual(self.call('hubItemChoices', scene=t['scene'], origin='')['choices'][0]['id'],t['id'])
            self.save(link(p, t))
        self.assertEqual(self.page()['workload']['unknown'], 9)
        for args in (dict(rev=99),dict(estimateMin=0),dict(until='2000-01-01'),
                     dict(role='便笺'),dict(taskId='note'),dict(reviewAt='现在')):
            with self.assertRaises(ValueError):
                self.preview(link(p,t,**args))
        state = store.read(desk.DATA, False)
        state.grants = dict.fromkeys(state.grants, '2025-01-01')
        store.save(desk.DATA,state,'0'*32,'1'*64)
        self.assertTrue(all('source' not in i for i in self.items().values()))

    def test_pre_links_snapshot_still_loads(self):
        self.projects()
        data = deepcopy(store.read(desk.DATA, False).data)
        del data['items'], data['edges']
        old = store.encode(dict(schemaVersion=1, practice=False, data=data)).encode()
        target = desk.DATA.parent/'upgrade'
        store.restore(target, old, False)
        self.assertEqual(len(store.read(target, False).data['projects']), 2)
