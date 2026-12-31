"""Offline approval, navigation and directory authorization for both knowledge tools."""
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_feeds as feeds
import knowledge_library as shelf
import restore_backup
from test_knowledge_session import SessionBase


class FolderSession(SessionBase):
    def test_rename_then_move_remaps_subtree_and_approved_destination(self):
        self.call('Folder',path='研究/数据/空文件夹')
        self.call('Folder',path='归档')
        saved=self.call('Add',subject='研究 / 数据',title='观测站',body='样本')
        self.call('Add',subject='其他目录',title='观测站',body='样本')
        with lib.writing():
            feeds.track('研究 / 数据','agent',feeds.tracking('研究 / 数据'))
        self.c.turn_folder=(self.sid,'研究 / 数据')
        self.c.destination='研究 / 数据 / 空文件夹'
        positions={item['path']:item['id'] for item in shelf.folders()}
        token=self.propose('renameFolder',folder='研究',name='项目')
        p=self.call('Poll',session=self.sid)['pending']
        self.assertNotIn('raw',p)
        self.assertEqual((p['origin'],p['folder'],p['tracks'],p['subfolders']),('研究','项目',1,2))
        self.assertEqual(lib.read(saved['id'])['subject'],'研究 / 数据')
        self.assertEqual(self.decide(token)['moves'],[('研究','项目')])
        self.assertEqual(self.c.destination,'项目 / 数据 / 空文件夹')
        self.assertEqual(self.c.turn_folder,(self.sid,'项目 / 数据'))
        token=self.propose('moveFolder',folder='项目/数据',destination='归档')
        result=self.decide(token)
        self.assertTrue(result['organized'] and result['tracking'])
        self.assertEqual(result['folder'],'归档 / 数据')
        self.assertEqual(self.c.destination,'归档 / 数据 / 空文件夹')
        self.assertEqual(self.direct('read')['items'][0]['text'],'样本')
        recovered=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(feeds.config()['tracks'],{'归档 / 数据':'agent'})
            self.assertEqual(shelf.paths(lib.read(saved['id'])),['归档 / 数据','其他目录'])
            self.assertEqual(lib.read(saved['id'])['versions'],saved['versions'])
            after={item['path']:item['id'] for item in shelf.folders()}
            self.assertEqual(after['归档 / 数据 / 空文件夹'],positions['研究 / 数据 / 空文件夹'])

    def test_no_change_before_approval_or_on_rejection_or_stale_plan(self):
        self.call('Folder',path='草稿/子/空')
        self.call('Folder',path='归档/子')
        self.call('Folder',path='深/二/三/四/五')
        base=dict(plan='整理',folder='草稿/子')
        for dest in (None,'不存在','草稿/子','草稿/子/空','草稿','归档','深/二/三/四/五'):
            with self.subTest(dest=dest),self.assertRaises(ValueError):
                self.c.prepare(self.sid,dict(base,action='moveFolder',destination=dest))
        for name in ('子','路径/名字','.',None):
            with self.subTest(name=name),self.assertRaises(ValueError):
                self.c.prepare(self.sid,dict(base,action='renameFolder',name=name))
        token=self.propose('moveFolder',folder='草稿/子',destination='')
        row=self.call('Add',subject='草稿 / 子',body='并发修改')
        with self.assertRaisesRegex(ValueError,'变化'):
            self.decide(token)
        token=self.propose('renameFolder',folder='草稿/子',name='新名')
        self.call('Decide',session=self.sid,token=token,approve=False)
        with self.assertRaises(ValueError):
            self.decide(token)
        self.assertEqual(lib.read(row['id']),row)
        self.assertIn('草稿 / 子 / 空',[f['path'] for f in shelf.folders()])

    def test_deleted_record_cannot_be_silently_added_to_move(self):
        self.call('Folder',path='归档/空')
        token=self.propose('moveFolder',folder='归档/空',destination='')
        row=self.call('Add',subject='归档 / 空',body='新资料')
        targets=[dict(id=row['id'],rev=row['rev'],folder=row['subject'])]
        plan=self.call('DeletePlan',targets=targets)
        self.call('Delete',targets=targets,token=plan['token'])
        with self.assertRaisesRegex(ValueError,'回收站'):
            self.decide(token)
        token=self.propose('moveFolder',folder='归档/空',destination='')
        self.assertEqual(self.c.pending['removed'],1)
        self.assertEqual(self.decide(token)['folder'],'空')
        self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(lib.read(row['id'])['subject'],'空')
