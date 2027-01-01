import json
from unittest.mock import patch

import desk
import engine
import knowledge_study as study
import review
from test_knowledge import Store


class Study(Store):
    def setUp(self):
        super().setUp()
        self.a=self.call('Add',body='两字搜索没有命中。',title='测试一')
        self.a=self.update(self.a,notes='私人记录不发送')
        self.b=self.call('Add',body='四字搜索命中。',title='测试二')
        self.parts=[dict(study.pointer(self.a),quote='两字搜索'),dict(study.pointer(self.b),quote='四字搜索')]
        self.input=dict(id=self.a['id'],rev=self.a['rev'],parts=self.parts,question='长度是否影响检索？')
        self.answer=dict(claims=[dict(index=i,quote=p['quote'],claim='观察',limit='样本小') for i,p in enumerate(self.parts,1)],
                         inference='待验证',counter='控制变量',test='同文不同分词')
        self.route=dict(info=dict(configured=True,model='simulated'))
        for name,mock in [('profile',patch.object(engine,'profile',side_effect=lambda:(self.route,'test'))),
                          ('run',patch.object(engine,'run',return_value=json.dumps(self.answer)))]:
            setattr(self,name,mock.start())
            self.addCleanup(mock.stop)

    def test_ignored_source_is_not_sent_after_preview(self):
        ticket = self.call('Preview', **self.input)['ticket']
        self.update(self.b, state='已忽略')
        with self.assertRaises(ValueError):
            self.call('Study', ticket=ticket, **self.input)
        with self.assertRaises(ValueError):
            self.call('Preview', **self.input)
        self.run.assert_not_called()

    def test_opt_in_and_quotes(self):
        view=self.call('Preview',**self.input)
        self.assertNotIn('私人记录',view['prompt'])
        self.assertNotIn('没有命中',view['prompt'])
        self.run.assert_not_called()
        with self.assertRaises(ValueError):self.call('Study',**self.input)
        run=self.call('Study',ticket=view['ticket'],**self.input)['run']
        with self.assertRaises(ValueError):self.call('Study',ticket=view['ticket'],**self.input)
        self.assertEqual(self.run.call_count,1)
        self.assertFalse(desk.journal().mem)
        item=self.call('Read',id=self.a['id'])
        self.assertTrue(item['runs'][0]['current'])
        ref=dict(study.pointer(item),kind='knowledge',run=run['id'])
        m=desk.action(dict(op='propose',scene='review',basis=ref,rule='注意短词',
                           evidence='隔离样本',**{'except':'待复测'}))
        self.assertEqual(desk.journal().assess(m)[0],'候选')
        m=desk.action(dict(op='decide',id=m['id'],rev=m['rev'],status='有效'))
        note=self.call('Experiment',basis=ref,question='检索',plan='固定材料',id=item['id'],rev=item['rev'])
        self.assertEqual(note['topic'],'agents')
        note=review.action(dict(op='reviewSave',scene='review',note=dict(note,body='实测已记录')))
        self.assertEqual(self.call('Read',id=item['id'])['experiments'][0]['body'],'实测已记录')
        basis=review.bind_note(dict(id=note['id'],rev=note['rev'],quote='实测已记录'))
        self.assertTrue(review.current(basis))
        changed=self.update(self.b,state='已撤回')
        self.assertFalse(review.current(basis))
        self.assertEqual(desk.journal().assess(m)[0],'来源待核')
        self.update(changed,state='研读中')
        self.assertFalse(self.call('Read',id=item['id'])['runs'][0]['current'])

    def test_ignored_dependency_keeps_history_but_excludes_reuse(self):
        view=self.call('Preview',**self.input)
        run=self.call('Study',ticket=view['ticket'],**self.input)['run']
        item=self.call('Read',id=self.a['id'])
        ref=dict(study.pointer(item),kind='knowledge',run=run['id'])
        self.call('Experiment',basis=ref,question='检索',plan='固定材料',id=item['id'],rev=item['rev'])
        request=dict(op='reviewList',scene='review')
        self.assertEqual(len(review.action(dict(request,forReuse=True))['notes']),1)
        self.update(self.b,state='已忽略')
        history=self.call('Read',id=item['id'])
        self.assertFalse(history['runs'][0]['current'])
        self.assertFalse(history['experiments'][0]['valid'])
        self.assertEqual(len(review.action(request)['notes']),1)
        self.assertEqual(review.action(dict(request,forReuse=True))['notes'],[])

    def test_ticket_and_late_output(self):
        ticket=self.call('Preview',**self.input)['ticket']
        self.route['info']['model']='changed'
        with self.assertRaises(ValueError):self.call('Study',ticket=ticket,**self.input)
        self.run.assert_not_called()
        ticket=self.call('Preview',**self.input)['ticket']
        def revoke(*args):
            self.update(self.b,state='已撤回')
            return json.dumps(self.answer)
        self.run.side_effect=revoke
        with self.assertRaisesRegex(ValueError,'撤回'):self.call('Study',ticket=ticket,**self.input)
        self.assertNotIn('runs',self.call('Read',id=self.a['id']))

    def test_local_comparison(self):
        snapshot=self.call('Compare',**self.input,decision='待验证',note='检查不同分词器')
        self.assertTrue(snapshot['comparisons'][0]['current'])
        self.assertEqual(len(self.call('List',q='分词器')['rows']),1)
        self.update(self.b,state='已撤回')
        old=self.call('Read',id=self.a['id'])['comparisons'][0]
        self.assertFalse(old['current'])
        self.assertEqual(old['refs'][1]['quote'],'四字搜索')
        self.run.assert_not_called()

    def test_untrusted_output(self):
        for c in [dict(index=4,quote='两字搜索'),dict(index=1,quote='杜撰'),dict(index=2,quote='四字搜索')]:
            self.answer['claims'][0].update(c)
            self.assertIsNone(study.parse(json.dumps(self.answer),self.parts))
        self.run.return_value='缺少引文'
        ticket=self.call('Preview',**self.input)['ticket']
        self.assertTrue(self.call('Study',ticket=ticket,**self.input)['invalid'])
        self.assertNotIn('runs',self.call('Read',id=self.a['id']))

    def test_reject_stale_selection(self):
        self.update(self.b,body='更正',title='实测',coverage='节选')
        with self.assertRaises(ValueError):self.call('Preview',**self.input)
        with self.assertRaises(ValueError):
            self.call('Preview',**dict(self.input,parts=[dict(self.parts[0],quote='')]))
        self.run.assert_not_called()


