"""Calendar reviews built through real saves, trial reopenings and decision changes."""
import unittest
from contextlib import contextmanager, ExitStack
from datetime import date, datetime
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_research as research
import knowledge_study as study
import learning
import test_knowledge_decisions as fixtures


@contextmanager
def timeline(through='2026-04-30'):
    """Yield a live Decisions helper. All files disappear on exiting the context."""
    if through not in ('2026-03-31', '2026-04-30'):
        raise ValueError('Use 2026-03-31 or 2026-04-30')
    april = through == '2026-04-30'
    s = fixtures.Decisions()
    with ExitStack() as stack:
        stack.callback(s.doCleanups)
        s.setUp()  # Temporary desk.DATA, model and network calls forbidden.
        now = datetime(2026, 1, 2, 9)

        def at(when):
            nonlocal now
            moment = datetime.fromisoformat(when)
            s.assertGreaterEqual(moment, now)
            now = moment

        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return now.astimezone(tz) if tz else now

        class Day(date):
            @classmethod
            def today(cls):
                return now.date()

        for mod in (desk, lib, research, learning):
            for name, original, fake in [('datetime', datetime, Clock), ('date', date, Day)]:
                if getattr(mod, name, None) is original:
                    stack.enter_context(patch.object(mod, name, fake))

        folder = '田野观察 / 城市湿地'
        s.topic = s.call('ResearchSave', title='湿地晨间鸟类调查', question='晨间潮位是否影响白鹭觅食？',
                         folder=folder, facets=['白鹭觅食'], createFolder=True, confirm=True)
        s.unvalidated = []
        for day, title, note in [('04', '河口样线草图', '白鹭觅食观察点设在南岸，尚未校准距离。'),
                                 ('10', '潮位记录说明', '白鹭觅食时需同时记录潮位和天气，尚未开始实测。')]:
            at('2026-01-'+day+'T08:00:00')
            s.unvalidated.append(s.call('Add', subject=folder, title=title, body=note))
        at('2026-01-12T09:00:00')
        s.decision = s.create()
        s.samples = {}

        def accepted(stamp, name, result):
            at(stamp)
            source = s.call('Add', subject='用户测试', kind='实测', coverage='实测记录',
                            question='首次使用者能否独立完成导入？', title=name+'观察记录',
                            body=name+'。'+result, url='https://example.org/trial/'+str(len(s.samples)+1))
            task = desk.action(dict(op='save', scene='review', state='待验收', title=name,
                                    fields=['', '', '', ''], step='回看结果', text=result,
                                    proof='已逐人核对导入日志和现场协助记录。', basis=dict(
                                        study.pointer(source), kind='knowledge', quote=result)))
            task = s.accept(task)
            s.assertEqual(task['at'][:19], stamp)
            s.samples[name] = task
            return task

        def mark(stamp, task, label, condition):
            at(stamp)
            s.decision = s.rate(s.decision, task, label, condition)
            mark = s.decision['rounds'][-1]['trials'][-1]
            s.assertEqual(mark['at'][:19], stamp)

        jan = accepted('2026-01-20T15:00:00', '有线网络首测', '十人中九人独立完成。')
        mark('2026-01-20T17:00:00', jan, '支持', '有线网络')
        feb = accepted('2026-02-28T18:00:00', '展厅断网复测', '十人中六人独立完成。')
        corrected = accepted('2026-02-28T20:00:00', '教室断网复测', '十人中八人完成，扣除协助后六人独立完成。')
        mark('2026-02-28T23:59:59', feb, '反驳', 'WiFi 中断')
        mark('2026-03-01T00:00:00', corrected, '支持', '已完成八人，未扣除协助')
        mark('2026-03-03T10:00:00', corrected, '反驳', 'ＷＩＦＩ 中断')
        small = accepted('2026-03-08T13:00:00', '小组预演', '仅到场六人，五人独立完成。')
        mark('2026-03-08T17:00:00', small, '不确定', '样本不足十人')
        cafe = accepted('2026-03-12T15:00:00', '咖啡厅断网复测', '十人中五人独立完成。')
        mark('2026-03-12T17:00:00', cafe, '反驳', 'WiFi 中断')
        at('2026-03-15T09:00:00')
        s.decision = s.revise(s.decision)
        stable = accepted('2026-03-19T11:00:00', '稳定网络普通文件', '十人中九人独立完成。')
        mark('2026-03-19T12:00:00', stable, '支持', '稳定网络 · 普通文件')
        reopened = accepted('2026-03-23T14:00:00', '稳定网络手机端', '十人中八人独立完成，待抽查视频。')
        mark('2026-03-23T15:00:00', reopened, '支持', '稳定网络 · 手机端')
        at('2026-03-25T08:00:00')
        s.reopened = desk.action(dict(reopened, op='save', state='进行中'))
        s.decision = s.read(s.decision)
        archive = accepted('2026-03-31T16:00:00', '稳定网络压缩包甲组', '十人中七人独立完成。')
        repeat = accepted('2026-03-31T20:00:00', '稳定网络压缩包乙组', '十人中六人独立完成。')
        mark('2026-03-31T23:59:59', archive, '反驳', '稳定网络 · 压缩包')
        if april:
            mark('2026-04-01T00:00:00', repeat, '反驳', '稳定网络 · 压缩包')
            extra = accepted('2026-04-14T14:00:00', '稳定网络普通文件复测', '十人中九人独立完成。')
            mark('2026-04-14T16:00:00', extra, '支持', '稳定网络 · 普通文件')
        at(through+'T23:59:59')
        s.decision = s.read(s.decision)
        s.at = at
        yield s


