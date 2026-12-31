"""Offline, explicitly saved links between two independently located passages."""
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_library as shelf
import knowledge_study as study
import review
from test_knowledge import Store


def part(row, quote):
    return dict(id=row['id'], rev=row['rev'], quote=quote, offset=lib.version(row)['body'].rindex(quote))


class Bridge(Store):
    question = '分步提示在什么条件下能帮助首次使用者独立完成任务？'
    first = '提供分步提示后，十名新用户中八人独立完成首次导入。'
    second = '讲师逐步演示后，十名学员中五人独立完成首次操作。'
    folder = '入门引导'
    url = 'https://example.org/lesson'
    edits = dict(inference='及时的步骤提示可能降低记忆负担。', counter='学员的既往经验可能不同。',
                 test='在同一批新用户中随机分组，用同一份任务和统一的独立完成标准复测。')

    def setUp(self):
        super().setUp()
        for guard in (patch.object(engine, 'generate', side_effect=AssertionError('offline')),
                      patch('news_sources.download', side_effect=AssertionError('offline'))):
            guard.start()
            self.addCleanup(guard.stop)
        self.a, self.b = self.materials()
        self.parts = [part(self.a, self.first), part(self.b, self.second)]

    def materials(self, practice=False):
        a = self.call('Add', practice=practice, title='导入复测', subject=self.folder,
                      body=self.first+'\n📘 第二次观察\n  '+self.first+'\n未选的内部记录。')
        b = self.call('Add', practice=practice, title='课程回访', subject=self.folder,
                      body='课程结束后复测。\n'+self.second, url=self.url)
        return a, b

    def preview(self, **kw):
        return self.call('Bridge', **dict(dict(question=self.question, parts=self.parts), **kw))

    def save(self, preview, **kw):
        args = dict(question=self.question, parts=self.parts, signature=preview['signature'], confirm=True, **self.edits)
        return self.call('BridgeSave', **dict(args, **kw))['run']

    def test_exact_passages_same_folder_and_explicit_local_save(self):
        preview = self.preview()
        expected = [study.excerpt(row, p['quote'], p['offset']) for row, p in zip((self.a, self.b), self.parts)]
        self.assertEqual(preview['refs'], expected)
        self.assertEqual([r['line'] for r in expected], [3, 2])
        self.assertNotIn('未选的内部记录', str(preview))
        for name in ('mechanism', 'inference', 'counter', 'test', 'signature'):
            self.assertTrue(preview[name].strip())
        self.assertEqual(lib.read(self.a['id']), self.a)
        self.assertEqual(lib.read(self.b['id']), self.b)
        run = self.save(preview)
        self.assertIs(run['bridge'], True)
        self.assertEqual(run['refs'], expected)
        self.assertEqual(run['question'], self.question)
        for name, text in self.edits.items():
            self.assertEqual(run[name], text)
        current = lib.read(self.a['id'])
        self.assertEqual(current['runs'], [run])
        self.assertEqual(study.run_for(current, run['id'], strict=True), run)
        self.assertEqual(lib.read(self.b['id']), self.b)
        self.assertFalse(desk.journal().tasks)
        self.assertFalse(desk.journal().mem)
        with self.assertRaises(ValueError):
            self.save(preview)
        self.assertEqual(lib.read(self.a['id'])['runs'], [run])

    def test_unsupported_mode_never_writes(self):
        preview = self.preview()
        with self.subTest(op='Bridge'), self.assertRaises(ValueError):
            self.preview(mode='unsupported')
        with self.subTest(op='BridgeSave'), self.assertRaises(ValueError):
            self.save(preview, mode='unsupported')
        self.assertEqual(lib.read(self.a['id']), self.a)

    def test_requires_two_distinct_real_passages(self):
        a, b = self.parts
        duplicate = self.call('Add', title='另一来源', subject='另一个目录', body='重复的说明。\n'+self.first)
        other = part(duplicate, self.first)
        for args in (dict(question='  '), dict(parts=[]), dict(parts=[a]),
                     dict(parts=[a, b, other]), dict(parts=[a, part(self.a, '未选的内部记录。')]),
                     dict(parts=[a, other]), dict(parts=[dict(a, offset=False), b]),
                     dict(parts=[a, dict(b, quote='')]), dict(parts=[a, dict(b, quote='并不存在的句子。')]),
                     dict(parts=[dict(a, offset=a['offset']+1), b]), dict(parts=[a, dict(b, offset=-1)]),
                     dict(parts=[a, dict(b, rev=b['rev']+1)])):
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.preview(**args)
        self.assertNotIn('runs', lib.read(self.a['id']))

    def test_no_shared_signal_requires_user_hypothesis_across_folders(self):
        quote = '晴天午后记录到七只白鹭。'
        other = self.call('Add', title='观鸟记录', subject='野外观察', body=quote)
        parts = [self.parts[0], part(other, quote)]
        preview = self.preview(parts=parts)
        self.assertEqual(preview['inference'], '')
        with self.assertRaises(ValueError):
            self.save(preview, parts=parts, inference=preview['inference'])
        hypothesis = '首次观察可能受先前经验影响，需单独记录经验差别。'
        run = self.save(preview, parts=parts, inference=hypothesis)
        self.assertEqual(run['inference'], hypothesis)
        self.assertEqual(run['refs'], preview['refs'])

    def test_signature_pins_question_order_and_exact_occurrence(self):
        preview = self.preview()
        a, b = self.parts
        for invalid in (dict(confirm=False), dict(confirm=1), dict(signature='0'*64),
                        dict(question='另一个问题？'), dict(parts=[b, a]), dict(parts=[dict(a, offset=0), b]),
                        dict(inference=' '), dict(counter=''), dict(test='\n')):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.save(preview, **invalid)
        self.assertEqual(lib.read(self.a['id']), self.a)
        self.assertEqual(lib.read(self.b['id']), self.b)

    def test_same_ids_and_revisions_do_not_transfer_consent_across_zones(self):
        a, b = self.materials(practice=True)
        self.assertEqual(self.parts, [part(a, self.first), part(b, self.second)])
        formal = self.preview()
        practice = self.preview(practice=True)
        self.assertNotEqual(formal['signature'], practice['signature'])
        with self.assertRaises(ValueError):
            self.save(formal, practice=True)
        self.save(practice, practice=True)
        self.assertEqual(lib.read(self.a['id']), self.a)
        self.assertEqual(len(self.call('Read', id=a['id'], practice=True)['runs']), 1)

    def test_secondary_revision_change_requires_new_preview_even_if_text_is_identical(self):
        preview = self.preview()
        changed = self.update(self.b, notes='模拟批注，不是选段。')
        with self.assertRaises(ValueError):
            self.save(preview)
        revised = [self.parts[0], part(changed, self.second)]
        with self.assertRaises(ValueError):
            self.save(preview, parts=revised)
        fresh = self.preview(parts=revised)
        self.assertNotIn('模拟批注', str(fresh))
        self.assertEqual(self.save(fresh, parts=revised)['refs'], fresh['refs'])

    def test_inactive_or_trashed_material_is_rejected_on_either_side(self):
        preview = self.preview()
        ignored = self.update(self.a, state='已忽略')
        with self.assertRaises(ValueError):
            self.preview(parts=[part(ignored, self.first), self.parts[1]])
        active = self.update(ignored, state='研读中')
        withdrawn = self.update(self.b, state='已撤回')
        with self.assertRaises(ValueError):
            self.preview(parts=[part(active, self.first), part(withdrawn, self.second)])
        restored = self.update(withdrawn, state='研读中')
        targets = [dict(id=restored['id'], rev=restored['rev'], folder=self.folder)]
        self.call('Delete', targets=targets, token=self.call('DeletePlan', targets=targets)['token'])
        with self.assertRaises(ValueError):
            self.preview(parts=[part(active, self.first), part(lib.read(restored['id']), self.second)])
        with self.assertRaises(ValueError):
            self.save(preview)
        self.assertNotIn('runs', lib.read(self.a['id']))

    def test_pending_ancestor_invalidates_preview_even_if_both_selected_revs_are_current(self):
        with lib.writing():
            report = shelf.report(dict(folder=self.folder, title='课程汇总', body=self.second+' [1]',
                                       sources=[shelf.citation(self.b)]), 'offline')
        parts = [self.parts[0], part(report, self.second)]
        preview = self.preview(parts=parts)
        self.call('Add', url=self.url, body='更正后的课程观察。')
        with self.assertRaises(ValueError):
            self.preview(parts=parts)
        with self.assertRaises(ValueError):
            self.save(preview, parts=parts)
        self.assertNotIn('runs', lib.read(self.a['id']))

    def test_secondary_source_controls_run_and_approved_memory_lifetime(self):
        run = self.save(self.preview())
        source = lib.read(self.a['id'])
        ref = dict(study.pointer(source), kind='knowledge', run=run['id'])
        basis = study.bind(ref, strict=True)
        self.assertTrue(study.current(basis, strict=True))
        m = desk.action(dict(op='propose', scene='review', basis=ref, rule='同一批新用户随机分组复测。',
                             evidence='本地对照样例', **{'except': '任务不同则重新设计。'}))
        self.assertEqual(desk.journal().assess(m)[0], '候选')
        m = desk.action(dict(op='decide', id=m['id'], rev=m['rev'], status='有效'))
        pending = self.call('Add', url=self.url, body='更正为四名学员独立完成。')
        with self.assertRaises(ValueError):
            self.preview(parts=[part(source, self.first), part(pending, self.second)])
        with self.assertRaises(ValueError):
            study.run_for(source, run['id'], strict=True)
        with self.assertRaises(ValueError):
            study.run_for(source, run['id'])
        self.assertFalse(review.current(basis, strict=True))
        self.assertEqual(desk.journal().assess(m)[0], '来源待核')
        kept = self.update(pending, keepCurrent=2)
        self.assertTrue(study.current(basis, strict=True))
        self.assertEqual(desk.journal().assess(m)[0], '有效')
        switched = self.update(kept, use=2)
        with self.assertRaises(ValueError):
            study.current(basis, strict=True)
        self.assertFalse(review.current(basis, strict=True))
        self.assertEqual(desk.journal().assess(m)[0], '来源待核')
        self.update(switched, use=1)
        self.assertFalse(review.current(basis, strict=True))
        self.assertEqual(desk.journal().assess(m)[0], '来源待核')
        self.assertEqual(lib.read(self.a['id'])['runs'], [run])


