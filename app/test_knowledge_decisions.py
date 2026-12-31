"""Local decision rounds count verified knowledge tasks, never raw votes or revisions."""
from pathlib import Path
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_library as shelf
import knowledge_study as study
import restore_backup
from test_knowledge import Store


def ref(row):
    return dict(id=row['id'], rev=row['rev'])


def revision(row):
    return dict(ref(row), signature=row['signature'])


class Decisions(Store):
    title = '首次导入'
    claim = '首次使用者可以独立完成导入。'
    criterion = '十名新用户中至少八名无需帮助。'
    revised = '网络稳定时，首次使用者可以独立完成导入。'
    url = 'https://example.org/onboarding'

    def setUp(self):
        super().setUp()
        for guard in (patch.object(engine, 'generate', side_effect=AssertionError('offline')),
                      patch('news_sources.download', side_effect=AssertionError('offline'))):
            guard.start()
            self.addCleanup(guard.stop)

    def create(self, **kw):
        data = dict(title=self.title, claim=self.claim, criterion=self.criterion, confirm=True)
        item = self.call('DecisionCreate', **dict(data, **kw))
        return self.read(item, practice=kw.get('practice', False))

    def read(self, item, **kw):
        return self.call('DecisionRead', id=item['id'], **kw)

    def rate(self, item, trial, label='反驳', condition='网络不稳', **kw):
        args = dict(revision(item), task=ref(trial), label=label, condition=condition, confirm=True)
        self.call('DecisionRate', **dict(args, **kw))
        return self.read(item)

    def revise(self, item, **kw):
        args = dict(revision(item), choice='补充条件', reason='多次失败均出现断网。',
                    claim=self.revised, criterion='稳定连接下，十名用户中至少八名无需帮助。', confirm=True)
        self.call('DecisionRevise', **dict(args, **kw))
        return self.read(item)

    def source(self, suffix=''):
        return self.call('Add', subject='用户测试', title='导入记录'+suffix,
                         body='独立完成 6 人。', url=self.url+suffix)

    def draft(self, row=None, name='试用复测', **kw):
        if row:
            kw['basis'] = dict(study.pointer(row), kind='knowledge', quote='独立完成')
        return desk.action(dict(op='save', scene='review', state='待验收', title=name, step='回看结果',
                                fields=['', '', '', ''], text='六人通过。', proof='模拟验收记录。', **kw))

    def accept(self, draft):
        return desk.action(dict(draft, op='save', state='已验收', audited=True, checks=[0, 1, 2]))

    def trial(self, suffix=''):
        return self.accept(self.draft(self.source(suffix), '试用复测'+suffix))

    def counts(self, item, support=0, against=0, unsure=0, claim=None):
        round_, = [r for r in item['rounds'] if r['claim'] == (claim or self.claim)]
        self.assertEqual(round_['counts'], {'支持': support, '反驳': against, '不确定': unsure})
        return round_

    def test_create_and_rate_require_explicit_current_input(self):
        for bad in [dict(title=' '), dict(claim=''), dict(criterion='  '), dict(confirm=False), dict(confirm=1)]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.create(**bad)
        task = self.trial()
        item = self.create()
        self.assertEqual(item['title'], self.title)
        self.assertEqual(self.counts(item)['criterion'], self.criterion)
        self.assertEqual([ref(t) for t in item['available']], [ref(task)])
        for bad in [dict(confirm=False), dict(confirm=1), dict(label='同意'), dict(signature='0'*64),
                    dict(rev=item['rev']+1), dict(task=dict(ref(task), rev=task['rev']+1))]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.rate(item, task, **bad)
        self.assertEqual(self.read(item), item)
        rated = self.rate(item, task)
        self.counts(rated, against=1)
        with self.assertRaises(ValueError):
            self.rate(item, task, '支持')
        self.assertEqual(self.read(item), rated)
        self.assertEqual(desk.read('任务', task['id']), task)
        self.assertFalse(desk.journal().mem)

    def test_only_accepted_knowledge_tasks_are_available(self):
        source = self.source()
        waiting = self.draft(source)
        unbound = self.accept(self.draft(scope='knowledge'))
        note = self.call('Note', **ref(source), version=1, quote='独立完成', topic='reading',
                         title='模拟笔记', body='转述记录。')
        via_note = self.accept(self.draft(basis=dict(ref(note), kind='note', quote='转述记录')))
        item = self.create()
        self.assertFalse(item['available'])
        for task in (waiting, unbound, via_note):
            with self.subTest(task=task['id']), self.assertRaises(ValueError):
                self.rate(item, task)
        accepted = self.accept(waiting)
        self.assertEqual([ref(t) for t in self.read(item)['available']], [ref(accepted)])

    def test_latest_label_counts_once_and_only_distinct_refutations_form_pattern(self):
        a, b, c = [self.trial(s) for s in ('甲', '乙', '丙')]
        item = self.rate(self.create(), a, '反驳', 'WiFi 中断')
        item = self.rate(item, a, '支持', '有线网络')
        current = self.counts(item, support=1)
        self.assertFalse(current['patterns'])
        self.assertIn('WiFi 中断', str(current))
        item = self.rate(item, a, '反驳', 'WiFi 中断')
        item = self.rate(item, c, '不确定', 'WiFi 中断')
        self.assertFalse(self.counts(item, against=1, unsure=1)['patterns'])
        item = self.rate(item, b, '反驳', 'ＷＩＦＩ 中断')
        current = self.counts(item, against=2, unsure=1)
        pattern, = current['patterns']
        self.assertEqual(pattern['count'], 2)
        self.assertIn('中断', pattern['condition'])
        item = self.rate(item, b, '不确定', '样本不足')
        self.assertFalse(self.counts(item, against=1, unsure=2)['patterns'])

    def test_revision_freezes_prior_round_and_never_reuses_same_acceptance(self):
        a, b = self.trial('甲'), self.trial('乙')
        first = self.rate(self.create(), a)
        for bad in [dict(confirm=False), dict(choice='自动批准'), dict(reason=''),
                    dict(claim=''), dict(criterion=''), dict(signature='f'*64)]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.revise(first, **bad)
        second = self.revise(first)
        self.assertEqual(len(second['rounds']), 2)
        self.counts(second, against=1)
        self.counts(second, claim=self.revised)
        with self.assertRaises(ValueError):
            self.revise(first)
        with self.assertRaises(ValueError):
            self.rate(second, a)
        updated = desk.action(dict(a, op='save', due='2030-02-15'))
        with self.assertRaises(ValueError):
            self.rate(self.read(second), updated)
        result = self.rate(self.read(second), b, '支持', '网络稳定')
        self.counts(result, against=1)
        self.counts(result, support=1, claim=self.revised)
        self.assertFalse(desk.journal().mem)

    def test_deadline_is_not_a_new_result_but_reopening_requires_new_rating(self):
        task = self.trial()
        item = self.rate(self.create(), task)
        changed = desk.action(dict(task, op='save', due='2030-02-15'))
        self.assertEqual(changed['epoch'], task['epoch'])
        current = self.read(item)
        self.counts(current, against=1)
        with self.assertRaises(ValueError):
            self.rate(current, task, '支持')
        opened = desk.action(dict(changed, op='save', state='进行中'))
        blocked = self.counts(self.read(item))
        self.assertFalse(any(t['valid'] for t in blocked['trials']))
        renewed = self.accept(opened)
        self.assertNotEqual(renewed['epoch'], task['epoch'])
        latest = self.read(item)
        self.counts(latest)
        self.assertIn(ref(renewed), [ref(r) for r in latest['available']])
        current = self.counts(self.rate(latest, renewed, '支持'), support=1)
        self.assertEqual(current['invalid'], 0)
        self.assertTrue(current['trials'][0]['previous'])
        self.assertEqual(self.call('DecisionList')['attention'], 0)

    def test_memory_requires_current_rated_sources_and_keeps_counterexamples(self):
        a, b = self.trial('甲'), self.trial('乙')
        item = self.rate(self.rate(self.create(), a, '支持', '网络稳定'), b)
        extra = self.trial('丙')
        proposal = dict(op='propose', scene='review', kind='判断', topic='首次导入检查',
                        rule='导入前先测网络稳定性。', **{'except':'断开网络时先复查。'},
                        sources=[ref(a), ref(b)], decisionReview=revision(item))
        for bad in ([ref(a)], [ref(b), ref(extra)], [ref(b), ref(b)], [dict(id=[], rev=1)]):
            with self.subTest(sources=bad), self.assertRaises(ValueError):
                desk.action(dict(proposal, sources=bad))
        m = desk.action(proposal)
        self.assertEqual((m['status'],m['origin'],m['scope']), ('候选','决策复盘','knowledge'))
        self.assertNotIn(self.criterion, str(m))
        m = desk.action(dict(op='decide', **ref(m), status='有效'))
        j = desk.journal()
        self.assertEqual(j.assess(m)[0], '有效')
        packet = desk.pack(extra, j, picks=[ref(m)])
        self.assertIn(proposal['rule'], packet['prompt'])
        self.assertNotIn(self.criterion, packet['prompt'])
        derived = dict(extra, recall=packet['recall'])
        self.assertFalse(j.problem(derived))
        derived = desk.append('任务', derived)
        current = self.read(item)
        self.assertEqual(current['dependent'], 1)
        self.assertNotIn(derived['id'], [r['id'] for r in current['available']])
        with self.assertRaises(ValueError):
            self.rate(current, derived, '支持')
        self.revise(item)
        j = desk.journal()
        self.assertEqual(j.assess(m)[0], '来源待核')
        self.assertTrue(j.problem(derived))
        with self.assertRaises(ValueError):
            desk.pack(extra, j, picks=[ref(m)])
        with self.assertRaises(ValueError):
            desk.action(proposal)
        with self.assertRaises(ValueError):
            desk.action(dict(m, op='decide', status='候选', note='重新核对', rebase=True))

    def test_pending_ancestor_suspends_ratings_without_erasing_history(self):
        source = self.source()
        with lib.writing():
            report = shelf.report(dict(folder=source['subject'], title='汇总', body='独立完成 6 人 [1]',
                                       sources=[shelf.citation(source)]), 'offline')
        task = self.accept(self.draft(report))
        item = self.rate(self.create(), task)
        pending = self.call('Add', url=self.url, body='独立完成 5 人。')
        blocked = self.read(item)
        trial, = self.counts(blocked)['trials']
        self.assertFalse(trial['valid'])
        self.assertFalse(blocked['available'])
        with self.assertRaises(ValueError):
            self.rate(blocked, task, '支持')
        with self.assertRaises(ValueError):
            self.revise(item)
        kept = self.update(pending, keepCurrent=2)
        self.counts(self.read(item), against=1)
        switched = self.update(kept, use=2)
        self.counts(self.read(item))
        self.update(switched, use=1)
        self.counts(self.read(item))

    def test_repeated_condition_needs_two_current_acceptances(self):
        a, b = self.trial('甲'), self.trial('乙')
        item = self.rate(self.rate(self.create(), a), b)
        self.assertEqual(self.counts(item, against=2)['patterns'][0]['count'], 2)
        pending = self.call('Add', url=self.url+'甲', body='独立完成结果有待复核。')
        self.assertFalse(self.counts(self.read(item), against=1)['patterns'])
        self.update(pending, keepCurrent=2)
        self.assertEqual(self.counts(self.read(item), against=2)['patterns'][0]['count'], 2)
        amended = desk.action(dict(a, op='save', proof='重新核对后的验收记录。'))
        self.assertNotEqual(amended['epoch'], a['epoch'])
        self.assertFalse(self.counts(self.read(item), against=1)['patterns'])

    def test_withdrawal_and_restoration_do_not_revive_old_acceptance(self):
        source = self.source()
        task = self.accept(self.draft(source))
        item = self.rate(self.create(), task, '支持')
        withdrawn = self.update(source, state='已撤回')
        self.counts(self.read(item))
        self.update(withdrawn, state='研读中')
        current = self.read(item)
        self.assertFalse(current['available'])
        self.counts(current)
        with self.assertRaises(ValueError):
            self.rate(current, task)

    def test_backup_tracks_state_at_capture_even_after_opening_a_new_round(self):
        row = self.create()
        snapshots = []
        for name in ('甲', '乙', '丙'):
            snapshots.append((Path(desk.backup()['path']), row))
            row = self.rate(row, self.trial(name), '支持', '稳定网络')
        self.revise(row)
        for index, (archive, expected) in enumerate(snapshots):
            copy = restore_backup.restore(archive, desk.DATA.parent/('restored'+str(index)))
            with patch.object(desk, 'DATA', copy):
                self.assertEqual(self.read(row), expected)
                self.assertEqual(len(desk.journal().tasks), index)

    def test_practice_and_backup_preserve_separate_round_histories(self):
        task = self.trial()
        item = self.rate(self.create(), task, '不确定', '尚未区分协助情况')
        other = self.create(practice=True)
        self.assertFalse(other['available'])
        with self.assertRaises(ValueError):
            self.read(item, practice=True)
        with self.assertRaises(ValueError):
            self.read(other)
        with self.assertRaises(ValueError):
            self.rate(item, task, practice=True)
        restored = restore_backup.restore(Path(desk.backup()['path']), desk.DATA.parent/'restored')
        with patch.object(desk, 'DATA', restored):
            self.assertEqual(self.read(item), item)
            self.assertFalse(desk.journal().mem)
