"""H12. Use the real journals and isolated professional stores."""
from unittest.mock import patch

import desk
import invest_store
import test_invest_steps
from ai_mock import mock_text
from hub import store
from test_hub_baseline import SECRET
from test_hub_graph import edge, link
from test_hub_projects import Editor, goal, project
from test_invest_ai import answer


def attach(pid, row, key=''):
    return dict(action='evidence', projectId=pid, id=key, kind=row['kind'], key=row['id'],
                stamp=row['stamp'], checked=True, until='2026-01-31')


def knowledge(body=SECRET, **extra):
    return desk.action(dict(dict(op='knowledgeAdd', practice=False, scene='review', title='项目依据',
                                 body=body, url='https://example.org/sample'), **extra))


def revise(item, **fields):
    return desk.action(dict(op='knowledgeUpdate', scene='review', practice=False,
                            id=item['id'], rev=item['rev'], patch=fields))


class EvidenceEditor(Editor):
    def setup_project(self):
        self.open()
        self.pid = self.save(project(self.save(goal()), deadlineAt=''))
        self.status(self.pid, '进行中')

    def choices(self, kind, selector=''):
        return self.call('hubEvidenceChoices', kind=kind, selector=selector)['choices']

    def card(self, key):
        return next(i for p in self.page()['projects'] for i in p['items'] if i['id'] == key)

    def resolve(self, key, op='hubItemResolve'):
        return self.call(op, id=key, revision=self.page()['revision'])


class Evidence(EvidenceEditor):
    def test_empty_no_writes_and_strict_choices(self):
        self.assertEqual(self.choices('knowledge'), [])
        self.assertEqual(self.choices('research', '600519.SH'), [])
        self.assertFalse(desk.DATA.exists())
        for k in ('ledger', 'task', 'audio'):
            with self.assertRaises(ValueError):
                self.choices(k)

    def test_knowledge_latest_checked_only_and_archival_blocks_dependency(self):
        self.setup_project()
        doc = knowledge()
        row, = self.choices('knowledge')
        change = attach(self.pid, row)
        self.assertNotIn(SECRET, str(row))
        for bad in (dict(checked=False), dict(checked=1), dict(stamp='0'*64), dict(title=SECRET)):
            with self.assertRaises(ValueError):
                self.preview(dict(change, **bad))
        a = self.save(change)
        b = self.save(link(self.pid, self.task('media'), estimateMin=25))
        self.save(edge(self.pid, a, b, required='可用'))
        self.assertEqual(self.resolve(a), dict(id=doc['id'], scene='review', action='knowledge', rev=1))
        self.assertEqual(self.card(a)['progress'], '已满足')
        self.assertEqual(self.card(b)['progress'], '可推进')
        self.assertNotIn('项目依据', store.archive(desk.DATA, False).decode())
        newer = knowledge('新版正文')
        self.assertEqual(self.choices('knowledge'), [])
        self.assertEqual(self.card(b)['progress'], '等待')
        with self.assertRaises(ValueError):
            self.resolve(a)
        chosen = revise(newer, use=2)
        self.assertEqual(self.card(a)['progress'], '待复核')
        self.save(attach(self.pid, self.choices('knowledge')[0], a))
        self.assertEqual(self.card(b)['progress'], '可推进')
        revise(chosen, state='已归档')
        self.assertNotIn('source', self.card(a))
        self.assertEqual(self.card(b)['progress'], '等待')
        self.assertNotIn('新版正文', str(self.page()))

    def test_unverified_title_only_or_stale_preview(self):
        self.setup_project()
        doc = knowledge('')
        self.assertEqual(self.choices('knowledge'), [])
        doc = revise(doc, state='待验证', body='待核', title='标题', coverage='节选')
        self.assertEqual(self.choices('knowledge'), [])
        doc = revise(doc, state='研读中')
        token = self.preview(attach(self.pid, self.choices('knowledge')[0]))
        revise(doc, state='已撤回')
        with self.assertRaises(ValueError):
            self.call('hubEditCommit', **token)

    def test_dispatch_origin_and_exact_entry_checked_without_excerpts(self):
        book = self.reading()
        self.setup_project()
        t = book.send(to='media')
        key = self.save(link(self.pid, desk.read('任务', t['id']), requiredState='已回执'))
        row = self.card(key)['source']
        self.assertEqual(row['reading']['entry'], 1)
        self.assertEqual(row['reading']['state'], '来源在库')
        self.assertEqual(self.resolve(key, 'hubReadingResolve')['action'], 'dispatch')
        for secret in ('隐去的书名', '客流', '利润', '账本', '不能断定'):
            self.assertNotIn(secret, str(self.page()))
        book.edit()
        self.assertEqual(self.card(key)['progress'], '待复核')
        with self.assertRaises(ValueError):
            self.resolve(key, 'hubReadingResolve')
        book.call('bookArchive', book=book.book['book'], version=book.book['version'], archived=True, rev=1)
        self.assertIn('归档', self.card(key)['source']['reading']['state'])

    def test_only_selected_research_status_until_archive(self):
        run = test_invest_steps.StepFixture()
        self.addCleanup(run.doCleanups)
        run.setUp()
        self.setup_project()
        run.annual()
        with mock_text(answer('E2')) as model:
            p = run.preview()
            r, = self.choices('research', run.code)
            key = self.save(attach(self.pid, r))
            self.assertEqual(self.card(key)['progress'], '等待')
            model.assert_not_called()
            run.confirm(p)
            self.assertEqual(self.card(key)['progress'], '待复核')
            ready, = self.choices('research', run.code)
            self.save(attach(self.pid, ready, key))
            self.assertEqual(model.call_count, 1)
        self.assertEqual(self.card(key)['progress'], '已满足')
        self.assertEqual(self.resolve(key)['id'], p['run']['id'])
        self.assertEqual(ready['cutoff'], p['run']['plan']['cutoff'])
        for field in (run.code, 'question', 'holdings', 'ledger', 'proofVersion', 'prompt', 'portfolio'):
            self.assertNotIn(field, str(self.page()))
        with patch.object(invest_store, 'connect', side_effect=AssertionError('write connection')):
            self.assertEqual(self.card(key)['progress'], '已满足')
        with invest_store.connect() as db:
            db.execute('UPDATE instruments SET active=0 WHERE code=?', (run.code,))
        self.assertNotIn('source', self.card(key))
        self.assertFalse(self.choices('research', run.code))
