"""Two-book reading with disposable sources and the real model ticket path."""
from copy import deepcopy
import json
from unittest.mock import patch

import desk
from books import archive as arc

from ai_mock import mock_text
from test_books_archive import Fixture


def example():
    a = dict(claim='回款变快',subject='门店',condition='当日结清',time='六月')
    b = dict(a,claim='回款变慢')
    return dict(thesis='六月回款变快',relation='直接冲突',reason='同月观测方向相反',
                challenge='可能使用了不同样本',next='哪一张回单可以验证？',
                axes=dict(subject='相同',condition='相同',time='相同'),sides=dict(A=a,B=b),
                evidence=[dict(source='A1',quote='比五月更快',role='支持',why='更早收到钱'),
                          dict(source='B1',quote='比五月更慢',role='反驳',why='收到钱的时间更晚')])


class Comparison(Fixture):
    def setUp(self):
        super().setUp()
        a = self.add('🌒回款比五月更快。\n未选的账单。\n# 后记\n六月下了雨。',title='甲的私有书名')
        b = self.add('回款比五月更慢。\n回款比五月更快！',title='乙的书名')
        self.sides = [self.side(a),self.side(b)]
        self.scope = dict(id='',rev=0,question='六月回款变快了吗？',sides=self.sides)
        self.ai = dict(self.scope,hypothesis='')

    def side(self,item):
        key = dict(book=item['book'],version=item['version'])
        anchor = self.call('bookOpen',**key,chapter='c1')['paragraphs'][0]['anchor']
        return dict(key,editionRev=item['rev'],anchors=[dict(anchor,start=1) if item['title']=='甲的私有书名' else anchor])

    def generate(self,data=None,args=None):
        req = args or self.ai
        with mock_text(json.dumps(data or example(),ensure_ascii=False)):
            ticket=self.call('bookPairPreview',**req)['ticket']
            return self.call('bookPairGenerate',**req,ticket=ticket)

    def test_preview_and_unique_quote_offsets(self):
        with mock_text(json.dumps(example())) as send:
            pre = self.call('bookPairPreview',**self.ai)
            send.assert_not_called()
            self.assertEqual(pre['sources'],['A1','B1'])
            for term in ('未选的账单','私有书名','六月下了雨',self.sides[0]['version']):
                self.assertNotIn(term,pre['prompt'])
            res = self.call('bookPairGenerate',**self.ai,ticket=pre['ticket'])
            self.assertTrue(res['review']['demo'])
            self.assertEqual(res['review']['refs']['A1']['start'],3)
            self.assertEqual(res['review']['refs']['B1']['version'],self.sides[1]['version'])
            with self.assertRaises(ValueError):
                self.call('bookPairGenerate',**self.ai,ticket=pre['ticket'])
            send.assert_called_once()

    def test_no_false_conflict_or_invented_quotes(self):
        for mutate in (lambda p:p['axes'].update(time='未知'),lambda p:p['axes'].update(condition='不同'),
                       lambda p:p['evidence'][1].update(role='支持'),lambda p:p['evidence'][0].update(role='待核'),
                       lambda p:p['evidence'][1].update(source='A1'),lambda p:p['evidence'][1].update(quote='比五月更快'),
                       lambda p:p['evidence'].pop(),lambda p:p.update(relation='条件不同'),
                       lambda p:p.update(code='x'),lambda p:p['sides']['B'].update(subject='<a>')):
            data=example()
            mutate(data)
            with self.assertRaises(ValueError):
                self.generate(data)
        data=example()
        data['axes']['time']='不同'
        data['relation']='条件不同'
        self.assertEqual(self.generate(data)['review']['data'],data)

    def test_same_text_does_not_count_twice(self):
        b=self.sides[1]
        duplicate=dict(b['anchors'][0],block='p2')
        b['anchors'].append(duplicate)
        with mock_text(''):
            pre=self.call('bookPairPreview',**self.ai)
            self.assertEqual(pre['sources'],['A1','B1'])
            self.assertNotIn('更快！',pre['prompt'])
            for group in ([duplicate],[],b['anchors']*2,[b['anchors'][0]]*2):
                with self.assertRaises(ValueError):
                    self.call('bookPairPreview',**dict(self.ai,sides=[self.sides[0],dict(b,anchors=group)]))
            with self.assertRaises(ValueError):
                self.call('bookPairPreview',**dict(self.ai,sides=[b,b]))

    def test_bound_scope_hypothesis_and_late_response(self):
        with mock_text('') as send:
            pre=self.call('bookPairPreview',**self.ai)
            with self.assertRaises(ValueError):
                self.call('bookPairGenerate',**dict(self.ai,hypothesis='私人判断'),ticket=pre['ticket'])
            send.assert_not_called()
            req=deepcopy(self.ai)
            req['hypothesis']='这段话经本人同意送出'
            pre=self.call('bookPairPreview',**req)
            self.assertIn(req['hypothesis'],pre['prompt'])
            def archive(*args):
                b=self.sides[1]
                self.call('bookArchive',book=b['book'],version=b['version'],archived=True,rev=1)
                return json.dumps(example())
            send.side_effect=archive
            with self.assertRaises(ValueError):
                self.call('bookPairGenerate',**req,ticket=pre['ticket'])

    def draft(self):
        return dict(self.scope,positions=[dict(chapter='c2',ordinal=2,fraction=1480,image=False),
                                          dict(chapter='c1',ordinal=1,fraction=500,image=False)],
                    stance='综合两方',view='需要更多记录',reason='账期不同',pending='核对时刻',reviewKey='')

    def test_versions_keep_evidence_and_restore_positions(self):
        args=dict(self.ai,hypothesis='金额不变')
        k=self.generate(args=args)['reviewKey']
        d=self.draft()
        initial=self.call('bookPairSave',**dict(d,reviewKey=k))
        key=dict(id=initial['id'],rev=1)
        self.assertEqual(self.call('bookPairOpen',**key),initial)
        self.assertEqual(initial['history'][0]['review']['hypothesis'],args['hypothesis'])
        self.assertEqual(self.call('bookPairs',practice=True)['items'],[])
        with self.assertRaises(ValueError):
            self.call('bookPairOpen',**key,practice=True)
        second=self.call('bookPairSave',**dict(d,**key,view='我修正了判断',reviewKey='version-1'))
        self.assertEqual(second['history'][0],initial['history'][0])
        self.assertEqual(second['history'][1]['review'],initial['history'][0]['review'])
        with self.assertRaises(ValueError):
            self.call('bookPairSave',**dict(d,**key))
        key['rev']=2
        with mock_text('') as send:
            restored=self.restore(self.zipread(self.snap()))
            self.assertEqual((restored['comparisons'],restored['pairRevisions']),(1,2))
            with patch.object(desk,'DATA',self.out):
                self.assertEqual(self.call('bookPairOpen',**key),second)
            send.assert_not_called()
        self.call('bookPairRemove',**key)
        self.assertFalse(self.call('bookPairs')['items'])
        self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'],1)

    def test_unresolved_then_revise_and_append_private_analysis(self):
        d=self.draft()
        missing=deepcopy(self.sides)
        missing[1]['anchors']=[]
        with self.assertRaises(ValueError):
            self.call('bookPairSave',**dict(d,sides=missing))
        initial=self.call('bookPairSave',**dict(d,sides=missing,stance='未解问题',view='',pending='缺少乙方材料'))
        bind=dict(id=initial['id'],rev=initial['rev'])
        args=dict(self.ai,**bind)
        with mock_text(json.dumps(example())) as send:
            pre=self.call('bookPairPreview',**args)
            for text in ('缺少乙方材料','账期不同','核对时刻'):
                self.assertNotIn(text,pre['prompt'])
            k=self.call('bookPairGenerate',**args,ticket=pre['ticket'])['reviewKey']
            with self.assertRaises(ValueError):
                self.call('bookPairSave',**dict(d,**bind,sides=missing,stance='未解问题',reviewKey=k))
            revised=self.call('bookPairSave',**dict(d,**bind,reviewKey=k))
            self.assertEqual([e['unique'] for e in revised['history']],[1,2])
            send.assert_called_once()

    def test_duplicate_does_not_supply_missing_evidence(self):
        d=self.draft()
        d['sides'][1]['anchors'][0]['block']='p2'
        with self.assertRaises(ValueError):
            self.call('bookPairSave',**d)
        item=self.call('bookPairSave',**dict(d,stance='未解问题'))
        self.assertEqual(item['history'][0]['unique'],1)
        self.assertTrue(item['history'][0]['rows'][1]['duplicate'])

    def test_tampered_archive_wrong_chapter_quote_or_conflict(self):
        d=self.draft()
        self.call('bookPairSave',**dict(d,reviewKey=self.generate()['reviewKey']))
        members=self.snap()
        self.assertEqual(json.loads(members[arc.INDEX])['schema'],6)
        for change in (lambda e:e['positions'][0].update(ordinal=400),
                       lambda e:e['positions'][1].update(fraction=True),
                       lambda e:e['anchors'][0][0].update(end=500),
                       lambda e:e['review']['data']['evidence'][0].update(quote='未选的账单'),
                       lambda e:e['review']['data']['axes'].update(time='未知'),
                       lambda e:e.update(ticket='test')):
            meta=json.loads(members[arc.INDEX])
            change(meta['comparisons'][0]['payload']['history'][0])
            with self.assertRaises(ValueError):
                self.restore(dict(members,**{arc.INDEX:arc._encode(meta)}))

    def test_delete_impact_and_archived_source(self):
        saved=self.call('bookPairSave',**self.draft())
        key=dict(book=self.sides[1]['book'],version=self.sides[1]['version'])
        self.call('bookArchive',**key,archived=True,rev=1)
        self.snap()
        with self.assertRaises(ValueError):
            self.call('bookPairOpen',id=saved['id'],rev=1)
        pre=self.call('bookDeletePreview',**key,rev=2)
        self.assertEqual(pre['impact']['pairRevisions'],1)
        self.call('bookDelete',**key,rev=2,confirmation=pre['confirmation'])
        self.assertEqual(self.call('bookPairs')['items'],[])
