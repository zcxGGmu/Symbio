"""H15. Net changes over authorized facts, offline across real journal saves."""
from unittest.mock import patch

import desk
from ai_mock import mock_text
from hub import changes, edits, store, tasks
from test_hub_baseline import SECRET
from test_hub_evidence import attach, knowledge, revise
from test_hub_graph import edge, link
from test_hub_plans import PlanEditor
from test_hub_projects import goal, project


class Changes(PlanEditor):
    def scan(self):
        return self.call('hubChanges')

    def test_empty_scope_whitelist_no_creation(self):
        self.assertEqual(self.scan()['events'], [])
        self.assertFalse(desk.DATA.exists())
        for bad in (dict(practice=True), dict(scope=''), dict(scenes=['media'])):
            with self.assertRaises(ValueError):
                self.call('hubChanges', **bad)

    def test_one_revision_two_downstream_steps_and_no_unrelated_plan_change(self):
        self.prepare()
        tail = self.save(link(self.pid, self.task('video'), estimateMin=10))
        loose = self.save(link(self.pid, self.task('career'), estimateMin=5))
        self.save(edge(self.pid, self.second, tail))
        self.call('hubPlanCommit', **self.ticket(self.trial()))
        prior = store.read(desk.DATA, False)
        first_scan = self.scan()
        self.assertEqual(first_scan['events'], [])
        same = desk.action(dict(self.source, op='save'))
        self.assertFalse(self.scan()['events'])
        self.assertEqual(store.read(desk.DATA, False), prior)
        with mock_text('离线') as model:
            desk.action(dict(same, op='save', text='新证据'))
            result = self.scan()
            model.assert_not_called()
        event, = result['events']
        self.assertEqual(event['kind'], 'EVIDENCE')
        self.assertEqual(result['previousAt'], first_scan['checkedAt'])
        self.assertEqual({a['item'] for a in event['affected']}, {self.second, tail})
        self.assertTrue(event['planned'])
        self.assertNotIn(loose, str(event))
        self.assertNotIn('书摘原题', str(result))
        self.assertNotIn(SECRET, str(result))
        self.assertEqual(prior.data['plans'], store.read(desk.DATA, False).data['plans'])
        self.assertEqual(self.current()['slots'][0]['item'], loose)
        edits.SESSIONS.clear()
        changes.LAST.clear()
        self.open()
        again = self.scan()
        self.assertEqual(again['events'], result['events'])
        self.assertEqual(again['generation'], result['generation'])

    def test_withdrawal_supersedes_edition_and_merges_frozen_child(self):
        book = self.reading()
        self.open()
        pid = self.save(project(self.save(goal())))
        taken = self.accept(book.send(to='media'), 'media')
        m = self.save(link(pid, taken))
        child = self.transfer(taken, 'video')
        v = self.save(link(pid, child))
        self.assertFalse(self.scan()['events'])
        book.edit()
        event, = self.scan()['events']
        self.assertEqual(event['kind'], 'EVIDENCE')
        book.call('bookLetterWithdraw', id=taken['id'], rev=taken['rev'], reason=SECRET)
        withdrawn, = self.scan()['events']
        self.assertEqual((withdrawn['item'], withdrawn['kind']), (m, 'WITHDRAWN'))
        self.assertEqual(withdrawn['affected'][0]['item'], v)
        self.assertNotEqual(event['id'], withdrawn['id'])
        for private in (taken['id'], child['id'], '客流', SECRET, '隐去的书名'):
            self.assertNotIn(private, str(self.scan()))

    def test_expiry_recovery_and_user_revoke(self):
        self.prepare()
        state = store.read(desk.DATA, False)
        state.grants[self.first] = '2025-12-31'
        store.save(desk.DATA, state, 'd'*32, 'd'*64)
        expired, = self.scan()['events']
        self.assertEqual(expired['kind'], 'EXPIRED')
        self.save(link(self.pid, self.source, action='renew', id=self.first))
        recovered, = self.scan()['events']
        self.assertEqual(recovered['kind'], 'RESTORED')
        self.save(dict(action='revoke', projectId=self.pid, id=self.first))
        revoked, = self.scan()['events']
        self.assertEqual(revoked['kind'], 'REVOKED')
        self.assertNotIn('read', self.scan()['coverage']['scenes'])

    def test_outage_recovery_and_all_nine_scenes_without_aliasing(self):
        p = self.save(project(self.save(goal())))
        ids = [self.save(link(p, task)) for task in self.nine()]
        self.assertEqual(set(self.scan()['coverage']['scenes']), set(desk.SCENES))
        with patch.object(tasks, 'load', side_effect=OSError('disk')):
            problem = self.scan()
            self.assertTrue(problem['partial'])
            self.assertEqual({e['kind'] for e in problem['events']}, {'MISSING'})
        result = self.scan()
        self.assertFalse(result['partial'])
        self.assertEqual({e['item'] for e in result['events'] if e['kind']=='RESTORED'}, set(ids))

    def test_knowledge_and_shared_work_reference_is_not_a_block(self):
        self.prepare()
        second_pid = self.save(project(self.gid))
        media = next(t for t in desk.journal().tasks.values() if t['scene'] == 'media')
        alias = self.save(link(second_pid, media))
        tail = self.save(link(second_pid, self.task('video')))
        self.save(edge(second_pid, alias, tail))
        doc = knowledge()
        proof = self.call('hubEvidenceChoices', kind='knowledge', selector='')['choices'][0]
        key = self.save(attach(self.pid, proof))
        self.save(edge(self.pid, key, self.second, required='可用'))
        self.save(edge(self.pid, key, self.first, kind='参考', required='可用'))
        revise(doc, state='稍后')
        event, = self.scan()['events']
        self.assertEqual({i['item']:i['relation'] for i in event['affected']},
                         {self.first:'参考', self.second:'硬依赖', alias:'共享', tail:'硬依赖'})
        self.assertNotIn('项目依据', store.archive(desk.DATA, False).decode())

    def test_legacy_watch_and_corruption(self):
        self.prepare()
        s = store.read(desk.DATA, False)
        s.data['items'][self.first].pop('watch')
        store.save(desk.DATA, s, 'e'*32, 'e'*64)
        desk.action(dict(self.source, op='save', state='待验收'))
        self.assertEqual(self.scan()['events'][0]['kind'], 'PROGRESS')
        s = store.read(desk.DATA, False)
        s.data['items'][self.first]['watch']['summary'] = SECRET
        with self.assertRaises(ValueError):
            store.save(desk.DATA, s, 'f'*32, 'f'*64)
