"""H11 version conflicts, short approvals and read-only history in isolated libraries."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

import desk
import restore_backup
from hub import edits, plans, store
from test_hub_graph import link
from test_hub_plans import PlanEditor
from test_hub_projects import goal, project


class Versions(PlanEditor):
    def setUp(self):
        super().setUp()
        self.prepare()

    def history(self, cursor=0):
        return self.call('hubPlanHistory', snapshot=self.page()['revision'], scenes=[], cursor=cursor)

    def commit(self, **args):
        return self.call('hubPlanCommit', **args)

    def race(self, op, *requests):
        start = Barrier(len(requests))

        def invoke(req):
            start.wait(timeout=5)
            try:
                return self.call(op, **req)
            except ValueError as exc:
                return str(exc)

        with ThreadPoolExecutor(max_workers=len(requests)) as executor:
            return list(executor.map(invoke, requests))

    def test_two_goal_editors_and_stale_plan(self):
        stale = self.ticket(self.trial())
        ticket = dict(self.preview(dict(goal('目标甲'), id=self.gid)), scope=self.scope)
        self.open()
        other = dict(self.preview(dict(goal('目标乙'), id=self.gid)), scope=self.scope)
        results = self.race('hubEditCommit', ticket, other)
        self.assertEqual(sum(isinstance(r, dict) for r in results), 1)
        self.assertIn('变化', str(results))
        self.assertIn(self.page()['goals'][0]['title'], ['目标甲', '目标乙'])
        with self.assertRaisesRegex(ValueError, '依据已变化'):
            self.commit(scope=ticket['scope'], **stale)
        self.assertIsNone(self.current())

    def test_competing_plan_versions_and_parallel_duplicate_click(self):
        first = dict(self.ticket(self.trial()), scope=self.scope)
        self.open()
        second = dict(self.ticket(self.trial(minutes=45)), scope=self.scope)
        results = self.race('hubPlanCommit', first, second)
        self.assertEqual(sum(isinstance(r, dict) for r in results), 1)
        self.assertIn('其他版本', str(results))
        third = self.ticket(self.trial())
        results = self.race('hubPlanCommit', third, third, third)
        self.assertEqual(sorted(r['replay'] for r in results), [False, True, True])
        self.assertEqual(len({r['generation'] for r in results}), 1)
        self.assertEqual(self.current()['version'], 2)
        with self.assertRaisesRegex(ValueError, '不同操作'):
            self.commit(**dict(third, expectedPlanVersion=3))
        with self.assertRaisesRegex(ValueError, '不同操作'):
            self.commit(**dict(third, confirmation='1'*64))

    def test_cancel_replacement_expiry_and_wrong_zone(self):
        old = self.ticket(self.trial())
        new = self.ticket(self.trial(minutes=45))
        with self.assertRaisesRegex(ValueError, '失效'):
            self.commit(**old)
        with self.assertRaises(ValueError):
            self.commit(practice=True, **new)
        with self.assertRaises(ValueError):
            self.commit(**dict(new, expectedPlanVersion=False))
        later = edits.time.monotonic()+edits.CONFIRM_TTL+1
        with patch.object(edits.time, 'monotonic', return_value=later), self.assertRaisesRegex(ValueError, '失效'):
            self.commit(**new)
        self.assertNotIn('plan', edits.SESSIONS[self.scope])
        self.assertFalse(self.history()['history'])

    def test_changed_source_revoke_and_daily_budget_invalidate(self):
        ticket = self.ticket(self.trial())
        self.save(dict(action='time', localDate=self.page()['today'], tz='+08:00', minutes=85, reservedMin=30))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.commit(**ticket)
        ticket = self.ticket(self.trial())
        self.save(dict(action='revoke', id=self.second, projectId=self.pid))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.commit(**ticket)
        ticket = self.ticket(self.trial())
        desk.action(dict(self.source, op='save', title='换版'))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.commit(**ticket)
        self.assertIsNone(self.current())

    def test_standalone_changed_without_project_edit(self):
        task = self.task('career')
        ticket = self.ticket(self.trial(scenes=['career'], constraints=[
            dict(kind='estimate', item=task['id'], minutes=10)]))
        desk.action(dict(task, op='save', title='新标题'))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.commit(**ticket)

    def test_clock_day_and_timezone_must_match_even_after_lock_wait(self):
        now = plans.clock()
        other = timezone(timedelta(hours=1 if now.utcoffset() != timedelta(hours=1) else 2))
        for later in (now+timedelta(minutes=1), now-timedelta(minutes=1), now+timedelta(days=1),
                      now.astimezone(other), now.replace(tzinfo=other)):
            ticket = self.ticket(self.trial())
            with patch.object(plans, 'clock', return_value=later), self.assertRaisesRegex(ValueError, '时刻'):
                self.commit(**ticket)
            with self.assertRaisesRegex(ValueError, '失效'):
                self.commit(**ticket)
        ticket = self.ticket(self.trial())
        before = store.read(desk.DATA, False)
        with patch.object(plans, 'clock', side_effect=[now, now, now+timedelta(minutes=1)]), \
                self.assertRaisesRegex(ValueError, '时刻'):
            self.commit(**ticket)
        self.assertEqual(store.read(desk.DATA, False), before)
        self.commit(**self.ticket(self.trial()))
        with patch.object(plans, 'clock', return_value=now+timedelta(minutes=1)):
            self.assertTrue(self.current()['timeReview'])

    def test_lost_response_replays_after_restart_but_never_reuses_authority(self):
        ticket = self.ticket(self.trial())
        save = store.save

        def disconnect(*args, **kwargs):
            save(*args, **kwargs)
            raise OSError('reply lost')

        with patch.object(store, 'save', side_effect=disconnect), self.assertRaises(OSError):
            self.commit(**ticket)
        unconfirmed = self.ticket(self.trial())
        edits.SESSIONS.clear()
        self.open()
        with self.assertRaisesRegex(ValueError, '失效'):
            self.commit(**unconfirmed)
        self.save(dict(action='revoke', id=self.first, projectId=self.pid))
        receipt = self.commit(**ticket)
        self.assertEqual(set(receipt), {'replay', 'generation', 'planVersion'})
        self.assertTrue(receipt['replay'])
        self.assertEqual(receipt['planVersion'], 1)
        self.assertEqual(self.current()['slots'], [])
        self.assertNotIn(self.first, str(self.history()))
        self.assertEqual(len(self.history()['history']), 1)
        self.assertNotIn(ticket['confirmation'].encode(), store.archive(desk.DATA, False))

    def test_before_commit_failure_can_retry_same_intent(self):
        ticket = self.ticket(self.trial())
        with patch.object(store, 'save', side_effect=OSError), self.assertRaises(OSError):
            self.commit(**ticket)
        self.assertIsNone(self.current())
        self.assertFalse(self.commit(**ticket)['replay'])
        self.assertTrue(self.commit(**ticket)['replay'])

    def test_history_pagination_only_append_and_no_action_fields(self):
        for minutes in range(70, 81):
            self.commit(**self.ticket(self.trial(minutes=minutes)))
        current = store.read(desk.DATA, False)
        first = self.history()
        self.assertEqual([v['version'] for v in first['history']], list(range(11, 1, -1)))
        last = self.history(first['next'])
        self.assertIsNone(last['next'])
        self.assertEqual(last['history'][0]['minutes'], 70)
        for field in ('confirmation', 'requestId', 'openAction', 'sourceKey', 'basis', '书摘原题'):
            self.assertNotIn(field, str(last))
        self.assertEqual(current, store.read(desk.DATA, False))
        with self.assertRaises(ValueError):
            self.history(-1)
        newest = max(current.data['plans'].values(), key=lambda p:p['version'])
        newest['minutes'] += 1
        with self.assertRaisesRegex(ValueError, '只能追加'):
            store.save(desk.DATA, current, '1'*32, '2'*64)
        del current.data['plans'][newest['id']]
        with self.assertRaisesRegex(ValueError, '只能追加'):
            store.save(desk.DATA, current, '1'*32, '2'*64)
        self.assertEqual(self.current()['version'], 11)

    def test_each_day_starts_at_version_one_and_zone_history_is_separate(self):
        self.commit(**self.ticket(self.trial()))
        day = plans.clock()+timedelta(days=1)
        with patch.object(plans, 'clock', return_value=day), patch.object(desk.date, 'today', return_value=day.date()):
            self.assertIsNone(self.current())
            self.assertEqual(self.commit(**self.ticket(self.trial()))['planVersion'], 1)
            history = self.history()['history']
            self.assertEqual([(p['asOf'][:10], p['version']) for p in history],
                             [('2026-01-03', 1), ('2026-01-02', 1)])
            self.assertTrue(history[1]['timeReview'])
        self.zone = True
        self.open()
        self.assertEqual(self.history()['history'], [])
        self.assertIsNone(self.current())

    def test_archive_restore_has_no_confirmations_or_historical_access(self):
        approved = self.ticket(self.trial())
        self.commit(**approved)
        pending = self.ticket(self.trial(minutes=45))
        archive = desk.action(dict(op='backup', practice=False))
        restored = restore_backup.restore(Path(archive['path']), desk.DATA.parent/'out', practice=False)
        with patch.object(desk, 'DATA', restored):
            self.open()
            for t in (approved, pending):
                with self.assertRaisesRegex(ValueError, '失效'):
                    self.commit(**t)
            first, = self.history()['history']
            self.assertTrue(first['hidden'])
            self.assertEqual(first['slots'], [])
            self.assertNotIn(self.first, str(first))
            self.assertNotIn('书摘原题', str(first))
            self.save(link(self.pid, self.source, action='renew', id=self.first, estimateMin=40))
            self.assertEqual([r['item'] for r in self.current()['slots']], [self.first])

    def test_shared_work_does_not_reveal_revoked_membership(self):
        pid = self.save(project(self.gid, title='另一项目', deadlineAt=''))
        self.status(pid, '进行中')
        alias = self.save(link(pid, self.source, estimateMin=40))
        self.commit(**self.ticket(self.trial(projects=[pid, self.pid])))
        self.assertEqual(len(self.current()['slots']), 2)
        self.save(dict(action='revoke', id=alias, projectId=pid))
        result = self.history()['history'][0]
        self.assertTrue(result['hidden'])
        self.assertEqual(result['slots'], [])
        self.assertNotIn(pid, str(result))


class InitialWrite(PlanEditor):
    def test_retry_lost_response_on_first_standalone_plan(self):
        self.pid = ''
        task = self.task('read')
        self.open()
        trial = self.trial(projects=[], scenes=['read'],
                           constraints=[dict(kind='estimate', item=task['id'], minutes=20)])
        save = store.save

        def disconnect(*args, **kwargs):
            save(*args, **kwargs)
            raise OSError('reply lost')

        with patch.object(store, 'save', side_effect=disconnect), self.assertRaises(OSError):
            self.call('hubPlanCommit', **self.ticket(trial))
        result = self.call('hubPlanCommit', **self.ticket(trial))
        self.assertEqual(result, dict(generation=1, planVersion=1, replay=True))
        self.assertTrue(self.current()['hidden'])
        self.assertFalse(self.current(['read'])['hidden'])
