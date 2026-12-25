from unittest.mock import patch
import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_study as study
import restore_backup
from test_knowledge import Store


class MarkdownArticles(Store):
    def setUp(self):
        super().setUp()
        self.call('Folder',path='课程/世界模型')
        self.call('Folder',path='论文')
        self.parent='课程 / 世界模型'

    def new(self,title='思考',parent=None):
        return self.call('NewMarkdown',parent=parent or self.parent,title=title)

    def test_right_clicked_parent_and_invalid_children(self):
        folder=self.call('Folder',parent=self.parent,path='笔记')
        self.assertEqual(folder['path'],self.parent+' / 笔记')
        article=self.new(parent=folder['path'])
        self.assertEqual(shelf.paths(article),[folder['path']])
        self.assertEqual(lib.version(article)['body'],'')
        self.assertTrue(article['markdown'])
        for bad in ('','.','..','../跳转','A / B','笔记','x'*80):
            with self.assertRaises(ValueError):self.call('Folder',parent=self.parent,path=bad)
        for title in (' ','标题\n下一行','A'*251):
            with self.assertRaises(ValueError):self.new(title)
        with self.assertRaises(ValueError):self.new(parent='已不存在')
        with self.assertRaises(ValueError):self.call('Folder',parent='已不存在',path='笔记')
        with self.assertRaises(ValueError):self.call('NewMarkdown',parent=self.parent,title='同名',practice=True)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_identical_content_independent_records_and_exact_text(self):
        a=self.new()
        with self.assertRaises(ValueError):self.new(' 思考 ')
        b=self.new('第二篇')
        c=self.new(parent='论文')
        original='    indent\n中文测试  \n\n```python\nprint(1)\n```\n'
        for r in (a,b,c):
            saved=self.update(r,body=original)
            self.assertEqual(saved['version'],2)
            self.assertEqual(lib.version(saved)['body'],original)
            self.assertEqual(self.update(saved,body=original)['rev'],saved['rev'])
        self.assertEqual(len({r['id'] for r in self.call('List',q='中文测试')['rows']}),3)
        manual=self.call('Add',subject='论文',body=original)
        self.assertNotIn('markdown',manual)
        self.assertNotIn(manual['id'],(a['id'],b['id'],c['id']))

    def test_revision_history_conflicts_backup_and_restore(self):
        row=self.new()
        first=self.update(row,body='# 标题\n\n第一版\n')
        second=self.update(first,body='# 标题\n\n第二版\n')
        self.assertGreater(second['epoch'],first['epoch'])
        with self.assertRaises(ValueError):study.source(study.pointer(first))
        with self.assertRaises(ValueError):self.update(first,body='旧窗口')
        with self.assertRaises(ValueError):self.update(second,body='a'*100001)
        with self.assertRaises(ValueError):self.update(second,body='变动',kind='研究报告')
        with patch.object(lib,'write',side_effect=OSError),self.assertRaises(OSError):
            self.update(second,body='磁盘写入失败')
        self.assertEqual(lib.read(row['id'])['versions'],second['versions'])
        self.assertEqual(lib.version(self.update(second,use=first['version']))['body'],lib.version(first)['body'])
        restored=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',restored):
            saved=self.call('Read',id=row['id'])
            self.assertTrue(saved['markdown'])
            self.assertEqual(saved['versions'],second['versions'])

    def test_repeated_saves_of_long_markdown_survive_backup(self):
        row=self.new()
        for i in range(8):row=self.update(row,body='文'*99998+str(i))
        restored=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',restored):
            self.assertEqual(lib.read(row['id'])['versions'],row['versions'])
        with patch.object(lib,'MARKDOWN_LIMIT',1000),self.assertRaises(ValueError):
            self.update(row,body='新内容')
        self.assertEqual(lib.read(row['id'])['rev'],row['rev'])

    def test_restore_deleted_article_and_rename(self):
        article=self.update(self.new(),body='原文')
        target=dict(id=article['id'],rev=article['rev'],folder=self.parent)
        plan=self.call('OrganizePlan',operation='rename',targets=[target])
        self.call('Organize',operation='rename',targets=[target],name='手写笔记',token=plan['token'])
        row=self.update(lib.read(article['id']),body='修订')
        self.assertEqual(row['displayTitle'],'手写笔记')
        target['rev']=row['rev']
        plan=self.call('DeletePlan',targets=[target])
        self.call('Delete',targets=[target],token=plan['token'])
        with self.assertRaises(ValueError):self.update(lib.read(row['id']),body='已删除')
        self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(lib.version(lib.read(row['id']))['body'],'修订')
