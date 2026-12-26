"""R13 uses temporary editions and the real ticket and archive paths, with offline text."""
from copy import deepcopy
import json
from unittest.mock import patch

import desk
from ai_mock import mock_text
from books import archive as arc
from test_books_archive import Fixture


def reply(prompt):
    body = json.loads(prompt.splitlines()[-1])
    passages = {p['source']:p['text'] for p in body['passages']}
    codes = list(passages)
    first = body['target'] or 1
    roles = [first] + [i for i in (1,2,3) if i != first]
    def turn(who, kind, index, text, source):
        return dict(who=who, kind=kind, axis='因果', reply=index, text=text,
                    refs=[dict(source=source, quote=passages[source][:20])])
    return dict(turns=[
        turn(roles[0], '陈述', 0, '先查到账时间', codes[0]),
        turn(roles[1], '质疑', 1, '来客增多就一定能收到钱吗？', codes[1]),
        turn(roles[2], '追问', 2, '成本是怎么变化的？', body['newSources'][-1]),
        turn(roles[0], '回应', 2, '还需要逐笔核对回款', codes[0])],
        open=[dict(turn=2, question='账款何时收回？')],
        suggestions=dict(facts=dict(text='回款有延迟', turn=1),
                         limits=dict(text='不能推断利润', turn=2), needs=dict(text='核对成本', turn=3)))


def blank():
    return dict(facts='', limits='', needs='')


