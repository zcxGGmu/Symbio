from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import studio_sources as sources
import studio_schedule as schedule
import studio_topics as topics
from studio_content import database
from test_studio_content import call
from test_studio_sources import save
from test_studio_topics import fixture, URL

NOW = datetime(2026, 12, 27, 0, tzinfo=timezone.utc)


class DailyTopics(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for p in [patch.object(desk, 'DATA', Path(temp.name)), patch.object(desk.ZONE, 'practice', True, create=True),
                  patch('engine.run', side_effect=AssertionError('model')),
                  patch('news_sources.load', side_effect=AssertionError('daily')),
                  patch('studio_discovery.fetch', side_effect=fixture)]:
            self.fetch = p.start()
            self.addCleanup(p.stop)
        self.profile = dict(sources.DEFAULT, mode='only', urls=[URL])
        save(self.profile)

    def plan(self, **kw):
        state = call('ScheduleGet')
        return call('ScheduleSet', value=dict(schedule.DEFAULT, enabled=True, **kw),
                    rev=state['rev'], version=state['version'], approved=True)

    def test_opt_in_preview_and_stale_grants(self):
        self.assertFalse(call('ScheduleGet')['active'])
        self.assertIsNone(schedule.run_due(True))
        data = dict(rev=1, version=0, value=dict(schedule.DEFAULT, enabled=True))
        self.assertTrue(call('SchedulePreview', **data)['next'])
        self.assertFalse(call('ScheduleGet')['active'])
        with self.assertRaises(ValueError):
            call('ScheduleSet', **data, approved=False)
        self.plan()
        self.assertFalse(call('ScheduleGet', practice=False)['active'])
        with self.assertRaises(ValueError):
            call('ScheduleSet', **data, approved=True)
        save(dict(self.profile, directions=['外贸']), rev=1)
        self.assertTrue(call('ScheduleGet')['stale'])
        self.assertIsNone(schedule.tick(now=NOW))
        self.fetch.assert_not_called()

    def test_local_day_resume_quota_and_no_backlog(self):
        self.plan()
        self.assertIsNone(schedule.tick(now=NOW-timedelta(minutes=1)))
        key = schedule.tick(now=NOW)
        self.assertEqual(len(call('ResearchGet', run=key)['run']['topics']), 10)
        for n in (1, 30, 90, 720):
            self.assertIsNone(schedule.tick(now=NOW+timedelta(minutes=n)))
        self.assertTrue(schedule.tick(now=NOW+timedelta(days=4, hours=4)))
        self.assertEqual(self.fetch.call_count, 2)
        self.assertFalse(call('ResearchGet', practice=False, run='')['history'])

    def test_claim_single_winner_cancel_does_not_restart(self):
        self.plan()

        def claim(_):
            desk.ZONE.practice = True
            return schedule.claim(NOW)

        with ThreadPoolExecutor(max_workers=5) as executor:
            winners = list(filter(None, executor.map(claim, range(5))))
        self.assertEqual(len(winners), 1)
        call('ResearchCancel', run=winners[0])
        topics.collect(winners[0], True)
        self.assertIsNone(schedule.tick(now=NOW+timedelta(hours=2)))
        self.fetch.assert_not_called()

    def test_disable_inflight_and_no_network(self):
        self.plan()
        key = schedule.claim(NOW)
        call('ScheduleSet', value=schedule.DEFAULT, rev=1, version=1, approved=True)
        topics.collect(key, True)
        self.assertEqual(call('ResearchGet', run=key)['run']['state'], 'cancelled')
        self.assertIsNone(schedule.tick(now=NOW+timedelta(days=1)))
        self.fetch.assert_not_called()

    def test_one_delayed_retry_after_total_failure(self):
        self.plan()
        self.fetch.side_effect = lambda u: (dict(fixture(u)[0], status='failed', count=0), [])
        self.assertTrue(schedule.tick(now=NOW))
        self.assertIsNone(schedule.tick(now=NOW+timedelta(minutes=29)))
        self.assertTrue(schedule.tick(now=NOW+timedelta(minutes=30)))
        self.assertIsNone(schedule.tick(now=NOW+timedelta(hours=5)))
        self.assertEqual(self.fetch.call_count, 2)

    def test_reap_stale_worker_and_deduplicate(self):
        self.plan()
        lost = schedule.claim(NOW)
        self.assertTrue(schedule.tick(now=NOW+timedelta(hours=1)))
        self.assertEqual(call('ResearchGet', run=lost)['run']['state'], 'interrupted')
        topics.collect(lost, True)
        self.fetch.assert_called_once_with(URL)

    def test_timezone_weekdays_and_dst(self):
        self.plan(days=[0], tz='UTC')
        self.assertIsNone(schedule.tick(now=NOW+timedelta(hours=8)))
        self.assertTrue(schedule.tick(now=NOW+timedelta(days=1, hours=8)))
        self.plan(tz='America/New_York', at='02:30')
        spring = datetime(2026, 3, 8, 7, tzinfo=timezone.utc)
        self.assertIsNone(schedule.tick(now=spring-timedelta(minutes=1)))
        self.assertTrue(schedule.tick(now=spring))
        self.plan(tz='America/New_York', at='01:30')
        fall = datetime(2026, 11, 1, 5, 30, tzinfo=timezone.utc)
        self.assertTrue(schedule.tick(now=fall))
        self.assertIsNone(schedule.tick(now=fall+timedelta(hours=1)))

    def test_no_automatic_change_or_cost(self):
        for bad in [dict(days=[]), dict(days=[True]), dict(tz='../Asia'), dict(at='24:00'), dict(model='auto')]:
            with self.assertRaises(ValueError):
                self.plan(**bad)
        self.plan()
        with database() as db:
            before = schedule.read(db)
            updated = dict(sources.current(db), scope=[URL, 'https://other.example.org/'])
            self.assertTrue(schedule.status(db, before, updated, NOW)['stale'])
        self.fetch.assert_not_called()
