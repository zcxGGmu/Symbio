"""Exercise the shared knowledge panel with a synthetic DSH and real approval channel."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import desk
import engine
import knowledge_audit
import knowledge_lens
from ai_providers import dsh, knowledge
from test_knowledge import Store


class DshKnowledge(Store):
    def setUp(self):
        super().setUp()
        self.row = self.call('Add', title='观测', body='岸边水位变化了两厘米。', subject='记录')
        self.reading = dict(id=self.row['id'], rev=self.row['rev'], version=1, folder='记录')
        self.params = dict(id='', rev=0, practice=False, model='local-test', effort='default',
                           backend='dsh', folder='记录', text='请核对原文。')
        route = dict(backend='dsh', knowledge=True, info=dict(model='local-test', backend='dsh'))
        self.real_stream = dsh.stream
        for p in (patch.object(engine, '_tickets', {}),
                  patch.object(dsh, 'resolve', return_value=(route, '合成测试')),
                  patch.object(engine, 'headless_command', return_value=(['test', '-'], {})),
                  patch.object(dsh, 'stream')):
            self.stream = p.start()
            self.addCleanup(p.stop)

    def panel(self, op, **kwargs):
        return desk.action(dict(self.params, op='aiPanel'+op, scene='knowledge', **kwargs))

    def pending(self):
        for _ in range(220):
            p = self.call('Poll', session=knowledge.DSH_SESSION, folder='导航已切换').get('pending')
            if p:
                return p['token']
            time.sleep(.01)
        self.fail('没有待确认的知识操作')

    def test_explicit_material_can_be_read_across_folders(self):
        row=self.call('Add',subject='归档',title='测绘',body='图例')
        data=dict(self.params,reading=self.reading,references=[dict(id=row['id'],rev=row['rev'])])
        scope,notice=knowledge.dsh_scope(data)
        self.assertIn('测绘',notice)
        self.assertNotIn('图例',notice)
        tool=knowledge.DshKnowledgeTool(scope,threading.Event(),data)
        with tempfile.TemporaryDirectory() as tmp:
            signal=Path(tmp)/'signal'
            signal.touch()
            result=tool.channel.request(tool.sid,dict(action='read',plan='核对',ids=[self.row['id'],row['id']]),signal)
            self.assertEqual({v['text'] for v in result['items']},{'图例','岸边水位变化了两厘米。'})

    def test_selection_is_bound_and_cited(self):
        reading = dict(self.reading, quote='水位变化')
        preview = self.panel('Preview', reading=reading)
        self.assertIn('水位变化', preview['prompt'])
        self.assertNotIn('两厘米', preview['prompt'])
        with self.assertRaisesRegex(ValueError, '预览'):
            self.panel('Send', ticket=preview['ticket'], reading=dict(reading, quote='两厘米'))
        self.stream.assert_not_called()
        self.stream.return_value = '请留意观测时点。'
        turns = self.panel('Send', ticket=self.panel('Preview', reading=reading)['ticket'],
                           reading=reading)['turns']
        self.assertEqual(turns[0]['backend'], 'dsh')
        self.assertEqual(turns[0]['reading']['excerpt'], dict(start=2, length=4))
        self.assertFalse(self.panel('Open', practice=True)['turns'])

    def test_region_only_after_confirmation_and_images_not_stored(self):
        area = dict(key='a'*36, box=[.1, .2, .7, .9], caption='水位')
        images = [b'\xff\xd8\xff'+label+b'\xff\xd9' for label in (b'full', b'crop')]
        frames = ['data:image/jpeg;base64,'+base64.b64encode(b).decode() for b in images]
        self.params.update(reading=dict(self.reading, region=area), frames=frames)
        self.stream.return_value = '已核对图例。'
        with patch.object(knowledge_lens, 'observe_region', return_value={'local': '刻度在左侧'}) as see:
            preview = self.panel('Preview')
            self.assertNotIn('base64', str(preview))
            self.assertNotIn('imageRequest', str(preview))
            with self.assertRaisesRegex(ValueError, '预览'):
                self.panel('Send', frames=frames[::-1], ticket=preview['ticket'])
            see.assert_not_called()
            ticket = self.panel('Preview')['ticket']
            result = self.panel('Send', ticket=ticket)
            self.assertEqual(see.call_args.args[2], images)
            self.assertIn('刻度在左侧', self.stream.call_args.args[3])
            self.assertNotIn('base64', str(result))
            self.assertNotIn('base64', self.stream.call_args.args[3])
            self.assertNotIn('imageRequest', self.stream.call_args.args[3])

    def approved_turn(self, *actions, edit=None):
        from ai_providers import panel
        uid = self.row['id']

        def answer(command, env, work, prompt, cancel, progress, *, timeout):
            with desk.LOCK:
                tool = panel.RUNNING[panel.folder('knowledge')]['tool']
            signal = work / 'mock'
            signal.touch()
            if edit == 'before':
                self.update(self.row, notes='其他窗口已编辑')
            for action in actions:
                tool.channel.request(tool.sid, dict(plan='核对修改', **action), signal)
            if edit == 'after':
                self.update(self.call('Read', id=uid), notes='其他窗口已编辑')
            return '已经处理。'

        self.stream.side_effect = answer
        reading = dict(self.reading, quote='水位变化')
        ticket = self.panel('Preview', reading=reading)['ticket']
        with patch('knowledge_assets.schedule'), ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket, reading=reading)
            try:
                for _ in actions:
                    self.call('Decide', session=knowledge.DSH_SESSION, token=self.pending(), approve=True)
                return job.result(timeout=3)
            finally:
                self.panel('Cancel', ticket=ticket)

    def test_plan_confirmation_keeps_current_reading_and_never_launches_it(self):
        result=self.approved_turn(dict(action='planResearch',folder='Agent / 长期记忆',title='记忆机制',
            body='比较冲突处理',steps=[dict(source='papers:memory',sub='检索'),dict(source='code:memory')]))
        turn=result['turns'][0]
        self.assertEqual(turn['reading']['id'],self.row['id'])
        receipt=turn['operations'][0]
        self.assertNotIn('steps',receipt)
        self.assertEqual(self.call('PlanRead',id=receipt['planId'])['phase'],'ready')
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_rename_separate_destination_keeps_reading_and_receipt(self):
        self.call('Folder',path='收录')
        self.params.update(saveTo='收录')
        result=self.approved_turn(dict(action='renameFolder',folder='收录',name='归档'))
        self.assertEqual(result['turns'][0]['reading']['id'],self.row['id'])
        self.assertEqual(result['turns'][0]['operations'][0]['folder'],'归档')

    def test_confirmed_folder_operations_keep_pinned_reply(self):
        self.call('Folder',path='归档')
        result=self.approved_turn(dict(action='renameFolder',folder='记录',name='样本'),
                                  dict(action='moveFolder',folder='样本',destination='归档'))
        self.assertEqual(self.call('Read',id=self.row['id'])['subject'],'归档 / 样本')
        self.assertEqual(result['turns'][0]['reading']['id'],self.row['id'])
        self.assertTrue(result['turns'][0]['operations'][0]['origin'])

    def test_confirmed_move_keeps_reply_and_original_citation(self):
        self.call('Folder', path='归档')
        result = self.approved_turn(dict(action='move', target=self.row['id'], folder='归档'))
        self.assertEqual(self.call('Read', id=self.row['id'])['subject'], '归档')
        self.assertEqual(result['turns'][0]['reading']['excerpt'], dict(start=2, length=4))
        next_turn = self.panel('Preview', id=result['id'], rev=result['rev'], folder='归档')
        self.assertIn('已经处理。', next_turn['prompt'])

    def test_confirmed_batch_changes_keep_reply(self):
        ids = [self.row['id']]
        result = self.approved_turn(dict(action='delete', ids=ids), dict(action='restore', ids=ids))
        self.assertEqual(result['turns'][0]['reading']['epoch'], 1)
        self.assertGreater(self.call('Read', id=ids[0])['epoch'], 1)

    def check_other_edit(self, when):
        self.call('Folder', path='归档')
        with self.assertRaises(ValueError):
            self.approved_turn(dict(action='move', target=self.row['id'], folder='归档'), edit=when)
        self.assertEqual(self.call('Read', id=self.row['id'])['subject'], '归档')
        self.assertFalse(self.panel('Open')['turns'])

    def test_edit_before_approval_cannot_become_an_approved_revision(self):
        self.check_other_edit('before')

    def test_edit_after_approval_invalidates_the_saved_revision(self):
        self.check_other_edit('after')

    def test_unapproved_change_still_blocks_reply(self):
        with self.assertRaises(ValueError):
            self.approved_turn(edit='before')
        self.assertFalse(self.panel('Open')['turns'])

    def test_cancel_blocks_writes_and_old_approvals(self):
        def answer(command, env, work, prompt, cancel, progress, *, timeout):
            from ai_providers import panel
            with desk.LOCK:
                tool = panel.RUNNING[panel.folder('knowledge')]['tool']
            signal = work / 'mock'
            signal.touch()
            tool.channel.request(tool.sid, dict(action='folder', plan='拟新增', folder='未授权'), signal)
            return '不可保存'
        self.stream.side_effect = answer
        ticket = self.panel('Preview')['ticket']
        with ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket)
            try:
                token = self.pending()
                self.assertFalse(self.call('Poll', session=knowledge.DSH_SESSION, practice=True))
                self.assertFalse(self.call('Poll', session=knowledge.SESSION, backend='codex'))
            finally:
                self.panel('Cancel', ticket=ticket)
            with self.assertRaises(ValueError):
                job.result(timeout=3)
        with self.assertRaises(ValueError):
            self.call('Decide', session=knowledge.DSH_SESSION, token=token, approve=True)
        self.assertNotIn('未授权', str(self.call('List')))
        self.assertFalse(self.panel('Open')['turns'])

    @unittest.skipUnless(shutil.which('node'), 'Node required to verify the DSH tool bridge')
    def test_plugin_calls_pinned_read_and_requests_review(self):
        script = """
