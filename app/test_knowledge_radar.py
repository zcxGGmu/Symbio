"""The personal radar reads local caches. It never starts subscriptions or sends a prompt."""
from datetime import date, timedelta
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_daily as daily
import knowledge_feeds as feeds
import knowledge_library as shelf
import knowledge_study as study
import knowledge_vectors
from test_knowledge import Store


def ref(row):
    return dict(key=row['key'], token=row['token'])


class Radar(Store):
    folder = '研究 / 记忆'
    author = 'arXiv · 人工智能'
    title = '历史判断复查'

    def setUp(self):
        super().setUp()
        self.today = date.today()
        clock = patch.object(lib, 'now', return_value=self.day()+'T12:00:00+08:00')
        clock.start()
        self.addCleanup(clock.stop)
        for guard in (patch.object(engine, 'generate', side_effect=AssertionError('no model')),
                      patch('news_sources.download', side_effect=AssertionError('no network')),
                      patch.object(feeds, 'start', side_effect=AssertionError('no scheduler')),
                      patch.object(knowledge_vectors, 'similarities', side_effect=lambda q, rows: [None]*len(rows))):
            guard.start()
            self.addCleanup(guard.stop)
        self.cfg = dict(feeds.DEFAULT, feeds=[self.author], include='记忆')
        self.call('Configure', config=self.cfg, enabled=False)
        self.topic = self.call('ResearchSave', title=self.title, question='如何验证过期记忆？',
                               folder=self.folder, facets=['过期记忆'], createFolder=True, confirm=True)
        self.scope = dict(series='custom-'+self.topic['id'], folder=self.folder, topicRev=self.topic['rev'])

    def day(self, age=0):
        return (self.today-timedelta(days=age)).isoformat()

    def entry(self, n=1, age=0, **updates):
        row = dict(title=f'过期记忆评测 {n}', url=f'https://arxiv.org/abs/2612.{20000+n}v1',
                   author=self.author, body='过期记忆复查中，8 人通过。', locator=self.day(age),
                   subject='AI 前沿', watched=[], coverage='摘要', kind='论文', reason='记忆')
        row.update(updates)
        text = lib.fold(row['title']+' '+row['body'])
        return dict(row, topics=daily.match(text, daily.rules(daily.DEFAULTS)))

    def queue(self, *rows):
        with lib.writing():
            feeds.queue(list(rows))

    def items(self, **kw):
        return self.call('Radar', **kw)['items']

    def decide(self, item, choice, **kw):
        args = dict(ref(item), choice=choice, confirm=True)
        return self.call('RadarSet', **dict(args, **kw))

    def test_live_cache_date_window_duplicate_and_scope(self):
        recent = self.entry(age=6)
        self.queue(recent, recent, self.entry(2, age=7), self.entry(3, age=-1),
                   self.entry(4, title='产品选购', body='明天采购相机。'))
        before = self.call('Inbox')
        item, = self.items()
        self.assertEqual((item['title'], item['kind'], item['topic']), (recent['title'], 'feed', self.title))
        self.assertEqual(self.items(series=self.scope['series']), [item])
        self.assertFalse(self.items(practice=True))
        self.assertFalse(self.call('List')['rows'])
        self.assertFalse(self.call('Status')['enabled'])
        self.assertEqual(self.call('Inbox'), before)

    def test_no_write_without_current_confirmation(self):
        row = self.entry()
        self.queue(row)
        item, = self.items()
        detail = self.call('RadarDetail', **ref(item))
        self.assertIn('8 人', str(detail))
        for invalid in (dict(confirm=False), dict(confirm=1), dict(key='f'*64),
                        dict(token='0'*64), dict(practice=True)):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.decide(item, 'save', **invalid)
        with self.assertRaises(ValueError):
            self.decide(item, 'approve')
        with self.assertRaises(ValueError):
            self.call('RadarDetail', **dict(ref(item), token='0'*64))
        self.assertFalse(self.call('List')['rows'])
        result = self.decide(item, 'save')
        saved = lib.read(result['id'])
        self.assertEqual(shelf.paths(saved), [self.folder])
        self.assertEqual(lib.version(saved)['body'], row['body'])
        self.assertEqual(lib.version(saved)['coverage'], '摘要')
        self.assertFalse([i for i in self.items() if i['kind'] == 'feed'])
        self.assertFalse(self.call('Inbox'))
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        self.assertEqual(len(self.call('List')['rows']), 1)

    def test_changed_excerpt_invalidates_old_detail_and_save(self):
        original = self.entry()
        self.queue(original)
        old, = self.items()
        self.call('RadarDetail', **ref(old))
        self.queue(dict(original, body='过期记忆复查更正为 5 人。'))
        with self.assertRaises(ValueError):
            self.call('RadarDetail', **ref(old))
        with self.assertRaises(ValueError):
            self.decide(old, 'save')
        self.assertFalse(self.call('List')['rows'])
        fresh, = self.items()
        self.assertIn('5 人', str(self.call('RadarDetail', **ref(fresh))))
        saved = self.decide(fresh, 'save')
        self.assertIn('5 人', lib.version(lib.read(saved['id']))['body'])

    def test_hide_restore_is_local_and_does_not_consume_inbox(self):
        self.queue(self.entry())
        item, = self.items()
        previous = self.call('Inbox')
        self.decide(item, 'hide')
        result = self.call('Radar')
        self.assertFalse(result['items'])
        hidden, = result['hidden']
        self.assertFalse(self.call('Radar', practice=True)['hidden'])
        self.assertEqual(self.call('Inbox'), previous)
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        self.decide(hidden, 'restore')
        again, = self.items()
        self.assertEqual(again['title'], item['title'])
        self.assertFalse(self.call('Radar')['hidden'])
        self.assertFalse(self.call('List')['rows'])

    def test_brief_skip_rechecked_by_radar(self):
        row = self.entry(title='Agent 过期记忆评测')
        with lib.writing():
            daily.publish([row], [dict(name=self.author, count=1, error='')], daily.DEFAULTS)
        self.queue(row, dict(row, url=row['url'][:-2]))
        item, = self.items()
        args = dict(day=self.day(), key=daily.identity(row))
        self.call('BriefProcess', **args, mode='skip')
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        self.assertTrue(self.call('Inbox'))
        self.call('BriefProcess', **args, mode='restore')
        self.assertEqual(len(self.items()), 1)

    def test_archiving_or_reassigning_topic_revokes_previous_destination(self):
        self.queue(self.entry())
        item, = self.items()
        updated = self.call('ResearchSave', **dict(self.topic, folder='新目录', createFolder=True, confirm=True))
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        current, = self.items()
        self.call('ResearchSave', id=updated['id'], rev=updated['rev'], toggle=True, confirm=True)
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            self.decide(current, 'save')
        self.assertFalse(self.call('List')['rows'])

    def test_current_exclusions_and_paused_rule_override_cached_watch(self):
        self.queue(self.entry(watched=[self.folder]))
        item, = self.items()
        seen = self.call('Rules', action='list')['seen']
        self.call('Rules', action='save', folder=self.folder, query='过期记忆', seen=seen, mode='paused')
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        seen = self.call('Rules', action='list')['seen']
        self.call('Rules', action='save', folder=self.folder, query='过期记忆', seen=seen, mode='candidate')
        self.assertTrue(self.items())
        self.call('Configure', config=dict(self.cfg, exclude='过期记忆'), enabled=False)
        self.assertFalse(self.items())

    def test_shelf_created_date_directory_membership_and_state(self):
        with patch.object(lib, 'now', return_value=self.day(10)+'T11:00:00+08:00'):
            old = self.call('Add', subject=self.folder, body='过期记忆旧记录。')
        self.update(old, star=True)
        self.call('Add', subject=self.folder+'库', body='过期记忆目录名前缀相似。')
        for state in ('已忽略', '已撤回'):
            self.update(self.call('Add', subject=self.folder, body='过期记忆'+state), state=state)
        r = self.call('Add', subject=self.folder+' / 子目录', title='过期记忆复测', body='过期记忆新报告。')
        item, = self.items()
        self.assertEqual((item['title'], item['kind']), ('过期记忆复测', 'shelf'))
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        targets = [dict(id=r['id'], rev=r['rev'], folder=r['subject'])]
        self.call('Delete', targets=targets, token=self.call('DeletePlan', targets=targets)['token'])
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            self.call('RadarDetail', **ref(item))

    def test_pending_ancestor_invalidates_accepted_task_comparison(self):
        source = self.call('Add', subject='外部', body='原始依据。', url='https://example.org/report')
        with lib.writing():
            report = shelf.report(dict(folder=self.folder, title='过期记忆结论', body='过期记忆尚待验证 [1]',
                                       sources=[shelf.citation(source)]), 'offline')
        task = desk.action(dict(op='save', scene='review', state='待验收', title='记忆复测', step='回看结果',
                                fields=['', '', '', ''], text='过期记忆误用率为 12%。', proof='私人验收表',
                                basis=dict(study.pointer(report), kind='knowledge', quote='过期记忆尚待验证')))
        desk.action(dict(task, op='save', state='已验收', audited=True, checks=[0, 1, 2]))
        self.queue(self.entry(body='过期记忆误用率为 6%。'))
        original, = self.items()
        detail = self.call('RadarDetail', **ref(original))
        self.assertIn('记忆复测', detail['diff']['origin'])
        self.assertIn('12%', detail['diff']['before'])
        self.assertIn('6%', detail['diff']['after'])
        self.assertNotIn('私人验收表', str(detail))
        pending = self.call('Add', url=lib.version(source)['url'], body='原始依据更正。')
        with self.assertRaises(ValueError):
            self.decide(original, 'save')
        item, = self.items()
        self.assertFalse(self.call('RadarDetail', **ref(item))['diff'])
        kept = self.update(pending, keepCurrent=2)
        current, = self.items()
        self.assertTrue(self.call('RadarDetail', **ref(current))['diff'])
        self.update(kept, state='已撤回')
        last, = self.items()
        self.assertFalse(self.call('RadarDetail', **ref(last))['diff'])

    def test_highest_edition_only_and_existing_source_stays_current(self):
        original = self.entry()
        with patch.object(lib, 'now', return_value=self.day(10)+'T11:00:00+08:00'):
            first = self.call('Add', subject=self.folder, url=original['url'], body=original['body'])
        v2 = dict(original, url=original['url'][:-1]+'2', title='第二版过期记忆', body='第二版过期记忆。')
        v3 = dict(original, url=original['url'][:-1]+'3', title='第三版过期记忆', body='第三版过期记忆。')
        self.queue(v2, v3, original)
        current, = self.items()
        self.assertEqual(current['title'], v3['title'])
        result = self.decide(current, 'save')
        self.assertEqual(result['id'], first['id'])
        saved = lib.read(first['id'])
        self.assertEqual((saved['version'], saved['pending']), (1, 2))
        self.assertEqual(lib.version(saved)['body'], original['body'])
        self.assertEqual(saved['versions'][1]['body'], v3['body'])
        self.assertFalse(self.items())

    def test_removed_folder_cannot_be_relinked_by_a_new_feed_edition(self):
        row = self.entry()
        self.call('Add', subject='外部', url=row['url'], body=row['body'])
        both = self.call('Add', subject=self.folder, url=row['url'], body=row['body'])
        self.queue(dict(row, url=row['url'][:-1]+'2', body='修订过期记忆。'))
        item, = [i for i in self.items() if i['kind'] == 'feed']
        targets = [dict(id=both['id'], rev=both['rev'], folder=self.folder)]
        self.call('Delete', targets=targets, token=self.call('DeletePlan', targets=targets)['token'])
        self.assertFalse(self.items())
        with self.assertRaises(ValueError):
            self.decide(item, 'save')
        self.assertEqual(shelf.paths(lib.read(both['id'])), ['外部'])

    def test_progress_judgment_and_unpublished_notes_are_private(self):
        before = self.call('ProgressRead', **self.scope)
        self.call('ProgressSave', **self.scope, signature=before['signature'], confirm=True,
                  judgment='私人判断：不会公开', questions='过期记忆如何核实？')
        with patch.object(lib, 'now', return_value=self.day()+'T12:01:00+08:00'):
            r = self.call('Add', subject=self.folder, title='过期记忆本地验证', body='过期记忆举例。')
        self.update(r, notes='私人批注：不公开')
        self.queue(self.entry())
        progress = self.call('ProgressRead', **self.scope)
        result = self.call('Radar')
        self.assertEqual({i['kind'] for i in result['items']}, {'feed', 'shelf'})
        details = [self.call('RadarDetail', **ref(i)) for i in result['items']]
        for phrase in ('私人判断', '私人批注'):
            self.assertNotIn(phrase, str(result)+str(details))
        self.assertEqual(self.call('ProgressRead', **self.scope), progress)
        resume = self.call('ProgressResume', **self.scope, signature=progress['signature'])
        self.assertNotIn('8 人', resume['text'])
        self.assertNotIn('私人判断', resume['text'])

    def test_review_checkpoint_suppresses_earlier_entries_and_refreshes_preview(self):
        self.call('Add', subject=self.folder, title='过期记忆旧材料', body='上次已读。')
        self.queue(self.entry(body='过期记忆误用率为 6%。'))
        old, = [i for i in self.items() if i['kind'] == 'feed']
        progress = self.call('ProgressRead', **self.scope)
        with patch.object(lib, 'now', return_value=self.day()+'T12:01:00+08:00'):
            self.call('ProgressSave', **self.scope, confirm=True, signature=progress['signature'],
                      conclusions='过期记忆误用率为 12%。', gaps='复查基准。', nextStep='按相同样本复测。')
        with self.assertRaises(ValueError):
            self.decide(old, 'save')
        current, = self.items()
        detail = self.call('RadarDetail', **ref(current))
        self.assertEqual(detail['diff']['origin'], '上次阶段结论')
        self.assertEqual(detail['gap'], '复查基准。')
        self.assertEqual(detail['test'], '按相同样本复测。')

    def test_feed_boundaries_and_updated_watch_metadata(self):
        from test_knowledge_feeds import PAPER
        raw = PAPER.replace(b'Agent Memory', b'Train schedules').replace(b'retrieval', b'Reagent storage')
        cfg = feeds.normalize(dict(self.cfg, include='ＡＩ', tracks={self.folder: 'agent, RAG'}))
        spec = next(feeds.specs(cfg))
        with patch('news_sources.download', return_value=raw):
            self.assertFalse(list(feeds.candidates(spec, cfg)))
        self.queue(self.entry(watched=[self.folder]))
        corrected = self.entry(title='本周观察', body='新的制造工艺。')
        self.queue(corrected)
        updated, = self.call('Inbox')
        self.assertEqual(updated['watched'], [])
        self.assertFalse(self.items())

    def test_removed_provider_no_longer_recommended(self):
        self.queue(self.entry())
        row, = self.items()
        self.call('Configure', config=dict(self.cfg, feeds=['OpenAI']), enabled=False)
        self.assertEqual([], self.items())
        with self.assertRaises(ValueError):
            self.decide(row, 'save')