class Table(Fixture):
    def setUp(self):
        super().setUp()
        self.picks, self.reserve = [], []
        for i, text in enumerate(['来客增加。\n🌱回款比上月慢了。','熟客赊账。\n来客增加！','成本增加。\n私人材料。']):
            b = self.add(text, title='隐去的书名'+str(i))
            key = dict(book=b['book'], version=b['version'])
            a, c = self.call('bookOpen', **key, chapter='c1')['paragraphs']
            self.picks.append(dict(key, editionRev=1, anchors=[a['anchor']]))
            self.reserve.append(c['anchor'])
        self.scope = dict(id='', rev=0, panel='经营', question='来客增多，利润会上升吗？', picks=self.picks)
        self.topic = dict(ask='请核对回款', target=2, focus=0)

    def run_round(self, change=lambda p:None):
        args = dict(self.scope, **self.topic)
        with mock_text('') as send:
            pre = self.call('bookTablePreview', **args)
            send.assert_not_called()
            data = reply(pre['prompt'])
            change(data)
            send.return_value = json.dumps(data)
            result = self.call('bookTableGenerate', **args, ticket=pre['ticket'])
            send.assert_called_once()
            with self.assertRaises(ValueError):
                self.call('bookTableGenerate', **args, ticket=pre['ticket'])
            return pre, result

    def save(self, result=None, **kw):
        args = dict(self.scope, roundKey=result['roundKey'] if result else '', draft=blank(), decisions=blank())
        data = self.call('bookTableSave', **dict(args, **kw))
        self.scope.update(id=data['id'], rev=data['rev'])
        return data

    def test_shared_evidence_and_private_scope(self):
        def shared(p):
            for t in p['turns']:
                t['refs'] = p['turns'][0]['refs']
        pre, result = self.run_round(shared)
        self.assertEqual(result['round']['data']['cited'], 1)
        self.assertEqual(pre['sources'], ['A1','B1','C1'])
        for s in ('隐去的书名','私人材料',self.picks[1]['version']):
            self.assertNotIn(s, pre['prompt'])
        self.assertEqual(self.call('bookTables')['items'], [])
        detail = self.save(result)
        self.assertEqual(detail['history'][0]['draft'], blank())
        self.assertEqual(detail['history'][0]['round']['data']['turns'][0]['who'], 2)

    def test_bad_replies_sources_and_suggestions(self):
        for change in (lambda p:p['turns'][1].update(reply=2), lambda p:p['turns'][0].update(who=1),
                       lambda p:p['turns'][0]['refs'][0].update(quote='私人材料'),
                       lambda p:p['turns'][1]['refs'][0].update(source='Z9'),
                       lambda p:p['turns'][0].update(text='<script>'),
                       lambda p:p['turns'][2].update(who=2), lambda p:p['open'][0].update(turn=False),
                       lambda p:p['suggestions']['facts'].update(turn=8), lambda p:p.update(draft='覆盖')):
            with self.assertRaises(ValueError):
                self.run_round(change)
        self.assertFalse(self.call('bookTables')['items'])

    def test_only_new_evidence_and_unresolved_issue(self):
        _, result = self.run_round()
        self.save(result, draft=dict(blank(), facts='本地未公开的判断'))
        self.topic.update(focus=1, target=3, ask='这项解释有依据吗？')
        with self.assertRaisesRegex(ValueError,'新增依据'):
            self.run_round()
        self.picks[1]['anchors'].append(self.reserve[1])
        with self.assertRaisesRegex(ValueError,'新增依据'):
            self.run_round()
        self.picks[0]['anchors'].append(self.reserve[0])
        self.topic['focus'] = 2
        with self.assertRaises(ValueError):
            self.run_round()
        self.topic['focus'] = 1
        with self.assertRaises(ValueError):
            self.run_round(lambda p:[t.update(refs=p['turns'][0]['refs']) for t in p['turns']])
        pre, result = self.run_round(lambda p:p.update(open=[]))
        self.assertNotIn('本地未公开的判断', pre['prompt'])
        self.assertNotIn('请核对回款', pre['prompt'])
        self.assertIn('账款何时收回？', pre['prompt'])
        self.assertEqual(pre['fresh'], ['A2'])
        self.assertNotIn('B2', pre['sources'])
        r = self.save(result)['history'][-1]['round']
        self.assertEqual(r['number'], 2)
        self.assertEqual(r['data']['turns'][2]['refs'][0]['anchor']['end'], len('🌱回款比上月慢了。'))
        with self.assertRaisesRegex(ValueError,'未解|待查证'):
            self.run_round()

    def test_scope_bound_and_late_change(self):
        _, result = self.run_round()
        with self.assertRaises(ValueError):
            self.save(result, question='换一个问题')
        with self.assertRaises(ValueError):
            self.save(result, decisions=dict(blank(), facts='采纳'), draft=dict(blank(), facts='并非原建议'))
        args = dict(self.scope, **self.topic)
        with mock_text('') as send:
            pre = self.call('bookTablePreview', **args)
            def late(*_):
                k = self.picks[0]
                self.call('bookArchive', book=k['book'], version=k['version'], rev=1, archived=True)
                return json.dumps(reply(pre['prompt']))
            send.side_effect = late
            with self.assertRaises(ValueError):
                self.call('bookTableGenerate', **args, ticket=pre['ticket'])
        self.assertFalse(self.call('bookTables')['items'])

    def test_history_reopen_restore_and_version_conflict(self):
        self.picks.pop()
        _, result = self.run_round()
        self.save(result, draft=dict(blank(), facts='回款有延迟'), decisions=dict(blank(), facts='采纳'))
        old = deepcopy(self.scope)
        detail = self.save(draft=dict(blank(), facts='仍需再查'), decisions=dict(blank(), facts='改写'))
        with self.assertRaises(ValueError):
            self.call('bookTableSave', **old, roundKey='', draft=blank(), decisions=blank())
        ref = dict(id=detail['id'], rev=2)
        with mock_text('') as send:
            self.assertEqual(self.call('bookTableOpen', **ref), detail)
            self.assertEqual(self.call('bookTables')['items'][0]['rounds'], 1)
            self.assertEqual(self.call('bookTables', practice=True)['items'], [])
            with self.assertRaises(ValueError):
                self.call('bookTableOpen', **ref, practice=True)
            counts = self.restore(self.zipread(self.snap()))
            self.assertEqual((counts['roundtables'], counts['tableRevisions']), (1,2))
            with patch.object(desk,'DATA',self.out):
                self.assertEqual(self.call('bookTableOpen', **ref), detail)
            send.assert_not_called()
        self.call('bookTableRemove', **ref)
        self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'], 1)

    def test_restore_rejects_tampered_chain_and_deletion_cascades(self):
        _, result = self.run_round()
        self.save(result)
        members = self.snap()
        self.assertEqual(json.loads(members[arc.INDEX])['schema'], 7)
        for mutate in (lambda e:e['round']['data']['turns'][1].update(reply=4),
                       lambda e:e['round']['data']['turns'][0]['refs'][0].update(quote='另一本'),
                       lambda e:e['anchors'][0][0].update(end=500),
                       lambda e:e['round'].update(ticket='invalid'),
                       lambda e:e['decisions'].update(facts='采纳')):
            meta = json.loads(members[arc.INDEX])
            mutate(meta['roundtables'][0]['payload']['history'][0])
            with self.assertRaises(ValueError):
                self.restore(dict(members, **{arc.INDEX:arc._encode(meta)}))
        k = self.picks[2]
        key = dict(book=k['book'], version=k['version'])
        self.call('bookArchive', **key, archived=True, rev=1)
        self.snap()
        pre = self.call('bookDeletePreview', **key, rev=2)
        self.assertEqual(pre['impact']['roundtables'], 1)
        self.call('bookDelete', **key, rev=2, confirmation=pre['confirmation'])
        self.assertEqual(self.call('bookTables')['items'], [])
