from unittest.mock import patch

import knowledge as lib
import knowledge_changes as changes
import engine
from test_knowledge import Store


class Changes(Store):
    def setUp(self):
        super().setUp()
        a=self.call('Add',subject='实测',title='结果',body='预估有效。\n样本很少。')
        self.row=self.update(a,title='核对',body='效果待验证。\n样本很少。',coverage='节选',notes='私有笔记')
        self.args=dict(id=a['id'],rev=self.row['rev'],before=1,after=2)

    def test_comparison_and_record_do_not_publish_or_switch_versions(self):
        view=self.call('ChangeCompare',**self.args)
        self.assertEqual(view['total'],1)
        self.assertEqual(view['rows'][0]['before'],'预估有效。')
        self.assertEqual(view['rows'][0]['after'],'效果待验证。')
        data=dict(self.args,decision='修正观点',reason='我的私人判断')
        for extra in [dict(confirm=False),dict(confirm=True,practice=True),dict(confirm=True,after=True),
                      dict(confirm=True,before=2),dict(confirm=True,after=3),dict(confirm=True,reason='')]:
            with self.assertRaises(ValueError):self.call('ChangeSave',**dict(data,**extra))
        self.call('ChangeSave',**data,confirm=True)
        r=lib.read(self.row['id'])
        self.assertEqual(r['versions'],self.row['versions'])
        self.assertEqual(r['version'],2)
        self.assertNotIn('我的私人判断',str(lib.listing({},research=True)))
        self.assertEqual(self.call('ChangeCompare',**dict(self.args,rev=r['rev']))['history'][0]['reason'],data['reason'])
        with self.assertRaises(ValueError):self.call('ChangeSave',**data,confirm=True)
        with self.assertRaises(ValueError):self.call('ChangeSave',**dict(data,rev=r['rev']),confirm=True)

    def test_preview_ticket_and_private_fields(self):
        original=lib.read(self.row['id'])
        data=dict(self.args,backend='dsh')
        with patch.object(engine,'profile',return_value=({'info':{'model':'test'}},changes.ROLE)), \
             patch.object(engine,'run',return_value='前后结论变化') as send:
            preview=self.call('ChangePreview',**data)
            send.assert_not_called()
            self.assertNotIn('私有笔记',preview['prompt'])
            self.assertIn('效果待验证',preview['prompt'])
            result=self.call('ChangeGenerate',**data,ticket=preview['ticket'])
            self.assertEqual(result['analysis'],'前后结论变化')
            with self.assertRaises(ValueError):self.call('ChangeGenerate',**data,ticket=preview['ticket'])
            send.assert_called_once()
            self.assertEqual(lib.read(self.row['id']),original)

    def test_source_changes_during_remote_comparison(self):
        def drift(*args,**kwargs):
            self.update(self.row,state='已撤回')
            return '过期'
        with patch.object(engine,'generate',side_effect=drift),self.assertRaises(ValueError):
            self.call('ChangeGenerate',**self.args,backend='codex')
        with self.assertRaises(ValueError):self.call('ChangeCompare',**self.args)

    def test_pending_impact_is_local_and_distinguishes_numbers_from_spacing(self):
        url='https://example.org/return'
        a=self.call('Add',url=url,title='回访',body='8 人独立完成。')
        self.call('Note',id=a['id'],rev=a['rev'],version=1,quote='8 人',title='个人笔记标题',body='个人判断',topic='reading')
        b=self.call('Add',url=url,title='勘误',body='5 人独立完成。')
        args=dict(id=b['id'],rev=b['rev'],before=1,after=2)
        view=self.call('ChangeCompare',**args)
        self.assertIn('数字',view['label'])
        self.assertEqual([n['title'] for n in view['impact']['notes']],['个人笔记标题'])
        self.assertNotIn('个人判断',str(view))
        self.assertNotIn('个人笔记标题',changes.model_input(dict(args,backend='dsh'))[0])
        c=self.call('Add',url=url,title='排版',body='8 人  独立完成。')
        args['rev']=c['rev']
        self.assertIsNone(self.call('ChangeCompare',**args)['impact'])
        self.assertIn('空白',self.call('ChangeCompare',**dict(args,after=3))['label'])

    def test_bounded_diff_with_long_paragraphs(self):
        text='甲。'*20000
        self.assertEqual(changes.difference(text,text),[])
        rows=changes.difference(text,'乙。'*20000)
        self.assertTrue(rows[0]['cut'])
        self.assertEqual(len(rows[0]['before']),600)
