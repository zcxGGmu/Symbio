from unittest.mock import patch
import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_feeds as feeds
import knowledge_study as study
import restore_backup
from test_knowledge import Store


def ref(row,folder=None):
    return dict(id=row['id'],rev=row['rev'],folder=folder or row['subject'])


class ManualRemoval(Store):
    def remove(self,*targets):
        preview=self.call('DeletePlan',targets=list(targets))
        return self.call('Delete',targets=list(targets),token=preview['token'])

    def test_article_preview_shared_reference_and_undo(self):
        self.call('Add',body='教材',subject='甲')
        row=self.call('Add',body='教材',subject='乙')
        target=ref(row,'乙')
        plan=self.call('DeletePlan',targets=[target])
        self.assertEqual(plan['changes'][0]['remaining'],['甲'])
        self.assertFalse(self.call('Trash'))
        self.assertEqual(lib.read(row['id']),row)
        with self.assertRaises(ValueError):self.call('Delete',targets=[ref(row)],token=plan['token'])
        with self.assertRaises(ValueError):self.call('Delete',targets=[target],token=plan['token'],practice=True)
        self.call('Delete',targets=[target],token=plan['token'])
        self.assertEqual(shelf.paths(lib.read(row['id'])),['甲'])
        with self.assertRaises(ValueError):self.call('Delete',targets=[target],token=plan['token'])
        entry,=self.call('Trash')
        self.assertTrue(entry['shared'])
        self.call('Restore',**entry)
        self.assertEqual(shelf.paths(lib.read(row['id'])),['甲','乙'])

    def test_mixed_nested_selection_group_restore_and_backup(self):
        self.call('Folder',path='AI/论文/空目录')
        self.call('Folder',path='AI2')
        a=self.call('Add',subject='AI',body='A')
        self.call('Add',subject='AI / 论文',body='B')
        b=self.call('Add',subject='AI',body='B')
        c=self.call('Add',subject='AI2',body='C')
        self.call('Add',subject='AI / 论文',body='共享')
        shared=self.call('Add',subject='AI2',body='共享')
        citation=shelf.citation(a)
        with lib.writing():
            feeds.track('AI / 论文','world model',feeds.tracking('AI / 论文'))
        result=self.remove(dict(folder='AI'),dict(folder='AI / 论文'),ref(b),ref(c))
        self.assertEqual(result['folders'],['AI'])
        self.assertEqual(len(result['changed']),4)
        self.assertFalse(feeds.config()['tracks'])
        self.assertEqual(shelf.paths(lib.read(shared['id'])),['AI2'])
        self.assertEqual([f['path'] for f in shelf.folders()],['AI2'])
        self.assertEqual(lib.read(b['id'])['rev'],b['rev']+1)
        with self.assertRaises(ValueError):study.source(citation)
        self.assertEqual(self.call('Trash',practice=True),[])
        saved=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',saved):
            trash=self.call('Trash')
            self.assertEqual(len(trash),2)
            folder=next(i for i in trash if i.get('directory'))
            self.assertEqual((folder['count'],folder['subfolders'],folder['tracks']),(3,2,1))
            self.call('Restore',**folder)
            self.assertEqual(feeds.config()['tracks'],{'AI / 论文':'world model'})
            self.assertIn('AI / 论文 / 空目录',[f['path'] for f in shelf.folders()])
            self.assertEqual(set(shelf.paths(lib.read(b['id']))),{'AI','AI / 论文'})
            self.assertEqual(set(shelf.paths(lib.read(shared['id']))),{'AI2','AI / 论文'})
            self.assertEqual(lib.read(a['id'])['versions'],a['versions'])
            with self.assertRaises(ValueError):study.source(citation)
            with self.assertRaises(ValueError):self.call('Restore',**folder)
            self.call('Restore',**self.call('Trash')[0])
            self.assertFalse(self.call('Trash'))

    def test_stale_confirmation_and_partial_write_rollback(self):
        self.call('Folder',path='教程')
        a=self.call('Add',body='A',subject='教程')
        targets=[dict(folder='教程')]
        plan=self.call('DeletePlan',targets=targets)
        b=self.call('Add',body='B',subject='教程')
        with self.assertRaises(ValueError):self.call('Delete',targets=targets,token=plan['token'])
        plan=self.call('DeletePlan',targets=targets)
        self.update(b,notes='新批注')
        with self.assertRaises(ValueError):self.call('Delete',targets=targets,token=plan['token'])
        write=lib.write
        def fail(file,data):
            if file.name=='folders.json':raise OSError('测试目录清单写入失败')
            write(file,data)
        with patch.object(lib,'write',side_effect=fail),self.assertRaises(OSError):
            self.remove(*targets)
        self.assertFalse(self.call('Trash'))
        self.assertEqual(lib.read(a['id']),a)
        self.assertEqual(lib.read(b['id'])['notes'],'新批注')
        self.assertEqual(len(shelf.folders()),1)

    def test_pure_empty_folder_and_implicit_parent(self):
        self.call('Folder',path='一级/空目录')
        self.remove(dict(folder='一级 / 空目录'))
        empty,=self.call('Trash')
        self.assertEqual(empty['count'],0)
        self.call('Folder',path='一级/空目录')
        self.call('Restore',**empty)
        self.assertEqual(len(shelf.folders()),2)
        self.call('Add',subject='其他 / 子目录',body='正文')
        self.remove(dict(folder='其他 / 子目录'))
        self.assertIn('其他',[f['path'] for f in shelf.folders()])

    def test_shared_rows_across_multiple_groups_and_preserving_hidden_state(self):
        self.call('Add',subject='甲',body='共用')
        row=self.call('Add',subject='乙',body='共用')
        self.update(row,state='已忽略')
        self.remove(dict(folder='甲'),dict(folder='乙'))
        first,stale=self.call('Trash')
        self.call('Restore',**first)
        with self.assertRaises(ValueError):self.call('Restore',**stale)
        self.call('Restore',**self.call('Trash')[0])
        restored=lib.read(row['id'])
        self.assertEqual(restored['state'],'已忽略')
        self.assertEqual(set(shelf.paths(restored)),{'甲','乙'})

    def test_only_current_shelf_entries_can_be_removed(self):
        row=self.call('Add',subject='教程',body='正文')
        for targets in ([],[dict(folder='教程',file=3)],[dict(folder='不存在')],[ref(row,'其他')],
                        [dict(folder='教程',id='../invalid',rev=1)],[dict(folder='教程',id=row['id'])]):
            with self.assertRaises((ValueError,KeyError)):self.call('DeletePlan',targets=targets)
        self.assertEqual(lib.read(row['id']),row)
