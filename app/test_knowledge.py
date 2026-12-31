import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import desk
import knowledge
import restore_backup


class Store(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data=patch.object(desk,'DATA',Path(tmp.name)/'data')
        data.start()
        self.addCleanup(data.stop)

    def call(self,op,**kw):
        return desk.action(dict(op='knowledge'+op,scene='review',**kw))

    def update(self,r,**patch):
        return self.call('Update',id=r['id'],rev=r['rev'],patch=patch)


class Materials(Store):
    def test_versions_search_and_conflicts(self):
        row=self.call('Add',title='研究',body='记忆与Ａgent',url='https://arxiv.org/abs/2502.12110v1?utm_source=a')
        self.assertEqual(self.call('Add',url='https://arxiv.org/pdf/2502.12110v1.pdf')['id'],row['id'])
        self.assertEqual(self.call('List',q='记忆 agent')['rows'][0]['title'],'研究')
        self.assertFalse(self.call('List',practice=True)['rows'])
        revised=self.call('Add',url='https://arxiv.org/abs/2502.12110v2',body='第二版')
        self.assertEqual((revised['version'],revised['pending']),(1,2))
        with self.assertRaises(ValueError):self.update(row,tags='冲突')
        new=self.update(revised,use=2,notes='待查证')
        self.assertEqual(knowledge.version(new)['body'],'第二版')
        self.assertEqual(new['versions'][0]['body'],'记忆与Ａgent')
        self.assertEqual(self.call('List',q='待查')['rows'][0]['id'],row['id'])

    def test_backup(self):
        r=self.call('Add',body='本机摘录')
        (knowledge.base()/'cache.json').write_text('not data')
        archive=desk.backup()
        with zipfile.ZipFile(archive['path']) as z:
            self.assertEqual(set(z.namelist()),{'清单.json','review/knowledge/'+r['id']+'.json'})
        recovered=restore_backup.restore(Path(archive['path']),desk.DATA/'restore')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(self.call('Read',id=r['id']),dict(r,experiments=[]))

    def test_daily_origin(self):
        url='https://arxiv.org/abs/2502.12110'
        self.call('Add',url=url,body='我的摘录')
        sample=dict(sections=[dict(items=[dict(fact='报道内容',sources=[dict(source='新闻源',title='标题',url=url)])])])
        with patch('daily.read',return_value=sample):
            item=self.call('Daily',date='2026-01-01',url=url)
            self.assertEqual(len(item['via']),2)
            self.assertEqual(knowledge.version(item)['body'],'我的摘录')
            self.assertEqual(item['versions'][1]['coverage'],'日报转述')
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_bad_input(self):
        for url in ['file:///tmp/x','javascript:void(0)','https://user@arxiv.org','https://127.0.0.1/']:
            with self.assertRaises(ValueError):self.call('Add',url=url)
        with self.assertRaises(ValueError):self.call('Read',id='../other')
        with self.assertRaises(ValueError):self.call('Add',body=' ')

    def test_manual_repeat_reports_unapplied_fields_and_only_new_links(self):
        data=dict(subject='反馈 / 初访',title='初访',body='用户最怕丢稿。',question='何时丢稿？',
                  author='甲',locator='第 1 行',kind='文章',coverage='节选',tags='编辑')
        first=self.call('Add',withReceipt=True,**data)
        self.assertNotIn('receipt',first)
        same=self.call('Add',withReceipt=True,**data)
        self.assertEqual(same['receipt'],dict(status='reused',linked='',ignored=[],version=1))
        self.assertEqual(same['rev'],first['rev'])
        changed=dict(title='复访',question='能恢复吗？',author='乙',locator='第二页',
                     kind='个人笔记',coverage='摘要',tags='恢复')
        linked=self.call('Add',withReceipt=True,subject='反馈/复访',body=data['body'],**changed)
        self.assertEqual(linked['id'],first['id'])
        self.assertEqual(linked['receipt']['linked'],'反馈 / 复访')
        self.assertCountEqual(linked['receipt']['ignored'],list(changed))
        again=self.call('Add',withReceipt=True,subject='反馈 / 复访',body=data['body'])
        self.assertEqual(again['receipt'],same['receipt'])
        self.assertEqual(again['rev'],linked['rev'])
        saved=knowledge.read(first['id'])
        self.assertNotIn('receipt',saved)
        self.assertEqual(saved['also'],['反馈 / 复访'])
        self.assertEqual(saved['versions'],first['versions'])
        for field in ('kind','question','tags'):
            self.assertEqual(saved[field],first[field])

    def test_manual_receipt_distinguishes_pending_snapshot_from_reused_edition(self):
        url='https://example.org/report'
        old=dict(title='初报',body='8 人独立完成。',coverage='节选',question='口径一致吗？')
        self.call('Add',withReceipt=True,url=url,**old)
        new=dict(title='勘误',body='5 人独立完成。',author='乙',locator='更正栏',coverage='摘要')
        revised=self.call('Add',withReceipt=True,url=url,question='是否复测？',**new)
        self.assertEqual(revised['receipt'],dict(status='pending',linked='',ignored=['question'],version=2))
        self.assertEqual((revised['version'],revised['pending']),(1,2))
        for key,value in new.items():
            self.assertEqual(revised['versions'][1][key],value)
        repeated=self.call('Add',withReceipt=True,url=url,**old)
        self.assertEqual(repeated['receipt'],dict(status='reused',linked='',ignored=[],version=1))
        self.assertEqual(repeated['pending'],2)
        kept=self.update(repeated,keepCurrent=2)
        archived=self.call('Add',withReceipt=True,url=url,**new)
        self.assertEqual(archived['receipt'],dict(status='reused',linked='',ignored=[],version=2))
        self.assertEqual(archived['rev'],kept['rev'])
        link=self.call('Add',withReceipt=True,url=url,coverage='本人提供全文')
        self.assertEqual(link['receipt']['ignored'],[])
        self.assertNotIn('receipt',knowledge.read(kept['id']))

    def test_manual_paths_follow_folder_validation_before_writing(self):
        row=self.call('Add',withReceipt=True,subject='甲/乙 /丙/丁/戊/己',body='测站记录')
        self.assertEqual(row['subject'],'甲 / 乙 / 丙 / 丁 / 戊 / 己')
        same=self.call('Add',withReceipt=True,subject=row['subject'],body='测站记录')
        self.assertEqual(same['rev'],row['rev'])
        self.assertFalse(same.get('also'))
        for path in ('甲/乙/丙/丁/戊/己/庚','甲//乙','甲/../乙','甲/'+'乙'*78):
            with self.subTest(path=path):
                for body in ('新记录','测站记录'):
                    with self.assertRaises(ValueError):self.call('Add',withReceipt=True,subject=path,body=body)
                with self.assertRaises(ValueError):self.update(row,subject=path,notes='未写入')
        self.assertEqual(len(self.call('List')['rows']),1)
        self.assertEqual(knowledge.read(row['id']),row)
        self.assertEqual(self.update(row,subject='甲/乙')['subject'],'甲 / 乙')

    def test_legacy_deep_path_allows_annotation_and_repair(self):
        row=self.call('Add',withReceipt=True,subject='旧目录',body='历史记录')
        # Simulate a seven-level record saved before manual path validation.
        with knowledge.writing():
            row['subject']='甲/乙/丙/丁/戊/己/庚'
            knowledge.commit(row)
        saved=self.update(row,subject=row['subject'],notes='保留批注')
        self.assertEqual((saved['subject'],saved['notes']),(row['subject'],'保留批注'))
        with self.assertRaises(ValueError):self.update(saved,subject='甲/乙/丙/丁/戊/己/辛')
        fixed=self.update(saved,subject='新目录/归档')
        self.assertEqual((fixed['subject'],fixed['notes']),('新目录 / 归档','保留批注'))
