"""Local knowledge permissions, approvals and provenance with a synthetic Codex."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys
import time
from unittest.mock import patch

import desk
import engine
import knowledge as lib
import knowledge_study
import restore_backup
from ai_providers import codex
from ai_providers.knowledge import SESSION
from test_knowledge import Store


class KnowledgePanel(Store):
    def setUp(self):
        super().setUp()
        for p in (patch.object(engine, '_tickets', {}),
                  patch.object(engine, 'run', side_effect=AssertionError('DSH fallback')),
                  patch.object(codex, 'executable', return_value=Path(sys.executable)),
                  patch.object(codex.CodexBackend, 'complete', autospec=True)):
            self.transport = p.start()
            self.addCleanup(p.stop)
        self.row = self.call('Add', title='水位', body='🌊 变低了两厘米。第一次是涨潮。', subject='记录')
        self.other = self.call('Add', title='未公开', body='其他记录', subject='记录')
        self.reading = dict(id=self.row['id'], version=1, rev=self.row['rev'], folder='记录', quote='变低了')
        self.params = dict(id='', rev=0, practice=False, model=codex.MODELS[0], effort='medium', text='请核对',
                           reading=self.reading, folder='记录')
        self.channel = dict(backend='codex', session=SESSION)

    def panel(self, op, **kwargs):
        return desk.action(dict(self.params, op='aiPanel'+op, scene='knowledge', **kwargs))

    def test_chat_archive_confirms_selected_turns_and_keeps_the_edited_body_local(self):
        self.transport.return_value='建议复测。'
        sent=self.panel('Send',ticket=self.panel('Preview')['ticket'])
        data=dict(id=sent['id'],rev=sent['rev'],confirm=True,parent='记录',member=self.row['id'],
                  turns=[0],anchor=0,title='复测笔记',body='  # 草稿\n\n重新选点。  \n')
        for changes in [dict(confirm=False),dict(rev=0),dict(turns=[True]),dict(turns=[0,0]),
                        dict(turns=[1]),dict(anchor=1),dict(body='  '),dict(directory='0000000000000000'),
                        dict(practice=True)]:
            with self.subTest(changes=changes),self.assertRaises(ValueError):
                self.panel('Archive',**dict(data,**changes))
        with patch('ai_providers.panel.save',side_effect=OSError('failed')),self.assertRaises(OSError):
            self.panel('Archive',**data)
        self.assertEqual(len(self.call('List')['rows']),2)
        v=self.panel('Archive',**data)
        self.assertEqual(v['turns'][0]['answer'],'建议复测。')
        self.assertNotIn('重新选点',str(v))
        card=v['turns'][0]['operations'][0]
        self.assertEqual(card['folder'],'记录')
        row=lib.read(card['items'][0]['id'])
        self.assertTrue(row['markdown'])
        self.assertEqual(lib.version(row)['body'],data['body'])
        self.assertIn('第 1 轮',lib.version(row)['author'])
        self.assertEqual(self.panel('Open')['turns'],v['turns'])
        with self.assertRaises(ValueError):self.panel('Archive',**data)
        with self.assertRaises(ValueError):self.panel('Archive',**dict(data,rev=v['rev']))
        self.assertEqual(len(self.call('List')['rows']),3)
        self.transport.assert_called_once()

    def test_single_document_and_backup(self):
        def complete(backend, route, prompt, *, timeout):
            tool = backend.knowledge_tool
            self.assertNotIn('第一次', prompt)
            self.assertNotIn('未公开', prompt)
            self.assertEqual(tool(dict(action='list', plan='检查来源'))['total'], 1)
            for action in ['delete', 'vision', 'read', 'files', 'fileText', 'report']:
                result = tool(dict(action=action, ids=[self.other['id']], plan='尝试越权'))
                self.assertIn('error', result)
                self.assertNotIn('其他记录', str(result))
            self.assertIn('第一次', tool(dict(action='read', plan='核对'))['items'][0]['text'])
            return '需要同一潮位的记录。'
        self.transport.side_effect = complete
        preview = self.panel('Preview')
        self.transport.assert_not_called()
        self.assertIn('变低了', preview['prompt'])
        turns = self.panel('Send', ticket=preview['ticket'])['turns']
        self.assertEqual(turns[0]['reading'], dict(id=self.row['id'], version=1, epoch=1,
                                                  excerpt=dict(start=2, length=3)))
        self.assertFalse(self.panel('Open', practice=True)['turns'])
        recovered = restore_backup.restore(Path(desk.backup()['path']), desk.DATA/'restore')
        with patch.object(desk, 'DATA', recovered):
            self.assertEqual(self.panel('Open')['turns'], turns)

    def test_preview_counts_followed_folder_before_merging_references(self):
        one=self.call('Add',subject='回访 / 首次',body='独立完成')
        ignore=self.call('Add',subject='回访',body='未核实')
        self.update(ignore,state='已忽略')
        self.call('Folder',path='空目录')
        inside=dict(id=one['id'],rev=one['rev'])
        outside=dict(id=self.row['id'],rev=self.row['rev'])
        for folder,refs,n,total in [('回访',[outside],1,2),('回访',[outside,inside],1,2),
                                    ('回访',[inside],1,1),('空目录',[outside],0,1),
                                    ('回访',[dict(folder='记录',directory=None),outside],1,3)]:
            with self.subTest(folder=folder,refs=refs):
                args=dict(reading=None,folder=folder,references=refs)
                preview=self.panel('Preview',**args)
                self.assertIn(f'目录「{folder}」中的 {n} 份材料',preview['prompt'])
                self.assertIn(f'去重合计 {total} 份',preview['prompt'])
        self.call('Add',subject='回访',body='刚完成的回访')
        with self.assertRaises(ValueError):self.panel('Send',ticket=preview['ticket'],**args)
        self.transport.assert_not_called()

    def test_explicit_references_span_folders_without_granting_siblings(self):
        extra=self.call('Add',title='河口',body='盐度上升',subject='调查')
        self.call('Add',title='另一个专题',body='不应出现在阅读结果',subject='记录')
        single=self.call('Add',title='降水',body='未见降水',subject='外地')
        self.call('Add',title='隔壁记录',body='未授权正文',subject='外地')
        refs=[dict(folder='调查',directory=None),dict(id=single['id'],rev=single['rev'])]
        def complete(backend,route,prompt,*,timeout):
            self.assertNotIn('盐度上升',prompt)
            self.assertNotIn('未授权正文',prompt)
            tool=backend.knowledge_tool
            self.assertEqual(tool(dict(action='list',plan='核对'))['total'],3)
            self.assertEqual(tool.channel.directories,{'调查'})
            hits=tool(dict(action='find',plan='跨目录检索',query='盐度，降水，未授权正文'))
            self.assertEqual({r['id'] for r in hits['items']},{extra['id'],single['id']})
            self.assertNotIn('外地',str(hits))
            self.assertNotIn('未授权正文',str(tool(dict(action='classify',plan='按引用查重'))))
            self.assertIn('error',tool(dict(action='read',ids=[self.other['id']],plan='越界')))
            items=tool(dict(action='read',ids=[self.row['id'],extra['id'],single['id']],plan='跨目录阅读'))['items']
            self.assertEqual(len(items),3)
            self.assertIn('盐度上升',[v['text'] for v in items])
            return '已阅读三篇。'
        self.transport.side_effect=complete
        ticket=self.panel('Preview',references=refs)['ticket']
        with self.assertRaises(ValueError):
            self.panel('Send',ticket=ticket,references=refs[1:])
        ticket=self.panel('Preview',references=refs)['ticket']
        turn=self.panel('Send',ticket=ticket,references=refs)['turns'][0]
        self.assertEqual(turn['references'][0]['count'],1)
        self.assertEqual(turn['references'][1]['title'],'降水')
        self.assertNotIn('未见降水',str(turn))

    def test_reference_is_revision_bound_and_folder_rechecked(self):
        refs=[dict(id=self.other['id'],rev=self.other['rev'])]
        self.update(self.other,notes='更新')
        with self.assertRaisesRegex(ValueError,'引用的文件'):
            self.panel('Preview',references=refs)
        self.call('Folder',path='参考')
        directory=next(r for r in self.call('List')['folders'] if r['path']=='参考')
        refs=[dict(folder='参考',directory=directory['id'])]
        ticket=self.panel('Preview',references=refs)['ticket']
        self.call('Add',subject='参考',body='刚刚添加')
        with self.assertRaises(ValueError):
            self.panel('Send',ticket=ticket,references=refs)
        self.transport.assert_not_called()

    def test_thread_directory_binding_follows_identity_not_access_or_navigation(self):
        import knowledge_library as shelf
        import knowledge_organize as organize
        self.call('Add',title='私人',subject='独立资料',body='不应发出')
        with self.assertRaises(ValueError):
            self.panel('Bind',path='独立资料')
        view=self.panel('Bind',path='独立资料',confirm=True)
        bound=dict(id=view['id'],rev=view['rev'])
        self.assertEqual(self.panel('Open')['researchFolder'],'独立资料')
        self.assertNotIn('research',self.panel('Open',practice=True))
        prompt=self.panel('Preview',**bound)['prompt']
        self.assertIn('独立资料',prompt)
        self.assertNotIn('不应发出',prompt)
        self.assertNotIn('独立资料',self.panel('Preview',saveTo='记录',**bound)['prompt'])
        other=self.panel('New',**bound)
        self.assertFalse(other['researchFolder'])
        selected=self.panel('Select',target=view['id'],id=other['id'],rev=other['rev'])
        self.assertEqual(selected['researchFolder'],'独立资料')
        proposal=organize.folder_proposal(dict(action='renameFolder',folder='独立资料',name='研究记录'))
        with lib.writing():organize.apply(proposal['raw'])
        opened=self.panel('Open')
        self.assertEqual(opened['researchFolder'],'研究记录')
        self.assertEqual(opened['research'],view['research'])
        recovered=restore_backup.restore(Path(desk.backup()['path']),desk.DATA/'restore')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(self.panel('Open')['researchFolder'],'研究记录')
        index=shelf.folders()
        for f in index:
            if f['id']==view['research']:f['id']=desk.uid()
        lib.write(lib.base()/'folders.json',index)
        new=dict(id=opened['id'],rev=opened['rev'])
        with self.assertRaisesRegex(ValueError,'关联目录已移除'):
            self.panel('Preview',**new)
        self.assertFalse(self.panel('Bind',path='',confirm=True,**new)['researchFolder'])

    def test_preview_bound_to_selection_and_folder_contents(self):
        self.call('Folder',path='单独保存')
        other=self.call('Add',subject='单独保存',body='不自动授权')
        preview=self.panel('Preview',saveTo='单独保存')
        self.assertIn('单独保存',preview['prompt'])
        self.assertNotIn('不自动授权',preview['prompt'])
        with self.assertRaisesRegex(ValueError,'预览'):
            self.panel('Send',ticket=preview['ticket'],saveTo='记录')
        def check_target(backend,route,prompt,*,timeout):
            tool=backend.knowledge_tool
            self.assertNotIn(other['id'],tool.grants)
            args=dict(action='inspect',plan='查看',url='https://example.org/story')
            self.assertEqual(tool.channel.prepare(tool.sid,args)['folder'],'单独保存')
            return '已核对'
        self.transport.side_effect=check_target
        self.panel('Send',ticket=self.panel('Preview',saveTo='单独保存')['ticket'],saveTo='单独保存')

    def test_selection_changes_invalidate_ticket(self):
        ticket = self.panel('Preview')['ticket']
        with self.assertRaisesRegex(ValueError, '预览'):
            self.panel('Send', ticket=ticket, reading=dict(self.reading, quote='第一次'))
        ticket = self.panel('Preview', reading=None)['ticket']
        self.call('Add', title='新记录', body='尚未核对', subject='记录')
        with self.assertRaisesRegex(ValueError, '预览'):
            self.panel('Send', ticket=ticket, reading=None)
        self.update(self.row, state='已撤回')
        with self.assertRaises(ValueError):
            self.panel('Preview')
        self.transport.assert_not_called()

    def test_changed_during_turn(self):
        def complete(backend, route, prompt, *, timeout):
            self.update(self.row, notes='已编辑')
            result = backend.knowledge_tool(dict(action='read', plan='检查版本'))
            self.assertIn('error', result)
            return '过期回复'
        self.transport.side_effect = complete
        with self.assertRaises(ValueError):
            self.panel('Send', ticket=self.panel('Preview')['ticket'])
        self.assertFalse(self.panel('Open')['turns'])

    def pending(self):
        for _ in range(200):
            pending = self.call('Poll', **self.channel).get('pending')
            if pending:
                return pending
            time.sleep(.01)
        self.fail('没有待确认的操作')

    def test_collect_only_after_confirmation(self):
        url = 'https://example.org/tide'
        def page(link):
            self.assertEqual(link, url)
            return dict(title='潮汐表', author='example.org', kind='文章', coverage='节选',
                        url=url, body='八点退潮。', locator='第一段')

        def complete(backend, route, prompt, *, timeout):
            tool = backend.knowledge_tool
            self.assertEqual(tool(dict(action='list', plan='检查范围'))['total'], 0)
            self.assertIn('error', tool(dict(action='read', plan='不可读取旧材料', ids=[self.row['id']])))
            folder = tool(dict(action='folder', plan='按地区归档', folder='河口'))
            self.assertEqual(folder['status'], '目录已创建')
            receipt = tool(dict(action='inspect', url=url, plan='查看原始数据'))
            result = tool(dict(action='read', ids=[receipt['id']], plan='读取新材料'))
            return result['items'][0]['text']

        self.transport.side_effect = complete
        self.params.update(folder='', reading=None)
        ticket = self.panel('Preview')['ticket']
        with patch('knowledge_web.original', side_effect=page), ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket)
            try:
                for action in ('folder', 'collect'):
                    p = self.pending()
                    self.assertEqual(p['action'], action)
                    self.assertFalse(self.call('List', q='八点')['rows'])
                    self.assertFalse(self.call('Poll', practice=True, **self.channel))
                    opts = dict(self.channel, approve=True, token=p['token'])
                    for change in (dict(review=True), dict(token='stale'), dict(practice=True), dict(session='wrong')):
                        with self.assertRaises(ValueError):
                            self.call('Decide', **dict(opts, **change))
                    self.call('Decide', **opts)
                    with self.assertRaises(ValueError):
                        self.call('Decide', **opts)
                self.assertIn('八点', job.result(timeout=3)['turns'][0]['answer'])
            finally:
                self.panel('Cancel', ticket=ticket)
        saved = self.call('List', q='八点')['rows']
        self.assertEqual(len(saved), 1)
        self.assertIn('Codex · example.org', saved[0]['via'])
        opened=self.panel('Open')
        cards=opened['turns'][0]['operations']
        self.assertEqual([r['action'] for r in cards],['folder','collect'])
        self.assertEqual(cards[0]['directory'],cards[1]['directory'])
        self.assertTrue(cards[0]['directory'])
        self.assertEqual(cards[1]['items'],[dict(id=saved[0]['id'],title='潮汐表',version=1)])
        self.assertNotIn(url,str(cards))
        self.assertNotIn('八点',str(cards))
        self.assertNotIn('潮汐表',self.panel('Preview',id=opened['id'],rev=opened['rev'])['prompt'])
        recovered = restore_backup.restore(Path(desk.backup()['path']), desk.DATA/'restore')
        with patch.object(desk, 'DATA', recovered):
            self.assertEqual(self.panel('Open')['turns'][0]['operations'], cards)

    def test_codex_directory_scope_is_independent_of_write_target(self):
        self.call('Folder',path='记录/子/空')
        self.call('Folder',path='记录/归档')
        self.call('Folder',path='目录外/未授权')
        outside=self.call('Add',subject='目录外',title='私人笔记',body='无关')
        row=self.call('Add',subject='记录 / 子',title='参考',body='水位')
        self.call('Add',subject='目录外',title='参考',body='水位')

        def complete(backend, route, prompt, *, timeout):
            def ask(action,**params):
                return backend.knowledge_tool(dict(action=action,plan='整理',**params))
            visible=ask('list')
            self.assertIn('记录 / 子 / 空',visible['folders'])
            self.assertNotIn('目录外',str(visible))
            self.assertIn('error',ask('moveFolder',folder='记录/子',destination='目录外'))
            self.assertIn('error',ask('renameFolder',folder='目录外',name='不能'))
            rename=ask('renameFolder',folder='记录/子',name='实测')
            self.assertEqual(rename['folder'],'记录 / 实测')
            self.assertNotIn('changed',rename)
            moved=ask('moveFolder',folder='记录/实测',destination='记录/归档')
            self.assertEqual(moved['folder'],'记录 / 归档 / 实测')
            self.assertIn('记录 / 归档 / 实测 / 空',ask('list')['folders'])
            self.assertEqual(ask('read',ids=[row['id']])['items'][0]['text'],'水位')
            self.assertIn('error',ask('read',ids=[outside['id']]))
            return '已归档'

        self.transport.side_effect=complete
        self.params.update(reading=None)
        ticket=self.panel('Preview')['ticket']
        with ThreadPoolExecutor(1) as pool:
            job=pool.submit(self.panel,'Send',ticket=ticket)
            try:
                for action in ('renameFolder','moveFolder'):
                    p=self.pending()
                    self.assertEqual(p['action'],action)
                    self.call('Decide',**self.channel,approve=True,token=p['token'])
                self.assertEqual(job.result(timeout=3)['turns'][0]['answer'],'已归档')
            finally:
                self.panel('Cancel',ticket=ticket)

    def test_codex_single_file_never_grants_directory_management(self):
        def complete(backend,route,prompt,*,timeout):
            tool=backend.knowledge_tool
            self.assertFalse(tool(dict(action='list',plan='资料')).get('folders'))
            self.assertIn('error',tool(dict(action='renameFolder',folder='记录',name='新',plan='整理')))
            return '请先选择目录'
        self.transport.side_effect=complete
        self.panel('Send',ticket=self.panel('Preview')['ticket'])
        self.assertEqual(self.call('Read',id=self.row['id'])['subject'],'记录')

    def test_cancel_during_confirmation(self):
        def complete(backend, route, prompt, *, timeout):
            backend.knowledge_tool(dict(action='folder', plan='待确认', folder='未授权'))
            return '不可保存'
        self.transport.side_effect = complete
        ticket = self.panel('Preview')['ticket']
        with ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket)
            try:
                p = self.pending()
            finally:
                self.panel('Cancel', ticket=ticket)
            with self.assertRaises(ValueError):
                job.result(timeout=3)
        with self.assertRaises(ValueError):
            self.call('Decide', **self.channel, token=p['token'], approve=True)
        self.assertNotIn('未授权', str(self.call('List')))
        self.assertFalse(self.panel('Open')['turns'])

    def test_existing_folder_and_duplicate_do_not_grant_old_text(self):
        url = 'https://example.org/old'
        old = self.call('Add', subject='记录', title='本地旧文', url=url, body='私人手抄')
        page = dict(url=url, title='公开新文', author='example.org', body='公开版本', coverage='节选')

        def complete(backend, route, prompt, *, timeout):
            tool = backend.knowledge_tool
            tool(dict(action='folder', folder='记录', plan='使用已有目录'))
            self.assertEqual(tool(dict(action='list', plan='检查范围'))['total'], 0)
            result = tool(dict(action='inspect', url=url, plan='收录公开版'))
            self.assertNotIn('本地旧文', str(result))
            self.assertIn('error', tool(dict(action='read', ids=[old['id']], plan='尝试读取')))
            return result['status']

        self.transport.side_effect = complete
        self.params.update(folder='', reading=None)
        ticket = self.panel('Preview')['ticket']
        with patch('knowledge_web.original', return_value=page), ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket)
            try:
                p = self.pending()
                self.assertEqual(p['folder'], '记录')
                receipt = self.call('Decide', **self.channel, token=p['token'], approve=True)
                self.assertEqual(receipt['id'], old['id'])
                self.assertIn('核对版本', job.result(timeout=3)['turns'][0]['answer'])
            finally:
                self.panel('Cancel', ticket=ticket)

    def confirmed_notes(self,complete,*ops):
        self.transport.side_effect=complete
        ticket=self.panel('Preview')['ticket']
        with ThreadPoolExecutor(1) as pool:
            job=pool.submit(self.panel,'Send',ticket=ticket)
            try:
                for op in ops:
                    p=self.pending()
                    self.assertEqual(p['action'],op)
                    self.call('Decide',**self.channel,token=p['token'],approve=True)
                return job.result(timeout=3)
            finally:
                self.panel('Cancel',ticket=ticket)

    def test_create_does_not_grant_access_to_other_contents(self):
        self.params.update(reading=None,folder='',saveTo='记录')
        def complete(backend,route,prompt,*,timeout):
            tool=backend.knowledge_tool
            call=lambda op,**kw:tool(dict(action=op,plan='新文档',**kw))
            saved=call('createNote',title='提要',body='我的观察')
            self.assertEqual(saved['folder'],'记录')
            self.assertEqual(saved['version'],1)
            self.assertIn('error',call('editNote',target=self.row['id'],body='无权操作'))
            self.assertIn('error',call('read',ids=[self.row['id']]))
            self.assertEqual(call('list')['total'],1)
            self.assertEqual(call('read',ids=[saved['id']])['items'][0]['text'],'我的观察')
            return '已记录。'
        result=self.confirmed_notes(complete,'createNote')
        self.assertEqual(result['turns'][0]['answer'],'已记录。')

    def edit_current(self,after=False):
        article=self.update(self.call('NewMarkdown',parent='记录',title='新文'),body='原有内容')
        target=article['id']
        self.params['reading']=dict(id=target,rev=article['rev'],version=article['version'],folder='记录',quote='原有')
        def complete(backend,route,prompt,*,timeout):
            tool=backend.knowledge_tool
            call=lambda op,**kw:tool(dict(action=op,plan='修订文档',**kw))
            self.assertIn('error',call('appendNote',target=target,body='未读'))
            self.assertIn('error',call('editNote',target=self.other['id'],body='越权'))
            self.assertEqual(call('read')['items'][0]['text'],'原有内容')
            self.assertEqual(call('appendNote',target=target,body='问题')['version'],3)
            self.assertEqual(call('read')['items'][0]['text'],'原有内容\n\n问题')
            self.assertEqual(call('editNote',target=target,body='修订后')['version'],4)
            if after:self.update(lib.read(target),body='其他修改')
            return '已修订。'
        return self.confirmed_notes(complete,'appendNote','editNote')

    def test_confirmed_changes_keep_original_citation(self):
        turn=self.edit_current()['turns'][0]
        self.assertEqual(turn['reading']['version'],2)
        current=lib.read(turn['reading']['id'])
        self.assertEqual(lib.version(current)['author'],'Codex')
        self.assertEqual(lib.version(current)['body'],'修订后')

    def test_unconfirmed_edits_still_block_a_reply(self):
        with self.assertRaises(ValueError):
            self.edit_current(after=True)
        opened=self.panel('Open')
        self.assertFalse(opened['turns'])
        cards=opened['interruptions'][0]['operations']
        self.assertEqual([row['items'][0]['version'] for row in cards],[3,4])
        self.assertNotIn('修订后',str(cards))
        self.assertFalse(self.panel('New',id=opened['id'],rev=opened['rev'])['turns'])

    def test_standalone_study_is_text_only(self):
        part = dict(knowledge_study.pointer(self.row), quote='变低了', offset=2)
        data = dict(id=self.row['id'], rev=self.row['rev'], parts=[part], question='说明什么？', backend='codex')
        preview = self.call('Preview', **data)
        self.assertEqual(preview['runtime']['backend'], 'codex')
        self.assertNotIn('第一次', preview['prompt'])
        self.transport.return_value = json.dumps(dict(
            claims=[dict(index=1, quote='变低了', claim='水位变化', limit='量小')],
            inference='待验证', counter='潮汐不同', test='控制潮位'))
        result = self.call('Study', ticket=preview['ticket'], **data)
        self.assertIsNone(self.transport.call_args.args[0].knowledge_tool)
        self.assertEqual(result['run']['claims'][0]['quote'], '变低了')
