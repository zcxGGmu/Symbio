"""H10 daily plans through the real local project and task APIs."""
from copy import deepcopy
from unittest.mock import patch

import desk
from hub import store
from test_hub_baseline import SECRET
from test_hub_graph import edge, link
from test_hub_projects import Editor, goal, project


class PlanEditor(Editor):
    def prepare(self):
        self.gid = self.save(goal())
        self.pid = self.save(project(self.gid, deadlineAt=''))
        self.status(self.pid, '进行中')
        self.source = self.task('read', title='书摘原题')
        self.first = self.save(link(self.pid, self.source, estimateMin=40))
        self.second = self.save(link(self.pid, self.task('media'), estimateMin=25))
        self.save(edge(self.pid, self.first, self.second))

    def trial(self, **values):
        args = dict(snapshot=self.page()['revision'], projects=[self.pid], minutes=90, constraints=[])
        return self.call('hubPlanPreview', **dict(args, **values))

    def current(self, scenes=None):
        return self.call('hubPlanCurrent', scenes=scenes or [], snapshot=self.page()['revision'])['current']

    def ticket(self, plan):
        return dict(requestId=plan['requestId'], confirmation=plan['confirmation'],
                    expectedPlanVersion=plan['planVersion'])


class Plans(PlanEditor):
    def test_empty_preview_and_cancel_do_not_create_library(self):
        self.pid = ''
        result = self.trial(projects=[], minutes=None)
        self.assertNotIn('confirmation', result)
        self.assertEqual(result['decisions'], [dict(kind='NO_BUDGET')])
        self.assertIsNone(self.current())
        self.call('hubPlanCancel')
        self.assertFalse(desk.DATA.exists())

    def test_preview_then_save_only_the_slots_and_keep_original(self):
        self.prepare()
        before = store.read(desk.DATA, False)
        tasks = deepcopy(desk.journal().tasks)
        draft = self.trial(constraints=[dict(kind='lock', start='10:30', end='11:00')])
        self.assertEqual(draft['ready'][0]['start'], 660)
        self.assertEqual(draft['conditional'][0]['requires'], [self.first])
        self.assertEqual(before, store.read(desk.DATA, False))
        with self.assertRaises(ValueError):
            self.call('hubPlanCommit', **self.ticket(draft), ready=[])
        self.call('hubPlanCommit', **self.ticket(draft))
        saved = self.current()
        self.assertFalse(saved['changed'])
        self.assertEqual(saved['version'], 1)
        self.assertEqual([i['item'] for i in saved['slots']], [self.first, self.second])
        changed = self.trial(minutes=30, constraints=[dict(kind='estimate', item=self.first, minutes=20),
                                                    dict(kind='prefer', scene='read')])
        self.assertEqual(changed['deferred'][0]['shortfall'], 15)
        self.assertIn('PREFERRED', changed['ready'][0]['reasonCodes'])
        self.assertEqual(changed['current'], saved)
        self.call('hubPlanCancel')
        with self.assertRaises(ValueError):
            self.call('hubPlanCommit', **self.ticket(changed))
        self.assertEqual(self.current(), saved)
        after = store.read(desk.DATA, False)
        self.assertEqual(after.generation, before.generation+1)
        self.assertEqual(before.grants, after.grants)
        plans = after.data.pop('plans')
        self.assertEqual(len(plans), 1)
        self.assertNotIn('书摘原题', str(plans))
        self.assertNotIn(SECRET, str(plans))
        before.data.pop('plans')
        self.assertEqual(after.data, before.data)
        self.assertEqual(tasks, desk.journal().tasks)

    def test_standalone_scope_excludes_linked_and_private_records(self):
        self.prepare()
        standalone = self.task('read', title='单独阅读')
        self.task('video', title='不在范围')
        self.save(dict(action='revoke', projectId=self.pid, id=self.first))
        self.assertNotIn(standalone['id'], str(self.trial()))
        trial = self.trial(projects=[], scenes=['read'])
        self.assertEqual(trial['labels'], {standalone['id']:'单独阅读'})
        self.assertNotIn('不在范围', str(trial))
        self.assertNotIn(self.source['id'], str(trial))
        self.assertNotIn(SECRET, str(trial))
        self.assertEqual(trial['deferred'][0]['reasonCodes'][-1], 'NO_ESTIMATE')
        trial = self.trial(projects=[], scenes=['read'],
                           constraints=[dict(kind='estimate', item=standalone['id'], minutes=35)])
        self.call('hubPlanCommit', **self.ticket(trial))
        self.assertEqual(self.current()['slots'], [])
        self.assertFalse(self.current(['read'])['hidden'])
        with patch('hub.tasks.load', side_effect=OSError):
            self.assertTrue(self.trial(projects=[], scenes=['read'])['partial'])

    def test_selected_tasks_preserve_order_scope_and_version(self):
        self.prepare()
        rows = [self.task('read', title='独立阅读'+str(i)) for i in range(3)]
        picks = [dict(kind='pick', item=t['id'], rev=t['rev']) for t in rows[:2]]
        costs = [dict(kind='estimate', item=t['id'], minutes=20) for t in rows[:2]]

        def trial(items):
            return self.trial(projects=[], scenes=['read'], constraints=items+costs)

        for invalid in (picks+[picks[0]], picks+[dict(picks[0], item=self.source['id'])],
                        [dict(picks[0], rev=99), picks[1]]):
            with self.assertRaises(ValueError):
                trial(invalid)
        result = trial(picks[::-1])
        self.assertNotIn(rows[2]['id'], str(result))
        self.assertEqual([s['item'] for s in result['ready']], [t['id'] for t in rows[1::-1]])
        self.assertFalse(self.current(['read']))
        self.call('hubPlanCommit', **self.ticket(result))
        self.assertEqual(len(self.current(['read'])['slots']), 2)

    def test_scope_validation_and_unknown_constraints(self):
        self.prepare()
        for args in (dict(projects=['a'*16]), dict(scenes=['missing']), dict(minutes=True),
                     dict(constraints=[dict(kind='prefer', scene='read', persist=True)]),
                     dict(constraints=[dict(kind='send')]), dict(projects=[self.pid]*2)):
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.trial(**args)
        self.assertFalse(self.current())

    def test_saved_snapshot_uses_live_access_and_strict_schema(self):
        self.prepare()
        self.call('hubPlanCommit', **self.ticket(self.trial()))
        raw = store.archive(desk.DATA, False)
        copy = desk.DATA.parent/'restored'
        store.restore(copy, raw, False)
        with patch.object(desk, 'DATA', copy):
            self.open()
            self.assertEqual(self.current()['slots'], [])
            self.assertTrue(self.current()['hidden'])
        self.open()
        self.save(dict(action='revoke', projectId=self.pid, id=self.first))
        self.assertEqual(self.current()['slots'], [])
        data = store.read(desk.DATA, False).data
        row = next(iter(data['plans'].values()))['slots'][1]
        for edit in [dict(start=0), dict(title=SECRET), dict(reasonCodes=['EXECUTE']), dict(minutes=0)]:
            old = row.copy()
            row.update(edit)
            with self.assertRaises(ValueError):
                store.restore(copy.parent/'bad', store.encode(dict(data=data, practice=False,
                                                                  schemaVersion=1)).encode(), False)
            row.clear()
            row.update(old)
        del data['plans']
        store.restore(copy.parent/'p2', store.encode(dict(data=data, practice=False, schemaVersion=1)).encode(), False)
        self.assertFalse(store.read(copy.parent/'p2', False).data['plans'])
