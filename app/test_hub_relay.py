"""H14. Cross-scene acceptance through ordinary desk operations and offline fixtures."""
from shutil import copytree
from unittest.mock import patch

import desk
import test_invest_steps
from ai_mock import mock_text
from hub import edits
from test_hub_creative import batch
from test_hub_evidence import EvidenceEditor, attach, knowledge, revise
from test_hub_graph import edge, link
from test_invest_ai import answer
from test_production import action, SHOT


class Relay(EvidenceEditor):
    def setup_chain(self):
        self.book = self.reading()
        self.setup_project()
        self.origin = self.book.send(to='media', purpose='核对公开口径，允许转交视频制作')
        self.media = desk.read('任务', self.origin['id'])
        self.m = self.save(link(self.pid, self.media, requiredState='已回执'))

    def route(self, key, route):
        return self.call('hubRelayResolve', revision=self.page()['revision'], id=key, route=route)

    def approve(self, task):
        waiting = desk.action(dict(task, op='save', state='待验收', text='公开版母稿', fields=['读者','已核对','','']))
        accepted = desk.action(dict(waiting, op='save', state='已验收', audited=True, proof='检查通过',
                                    checks=list(range(len(desk.SCENES[task['scene']]['checks'])))))
        return desk.action(dict(op='transition', actor=task['scene'], id=task['id'], rev=accepted['rev'],
                                move='reply', receipt='已交回可用结论'))

    def ready_media(self):
        self.media = self.approve(self.accept(self.origin, 'media'))
        self.save(link(self.pid, self.media, action='renew', id=self.m, requiredState='已回执'))

    def request(self):
        return dict(op='deliver', practice=False, id=self.media['id'], rev=self.media['rev'], to='video',
                    summary='经核对可公开的摘要', purpose='制作开场', until='2026-01-15',
                    relay=dict(scope=self.scope, revision=self.page()['revision'], id=self.m, authorized=True))

    def outgoing(self):
        return self.call('hubRelayChoices', revision=self.page()['revision'], id=self.m, to='video')['choices']

    def connect(self, letter):
        return self.save(dict(action='relay', projectId=self.pid, fromItem=self.m, to='video',
                              taskId=letter['id'], rev=letter['rev'], estimateMin=30, until='2026-01-20'))

    def withdraw(self):
        self.book.call('bookLetterWithdraw', id=self.media['id'], rev=self.media['rev'], reason='撤回本期授权')

    def check_condition(self, index):
        self.save(dict(action='criterion', id=self.pid, index=index, confirmed=True))

    def complete(self):
        self.status(self.pid, '待验收')
        self.check_condition(0)
        self.check_condition(1)
        self.status(self.pid, '已完成')

    def reflect(self, **values):
        return self.call('hubReviewPreview', **dict(dict(revision=self.page()['revision'], id=self.pid,
                         minutes=55, summary='记录试验结果', includeCriteria=False), **values))

    def write(self, proposal):
        return self.call('reviewSave', scene='review', confirmation=proposal['confirmation'])

    def test_real_chain_through_verified_video_delivery_and_personal_review(self):
        self.setup_chain()
        raw, target = desk.DATA, desk.root()
        # Produce a checked run in the investment module's independent disposable fixture.
        run = test_invest_steps.StepFixture()
        self.addCleanup(run.doCleanups)
        run.setUp()
        run.annual()
        with mock_text(answer('E2')):
            run.confirm(run.preview())
        copytree(desk.root()/'投资', target/'投资')
        guard = patch.object(desk, 'DATA', raw)
        guard.start()
        self.addCleanup(guard.stop)
        knowledge()
        k = self.save(attach(self.pid, self.choices('knowledge')[0]))
        research = self.save(attach(self.pid, self.choices('research', run.code)[0]))
        self.save(edge(self.pid, k, research, required='可用'))
        self.save(edge(self.pid, research, self.m, required='可用'))
        self.assertEqual(self.card(self.m)['source']['reading']['state'], '来源在库')
        self.ready_media()
        self.assertEqual(self.route(self.m, 'maker')['id'], self.media['id'])
        self.assertEqual(self.route(self.m, 'deliver')['until'], '2026-01-16')
        letter = desk.action(self.request())
        self.assertEqual(self.outgoing()[0]['id'], letter['id'])
        v = self.connect(letter)
        self.assertEqual(self.card(v)['progress'], '等待')
        accepted = self.accept(letter, 'video')
        self.assertEqual(self.route(v, 'task')['rev'], accepted['rev'])
        action('makerPlan', accepted, version=0, shots=[SHOT])
        film = batch(letter['id'], 'final')
        done = action('makerAccept', accepted, version=film['rev'], checks=[True]*3, proof='核对完成')
        sent = action('makerReply', done, version=film['rev']+1, receipt='仅限本次使用')
        self.save(link(self.pid, sent, action='renew', id=v, requiredState='已回执'))
        action('makerBind', self.media, version=0, channel='B 站', video=done['id'])
        self.save(attach(self.pid, self.choices('manuscript', self.m)[0]))
        self.save(attach(self.pid, self.choices('quick', v)[0]))
        self.assertTrue(self.page()['projects'][0]['satisfied'])
        self.complete()
        preview = self.reflect()
        self.assertFalse(list((desk.root()/'review').glob('*.json')))
        for private in ('可公开的摘要', '本次使用', run.code, '客流', '项目依据', '有依据'):
            self.assertNotIn(private, str(preview))
        saved = self.write(preview)
        self.assertFalse(saved['replay'])
        self.assertTrue(self.write(preview)['replay'])
        edits.SESSIONS.clear()
        self.open()
        self.assertEqual(self.reflect(), dict(existing=True, id=saved['id']))
        notes = desk.action(dict(op='reviewList', scene='review', practice=False))['notes']
        self.assertEqual(len(notes), 1)
        self.assertEqual(notes[0]['body'], preview['body'])
        self.assertEqual(notes[0]['topic'], 'agents')
        self.assertFalse(desk.journal().mem)
        before = self.page()['projects'][0]['acceptances']
        self.withdraw()
        page = self.page()['projects'][0]
        self.assertTrue(page['needsReview'])
        self.assertEqual(page['status'], '已完成')
        self.assertEqual(page['acceptances'], before)
        self.assertNotIn(self.media['id'], str(page))
        self.assertNotIn(letter['id'], str(page))
        with self.assertRaises(ValueError):
            self.reflect()

    def test_withdraw_before_acceptance(self):
        self.setup_chain()
        with self.assertRaises(ValueError):
            self.route(self.m, 'task')
        self.withdraw()
        self.assertNotIn('source', self.card(self.m))
        with self.assertRaises(ValueError):
            self.accept(self.origin, 'media')
        self.status(self.pid, '待验收')
        with self.assertRaises(ValueError):
            self.status(self.pid, '已完成')

    def test_withdraw_after_transfer_before_delivery_and_recover_without_resending(self):
        self.setup_chain()
        self.ready_media()
        request = self.request()
        for bad in (dict(relay=dict(request['relay'], authorized=False)), dict(until='2026-02-15'),
                    dict(relay=dict(request['relay'], id='f'*16))):
            with self.assertRaises(ValueError):
                desk.action(dict(request, **bad))
        letter = desk.action(request)
        self.assertEqual(desk.action(request)['id'], letter['id'])
        edits.SESSIONS.clear()
        self.open()
        self.assertEqual([r['id'] for r in self.outgoing()], [letter['id']])
        wrong = self.transfer(self.task('media'), 'video')
        with self.assertRaises(ValueError):
            self.connect(wrong)
        v = self.connect(letter)
        self.assertFalse(self.outgoing())
        self.accept(letter, 'video')
        self.withdraw()
        self.assertNotIn('source', self.card(v))
        with self.assertRaises(ValueError):
            self.route(v, 'maker')
        self.assertEqual(sum(r.get('parent') == self.media['id'] for r in desk.journal().tasks.values()), 1)

    def test_proof_replacement_invalidates_prior_personal_checks_and_review_ticket(self):
        self.setup_project()
        doc = knowledge()
        key = self.save(attach(self.pid, self.choices('knowledge')[0]))
        self.status(self.pid, '待验收')
        self.check_condition(0)
        self.check_condition(1)
        revise(doc, state='稍后')
        self.save(attach(self.pid, self.choices('knowledge')[0], key))
        with self.assertRaisesRegex(ValueError, '重新确认'):
            self.status(self.pid, '已完成')
        self.assertEqual(self.page()['projects'][0]['staleCriteria'], [0, 1])
        self.check_condition(0)
        self.check_condition(1)
        self.status(self.pid, '已完成')
        preview = self.reflect(includeCriteria=True)
        self.assertIn('有依据', preview['body'])
        with self.assertRaises(ValueError):
            self.call('reviewSave', scene='review', confirmation=preview['confirmation'], note={})
        self.save(dict(action='unlink', projectId=self.pid, id=key))
        self.assertTrue(self.page()['projects'][0]['needsReview'])
        with self.assertRaises(ValueError):
            self.write(preview)
        self.assertFalse(list((desk.DATA/'review').glob('*.json')))

    def test_earlier_checks_without_a_basis_cannot_approve_newly_attached_evidence(self):
        self.setup_project()
        t = self.task('media')
        self.save(link(self.pid, t))
        self.status(self.pid, '待验收')
        self.check_condition(0)
        self.check_condition(1)
        self.assertNotIn('basis', self.page()['projects'][0]['criteria'][0])
        knowledge()
        self.save(attach(self.pid, self.choices('knowledge')[0]))
        with self.assertRaisesRegex(ValueError, '关联状态'):
            self.check_condition(0)
        desk.action(dict(t, op='save', state='已验收', proof='通过', checks=[0,1,2], audited=True))
        self.assertEqual(self.page()['projects'][0]['staleCriteria'], [0, 1])
        with self.assertRaisesRegex(ValueError, '重新确认'):
            self.status(self.pid, '已完成')
        self.check_condition(0)
        self.check_condition(1)
        self.status(self.pid, '已完成')
        self.assertFalse(self.page()['projects'][0]['needsReview'])

    # Each completion produces an independent, replay-safe review opportunity.
    def test_stale_navigation_clock_and_reopen_are_independent(self):
        self.setup_project()
        self.complete()
        p = self.reflect()
        with self.assertRaises(ValueError):
            self.write(dict(p, confirmation='f'*64))
        later = edits.time.monotonic()+121
        with patch.object(edits.time, 'monotonic', return_value=later), self.assertRaises(ValueError):
            self.write(p)
        first = self.write(self.reflect())
        self.status(self.pid, '进行中')
        self.complete()
        self.assertEqual(len(self.page()['projects'][0]['acceptances']), 2)
        self.assertNotEqual(first['id'], self.write(self.reflect())['id'])
