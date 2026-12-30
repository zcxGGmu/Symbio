"""H19. Accelerated local dates, repeated sessions and fresh confirmation reads."""
from contextlib import closing
from datetime import date, datetime, timedelta
import os
import sqlite3
import unittest
from unittest.mock import patch

import desk
from hub import edits, store, tasks
from test_hub_graph import link
from test_hub_plans import PlanEditor


class Endurance(PlanEditor):
    def test_shared_snapshot_and_fresh_read_at_confirmation(self):
        self.prepare()
        self.save(dict(action='source', id=self.gid, ref=self.memory(), until='2026-03-30'))
        extra = self.task('film')
        request = dict(snapshot=self.page()['revision'], projects=[self.pid], scenes=['film'],
                       minutes=90, constraints=[])
        with patch.object(tasks, 'load', wraps=tasks.load) as load:
            trial = self.call('hubPlanPreview', **request)
            self.assertEqual(load.call_count, 1)
            self.assertIn(extra['id'], trial['labels'])
            desk.action(dict(extra, op='save', title='变化'))
            with self.assertRaisesRegex(ValueError, '变化'):
                self.call('hubPlanCommit', **self.ticket(trial))
            self.assertEqual(load.call_count, 2)
        projection = tasks.Projection()
        with patch.object(tasks, 'load', side_effect=OSError) as load:
            with self.assertRaises(OSError):
                projection.read()
            with self.assertRaises(ValueError):
                projection.read()
            self.assertEqual(load.call_count, 1)

    def test_daily_reopen_retry_and_history(self):
        days = int(os.getenv('SYMBIO_SOAK_DAYS', '30'))
        self.assertTrue(1 <= days <= 730)
        self.prepare()
        for key, task, duration in [(self.first, self.source, 40),
                                    (self.second, next(t for t in desk.journal().tasks.values()
                                                       if t['scene']=='media'), 25)]:
            self.save(link(self.pid, task, id=key, action='renew', estimateMin=duration, until='2028-01-01'))
        original = desk.journal().tasks
        start = store.read(desk.DATA, False).generation

        class LocalDate(date):
            @classmethod
            def today(cls):
                return day

        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(day.year, day.month, day.day, 10, 30, tzinfo=tz)

        def descriptors():
            return len(os.listdir('/dev/fd')) if os.path.isdir('/dev/fd') else 0

        day = date(2026, 1, 2)
        initial = descriptors()
        with patch.object(desk, 'date', LocalDate), patch.object(desk, 'datetime', Clock), \
                patch('learning.date', LocalDate), patch('engine.generate', side_effect=AssertionError):
            for i in range(days):
                edits.SESSIONS.clear()
                page = self.open()
                self.assertEqual(page['today'], day.isoformat())
                self.assertIsNone(self.current())
                trial = self.trial(minutes=65)
                self.assertEqual(trial['unallocatedMinutes'], 0)
                ticket = self.ticket(trial)
                self.assertFalse(self.call('hubPlanCommit', **ticket)['replay'])
                self.call('hubProjectClose')
                self.open()
                self.assertTrue(self.call('hubPlanCommit', **ticket)['replay'])
                self.assertEqual(len(self.current()['slots']), 2)
                self.assertFalse(desk.action(dict(op='hubAttention', practice=False))['partial'])
                self.assertFalse(desk.action(dict(op='hubAttention', practice=True))['count'])
                self.call('hubProjectClose')
                self.assertFalse(edits.SESSIONS)
                day += timedelta(days=1)
        state = store.read(desk.DATA, False)
        self.assertEqual((len(state.data['plans']), state.generation), (days, start+days))
        self.assertEqual(desk.journal().tasks, original)
        self.assertFalse((desk.DATA/'练习区').exists())
        with closing(sqlite3.connect(store.path(desk.DATA))) as db:
            self.assertEqual(db.execute('pragma integrity_check').fetchall(), [('ok',)])
            self.assertEqual(db.execute('select count(*) from requests').fetchone(), (start+days,))
        self.assertLessEqual(descriptors(), initial+2)
        if days > 30:
            print('simulated days, snapshot bytes, descriptor delta:',
                  days, len(store.archive(desk.DATA, False)), descriptors()-initial)

    def test_capacity_failure_preserves_last_good_version(self):
        self.prepare()
        previous = store.archive(desk.DATA, False)
        ticket = self.ticket(self.trial())
        with patch.object(store, 'LIMIT', len(previous)+1), self.assertRaisesRegex(ValueError, '快照超过'):
            self.call('hubPlanCommit', **ticket)
        self.assertEqual(store.archive(desk.DATA, False), previous)
        self.assertIsNone(self.current())


if __name__ == '__main__':
    unittest.main()
