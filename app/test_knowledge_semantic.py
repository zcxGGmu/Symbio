"""Offline regression tests for local semantic leads and their evidence boundaries."""
import json
from pathlib import Path
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_library as shelf
import knowledge_research as research
import knowledge_vectors
import restore_backup
from test_knowledge import Store


def ref(row):
    return dict(id=row['id'], rev=row['rev'])


class Semantic(Store):
    question = '过时的长期记忆该如何复核？'
    url = 'https://example.org/guide'

    def setUp(self):
        super().setUp()
        for guard in (patch.object(engine, 'generate', side_effect=AssertionError('offline')),
                      patch('news_sources.download', side_effect=AssertionError('offline'))):
            guard.start()
            self.addCleanup(guard.stop)
        model = patch.object(knowledge_vectors, 'model_key', return_value='offline')
        model.start()
        self.addCleanup(model.stop)
        cosine = patch.object(knowledge_vectors, 'cosine', return_value=None)
        self.cosine = cosine.start()
        self.addCleanup(cosine.stop)
        fake = patch.object(knowledge_vectors, 'encode', side_effect=lambda rows: [s.encode() for s in rows])
        self.vectors = fake.start()
        self.addCleanup(fake.stop)

    def topic(self, facets=None):
        self.call('ResearchSave', title='记忆验证', folder='课题', createFolder=True, confirm=True,
                  question=self.question, facets=facets or ['长期记忆'])
        t, = research.topics()
        return dict(series=t['series'], topicRev=t['rev'], folder=t['folder'])

    def search(self, **scope):
        return self.call('Semantic', **(scope or dict(query=self.question)))

    def decide(self, row, action, **kwargs):
        args = dict(target=ref(row), key=row['key'], previous=row['choice'], choice=action, confirm=True)
        args.update(kwargs)
        if not any(k in args for k in ('series', 'query', 'id')):
            args['query'] = self.question
        return self.call('SemanticSet', **args)

    def test_aliases_show_exact_current_passage_without_private_annotations(self):
        line = 'Verify outdated memories before reuse.'
        body = '第一行有表情 📘\n   '+line+'\n尾注'
        original = self.call('Add', subject='外文', title='验证指南', body=body)
        self.call('Add', title=self.question, url=self.url)
        other = self.call('Add', title=self.question, body='周末徒步指南。', tags='长期记忆', question=self.question)
        self.update(other, notes='私有批注：'+self.question)
        result = self.search()
        item, = result['rows']
        self.assertEqual((item['id'], item['kind'], item['quote']), (original['id'], '原文', line))
        self.assertEqual(item['offset'], body.index(line))
        self.assertIn('过时 ↔ outdated', item['reasons'])
        self.assertTrue(any('memories' in reason for reason in item['reasons']))
        self.assertEqual(result['compared'], 0)
        self.assertNotIn('私有批注', str(result)+str(self.vectors.call_args))
        self.assertFalse((lib.base()/'affinity.json').exists())

    def test_inactive_and_trashed_rows_never_reach_vector_comparison(self):
        for state in ('已忽略', '已撤回'):
            row = self.call('Add', body=state+'的记忆资料。')
            self.update(row, state=state)
        other = self.call('Add', subject='外部', body='删除的记忆。')
        targets = [dict(ref(other), folder=other['subject'])]
        token = self.call('DeletePlan', targets=targets)['token']
        self.call('Delete', targets=targets, token=token)
        self.assertFalse(self.search()['rows'])
        self.vectors.assert_not_called()

    def test_specific_action_beats_a_generic_synonym_in_the_same_or_another_manual(self):
        # Two related guide topics. Restoration alone does not answer a reminder question.
        answer = '提醒不会自动创建或删除备份。'
        other = '恢复工具将备份内容放在新的目录。'
        source = self.call('Add', title='设置', body=other+'\n'+answer)
        self.call('Add', title='使用手册', body='恢复备份需要核对清单。')
        self.cosine.side_effect = lambda q, s: .936 if s == answer.encode() else .96
        result = self.search(query='只开启提醒，会悄悄自动创建备份吗？')
        first = result['rows'][0]
        self.assertEqual((first['id'], first['quote']), (source['id'], answer))
        self.assertEqual(first['offset'], len(other)+1)

    def test_several_matching_actions_outrank_an_unrelated_sentence_similarity(self):
        match = '在目录点持续跟踪，设置关键词。仅收候选，也可以暂停自动归档。'
        self.call('Add', body='完成项目后，可以暂停或归档项目。')
        self.call('Add', body='书库阅读需要额外安装依赖。')
        self.call('Add', body=match)
        self.cosine.side_effect = lambda q, s: .93 if s == match.encode() else .97
        result = self.search(query='我只想跟踪关键词先收候选，怎么暂停自动归档？')
        self.assertEqual(result['rows'][0]['quote'], match)

    def test_mixed_script_phrase_keeps_the_technical_context_of_a_snapshot(self):
        self.call('Add', body='查看历史和本地快照，点恢复。')
        self.call('Add', body='编辑 Git 仓库的不同文章。')
        self.call('Add', body='旧版快照保留在备份内。')
        source = self.call('Add', body='没有 Git 历史、其他分支或发行附件。')
        result = self.search(query='仓库快照里会存下ＧＩＴ历史和不同分支吗？')
        first = result['rows'][0]
        self.assertEqual(first['id'], source['id'])
        self.assertIn('git 历史', first['reasons'])
        self.call('Add', body='使用 DigitalGit 历史。')
        self.assertNotIn('DigitalGit', str(self.search(query='Git 历史')['rows']))

    def test_vector_only_hit_and_long_document_tail(self):
        match = '镜头淋湿前套上防水罩。'
        self.call('Add', body=match)
        self.call('Add', body='一年四季的作物。')
        self.cosine.side_effect = lambda q, s: .99 if s == match.encode() else .1
        result = self.search(query='雨天怎么保护相机？')
        row, = result['rows']
        self.assertEqual((row['quote'], result['compared']), (match, 2))
        self.assertIn('本机句意相近', row['reasons'])
        body = 'x'*17000+'\n复核旧依据。'
        r = self.call('Add', body=body)
        result = self.search()
        tail = next(i for i in result['rows'] if i['id'] == r['id'])
        self.assertEqual(result['long'], 1)
        self.assertEqual(body[tail['offset']:], tail['quote'])

    def test_confirmation_is_bound_to_query_target_previous_choice_and_zone(self):
        a = self.call('Add', body='重新验证历史偏好。')
        b = self.call('Add', body='找回旧消息。')
        first = next(r for r in self.search()['rows'] if r['id'] == a['id'])
        for invalid in [dict(confirm=False), dict(key='f'*64), dict(query='另一个问题'),
                        dict(target=ref(b)), dict(previous='keep'), dict(choice='link')]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.decide(first, 'hide', **invalid)
        self.assertFalse(self.search(query=self.question, practice=True)['rows'])
        self.call('Add', body='重新验证历史偏好。', practice=True)
        practice, = self.search(query=self.question, practice=True)['rows']
        self.assertEqual(practice['id'], a['id'])
        self.assertNotEqual(practice['key'], first['key'])
        with self.assertRaises(ValueError):
            self.decide(first, 'hide', practice=True)
        self.decide(first, 'keep')
        with self.assertRaises(ValueError):
            self.decide(first, 'hide')
        kept = self.search()['rows'][0]
        self.assertEqual((kept['id'], kept['choice']), (a['id'], 'keep'))
        self.assertEqual(self.search(query=self.question, practice=True)['rows'], [practice])
        self.assertEqual(lib.read(a['id']), a)

    def test_hidden_preferences_round_trip_without_query_or_text(self):
        self.call('Add', title='私有资料标题', body='重新验证历史偏好。')
        row, = self.search()['rows']
        self.decide(row, 'hide')
        result = self.search()
        self.assertFalse(result['rows'])
        hidden, = result['hidden']
        path = lib.base()/'affinity.json'
        self.assertEqual(json.loads(path.read_text()), {row['key']: 'hide'})
        restored = restore_backup.restore(Path(desk.backup()['path']), desk.DATA.parent/'restored')
        with patch.object(desk, 'DATA', restored):
            rebuilt = self.search()
            self.assertEqual(rebuilt['index']['created'], 1)
            self.assertEqual(rebuilt['hidden'], result['hidden'])
            self.decide(hidden, 'reset')
            self.assertEqual(self.search()['rows'], [row])
        for obj in ([], {'bad': 'keep'}, {row['key']: 'reset'}, {row['key']: {'quote': row['quote']}}):
            with self.assertRaises(ValueError):
                lib.validate(obj, 'affinity')
        path.write_text('invalid')
        with self.assertRaises(ValueError):
            self.decide(hidden, 'reset')
        self.assertEqual(path.read_text(), 'invalid')

    def test_material_question_and_revision_are_checked_independently(self):
        source = self.call('Add', body='研究材料：记忆', question=self.question)
        target = self.call('Add', body='重新验证历史偏好，保护记忆。')
        row, = self.search(**ref(source))['rows']
        self.assertEqual(row['id'], target['id'])
        self.decide(row, 'hide', **ref(source))
        changed = self.update(source, question='如何核实记忆？')
        with self.assertRaises(ValueError):
            self.search(**ref(source))
        fresh, = self.search(**ref(changed))['rows']
        self.assertNotEqual(fresh['key'], row['key'])
        self.assertEqual(fresh['choice'], '')
        self.update(target, tags='新标签')
        with self.assertRaises(ValueError):
            self.decide(fresh, 'hide', **ref(changed))

    def test_pending_and_version_switch_back_never_reuse_an_old_decision(self):
        self.call('Add', url=self.url, body='核对记忆中的旧判断。')
        row, = self.search()['rows']
        self.decide(row, 'keep')
        pending = self.call('Add', url=self.url, body='待核新版：核对过时的记忆。')
        self.vectors.reset_mock()
        self.assertFalse(self.search()['rows'])
        self.vectors.assert_not_called()
        with self.assertRaises(ValueError):
            self.search(**ref(pending))
        with self.assertRaises(ValueError):
            self.decide(row, 'hide', previous='keep', target=ref(pending))
        kept = self.update(pending, keepCurrent=2)
        self.assertEqual(self.search()['rows'][0]['choice'], 'keep')
        switched = self.update(kept, use=2)
        self.assertEqual(self.search()['rows'][0]['choice'], '')
        self.update(switched, use=1)
        again, = self.search()['rows']
        self.assertNotEqual(again['key'], row['key'])
        with self.assertRaises(ValueError):
            self.decide(row, 'hide', previous='keep', target=ref(again))

    def test_report_chain_blocked_before_embedding_and_on_stale_confirmation(self):
        source = self.call('Add', subject='资料', url=self.url, body='核对旧依据。')

        def report(parent, title):
            return shelf.report(dict(folder='资料', title=title, body='复查过期记忆 [1]',
                                     sources=[shelf.citation(parent)]), 'offline')

        with lib.writing():
            derived = report(report(source, '一级报告'), '二级报告')
        hit = next(r for r in self.search()['rows'] if r['id'] == derived['id'])
        self.assertEqual(hit['kind'], '报告')
        pending = self.call('Add', url=self.url, body='核对新记忆。')
        for blocked in ('待核', '已撤回'):
            if blocked == '已撤回':
                self.update(self.update(pending, keepCurrent=2), state=blocked)
            self.vectors.reset_mock()
            self.assertFalse(self.search()['rows'])
            self.vectors.assert_not_called()
            with self.assertRaises(ValueError):
                self.search(**ref(derived))
            with self.assertRaises(ValueError):
                self.decide(hit, 'keep')

    def test_topic_leads_do_not_change_progress_or_grant_directory_access(self):
        scope = self.topic()
        self.call('Add', subject='课题 / 内部', body='核实记忆。')
        other = self.call('Add', subject='外部', title='私人材料标题', body='外部私有片段：核对旧偏好。')
        before = self.call('ProgressRead', **scope)
        hit, = self.search(**scope)['rows']
        self.assertTrue(hit['link'])
        self.decide(hit, 'keep', **scope)
        self.assertEqual(lib.read(other['id']), other)
        self.assertEqual(self.call('ProgressRead', **scope), before)
        text = self.call('ProgressResume', **scope, signature=before['signature'])['text']
        self.assertNotIn('外部私有片段', text)
        self.assertNotIn('私人材料标题', text)
        self.assertEqual(self.call('ResearchInsights', **scope)['facets'][0]['count'], 0)
        with self.assertRaises(ValueError):
            self.search(**dict(scope, folder='外部'))
        topic, = research.topics()
        archived = self.call('ResearchSave', **ref(topic), toggle=True, confirm=True)
        with self.assertRaises(ValueError):
            self.search(**dict(scope, topicRev=archived['rev']))
        with self.assertRaises(ValueError):
            self.decide(hit, 'hide', previous='keep', **scope)

    def test_removed_directory_and_pending_edition_block_relink(self):
        scope = self.topic()
        r = self.call('Add', subject='外部', body='长期记忆的验证。', url=self.url)
        hit, = self.search(**scope)['rows']
        self.call('ResearchLink', **scope, **ref(r), confirm=True)
        linked = lib.read(r['id'])
        targets = [dict(ref(linked), folder=scope['folder'])]
        token = self.call('DeletePlan', targets=targets)['token']
        self.call('Delete', targets=targets, token=token)
        removed = lib.read(r['id'])
        self.assertEqual(shelf.paths(removed), ['外部'])
        self.assertFalse(self.search(**scope)['rows'])
        with self.assertRaises(ValueError):
            self.decide(hit, 'hide', target=ref(removed), **scope)
        self.call('Add', subject='外部', body='长期记忆的观察。', url=self.url+'2')
        pending = self.call('Add', url=self.url+'2', body='新版长期记忆。')
        for candidate in (removed, pending):
            links = self.call('ResearchInsights', **scope)['related']
            self.assertFalse(any(i['id'] == candidate['id'] and i['link'] for i in links))
            with self.assertRaises(ValueError):
                self.call('ResearchLink', **scope, **ref(candidate), confirm=True)

    def test_keyword_boundaries_after_unicode_normalization(self):
        terms = ['AI', 'agent', 'RAG', 'ＰＨ']
        scope = self.topic(terms)
        unrelated = 'A train transported reagent and storage tanks containing phosphorus.'
        self.call('Add', subject='课题', body=unrelated)
        self.call('Add', subject='其它', body=unrelated+' More news.')
        result = self.call('ResearchInsights', **scope)
        self.assertEqual([i['count'] for i in result['facets']], [0]*4)
        self.assertFalse(result['related'])
        self.call('Add', subject='课题', body='ＡＩ、Agent、RAG 和 pH。')
        result = self.call('ResearchInsights', **scope)
        self.assertEqual([i['count'] for i in result['facets']], [1]*4)

    def test_common_heading_cannot_link_unrelated_disciplines(self):
        import knowledge_daily
        a='年度工作总结：水库抗旱'
        b='年度工作总结：医学院招生'
        self.call('Add',title=b,body=b)
        self.assertFalse(self.search(query=a)['rows'])
        result=knowledge_daily.classification(dict(title=a,url=self.url),knowledge_daily.index())
        self.assertEqual(result[0],'新线索')
