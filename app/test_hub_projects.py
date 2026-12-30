"""H07. Public operations under real zone-local task and memory rules."""
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

import desk
import restore_backup
from hub import edits, store
from test_hub_baseline import Sandbox, TODAY, SECRET


def goal(title='持续写作'):
    return dict(action='goal', id='', title=title, success='交付两篇', horizon='季度')


def project(goal_id, **values):
    p = dict(action='project', id='', goalId=goal_id, title='制作样稿', ownerScene='media',
             brief='请交付一份可读样稿', deadlineAt='2026-01-09T12:00+08:00', criteria=['有依据', '可试听'])
    return dict(p, **values)


class Editor(Sandbox):
    def setUp(self):
        super().setUp()
        guard = patch.object(edits, 'SESSIONS', {})
        guard.start()
        self.addCleanup(guard.stop)
        self.zone = False
        self.open()

    def open(self):
        page = desk.action(dict(op='hubProjectOpen', practice=self.zone))
        self.scope = page['scope']
        return page

    def call(self, op, **fields):
        return desk.action(dict(dict(op=op, practice=self.zone, scope=self.scope), **fields))

    def page(self):
        return self.call('hubProjectList')

    def preview(self, change):
        p = self.call('hubEditPreview', revision=self.page()['revision'], change=change)
        return dict(ticket=p['ticket'], requestId=p['requestId'])

    def save(self, change):
        ticket = self.preview(change)
        self.assertFalse(self.call('hubEditCommit', **ticket)['replay'])
        return ticket['requestId'][:16]

    def status(self, key, status):
        self.save(dict(action='projectStatus', id=key, status=status))

    def memory(self):
        p = desk.action(dict(op='propose', scene='read', kind='目标', rule='练习月度输出',
                             topic='阅读输出', evidence=SECRET, **{'except':'放假'}))
        self.assertEqual(self.call('hubGoalSources', scene='read')['choices'], [])
        m = desk.action(dict(op='decide', id=p['id'], rev=p['rev'], status='有效'))
        return dict(scene=m['scene'], id=m['id'], rev=m['rev'])


