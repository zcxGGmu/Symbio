import json
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_impact as impact
import knowledge_library as shelf
import knowledge_study as study
from test_knowledge import Store


class Impact(Store):
    url = 'https://example.org/onboarding'
    folder = '产品研究 / 新手引导'

    def setUp(self):
        super().setUp()
        self.src = self.call('Add', title='试用回访', subject=self.folder, url=self.url,
                             body='10 人有 8 人独立完成了首次导入。')
        self.control = self.call('Add', title='对照', subject=self.folder, body='有人工协助。')

    def change(self):
        return self.call('Add', url=self.url, body='10 人有 5 人独立完成了首次导入。另有 3 人接受协助。')

    def report(self, name, *rows):
        with lib.writing():
            return shelf.report(dict(folder=self.folder, title=name,
                                     body='独立完成 8 人 ' + ' '.join(f'[{i+1}]' for i in range(len(rows))),
                                     sources=[shelf.citation(r) for r in rows]), 'offline')

    def basis(self, row):
        return dict(study.pointer(row), kind='knowledge', quote='独立完成')

    def memory(self, name, approve=True, **refs):
        m = desk.action(dict(op='propose', scene='review', topic=name, kind='判断',
                             rule='私有规则' + name, evidence='私有证据', **{'except':'不可推广'}, **refs))
        if not approve:
            return m
        return desk.action(dict(op='decide', id=m['id'], rev=m['rev'], status='有效'))

    def task(self, name, **refs):
        return desk.action(dict(op='save', scene='review', title=name, fields=['', '', '', ''],
                                state='待处理', step='设计小实验', **refs))

    def accept(self, task):
        draft = desk.action(dict(task, op='save', state='待验收', step='回看结果',
                                 text='10 人中 6 人独立完成。', proof='私人测试表'))
        return desk.action(dict(draft, op='save', state='已验收', audited=True, checks=[0, 1, 2]))

    def test_pending_correction_through_nested_reports_note_task_and_memory(self):
        first = self.report('首次分析', self.src)
        monthly = self.report('月度汇总', first, self.src)
        note = self.call('Note', id=first['id'], rev=first['rev'], version=1, quote='独立完成',
                         topic='reading', title='关于统计口径', body='私有笔记')
        note_basis = dict(kind='note', id=note['id'], rev=note['rev'], quote='私有笔记')
        m1 = self.memory('直接', basis=self.basis(self.src))
        m2 = self.memory('间接', basis=self.basis(monthly))
        m3 = self.memory('来自笔记', basis=note_basis)
        via_note = self.task('笔记行动', basis=note_basis)
        desk.action(dict(op='reviewSave', scene='review', note=dict(note, star=True)))
        task = self.accept(self.task('复测', basis=self.basis(monthly)))
        m4 = self.memory('来自任务', task=task['id'], rev=task['rev'])
        probe = self.task('新任务', scope='knowledge')
        self.assertEqual(len(desk.journal().select(probe)), 3)
        changed = self.change()
        result = impact.impact(changed)
        self.assertEqual(result['notes'], [dict(id=note['id'], title=note['title'])])
        self.assertCountEqual(result['reports'], [dict(id=r['id'], title=lib.version(r)['title'], folder=self.folder)
                                                 for r in (first, monthly)])
        self.assertCountEqual(result['tasks'], [dict(id=t['id'], title=t['title'], state=t['state'])
                                                for t in (task, via_note)])
        self.assertCountEqual(result['memories'], [dict(id=m['id'], title=m['topic'], state='来源待核')
                                                   for m in (m1, m2, m3, m4)])
        j = desk.journal()
        self.assertFalse(j.problem(task))  # Existing task and note remain readable.
        self.assertFalse(j.select(probe))
        self.assertFalse(desk.task_library(probe, j))
        self.assertFalse(j.eligible(via_note, m3))
        self.assertTrue(desk.action(dict(op='reviewList', scene='review'))['notes'][0]['evidenceCurrent'])
        with self.assertRaises(ValueError):
            self.memory('待核期间', task=task['id'], rev=task['rev'])
        kept = self.update(changed, keepCurrent=2)
        self.assertEqual(len(desk.journal().select(probe)), 3)
        self.assertTrue(desk.journal().eligible(via_note, m3))
        self.assertEqual(desk.read('任务', task['id']), task)
        self.assertEqual(desk.read('经验', m4['id']), m4)
        switched = self.update(kept, use=2)
        back = self.update(switched, use=1)
        self.assertFalse(desk.journal().select(probe))
        self.assertFalse(any(impact.impact(back).values()))  # v1 has a new epoch now.

    def test_secondary_study_source_is_not_a_link_to_every_excerpt(self):
        parts = [dict(study.pointer(self.control), quote='有人工协助'),
                 dict(study.pointer(self.src), quote='独立完成')]
        answer = dict(claims=[dict(index=i, quote=p['quote'], claim='观察', limit='样本小')
                              for i,p in enumerate(parts, 1)],
                      inference='待验证', counter='有协助', test='分别统计')
        with patch.object(engine, 'generate', return_value=json.dumps(answer)):
            run = self.call('Study', id=self.control['id'], rev=self.control['rev'], parts=parts,
                            question='是否有协助？')['run']
        basis = dict(study.pointer(self.control), kind='knowledge', run=run['id'])
        lab = self.call('Experiment', id=self.control['id'], rev=lib.read(self.control['id'])['rev'],
                        question='复测', plan='逐项记录', basis=basis)
        memory = self.memory('对照研读', basis=basis)
        separate = self.memory('仅第一份', basis=dict(study.pointer(self.control),
                                                       kind='knowledge', quote='有人工协助'))
        result = impact.impact(self.change())
        self.assertEqual(result['notes'], [dict(id=lab['id'], title=lab['title'])])
        self.assertEqual(result['memories'], [dict(id=memory['id'], title='对照研读', state='来源待核')])
        self.assertEqual(desk.journal().assess(separate)[0], '有效')
        with self.assertRaises(ValueError):
            self.memory('未核对', basis=basis)

    def test_recall_cycles_zones_and_private_content(self):
        memory = self.memory('', basis=self.basis(self.src))
        task = self.task('引用记忆的任务', scope='knowledge')
        task['recall'] = [dict(id=memory['id'], rev=memory['rev'])]
        task = self.accept(desk.append('任务', task))
        derived = self.memory('二次提炼', task=task['id'], rev=task['rev'])
        candidate = self.memory('待批准', approve=False, basis=self.basis(self.src))
        changed = self.change()
        with self.assertRaises(ValueError):
            desk.action(dict(op='decide', id=candidate['id'], rev=candidate['rev'], status='有效'))
        j = desk.journal()
        self.assertEqual(j.assess(derived)[0], '来源待核')
        self.assertFalse(j.problem(task))
        # Synthetic cycle and foreign scene must never expand or duplicate UI results.
        j.tasks[task['id']]['recall'].append(dict(id=derived['id'], rev=derived['rev']))
        for collection, original in [(j.mem, memory), (j.tasks, task)]:
            key = desk.uid()
            collection[key] = dict(original, id=key, scene='video', title='私人任务', topic='私人记忆')
        rows = lib.listing({})['rows']
        with patch.object(lib, 'listing', side_effect=AssertionError('rescanned shelf')), \
                patch.object(desk, 'journal', side_effect=AssertionError('rescanned task history')):
            index = impact.ImpactIndex(rows, j)
            result = impact.impact(changed, index)
            self.assertEqual([v['id'] for v in result['tasks']], [task['id']])
            self.assertCountEqual([v['id'] for v in result['memories']],
                                  [m['id'] for m in (memory, candidate, derived)])
            self.assertFalse(any(word in str(result) for word in ('私有', '私人', '协助', '不可推广')))
            self.assertFalse(any(index.impact(self.control).values()))
            with patch.object(desk.ZONE, 'practice', True), self.assertRaises(ValueError):
                index.impact(changed)
        with patch.object(desk.ZONE, 'practice', True):
            self.assertFalse(any(impact.impact(changed).values()))

    def test_note_changes_and_reopened_tasks_do_not_relink_stale_memories(self):
        note = self.call('Note', id=self.src['id'], rev=self.src['rev'], version=1, quote='独立完成',
                         topic='reading', title='口径', body='待验证')
        self.memory('笔记记忆', basis=dict(kind='note', id=note['id'], rev=note['rev'], quote='待验证'))
        desk.action(dict(op='reviewSave', scene='review', note=dict(note, body='已更正')))
        task = self.accept(self.task('回访', basis=self.basis(self.src)))
        self.memory('旧验收结果', task=task['id'], rev=task['rev'])
        desk.action(dict(task, op='save', state='进行中'))
        result = impact.impact(self.change())
        self.assertEqual(len(result['notes']), 1)
        self.assertEqual(len(result['tasks']), 1)
        self.assertFalse(result['memories'])
