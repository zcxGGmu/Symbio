"""H16. Decisions and suggestions have no implicit business side effects."""
from datetime import datetime
from unittest.mock import patch

import desk
from hub import edits, plans, store
from test_hub_baseline import SECRET
from test_hub_graph import link
from test_hub_plans import PlanEditor
from test_hub_projects import goal, project


class Decisions(PlanEditor):
    def inbox(self):
        return self.call('hubChanges')

    def decide(self, event, choice, **values):
        change = dict(action='decision', event=event['id'], choice=choice, minutes=0, reason='')
        r = self.call('hubDecision', revision=self.page()['revision'], change=dict(change, **values))
        return dict(ticket=r['ticket'], requestId=r['requestId'])

    def apply(self, event, choice, **values):
        receipt = self.decide(event, choice, **values)
        self.assertFalse(self.call('hubEditCommit', **receipt)['replay'])
        self.assertTrue(self.call('hubEditCommit', **receipt)['replay'])

    def test_replanning_is_proposed_only_and_survives_dismiss_restart_and_reopen(self):
        self.prepare()
        loose = self.save(link(self.pid, self.task('career'), estimateMin=20))
        self.call('hubPlanCommit', **self.ticket(self.trial()))
        before = store.read(desk.DATA, False).data['plans']
        desk.action(dict(self.source, op='save', title='新稿'))
        result = self.inbox()
        suggestion = result['suggestion']
        self.assertEqual(suggestion['affectedSlots'], 2)
        self.assertEqual([r['item'] for r in suggestion['ready']], [loose])
        item, = result['events']
        token = self.decide(item, 'dismiss')
        self.apply(item, 'read')
        self.assertEqual(self.inbox()['pending'], 0)
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **token)
        edits.SESSIONS.clear()
        self.open()
        self.assertIsNone(self.inbox()['suggestion'])
        self.apply(item, 'pending')
        self.assertEqual(self.inbox()['pending'], 1)
        self.apply(item, 'dismiss')
        self.assertEqual(self.inbox()['pending'], 0)
        state = store.read(desk.DATA, False)
        self.assertEqual(state.data['plans'], before)
        self.assertEqual(len(state.data['decisions']), 3)
        self.assertNotIn('新稿', str(state.data['decisions']))
        state.data['decisions'].clear()
        with self.assertRaises(ValueError):
            store.save(desk.DATA, state, '1'*32, '2'*64)

    def test_pending_rechecked_when_due_or_superseded_without_old_detail(self):
        self.prepare()
        parent = self.task('review')
        child = self.transfer(parent, 'video')
        self.save(link(self.pid, child, requiredState='已回执'))
        e, = self.inbox()['events']
        self.assertEqual(e['kind'], 'PENDING')
        self.apply(e, 'later', minutes=30)
        self.assertEqual(self.inbox()['pending'], 0)
        later = datetime(2026, 1, 2, 11, 1).astimezone()
        with patch.object(plans, 'clock', return_value=later):
            self.assertEqual(self.inbox()['pending'], 1)
        desk.action(dict(op='transition', move='withdraw', actor='review', reason=SECRET,
                         id=child['id'], rev=child['rev']))
        with patch.object(plans, 'clock', return_value=later):
            result = self.inbox()
            new, = result['events']
            self.assertEqual(new['kind'], 'WITHDRAWN')
            self.assertNotIn(e['id'], str(result))
            self.assertNotIn(SECRET, str(result))
            self.assertNotIn(child['id'], str(result))
        with self.assertRaises(ValueError):
            self.decide(e, 'read')

    def setup_letter(self):
        book = self.reading()
        self.open()
        self.pid = self.save(project(self.save(goal()), deadlineAt=''))
        self.status(self.pid, '进行中')
        self.t = self.accept(book.send(to='media'), 'media')
        self.key = self.save(link(self.pid, self.t, estimateMin=15))
        self.edition = book.edit()
        return book

    def test_keep_is_conditional_on_exact_trace_and_latest_edition(self):
        book = self.setup_letter()
        e, = self.inbox()['events']
        self.assertTrue(e['canKeep'])
        self.assertEqual(self.page()['projects'][0]['items'][0]['progress'], '待复核')
        with self.assertRaises(ValueError):
            self.decide(e, 'keep')
        self.apply(e, 'keep', reason='historical')
        self.assertEqual(self.inbox()['pending'], 0)
        self.assertEqual(self.trial()['ready'][0]['item'], self.key)
        self.assertTrue(self.page()['projects'][0]['items'][0]['source']['retained'])
        book.call('bookOutcomeEdit', **self.edition, judgment='又一版', pending='', due='')
        self.assertEqual(self.inbox()['pending'], 1)
        self.assertFalse(self.trial()['ready'])
        book.call('bookLetterWithdraw', id=self.t['id'], rev=self.t['rev'], reason='撤回')
        event, = self.inbox()['events']
        self.assertFalse(event['canKeep'])
        with self.assertRaises(ValueError):
            self.decide(event, 'keep', reason='unchanged')

    def test_withdrawal_between_preview_and_commit_rejects_keep_and_restore_loses_grants(self):
        book = self.setup_letter()
        ticket = self.decide(self.inbox()['events'][0], 'keep', reason='unchanged')
        book.call('bookOutcomeRemove', **self.edition)
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **ticket)
        e, = self.inbox()['events']
        self.assertFalse(e['canKeep'])
        self.apply(e, 'later', minutes=60)
        restored = desk.DATA.parent/'restored'
        store.restore(restored, store.archive(desk.DATA, False), False)
        with patch.object(desk, 'DATA', restored):
            self.open()
            current, = self.inbox()['events']
            self.assertEqual(current['kind'], 'REVOKED')
            self.assertEqual(current['choice'], 'pending')

    def test_time_reduction_and_deadline(self):
        self.prepare()
        self.call('hubPlanCommit', **self.ticket(self.trial()))
        self.save(dict(action='time', localDate='2026-01-02', tz=plans.clock().isoformat()[-6:],
                       minutes=30, reservedMin=5))
        response = self.inbox()
        self.assertEqual(response['suggestion']['minutes'], 25)
        self.assertEqual(response['events'][0]['kind'], 'BUDGET')
        self.save(link(self.pid, self.source, id=self.first, action='renew', estimateMin=40,
                       deadlineAt='2026-01-01T10:00+08:00'))
        self.assertIn('DEADLINE', {e['kind'] for e in self.inbox()['events']})
        self.assertEqual(self.current()['version'], 1)

    def test_selected_review_facts_and_estimated_actual_delta(self):
        self.pid = self.save(project(self.save(goal())))
        self.status(self.pid, '进行中')
        t = self.task('media', title='不带入复盘')
        done = desk.action(dict(t, op='save', state='已验收', proof=SECRET, checks=[0,1,2], audited=True))
        key = self.save(link(self.pid, done, estimateMin=20))
        self.status(self.pid, '待验收')
        self.assertEqual(self.inbox()['events'][0]['kind'], 'VERIFY')
        for i in range(2):
            self.save(dict(action='criterion', id=self.pid, index=i, confirmed=True))
        self.status(self.pid, '已完成')
        args = dict(revision=self.page()['revision'], id=self.pid, minutes=35, summary='', includeCriteria=False)
        for bad in ([key, key], [t['id']], [dict(body=SECRET)]):
            with self.assertRaises(ValueError):
                self.call('hubReviewPreview', **args, facts=bad)
        result = self.call('hubReviewPreview', **args, facts=[key])
        self.assertIn('预计 20 分钟，实际与预计相差 +15 分钟', result['body'])
        self.assertIn('已满足', result['body'])
        self.assertNotIn(SECRET, result['body'])
        self.assertNotIn('不带入复盘', result['body'])
        self.assertEqual(desk.journal().mem, {})
