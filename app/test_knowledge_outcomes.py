import os
from unittest.mock import patch

import desk
import knowledge
import knowledge_library as library
import knowledge_outcomes as outcomes
from hub import edits, store
from test_knowledge import Store


class Outcomes(Store):
    def setUp(self):
        super().setUp()
        for guard in (patch.dict(os.environ, SYMBIO_HUB_MODE='full'),
                      patch.object(edits, 'SESSIONS', {}), patch.object(outcomes, 'PENDING', {}),
                      patch.object(desk.engine, 'generate', side_effect=AssertionError('offline'))):
            guard.start()
            self.addCleanup(guard.stop)
        self.row = self.call('Add', title='水位观测', subject='河流', body='🌊 首次观测。\n第二天水位低了两厘米。')
        self.quote = '低了两厘米'
        self.task = dict(title='测量水位', next='同一时段再测三天。', due='2099-01-01')
        self.project = dict(title='河流研究', brief='观察潮汐影响。', criteria='复核记录\n标注误差')
        self.memory = dict(topic='水位', kind='判断', rule='记录水位时同时记下时间。',
                           **{'except': '没有钟表时标明时间缺失。'})

    def preview(self, target='task', row=None, **extra):
        r = row or self.row
        args = dict(id=r['id'], rev=r['rev'], version=r['version'], quote=self.quote,
                    target=target, values=getattr(self, target), practice=False)
        return self.call('OutcomePreview', **dict(args, **extra))

    def save(self, p, **extra):
        return self.call('OutcomeSave', **dict(dict(ticket=p['ticket'], confirmed=True, practice=False), **extra))

    def test_video_preserves_only_provenance_and_rechecks_before_commit(self):
        self.video = dict(title='潮线上的一天', hook='同一片滩涂为什么会消失？', next='核对日照。')
        self.row = self.update(self.row, notes='仅限本机的笔记', question='私人问题')
        first, duplicate = self.preview('video'), self.preview('video')
        self.assertFalse(desk.journal().tasks)
        task = desk.read('任务', self.save(first)['id'])
        self.assertEqual(task['scene'], 'video')
        self.assertIn(self.row['id'], task['source'])
        self.assertEqual(task['fields'], [self.video['hook'], '素材授权待核', '', ''])
        for text in (self.quote, '仅限本机的笔记', '私人问题'):
            self.assertNotIn(text, str(task))
        with self.assertRaises(ValueError):
            self.save(duplicate)
        self.video['title'] = '观察沙洲'
        pending = self.preview('video')
        self.update(self.row, state='已忽略')
        with self.assertRaises(ValueError):
            self.save(pending)
        self.assertEqual(len(desk.journal().tasks), 1)

    def test_task_keeps_original_question_off_the_model_prompt(self):
        question='当时的私人问题，不随起草发送'
        self.row=self.update(self.row,question=question)
        task=desk.read('任务',self.save(self.preview())['id'])
        self.assertEqual(task['sourceQuestion'],question)
        self.update(self.row,question='后来编辑的问题')
        task=desk.action(dict(task,op='save',sourceQuestion='伪造的问题',state='进行中'))
        self.assertEqual(task['sourceQuestion'],question)
        self.assertFalse(desk.journal().problem(task,strict=True))
        self.assertNotIn(question,desk.pack(task,desk.journal())['prompt'])

    def test_task_requires_exact_confirmation_and_rechecks_duplicates(self):
        p = self.preview()
        other = self.preview()
        self.assertEqual(p['quote'], self.quote)
        self.assertIn('第 2 行', p['source'])
        for override in ({'confirmed': False}, {'practice': True}, {'values': {'title': '覆盖'}}, {'target': 'memory'}):
            with self.assertRaises(ValueError):
                self.save(p, **override)
        self.assertFalse(desk.records('任务'))
        saved = self.save(p)
        t = desk.read('任务', saved['id'])
        self.assertEqual((t['scope'], t['scene'], t['state']), ('knowledge', 'review', '待处理'))
        self.assertEqual(t['fields'], [self.quote, '', '', ''])
        self.assertEqual(t['next'], self.task['next'])
        self.assertEqual(t['basis']['offset'], self.row['versions'][0]['body'].index(self.quote))
        self.assertIn(self.row['id'], t['source'])
        with self.assertRaises(ValueError):
            self.save(p)
        with self.assertRaisesRegex(ValueError, '同名'):
            self.save(other)
        with self.assertRaisesRegex(ValueError, '同名'):
            self.preview(values=dict(self.task, title=' 测量 水位 '))
        self.assertEqual(len(desk.records('任务')), 1)

    def test_memory_is_unapproved_and_bound_to_report_sources(self):
        with knowledge.writing():
            report = library.report(dict(folder='河流', title='观察小结', body='第二天低了两厘米 [1]',
                                         sources=[library.citation(self.row)]), 'offline')
        p = self.preview('memory', report)
        self.assertFalse(desk.records('经验'))
        saved = self.save(p)
        m = desk.read('经验', saved['id'])
        self.assertEqual((m['status'], m['pin'], m['scope'], m['basis']['id']),
                         ('候选', False, 'knowledge', report['id']))
        self.assertEqual(m['basis']['quote'], self.quote)
        self.assertEqual(m['except'], self.memory['except'])
        with self.assertRaisesRegex(ValueError, '相同内容'):
            self.preview('memory', report)
        p = self.preview('task', report)
        self.update(self.row, state='已撤回')
        with self.assertRaisesRegex(ValueError, '已撤回'):
            self.save(p)
        self.assertFalse(desk.records('任务'))
        self.assertEqual(desk.journal().assess(m)[0], '来源待核')

    def test_versioned_markdown_exact_selection_and_expiry(self):
        doc = self.call('NewMarkdown', parent='河流', title='观察笔记')
        doc = self.update(doc, body='多次观测\n🌊 多次观测')
        with self.assertRaisesRegex(ValueError, '多处'):
            self.preview(row=doc, quote='多次观测')
        with self.assertRaises(ValueError):
            self.preview(row=doc, quote='多次观测', offset=1)
        with self.assertRaises(ValueError):
            self.preview(row=doc, quote='多次观测', offset=0, version=1)
        p = self.preview(row=doc, quote='多次观测', offset=7)
        self.assertIn('第 2 行', p['source'])
        p2 = self.preview(row=doc, quote='多次观测', offset=7)
        t = desk.read('任务', self.save(p)['id'])
        self.assertEqual((t['basis']['version'], t['basis']['offset']), (2, 7))
        self.update(doc, body='已改正文')
        with self.assertRaisesRegex(ValueError, '已更新'):
            self.save(p2)
        p = self.preview()
        later = outcomes.time.monotonic()+outcomes.TTL+1
        with patch.object(outcomes.time, 'monotonic', return_value=later), self.assertRaisesRegex(ValueError, '失效'):
            self.save(p)
        self.assertEqual(len(desk.records('任务')), 1)

    def test_discarded_expired_and_failed_projects_release_only_their_sessions(self):
        p, q = self.preview('project'), self.preview('project')
        self.call('OutcomeDiscard', ticket=p['ticket'], practice=True)
        self.assertEqual(len(edits.SESSIONS), 2)
        self.call('OutcomeDiscard', ticket=p['ticket'], practice=False)
        self.assertEqual(len(edits.SESSIONS), 1)
        with self.assertRaisesRegex(ValueError, '失效'):
            self.save(p)
        self.update(self.row, state='已撤回')
        with self.assertRaises(ValueError):
            self.save(q)
        self.assertFalse(edits.SESSIONS)
        self.row = self.call('Add', title='潮汐', body='再次观测，低了两厘米')
        r = self.preview('project')
        later = outcomes.time.monotonic()+outcomes.TTL+1
        with patch.object(outcomes.time, 'monotonic', return_value=later), self.assertRaisesRegex(ValueError, '失效'):
            self.save(r)
        self.assertFalse(edits.SESSIONS)
        self.assertFalse(store.read(desk.root(), False).data['projects'])

    def test_keep_current_after_review_preserves_existing_evidence(self):
        url = 'https://example.org/station'
        a = self.call('Add', url=url, title='测站记录', body='第一天。\n低了两厘米')
        self.call('Note', id=a['id'], rev=a['rev'], version=1, quote=self.quote,
                  title='读数', topic='reading', body='再测一次。')
        earlier = self.preview(row=a)
        b = self.call('Add', url=url, body='简报摘要')
        with self.assertRaisesRegex(ValueError, '待核新版'):
            self.preview(row=b)
        c = self.call('Add', url=url, body='更新摘要')
        with self.assertRaisesRegex(ValueError, '已更新'):
            self.update(b, keepCurrent=2)
        for patch in [dict(keepCurrent=2), dict(keepCurrent=True), dict(keepCurrent=3, use=3)]:
            with self.assertRaisesRegex(ValueError, '待核版本'):
                self.update(c, **patch)
        kept = self.update(c, keepCurrent=3)
        self.assertEqual((kept['version'], kept['pending'], kept.get('epoch', 1)), (1, 0, 1))
        self.assertEqual(kept['versions'], c['versions'])
        self.assertEqual(kept['events'][-1]['before'], dict(pending=3, version=1))
        with self.assertRaisesRegex(ValueError, '待核版本'):
            self.update(kept, keepCurrent=3)
        with self.assertRaisesRegex(ValueError, '已更新'):
            self.save(earlier)
        self.assertTrue(desk.action(dict(op='reviewList', scene='review'))['notes'][0]['evidenceCurrent'])
        task = desk.read('任务', self.save(self.preview(row=kept))['id'])
        self.assertEqual((task['basis']['quote'], task['basis']['version']), (self.quote, 1))
        self.assertEqual(self.call('Add', url=url, body='更新摘要')['pending'], 0)
        new = self.call('Add', url=url, body='第四份记录')
        self.assertEqual(new['pending'], 4)
        self.assertEqual(self.update(new, use=4)['epoch'], 2)

    def test_pending_material_and_report_cannot_be_converted(self):
        a = self.call('Add', title='测站记录', url='https://example.org/1', body='低了两厘米')
        with knowledge.writing():
            report = library.report(dict(folder='河流', title='小结', body='低了两厘米 [1]',
                                         sources=[library.citation(a)]), 'offline')
        p = self.preview('memory', report)
        changed = self.call('Add', url='https://example.org/1', body='更正观测结果')
        with self.assertRaisesRegex(ValueError, '待核新版'):
            self.preview(row=changed)
        with self.assertRaisesRegex(ValueError, '待核新版'):
            self.save(p)
        self.assertFalse(desk.records('经验'))

    def test_project_preserves_hub_authority_and_snapshot_without_grants(self):
        for mode in ('off', 'readonly'):
            with patch.dict(os.environ, SYMBIO_HUB_MODE=mode), self.assertRaises(ValueError):
                self.preview('project')
        p = self.preview('project')
        other = self.preview('project')
        self.assertFalse(store.read(desk.root(), False).data['projects'])
        with patch.dict(os.environ, SYMBIO_HUB_MODE='readonly'), self.assertRaises(ValueError):
            self.save(other)
        second = self.preview('project')
        key = self.save(p)['id']
        with self.assertRaises(ValueError):
            self.save(second)
        with self.assertRaisesRegex(ValueError, '同名'):
            self.preview('project')
        self.assertFalse(edits.SESSIONS)
        state = store.read(desk.root(), False)
        self.assertEqual(list(state.data['projects']), [key])
        project = state.data['projects'][key]
        self.assertEqual((project['status'], project['ownerScene']), ('草稿', 'review'))
        self.assertIn(self.row['id']+' · v1 · 第 2 行', project['brief'])
        self.assertIn(self.quote, project['brief'])
        self.assertEqual([c['label'] for c in project['criteria']], ['复核记录', '标注误差'])
        self.assertFalse(state.grants or state.data['items'] or desk.records('任务') or desk.records('经验'))
