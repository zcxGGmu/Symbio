"""H18. Interest to a small experiment via the real local task and project APIs."""
from unittest.mock import patch

import desk
from hub import edits, plans
from test_hub_baseline import SECRET, TODAY
from test_hub_graph import link, edge
from test_hub_plans import PlanEditor
from test_hub_projects import goal, project
from test_hub_scope import begin, read, resolve


class Journey(PlanEditor):
    def time(self, **fields):
        return dict(dict(action='time', localDate=TODAY, tz=plans.clock().isoformat()[-6:],
                         minutes=200, reservedMin=20), **fields)

    def test_daily_cap_including_zero_old_clients_and_stale_confirmations(self):
        self.prepare()
        for limit in (-1, 1441, False, '30'):
            with self.assertRaises(ValueError):
                self.preview(self.time(careerLimitMin=limit))
        self.save(self.time(careerLimitMin=50))
        self.save(self.time(minutes=150))
        preview = self.trial(minutes=90)
        self.assertEqual(preview['minutes'], 50)
        self.assertIn(dict(kind='CAREER_LIMIT', shortfall=40), preview['conflicts'])
        self.assertEqual(self.trial(minutes=30)['minutes'], 30)
        self.save(self.time(careerLimitMin=0))
        self.assertEqual(self.trial()['minutes'], 0)
        with self.assertRaises(ValueError):
            self.call('hubPlanCommit', **self.ticket(preview))
        self.save(self.time(careerLimitMin=None))
        self.assertEqual(self.trial(minutes=None)['minutes'], 180)
        self.assertNotIn('careerLimitMin', self.page()['availability'][0])

    def test_all_nine_exact_entries_and_stale_navigation(self):
        entries = {t['scene']:t for t in self.nine()}
        self.assertEqual(len(entries), 9)
        for scene, task in entries.items():
            with self.subTest(scene=scene):
                scope = begin(scene)
                page = read(scope)
                self.assertEqual(page['total'], 1)
                self.assertFalse(page['partial'])
                row, = page['rows']
                self.assertEqual(resolve(scope, page, row['id']),
                                 dict(practice=False, action='task', scene=scene, id=task['id'], rev=task['rev']))
                desk.action(dict(task, op='save', title='修改过的同名事项'))
                with self.assertRaisesRegex(ValueError, '变化'):
                    resolve(scope, page, row['id'])
                desk.action(dict(op='hubClose', practice=False, scope=scope))

    def approve(self, task, body):
        draft = desk.action(dict(task, op='save', state='待验收', text=body))
        return desk.action(dict(draft, op='save', state='已验收', audited=True, proof='本人核对样本',
                                checks=list(range(len(desk.SCENES[task['scene']]['checks'])))))

    def hop(self, key, task, target, summary, body):
        grant = dict(scope=self.scope, revision=self.page()['revision'], id=key, authorized=True)
        letter = desk.action(dict(op='deliver', practice=False, id=task['id'], rev=task['rev'], to=target,
                                  summary=summary, purpose='只验证叙事卡片需求，可传下一站脱敏摘要',
                                  until='2026-01-15', relay=grant))
        self.assertNotIn(SECRET, str(letter))
        child = self.save(dict(action='relay', projectId=self.pid, fromItem=key, to=target,
                               taskId=letter['id'], rev=letter['rev'], estimateMin=25, until='2026-01-15'))
        with self.assertRaises(ValueError):
            self.call('hubRelayResolve', revision=self.page()['revision'], id=child, route='task')
        taken = self.accept(letter, target)
        route = self.call('hubRelayResolve', revision=self.page()['revision'], id=child, route='task')
        self.assertEqual((route['scene'], route['id'], route['rev']), (target, taken['id'], taken['rev']))
        checked = self.approve(taken, body)
        sent = desk.action(dict(op='transition', actor=target, id=taken['id'], rev=checked['rev'],
                                move='reply', receipt='已核对本步成果，未验证需求'))
        self.save(link(self.pid, sent, action='renew', id=child, requiredState='已回执', estimateMin=25))
        return child, sent

    @patch('socket.socket.connect', side_effect=AssertionError)
    @patch('engine.generate', side_effect=AssertionError)
    def test_interest_to_personal_review_without_implied_validation(self, generate, connect):
        self.task('career', title='工作内容不参与移交')
        self.open()
        self.save(self.time(careerLimitMin=120))
        self.pid = self.save(project(self.save(goal('验证叙事卡片')), ownerScene='radar',
                                     title='一页叙事卡片', criteria=['核对样稿', '记录试验结果和停止条件']))
        self.status(self.pid, '进行中')
        film = self.approve(self.task('film'), '个人观感已核对版本')
        root = self.save(link(self.pid, film, estimateMin=10))
        idea, note = self.hop(root, film, 'inspiration', '两次停顿制造反差', '用两次停顿解释一个误会')
        radar, experiment = self.hop(idea, note, 'radar', '做一页卡片', '给两人试读，无实付则停止')
        media, sample = self.hop(radar, experiment, 'media', '测试一页卡片的理解成本', '一页样稿')
        self.assertEqual(sample['handoff']['status'], '已回执')
        # A receipt is not a customer response. Keep a separate owner decision.
        pending = self.task('radar', title='核对试读反馈和实际付款')
        result = self.save(link(self.pid, pending, estimateMin=25))
        self.save(edge(self.pid, media, result, required='已回执'))
        self.assertFalse(self.page()['projects'][0]['satisfied'])
        trial = self.trial(minutes=None)
        self.assertEqual(trial['minutes'], 120)
        self.assertEqual([r['item'] for r in trial['ready']], [result])
        self.assertNotIn('工作内容不参与移交', str(self.page()))
        self.call('hubPlanCommit', **self.ticket(trial))
        self.status(self.pid, '待验收')
        with self.assertRaises(ValueError):
            self.status(self.pid, '已完成')
        self.status(self.pid, '进行中')
        conclusion = '合成试读两人，实付为零，需求未验证。按停止条件暂停。'
        final = self.approve(pending, conclusion)
        self.save(link(self.pid, final, action='renew', id=result, estimateMin=25))
        self.status(self.pid, '待验收')
        for index in range(2):
            self.save(dict(action='criterion', id=self.pid, index=index, confirmed=True))
        self.status(self.pid, '已完成')
        choices = dict(id=self.pid, minutes=110, summary=conclusion, includeCriteria=True,
                       facts=[root, idea, radar, media, result])
        preview = self.call('hubReviewPreview', revision=self.page()['revision'], **choices)
        self.assertNotIn(SECRET, str(preview))
        self.assertIn('需求未验证', preview['body'])
        self.assertIn('预计 110 分钟', preview['body'])
        request = dict(scene='review', confirmation=preview['confirmation'])
        saved = self.call('reviewSave', **request)
        self.assertTrue(self.call('reviewSave', **request)['replay'])
        edits.SESSIONS.clear()
        self.open()
        self.assertEqual(self.call('hubReviewPreview', revision=self.page()['revision'], **choices),
                         dict(existing=True, id=saved['id']))
        notes = desk.action(dict(op='reviewList', scene='review', practice=False))['notes']
        self.assertEqual([n['body'] for n in notes], [preview['body']])
        connect.assert_not_called()
        generate.assert_not_called()
