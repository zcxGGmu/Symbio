"""Approved writes of ordinary Markdown articles through both knowledge channels."""
from unittest.mock import patch

import knowledge as lib
import restore_backup
import desk
from test_knowledge_session import SessionBase


class MarkdownTool(SessionBase):
    folder='个人研究 / 记忆机制'

    def setUp(self):
        super().setUp()
        self.call('Folder',path=self.folder)
        self.call('Poll',session=self.sid,folder=self.folder)

    def create(self,body='    第一段  \n'):
        token=self.propose('createNote',title='我的问题',body=body)
        self.assertFalse(self.call('List')['rows'])
        self.assertEqual(self.c.pending['body'],body)
        return self.decide(token)['id']

    def prepare(self,op,**kw):
        return self.c.prepare(self.sid,dict(action=op,plan='更新 Markdown',**kw))

    def test_confirm_exact_content_and_versions(self):
        original='    第一段  \n'
        key=self.create(original)
        row=lib.read(key)
        self.assertTrue(row['markdown'])
        self.assertEqual(row['version'],1)
        self.assertEqual(lib.version(row)['body'],original)
        self.assertEqual(lib.version(row)['author'],'DSH')
        self.assertEqual(lib.version(row)['coverage'],'AI 协作全文')
        self.assertTrue(self.direct('list')['items'][0]['markdown'])
        with self.assertRaisesRegex(ValueError,'同名'):
            self.prepare('createNote',title='我的问题',body='再次建文')
        with self.assertRaisesRegex(ValueError,'先用 read'):
            self.prepare('appendNote',target=key,body='跳过阅读')
        self.direct('read',ids=[key])
        token=self.propose('appendNote',target=key,body='## 第二段\n\n你好')
        self.assertEqual(self.c.pending['before'],original)
        self.assertEqual(self.c.pending['locations'],[self.folder])
        self.assertEqual(self.c.pending['body'],original+'\n## 第二段\n\n你好')
        self.assertEqual(self.decide(token)['version'],2)
        with self.assertRaisesRegex(ValueError,'先用 read'):
            self.prepare('editNote',target=key,body='旧的读取权限')
        self.direct('read',ids=[key])
        receipt=self.decide(self.propose('editNote',target=key,body='## 第三版\n'))
        self.assertEqual(receipt['version'],3)
        self.assertEqual([v['body'] for v in lib.read(key)['versions']],
                         [original,original+'\n## 第二段\n\n你好','## 第三版\n'])
        recovered=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(lib.version(lib.read(key))['body'],'## 第三版\n')

    def test_duplicate_race_validation_and_no_partial_create(self):
        for value in ('   ','a'*100001,'a\0',False):
            with self.assertRaises(ValueError):
                self.prepare('createNote',body=value,title='测试')
        token=self.propose('createNote',title='新文',body='第一次')
        with patch.object(lib,'write',side_effect=OSError),self.assertRaises(OSError):
            self.decide(token)
        self.assertFalse(self.call('List')['rows'])
        token=self.propose('createNote',title='新文',body='第二次')
        self.call('NewMarkdown',parent=self.folder,title='新文')
        with self.assertRaisesRegex(ValueError,'同名'):
            self.decide(token)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_requires_contiguous_read_for_replacement(self):
        key=self.create('文'*60000)
        edit=lambda:self.prepare('editNote',target=key,body='精简版')
        self.direct('read',ids=[key],offset=36000)
        with self.assertRaisesRegex(ValueError,'完整文档'):
            edit()
        part=self.direct('read',ids=[key])['items'][0]
        with self.assertRaisesRegex(ValueError,'完整文档'):
            edit()
        self.direct('read',ids=[key],offset=part['nextOffset'])
        self.assertEqual(edit()['version'],1)
        with self.assertRaisesRegex(ValueError,'10 万'):
            self.prepare('appendNote',target=key,body='文'*40000)
        self.c.context(self.sid,'new-turn')
        with self.assertRaisesRegex(ValueError,'先用 read'):
            edit()

    def test_only_current_ordinary_articles_can_change(self):
        key=self.create()
        foreign=self.call('Add',subject=self.folder,body='原件')['id']
        self.direct('read',ids=[key,foreign])
        with self.assertRaisesRegex(ValueError,'普通 Markdown'):
            self.prepare('editNote',target=foreign,body='不允许')
        self.call('Folder',path='其他目录')
        with self.assertRaisesRegex(ValueError,'指定目录'):
            self.prepare('editNote',target=key,body='错误目录',folder='其他目录')
        self.decide(self.propose('link',folder='其他目录',target=key))
        with self.assertRaisesRegex(ValueError,'先用 read'):
            self.prepare('editNote',target=key,body='需要重读')
        self.direct('read',ids=[key])
        token=self.propose('editNote',target=key,body='修改')
        self.assertEqual(self.c.pending['locations'],[self.folder,'其他目录'])
        self.update(lib.read(key),body='其他窗口')
        with self.assertRaisesRegex(ValueError,'已更新'):
            self.decide(token)
        self.assertEqual(lib.version(lib.read(key))['body'],'其他窗口')
        self.direct('read',ids=[key])
        self.update(lib.read(key),state='已撤回')
        with self.assertRaisesRegex(ValueError,'当前可用'):
            self.prepare('editNote',target=key,body='不应保存')

    def test_blank_article_can_be_filled_and_refusal_keeps_old_body(self):
        key=self.call('NewMarkdown',parent=self.folder,title='空白')['id']
        self.direct('read',ids=[key])
        with self.assertRaisesRegex(ValueError,'仅可引用'):
            self.prepare('report',ids=[key],title='空文不能佐证',body='[1]')
        self.decide(self.propose('appendNote',target=key,body='第一段'))
        self.direct('read',ids=[key])
        token=self.propose('editNote',target=key,body='不应保存')
        self.call('Decide',session=self.sid,token=token,approve=False)
        self.assertEqual(lib.version(lib.read(key))['body'],'第一段')
        self.assertEqual(lib.read(key)['version'],2)
