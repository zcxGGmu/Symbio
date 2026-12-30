"""H17. Silent re-entry, private counts, area changes and backup restoration."""
from unittest.mock import patch

import desk
from ai_mock import mock_text
from books import dispatch
from hub import changes, edits, store, tasks
from test_hub_baseline import SECRET
from test_hub_graph import link
from test_hub_plans import PlanEditor
from test_hub_projects import goal, project


class Attention(PlanEditor):
    def summary(self, zone=False, **data):
        return desk.action(dict(op='hubAttention', practice=zone, **data))

    def test_strict_counts_no_auto_creation_or_model(self):
        self.assertEqual(self.summary()['count'], 0)
        self.assertFalse(desk.DATA.exists())
        for args in (dict(scope=self.scope), dict(scenes=['video']), dict(source='linked'), dict(zone=1)):
            with self.assertRaises(ValueError):
                self.summary(**args)
        self.prepare()
        self.call('hubPlanCommit', **self.ticket(self.trial()))
        desk.action(dict(self.source, op='save', text='新正文'))
        with mock_text('拒绝自动调用') as model, patch.object(tasks, 'load', wraps=tasks.load) as read:
            result = self.summary()
            self.assertEqual(read.call_count, 1)
            model.assert_not_called()
        self.assertEqual(set(result), {'count','checkedAt','reasons','partial','impacts','replan'})
        self.assertEqual((result['count'], result['impacts'], result['replan']), (1, 1, True))
        for s in [SECRET, self.pid, self.first, self.second, '新正文', '书摘原题', self.source['id']]:
            self.assertNotIn(s, str(result))
        self.assertEqual(self.call('hubChanges')['pending'], result['count'])
        self.assertEqual(self.summary(True)['count'], 0)
        self.assertFalse((desk.DATA/'练习区').exists())

    def test_restart_no_replay_and_restored_copy_does_not_reuse_permission(self):
        self.prepare()
        desk.action(dict(self.source, op='save', text='换版'))
        event, = self.call('hubChanges')['events']
        self.save(dict(action='decision', choice='read', minutes=0, reason='', event=event['id']))
        state = store.read(desk.DATA, False)
        journal = desk.journal().tasks
        edits.SESSIONS.clear()
        changes.LAST.clear()
        self.assertEqual(self.summary()['count'], 0)
        self.assertFalse(edits.SESSIONS)
        self.assertEqual(store.read(desk.DATA, False), state)
        self.assertEqual(desk.journal().tasks, journal)
        self.open()
        target = desk.DATA.parent/'restored'
        store.restore(target, store.archive(desk.DATA, False), False)
        with patch.object(desk, 'DATA', target):
            with self.assertRaises(ValueError):
                self.call('hubChanges')
            restored = self.summary()
            self.assertTrue(restored['partial'])
            self.assertEqual(restored['reasons'], ['已撤销查看'])
            self.assertNotIn('书摘原题', str(restored))
        self.assertEqual(self.summary()['count'], 0)

    def test_resume_after_losing_original_trace_requires_a_new_decision(self):
        book = self.reading()
        self.open()
        pid = self.save(project(self.save(goal()), deadlineAt=''))
        self.status(pid, '进行中')
        media = self.accept(book.send(to='media'), 'media')
        self.save(link(pid, media))
        book.edit()
        e, = self.call('hubChanges')['events']
        self.save(dict(action='decision', event=e['id'], choice='keep', reason='historical', minutes=0))
        self.assertEqual(self.summary()['count'], 0)
        original = dispatch.action

        def unavailable(d):
            if d['op'] == 'bookLetterTrace':
                raise ValueError('不可追溯')
            return original(d)

        with patch.object(dispatch, 'action', side_effect=unavailable):
            self.assertEqual(self.summary()['reasons'], ['来源暂不可用'])
            self.assertEqual(self.page()['projects'][0]['items'][0]['progress'], '待复核')
        self.assertEqual(self.summary()['count'], 1)
        self.assertNotIn('retained', self.page()['projects'][0]['items'][0]['source'])

    def test_scan_failure_does_not_record_an_empty_success(self):
        self.prepare()
        self.summary()
        before = store.read(desk.DATA, False)
        desk.action(dict(self.source, op='save', title='changed'))
        with patch.object(store, 'save', side_effect=OSError('full')), self.assertRaises(OSError):
            self.summary()
        self.assertEqual(before, store.read(desk.DATA, False))
        self.assertEqual(self.summary()['count'], 1)
        with patch.object(tasks, 'load', side_effect=OSError('offline')):
            r = self.summary()
            self.assertTrue(r['partial'])
            self.assertGreater(r['count'], 0)
        self.assertIn('关联重新可用', self.summary()['reasons'])