class Projects(Editor):
    def test_preview_cancel_commit_retry_and_restart(self):
        self.assertFalse(desk.DATA.exists())
        t = self.preview(goal())
        self.assertFalse(desk.DATA.exists())
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **t, change=goal('替换'))
        self.assertFalse(desk.DATA.exists())
        self.assertEqual(self.call('hubEditCommit', **t), dict(generation=1, replay=False))
        self.assertEqual(self.call('hubEditCommit', **t), dict(generation=1, replay=True))
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', requestId=t['requestId'], ticket='0'*64)
        edits.SESSIONS.clear()
        with self.assertRaises(ValueError):
            self.page()
        self.assertEqual(self.open()['goals'][0]['title'], '持续写作')
        self.assertEqual(self.call('hubEditCommit', **t), dict(generation=1, replay=True))
        self.call('hubProjectClose')
        with self.assertRaises(ValueError):
            self.page()

    def test_wrong_area_generation_and_ticket_expiry(self):
        first = self.save(goal())
        t = self.preview(goal('旧'))
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', practice=True, **t)
        original = self.scope
        self.open()
        self.save(goal('新'))
        with self.assertRaisesRegex(ValueError, '变化'):
            self.call('hubEditCommit', scope=original, **t)
        t = self.preview(goal('已过期'))
        later = edits.time.monotonic()+edits.CONFIRM_TTL+1
        with patch.object(edits.time, 'monotonic', return_value=later), self.assertRaisesRegex(ValueError, '确认已失效'):
            self.call('hubEditCommit', **t)
        self.assertEqual(self.page()['goals'][0]['id'], first)
        self.zone = True
        self.assertEqual(self.open()['goals'], [])

    def test_draft_time_and_priority(self):
        self.assertEqual(self.call('hubDraft', brief='本周五给视频制作留 90 分钟'),
                         dict(day=TODAY, scene='video', minutes=90))
        self.assertEqual(self.call('hubDraft', brief='今天或明天，30 分钟或 45 分钟'),
                         dict(day='', scene='', minutes=None))
        self.assertFalse(desk.DATA.exists())
        x, y = self.save(goal()), self.save(goal('第二项'))
        self.save(dict(action='rank', id=y, rank=1))
        self.assertEqual([g['id'] for g in self.page()['goals']], [y, x])
        budget = dict(action='time', localDate=TODAY, tz='+08:00', minutes=90, reservedMin=30)
        self.save(budget)
        self.save(dict(budget, minutes=60))
        entry, = self.page()['availability']
        self.assertEqual((entry['rev'], entry['minutes']), (2, 60))
        for bad in (dict(minutes=True),dict(reservedMin=91),dict(tz=''),dict(localDate='明天')):
            with self.assertRaises(ValueError):
                self.preview(dict(budget, **bad))

    def test_lifecycle_acceptance_and_reopen(self):
        g = self.save(goal())
        p = self.save(project('', ownerScene='', criteria=[]))
        with self.assertRaises(ValueError):
            self.status(p, '进行中')
        for value in ('2026-01-09', '今天', '2026-02-30T15:30+00:00', '2026-01-09T10:00'):
            with self.assertRaises(ValueError):
                self.preview(project(g, deadlineAt=value))
        self.save(project(g, id=p))
        self.save(dict(action='goalStatus', id=g, status='暂停'))
        with self.assertRaises(ValueError):
            self.status(p, '进行中')
        self.save(dict(action='goalStatus', id=g, status='进行中'))
        for status in ('进行中', '暂停', '进行中', '待验收'):
            self.status(p, status)
        with self.assertRaises(ValueError):
            self.status(p, '已完成')
        for index in (0, 1):
            self.save(dict(action='criterion', id=p, index=index, confirmed=True))
        self.status(p, '已完成')
        self.status(p, '进行中')
        self.assertFalse(any(c['confirmedAt'] for c in self.page()['projects'][0]['criteria']))
        self.status(p, '已归档')
        self.status(p, '草稿')
        self.save(dict(action='goalStatus', id=g, status='已归档'))
        self.assertEqual(self.page()['goals'][0]['status'], '已归档')

    def test_goal_memory_separate_consent_and_loss_of_permission(self):
        g = self.save(goal())
        ref = self.memory()
        change = dict(action='source', id=g, ref=ref, until='2026-03-30')
        self.assertNotIn('阅读输出', str(self.page()))
        self.assertNotIn(SECRET, str(self.call('hubGoalSources', scene='read')))
        self.save(change)
        self.assertIn('阅读输出', str(self.open()))
        self.assertNotIn(SECRET, str(self.page()))
        t = self.preview(change)
        frozen = deepcopy(change)
        desk.action(dict(op='decide', id=ref['id'], rev=ref['rev'], status='停用'))
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **t)
        with self.assertRaises(ValueError):
            self.preview(frozen)
        result = self.page()
        self.assertNotIn('阅读输出', str(result))
        self.assertIn('复核', str(result))
        self.assertEqual(result['goals'][0]['title'], '持续写作')
        self.save(dict(change, ref=None, until=''))
        self.assertNotIn('source', self.page()['goals'][0])

    def test_restore_reauthorize_explicitly(self):
        g = self.save(goal())
        self.save(project(g))
        change = dict(action='source', id=g, ref=self.memory(), until='2026-03-30')
        self.save(change)
        archive = desk.action(dict(op='backup', practice=False))
        folder = restore_backup.restore(Path(archive['path']), desk.DATA.parent/'out', practice=False)
        with patch.object(desk, 'DATA', folder):
            with self.assertRaises(ValueError):
                self.page()
            page = self.open()
            self.assertEqual(page['projects'][0]['goalId'], g)
            self.assertNotIn('阅读输出', str(page))
            self.save(change)
            self.assertIn('阅读输出', str(self.page()))
            self.assertEqual(store.read(folder, False).generation, 2)