const {request} = require(process.argv[1])
const exec = {agent:{session:{id:'different-headless-id'}}}
const call = async args => JSON.parse(await request({...args, plan:'核对'}, exec))
async function main(){
 const data = await call({action:'read'})
 const item = data.items[0]
 const draft = await call({action:'report',ids:[item.ref.id],title:'报告',body:'观测结果 [1]'})
 if(!draft.audit)throw Error('未收到独立复核')
 console.log(JSON.stringify({type:'final',reason:{kind:'completed'},text:item.text}))
}
main().catch(()=>process.exit(1))
"""
        command = [shutil.which('node'), '-e', script, str(Path(__file__).with_name('knowledge-tool.cjs')), '-']
        self.stream.side_effect = self.real_stream
        ticket = self.panel('Preview')['ticket']
        with patch.object(engine, 'headless_command', return_value=(command, {})), \
                patch.object(knowledge_audit, 'prepare', return_value=dict(parts=1, sheets=[])), \
                patch.object(knowledge_audit, 'assess', return_value=dict(note='待核对')), \
                ThreadPoolExecutor(1) as pool:
            job = pool.submit(self.panel, 'Send', ticket=ticket)
            try:
                token = self.pending()
                self.call('Decide', session=knowledge.DSH_SESSION, token=token,
                          approve=False, review=True)
                again = self.pending()
                self.assertNotEqual(again, token)
                self.call('Decide', session=knowledge.DSH_SESSION, token=again,
                          approve=False, returnDraft=True)
                self.assertIn('两厘米', job.result(timeout=4)['turns'][0]['answer'])
            finally:
                self.panel('Cancel', ticket=ticket)
        self.assertEqual(len(self.call('List')['rows']), 1)