class Notebook(Store):
    def setUp(self):
        super().setUp()
        self.doc = self.call('Add', title='潮位', body='潮线记录\n第二次高了三厘米。')
        self.request = dict(id=self.doc['id'], rev=self.doc['rev'], version=1,
                            quote='高了三厘米', title='再测一次', topic='reading',
                            body='我的判断还需复查。', reviewAt='2026-12-31')

    def test_annotate_and_recheck(self):
        note = self.call('Note', **self.request)
        self.assertEqual(note['evidence']['line'], 2)
        self.assertEqual(note['reviewAt'], '2026-12-31')
        saved = desk.action(dict(op='reviewSave', scene='review',
                                 note=dict(note, evidence=None, star=True)))
        self.assertEqual(saved['evidence'], note['evidence'])
        basis = review.bind_note(dict(id=saved['id'], rev=2, quote='我的判断'))
        self.assertTrue(review.current(basis))
        self.assertNotIn('高了三厘米', json.dumps(basis, ensure_ascii=False))
        self.assertFalse(desk.journal().mem)
        self.assertFalse(desk.journal().tasks)
        self.update(self.doc, title='修正', body='重新测量', coverage='节选')
        self.assertFalse(review.current(basis))
        with self.assertRaisesRegex(ValueError, '依据已改变'):
            review.bind_note(dict(id=saved['id'], rev=2, quote='我的判断'))
        stale = desk.action(dict(op='reviewList', scene='review'))['notes'][0]
        self.assertFalse(stale['evidenceCurrent'])
        self.assertEqual(stale['evidence'], note['evidence'])
        with self.assertRaises(ValueError):
            self.call('Note', **self.request)

    def test_attach_existing_and_restore(self):
        import restore_backup
        note = desk.action(dict(op='reviewSave', scene='review', note=dict(
            rev=0, title='手记', body='保留我的原话', topic='reading',
            date='2026-12-28', star=False, archived=False)))
        target = dict(id=note['id'], rev=1)
        attached = self.call('Note', target=target, **self.request)
        self.assertEqual(attached['body'], note['body'])
        self.assertEqual(attached['id'], note['id'])
        self.assertGreater(attached['contentRev'], note['contentRev'])
        for rev in (1, 2):
            with self.assertRaises(ValueError):
                self.call('Note', target=dict(target, rev=rev), **self.request)
        path = desk.backup()['path']
        restored = restore_backup.restore(path, desk.DATA.parent/'recovered')
        with patch.object(desk, 'DATA', restored):
            row = desk.action(dict(op='reviewList', scene='review'))['notes'][0]
            self.assertTrue(row.pop('evidenceCurrent'))
            self.assertEqual(row, attached)

    def test_invalid_reference_writes_nothing(self):
        for change in (dict(quote='不存在'), dict(practice=True), dict(offset=0),
                       dict(version=2), dict(reviewAt='2026-02-29')):
            with self.assertRaises(ValueError):
                self.call('Note', **dict(self.request, **change))
        self.assertFalse(desk.action(dict(op='reviewList', scene='review'))['notes'])
