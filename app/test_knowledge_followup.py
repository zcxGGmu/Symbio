from pathlib import Path
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_followup as followup
import knowledge_impact
import knowledge_library as shelf
import knowledge_study as study
import restore_backup
from test_knowledge import Store


class Followup(Store):
    today = '2026-12-31'
    folder = '产品研究'
    url = 'https://example.org/guide'

    def setUp(self):
        super().setUp()
        clock = patch.object(lib, 'now', return_value=self.today+'T13:00:00+08:00')
        self.clock = clock.start()
        self.addCleanup(clock.stop)
        for guard in (patch.object(engine, 'generate', side_effect=AssertionError('offline')),
                      patch('news_sources.download', side_effect=AssertionError('offline'))):
            guard.start()
            self.addCleanup(guard.stop)

    def listing(self, **kw):
        return self.call('FollowupList', **kw)

    def choose(self, row, action, **kw):
        return self.call('FollowupSet', **dict(dict(key=row['key'], choice=action, confirm=True), **kw))

    def add(self, suffix='', **kw):
        return self.call('Add', title='试用回访'+suffix, body='独立完成 8 人。', subject=self.folder,
                         url=self.url+suffix, question='目前的问题', **kw)

    def report(self, source, name):
        with lib.writing():
            return shelf.report(dict(folder=self.folder, title=name, body='独立完成 8 人 [1]',
                                     sources=[shelf.citation(source)]), 'offline')

    def accepted(self, row):
        t = desk.action(dict(op='save', scene='review', state='待验收', title='复测',
                             step='回看结果', fields=['', '', '', ''], text='私人实测结果',
                             proof='私人测试表', basis=dict(study.pointer(row), kind='knowledge', quote='独立完成')))
        return desk.action(dict(t, op='save', state='已验收', audited=True, checks=[0, 1, 2]))

    def test_priority_impact_and_minimal_fields(self):
        topic = self.call('ResearchSave', title='复查专题', folder='长期研究', createFolder=True,
                          question='原来的假设成立吗？', due='2026-12-01', confirm=True)
        source = self.add()
        first = self.report(source, '第一版分析')
        monthly = self.report(first, '月度结论')
        self.call('Note', id=monthly['id'], rev=monthly['rev'], version=1, quote='独立完成',
                  topic='reading', body='私有笔记正文', title='私有笔记标题')
        self.accepted(monthly)
        desk.action(dict(op='propose', scene='review', rule='私有经验正文',
                         topic='私有记忆标题', evidence='私有证据', **{'except':'重新测试'},
                         basis=dict(study.pointer(first), kind='knowledge', quote='独立完成')))
        self.call('Add', url=self.url, body='独立完成 5 人。')
        self.add('-other')
        self.call('Add', url=self.url+'-other', body='独立完成 6 人。')
        task = self.accepted(self.add('-task'))
        due = self.update(self.add('-due'), reviewAt=self.today)
        with patch.object(knowledge_impact, 'ImpactIndex', wraps=knowledge_impact.ImpactIndex) as build:
            result = self.listing()
            build.assert_called_once()
        self.assertEqual([i['kind'] for i in result['items']], ['pending', 'task', 'pending', 'due', 'topic'])
        p, a, other, d, t = result['items']
        self.assertEqual(p['impact'], dict(reports=2, notes=1, tasks=1, memories=1))
        self.assertIn('数字', p['label'])
        self.assertFalse(any(other['impact'].values()))
        self.assertEqual(a['id'], task['id'])
        self.assertEqual(a['question'], '目前的问题')
        self.assertEqual(a['source'], task['basis']['id'])
        self.assertEqual(a['impact']['tasks'], 1)
        self.assertEqual(d['id'], due['id'])
        self.assertEqual((t['id'], t['series']), (topic['id'], 'custom-'+topic['id']))
        for phrase in ['私人', '私有', '独立完成', '月度结论', '第一版分析']:
            self.assertNotIn(phrase, str(result))
        self.assertFalse((lib.base()/'followup.json').exists())

    def test_delay_expiry_restore_and_wrong_zone(self):
        row = self.update(self.add(), reviewAt=self.today)
        original, = self.listing()['items']
        for params in [dict(confirm=False), dict(key='f'*64), dict(choice='invalid'), dict(practice=True)]:
            with self.assertRaises(ValueError):
                self.choose(original, 'tomorrow', **params)
        with self.assertRaises(ValueError):
            self.choose(original, 'restore')
        hidden = self.choose(original, 'tomorrow')
        self.assertEqual(hidden['hidden'][0]['until'], '2027-01-01')
        self.assertFalse(hidden['items'])
        with self.assertRaises(ValueError):
            self.choose(original, 'done')
        self.clock.return_value = '2027-01-01T00:00:00+08:00'
        self.assertEqual(self.listing()['items'], [original])
        with self.assertRaises(ValueError):
            self.choose(original, 'restore')
        self.assertEqual(self.choose(original, 'week')['hidden'][0]['until'], '2027-01-08')
        self.assertEqual(self.choose(original, 'restore')['items'], [original])
        hidden = self.choose(original, 'ignore')
        self.assertEqual(hidden['hidden'][0]['choice'], 'ignore')
        self.assertEqual(self.call('Read', id=row['id']), row)
        self.assertFalse(self.listing(practice=True)['hidden'])
        # Same canonical URL, version and day in the other zone must get a different key.
        other = self.add(practice=True)
        self.call('Update', practice=True, id=other['id'], rev=other['rev'], patch=dict(reviewAt=self.today))
        self.assertNotEqual(self.listing(practice=True)['items'][0]['key'], original['key'])
        with self.assertRaises(ValueError):
            self.choose(original, 'ignore', practice=True)

    def test_pending_supersedes_due_and_new_versions_have_distinct_keys(self):
        self.update(self.add(), reviewAt=self.today)
        due, = self.listing()['items']
        self.call('Add', url=self.url, body='修正为 5 人。')
        p, = self.listing()['items']
        self.assertEqual((p['kind'], p['pending'], p['due']), ('pending', 2, self.today))
        with self.assertRaises(ValueError):
            self.choose(due, 'ignore')
        self.choose(p, 'ignore')
        updated = self.call('Add', url=self.url, body='复核后为 5 人。')
        new, = self.listing()['items']
        self.assertNotEqual(new['key'], p['key'])
        with self.assertRaises(ValueError):
            self.choose(p, 'restore')
        kept = self.update(updated, keepCurrent=3)
        self.assertEqual(self.listing()['items'], [due])
        self.choose(due, 'done')
        switched = self.update(kept, use=3)
        current, = self.listing()['items']
        self.assertNotEqual(current['key'], due['key'])
        self.choose(current, 'done')
        revised = self.update(switched, reviewAt='2026-12-30')
        self.assertEqual(self.listing()['items'][0]['due'], '2026-12-30')
        self.update(revised, state='已忽略')
        self.assertFalse(self.listing()['items'])

    def test_ignored_pending_edition_cannot_mask_a_newly_due_review(self):
        self.add()
        row=self.call('Add', url=self.url, body='独立完成 5 人。')
        pending,=self.listing()['items']
        self.choose(pending, 'ignore')
        self.update(row,reviewAt='2027-01-01')
        self.assertFalse(self.listing()['items'])
        self.clock.return_value='2027-01-01T08:00:00+08:00'
        due,=self.listing()['items']
        self.assertEqual((due['pending'],due['due']),(2,'2027-01-01'))
        self.assertNotEqual(due['key'],pending['key'])

    def test_future_deleted_and_ignored_materials_do_not_appear(self):
        future=self.update(self.add(),reviewAt='2027-02-01')
        for i,state in enumerate(('已忽略','已撤回')):
            self.update(self.add('-'+str(i)),reviewAt=self.today,state=state)
        row=self.update(self.add('-deleted'),reviewAt=self.today)
        targets=[dict(id=row['id'],rev=row['rev'],folder=self.folder)]
        preview=self.call('DeletePlan',targets=targets)
        self.call('Delete',targets=targets,token=preview['token'])
        self.assertFalse(self.listing()['items'])
        self.update(future,reviewAt=self.today,state='已归档')
        self.assertEqual([r['id'] for r in self.listing()['items']],[future['id']])

    def test_task_question_epoch_reopen_and_pending_upstream(self):
        source = self.add()
        report = self.report(source, '初步分析')
        report = self.update(report, question='当时的问题')
        task = self.accepted(report)
        report = self.update(report, question='下一个问题')
        event, = self.listing()['items']
        self.assertEqual(event['question'], '当时的问题')
        self.assertEqual(event['sourceRev'], report['rev'])
        self.assertEqual(event['rev'], task['rev'])
        self.choose(event, 'done')
        saved = desk.action(dict(task, op='save', due='2027-01-02'))
        self.assertEqual(self.listing()['hidden'][0]['key'], event['key'])
        updated = self.call('Add', url=self.url, body='独立完成 5 人。')
        self.assertFalse(self.listing()['hidden'])
        with self.assertRaises(ValueError):
            self.choose(event, 'restore')
        self.choose(self.listing()['items'][0], 'ignore')
        kept = self.update(updated, keepCurrent=2)
        self.assertEqual(self.listing()['hidden'][0]['key'], event['key'])
        reopened = desk.action(dict(saved, op='save', state='进行中'))
        self.assertFalse(self.listing()['items'])
        desk.action(dict(reopened, op='save', state='已验收', audited=True, checks=[0, 1, 2]))
        next_event, = self.listing()['items']
        self.assertNotEqual(next_event['key'], event['key'])
        self.update(kept, use=2)
        self.assertFalse(self.listing()['items'])

    def test_topic_due_changes_and_archival(self):
        t = self.call('ResearchSave', title='研究', folder=self.folder, createFolder=True,
                      question='需要复测吗？', due=self.today, confirm=True)
        first, = self.listing()['items']
        self.choose(first, 'ignore')
        revised = self.call('ResearchSave', **dict(t, confirm=True, folder=self.folder, due='2026-12-26'))
        current, = self.listing()['items']
        self.assertNotEqual(first['key'], current['key'])
        self.call('ResearchSave', id=revised['id'], rev=revised['rev'], toggle=True, confirm=True)
        self.assertFalse(self.listing()['items'])
        with self.assertRaises(ValueError):
            self.choose(current, 'done')

    def test_backup_round_trip_and_invalid_state(self):
        self.update(self.add(), reviewAt=self.today)
        current, = self.listing()['items']
        hidden = self.choose(current, 'week')
        path = lib.base()/'followup.json'
        raw = path.read_text()
        self.assertNotIn('试用回访', raw)
        self.assertNotIn('目前的问题', raw)
        restored = restore_backup.restore(Path(desk.backup()['path']), desk.DATA.parent/'restored')
        with patch.object(desk, 'DATA', restored):
            self.assertEqual(self.listing(), hidden)
        for data in ([], {'fake': {}}, {current['key']: dict(choice='week', until='2026-02-30')},
                     {current['key']: dict(choice='ignore', until='2027-01-01')},
                     {current['key']: dict(choice='done', until='', body='拒绝额外字段')}):
            with self.assertRaises(ValueError):
                followup.validate(data)
        path.write_text('invalid')
        with self.assertRaises(ValueError):
            self.choose(current, 'restore')
        self.assertEqual(path.read_text(), 'invalid')