class Reflection(unittest.TestCase):
    def test_calendar_counts_use_the_correct_dates_and_distinct_tasks(self):
        with timeline() as s:
            for month, labels, invalid, accepted in [
                ('01', (1, 0, 0), 0, 1), ('02', (0, 1, 0), 0, 2),
                ('03', (1, 3, 1), 1, 6), ('04', (1, 1, 0), 0, 1),
            ]:
                r = s.call('Reflection', month='2026-'+month)
                c = r['counts']
                self.assertEqual(tuple(c['labels'][k] for k in ('支持', '反驳', '不确定')), labels)
                self.assertEqual((c['invalid'], c['accepted']), (invalid, accepted))
            march = s.call('Reflection', month='2026-03')
            self.assertEqual(march['counts']['corrected'], 1)
            self.assertEqual([(p['count'], p['previous']) for p in march['patterns']], [(2, 1)])
            self.assertEqual(march['previous']['accepted'], 2)
            q1 = s.call('Reflection', unit='quarter', month='2026-03')
            self.assertEqual(q1['span']['month'], '2026-03')
            self.assertEqual(q1['counts']['labels'], {'支持': 2, '反驳': 4, '不确定': 1})
            self.assertEqual(q1['counts']['accepted'], 9)
            self.assertEqual(q1['counts']['changes'], 1)
            self.assertEqual(q1['patterns'][0]['count'], 3)
            event, = q1['events']
            self.assertEqual((event['before'], event['after'], event['reason']),
                             (s.claim, s.revised, '多次失败均出现断网。'))
            current = s.call('Reflection', unit='quarter')
            self.assertEqual(current['previous'], q1['counts'])
            self.assertTrue(current['span']['partial'])
            self.assertEqual(current['span']['end'], '2026-04-30')
            pattern, = current['patterns']
            self.assertEqual((pattern['condition'], pattern['count'], pattern['previous']),
                             ('稳定网络 · 压缩包', 1, 1))
            s.rate(s.decision, s.samples['稳定网络压缩包甲组'], '支持', '已核对独立完成的人数')
            self.assertEqual(s.call('Reflection', unit='quarter', month='2026-03'), q1)
            new = s.call('Reflection')
            self.assertEqual(new['counts']['corrected'], 1)
            self.assertEqual(new['patterns'], [])
            self.assertEqual(new['previous'], march['counts'])

    def test_proofs_are_fetched_separately_and_require_current_revision(self):
        with timeline() as s:
            r = s.call('Reflection')
            t, = r['trials']
            self.assertNotIn('逐人核对', str(r))
            ref = dict(fixtures.ref(t), epoch=t['epoch'], date=t['date'], month='2026-04')
            self.assertIn('逐人核对', s.call('ReflectionProof', **ref)['proof'])
            with self.assertRaises(ValueError):
                s.call('ReflectionProof', **ref, practice=True)
            with self.assertRaises(ValueError):
                desk.action(dict(op='knowledgeReflectionProof', scene='video', **ref))
            s.at('2026-05-01T00:00:00')
            updated = desk.action(dict(s.samples[t['title']], op='save', due='2026-05-03'))
            with self.assertRaises(ValueError):
                s.call('ReflectionProof', **ref)
            self.assertEqual(s.call('Reflection')['trials'], [])
            self.assertEqual(s.call('Reflection', month='2026-04')['counts']['accepted'], 1)
            desk.action(dict(updated, op='save', state='进行中'))
            with self.assertRaises(ValueError):
                s.call('ReflectionProof', **fixtures.ref(updated))
            old = s.call('Reflection', month='2026-04')
            self.assertEqual(old['counts']['invalid'], 1)
            self.assertNotIn(t['title'], str(old))
            self.assertFalse(old['trials'][0]['available'])

    def test_reacceptance_does_not_inflate_first_acceptance_or_corrections(self):
        with timeline() as s:
            task = s.accept(s.reopened)
            s.rate(s.read(s.decision), task, '支持', '稳定网络 · 手机端')
            r = s.call('Reflection')
            c = r['counts']
            self.assertEqual((c['accepted'], c['rechecks'], c['corrected']), (1, 1, 0))
            self.assertEqual(c['labels']['支持'], 2)
            self.assertEqual(r['previous']['invalid'], 1)
            self.assertEqual(r['previous']['accepted'], 6)

    def test_current_topics_and_expired_memories_are_not_backdated(self):
        with timeline('2026-03-31') as s:
            m = desk.action(dict(op='propose', scene='review', scope='knowledge', topic='导入前准备',
                                 until='2026-03-31', rule='确认网络连通', evidence='首次导入验收',
                                 **{'except': '完全离线环境'}))
            m = desk.action(dict(op='decide', **fixtures.ref(m), status='有效'))
            self.assertFalse(s.call('Reflection')['revisit'])
            s.at('2026-04-30T09:00:00')
            r = s.call('Reflection')
            g, = r['gaps']
            self.assertEqual((g['id'], g['count'], g['since']), (s.topic['id'], 2, '2026-01-04'))
            self.assertEqual(r['revisit'][0]['state'], '已到期')
            self.assertEqual(desk.read('经验', m['id']), m)
            past = s.call('Reflection', month='2026-03')
            self.assertFalse(past['gaps'] or past['revisit'])
            basis = dict(study.pointer(s.unvalidated[0]), kind='knowledge', quote='白鹭觅食')
            draft = s.draft(basis=basis)
            self.assertEqual(s.call('Reflection')['gaps'], [g])
            s.accept(draft)
            self.assertFalse(s.call('Reflection')['gaps'])

    def test_bad_dates_and_isolation(self):
        with timeline() as s:
            for args in [dict(month='2026-13'), dict(month='2026-5'), dict(month=None),
                         dict(month='2026-05', unit='quarter'), dict(unit='week')]:
                with self.subTest(args=args), self.assertRaises(ValueError):
                    s.call('Reflection', **args)
            blank = s.call('Reflection', practice=True)
            self.assertEqual(blank['counts']['judgments'], 0)
            for k in ('marks', 'events', 'patterns', 'trials', 'gaps', 'revisit'):
                self.assertFalse(blank[k])

    def test_revised_proof_within_period_and_reopened_in_next_period(self):
        with timeline() as s:
            task = s.samples['稳定网络普通文件复测']
            edit = desk.action(dict(task, op='save', proof='核实九人无协助导入。'))
            r = s.call('Reflection')
            t, = r['trials']
            self.assertTrue(t['available'])
            self.assertEqual(t['date'], '2026-04-14')
            self.assertEqual(r['counts']['rechecks'], 0)
            self.assertEqual(s.call('ReflectionProof', **t)['proof'], edit['proof'])
            s.at('2026-05-02T11:00:00')
            again = s.accept(desk.action(dict(edit, op='save', state='进行中')))
            historical, = s.call('Reflection', month='2026-04')['trials']
            self.assertNotIn('id', historical)
            self.assertFalse(historical['available'])
            new, = s.call('Reflection')['trials']
            self.assertEqual(new['rev'], again['rev'])
            for day in (new['date'], t['date']):
                with self.assertRaises(ValueError):
                    s.call('ReflectionProof', **dict(new, date=day, month='2026-04'))

    def test_unnamed_memory_does_not_export_rule_text(self):
        with timeline() as s:
            task = s.samples['稳定网络普通文件复测']
            m = desk.action(dict(op='propose', task=task['id'], rev=task['rev'],
                                 rule='只在私有环境使用这条规则', **{'except': '来源发生变化'}))
            desk.action(dict(op='decide', **fixtures.ref(m), status='有效'))
            desk.action(dict(task, op='save', state='进行中'))
            r = s.call('Reflection')
            self.assertEqual(r['revisit'][0]['state'], '来源待核')
            self.assertNotIn(m['rule'], str(r))

    def test_second_source_counts_for_topic_until_withdrawal(self):
        with timeline() as s:
            row = s.call('Add', title='河港测量', subject='测量方法', body='记录潮位和天气。')
            other = s.unvalidated[1]
            parts = [dict(fixtures.ref(x), quote=lib.version(x)['body'], offset=0) for x in (row, other)]
            args = dict(question='如何减少观测偏差？', parts=parts)
            preview = s.call('Bridge', **args)
            run = s.call('BridgeSave', **args, confirm=True, signature=preview['signature'],
                         inference='同一潮位下比较。', counter='风向也有影响。', test='分组记录风向。')['run']
            task = s.accept(s.draft(basis=dict(study.pointer(lib.read(row['id'])), kind='knowledge', run=run['id'])))
            self.assertFalse(s.call('Reflection')['gaps'])
            s.update(other, state='已撤回')
            report = s.call('Reflection')
            self.assertEqual(report['gaps'][0]['count'], 1)
            self.assertNotIn(task['title'], str(report))