class ApplyBridge(Store):
    def setUp(self):
        super().setUp()
        self.a=self.call('Add',title='助手的回忆机制',body='资料变化后先核对旧结论。\n其他资料。')
        self.a=self.update(self.a,notes='不外发的批注')
        self.b=self.call('Add',title='访谈纪要',url='https://example.org/notes',body='用户改口后暂停旧推荐。')
        self.data=dict(question='怎样防止沿用旧偏好？',parts=[part(self.a,'资料变化后先核对旧结论。'),part(self.b,'用户改口后暂停旧推荐。')])
        self.preview=self.call('Bridge',**self.data)
        self.request=dict(self.data,signature=self.preview['signature'])
        self.route=dict(info=dict(configured=True,model='fixture'))
        guard=patch.object(engine,'profile',return_value=(self.route,'offline'))
        guard.start()
        self.addCleanup(guard.stop)

    def test_model_receives_only_selected_evidence_with_an_explicit_ticket(self):
        import json
        self.assertIn('复核',self.preview['test'])
        req=dict(self.request,bridge=True,id=self.a['id'],rev=self.a['rev'])
        answer=dict(inference='检查旧版本',counter='断网',test='重放')
        answer['claims']=[dict(index=i,quote=p['quote'],claim='表述',limit='边界') for i,p in enumerate(req['parts'],1)]
        with patch.object(engine,'run',return_value=json.dumps(answer)) as run:
            p=self.call('Preview',**req)
            self.assertNotIn('不外发的批注',p['prompt'])
            self.assertNotIn('其他资料',p['prompt'])
            self.assertIn('竞争解释',p['prompt'])
            run.assert_not_called()
            with self.assertRaises(ValueError):self.call('Study',**req)
            run.assert_not_called()
            saved=self.call('Study',ticket=p['ticket'],**req)['run']
            self.assertTrue(saved['bridge'])
            self.assertEqual(saved['refs'],self.preview['refs'])
            with self.assertRaises(ValueError):self.call('Study',ticket=p['ticket'],**req)
            self.assertEqual(run.call_count,1)

    def test_model_cannot_invent_quotes_or_save_after_secondary_source_changes(self):
        import json
        req=dict(self.request,bridge=True,id=self.a['id'],rev=self.a['rev'])
        answer=dict(inference='检查旧版本',counter='断网',test='重放',
                    claims=[dict(index=i,quote='虚构引文',claim='表述',limit='边界') for i in (1,2)])
        with patch.object(engine,'run',return_value=json.dumps(answer)):
            self.assertTrue(self.call('Study',ticket=self.call('Preview',**req)['ticket'],**req)['invalid'])
        def change(*args,**kwargs):
            self.update(self.b,state='已撤回')
            return json.dumps(answer)
        with patch.object(engine,'run',side_effect=change):
            with self.assertRaises(ValueError):
                self.call('Study',ticket=self.call('Preview',**req)['ticket'],**req)
        self.assertFalse(lib.read(self.a['id']).get('runs'))

    def test_task_rechecks_both_sources_during_save_and_before_reuse(self):
        draft=self.preview
        run=self.call('BridgeSave',**self.request,confirm=True,inference=draft['inference'],counter=draft['counter'],test=draft['test'])['run']
        a=lib.read(self.a['id'])
        def preview(title):
            return self.call('OutcomePreview',id=a['id'],version=a['version'],rev=a['rev'],practice=False,
                         run=run['id'],target='task',values=dict(title=title,next=draft['test']))['ticket']
        def save(ticket):
            return self.call('OutcomeSave',practice=False,ticket=ticket,confirmed=True)
        task=desk.read('任务',save(preview('重放确认'))['id'])
        self.assertEqual(task['sourceQuestion'],draft['question'])
        self.assertIn('访谈纪要',task['basis']['quote'])
        self.assertFalse(desk.journal().problem(task,strict=True))
        pending=preview('第二次重放')
        newer=self.call('Add',url='https://example.org/notes',body='用户不再改口。')
        with self.assertRaises(ValueError):save(pending)
        self.assertTrue(desk.journal().problem(task,strict=True))
        self.assertFalse(self.call('Read',id=a['id'])['runs'][0]['current'])
        self.update(newer,keepCurrent=2)
        self.assertFalse(desk.journal().problem(task,strict=True))
