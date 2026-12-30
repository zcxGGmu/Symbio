"""H01. Observe the unmodified 5.0 readers against reproducible local records."""
from datetime import date, datetime
from pathlib import Path
from threading import Event
import os
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_store
from ai_mock import mock_text
import test_books_dispatch
from voice import flows, scenes

TODAY = '2026-01-02'
SECRET = '不得出现在进度里的合成正文'


class FixedDate(date):
    @classmethod
    def today(cls):
        return cls.fromisoformat(TODAY)


class FixedTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 1, 2, 10, 30, tzinfo=tz)


class Sandbox(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for guard in (patch.dict(os.environ, SYMBIO_HUB_MODE='full'),
                      patch.object(desk, 'DATA', Path(tmp.name)/'data'),
                      patch.object(desk.ZONE, 'practice', False, create=True),
                      patch('desk.datetime', FixedTime), patch('desk.date', FixedDate),
                      patch('books.dispatch.date', FixedDate), patch('learning.date', FixedDate),
                      patch.object(flows, 'date', FixedDate)):
            guard.start()
            self.addCleanup(guard.stop)

    def task(self, scene, **values):
        fields = dict(op='save', scene=scene, practice=False, title=desk.SCENES[scene]['name'],
                      step=desk.SCENES[scene]['steps'][0], state='进行中',
                      fields=[SECRET, '', '', ''], text=SECRET, source=SECRET)
        return desk.action(dict(fields, **values))

    def nine(self):
        return [self.task(name, due=TODAY if name == 'video' else '') for name in desk.SCENES]

    def reading(self):
        # Dispatch owns a second empty temporary library. Call before adding tasks.
        case = test_books_dispatch.Dispatch()
        self.addCleanup(case.doCleanups)
        case.setUp()
        return case

    def accept(self, letter, scene):
        return desk.action(dict(op='transition', actor=scene, move='accept',
                                id=letter['id'], rev=letter['rev']))

    def transfer(self, parent, target, until='2026-01-20'):
        return desk.action(dict(op='deliver', id=parent['id'], rev=parent['rev'], to=target,
                                summary=SECRET, purpose='核对' + SECRET, until=until))


class Baseline(Sandbox):
    def test_nine_and_weather(self):
        self.assertEqual(len(self.nine()), 9)
        with invest_store.connect(root=desk.root()) as db:
            db.execute("INSERT INTO instruments VALUES ('DEMO','合成公开标的','CNY','stock','test',?,1)", (TODAY,))
        self.assertIn('合成公开标的', str(scenes.snapshot(dict(scene='invest'), False)))
        weather = dict(city='南京', day='明天', period='下午')
        plan = dict(mode='priorities', scenes=list(desk.SCENES), weather=weather)
        def simulate(rain):
            return flows.execute(plan, dict(practice=False, forecastId='synthetic'), None,
                                 Event(), dict(weather, rows=[dict(rain=rain)]))
        with mock_text('不应请求模型') as model:
            dry, wet = simulate(10), simulate(90)
            model.assert_not_called()
        self.assertEqual(dry['rows'], wet['rows'])
        self.assertNotEqual(dry['revision'], wet['revision'])
        self.assertEqual((dry['today'], dry['total'], len(dry['rows'])), (TODAY, 10, 3))
        self.assertEqual(dry['rows'][0]['scene'], 'video')
        self.assertEqual(set(dry['rows'][0]), {'scene','label','title','detail','reason'})
        self.assertNotIn(SECRET, str(dry))
        with self.assertRaisesRegex(ValueError, '取消'):
            stop = Event()
            stop.set()
            flows.execute(plan, dict(practice=False), None, stop, dict(weather, rows=[]))

    def test_new_edition_then_withdraw(self):
        book = self.reading()
        media = self.accept(book.send(to='media'), 'media')
        video = self.accept(self.transfer(media, 'video'), 'video')
        self.assertEqual(scenes.snapshot(dict(scene='video'), False)['rows'], [])
        self.assertFalse(desk.journal().problem(video))
        book.edit()
        self.assertEqual(book.mail()['letters'][0]['sourceState'], '来源有新版')
        self.assertFalse(desk.journal().problem(video))
        book.call('bookLetterWithdraw', id=media['id'], rev=media['rev'], reason=SECRET)
        journal = desk.journal()
        self.assertEqual(journal.problem(journal.tasks[media['id']]), '已撤回')
        self.assertEqual(journal.problem(video), '上游已变更或撤回')
        with self.assertRaisesRegex(ValueError, '冻结'):
            desk.action(dict(video, op='save'))
