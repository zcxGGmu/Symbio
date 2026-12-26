from unittest.mock import patch
import desk
import restore_backup
import knowledge as lib
import knowledge_library as shelf
import knowledge_feeds as feeds
from test_knowledge import Store
from test_knowledge_removal import ref


class Organize(Store):
    def organize(self,*targets,**fields):
        request=dict(operation='rename' if 'name' in fields else 'move',targets=list(targets))
        plan=self.call('OrganizePlan',**request)
        return self.call('Organize',**request,token=plan['token'],**fields)

    def test_alias_is_searchable_and_preserves_source(self):
        self.call('Add',title='Original',body='材料',subject='甲')
        row=self.call('Add',title='Original',body='材料',subject='乙')
        self.organize(ref(row,'乙'),name='新标题')
        changed=lib.read(row['id'])
        self.assertEqual(shelf.citation(changed),shelf.citation(row))
        self.assertEqual(changed['versions'],row['versions'])
        self.assertEqual(changed['rev'],row['rev']+1)
        self.assertEqual(shelf.paths(changed),['甲','乙'])
        for q in ('新标题','Original'):
            result,=self.call('List',q=q)['rows']
            self.assertEqual((result['title'],result['originalTitle']),('新标题','Original'))
        plan=self.call('OrganizePlan',operation='rename',targets=[ref(changed)])
        self.organize(ref(changed),name=plan['original'])
        self.assertNotIn('displayTitle',lib.read(row['id']))

    def test_mixed_move_keeps_references_empty_folders_and_tracking(self):
        self.call('Folder',path='课程/实验/空目录')
        self.call('Folder',path='归档')
        before={f['path']:f['id'] for f in shelf.folders()}
        a=self.call('Add',subject='课程 / 实验',body='材料')
        self.call('Add',subject='保留',body='共享')
        b=self.call('Add',subject='其他',body='共享')
        with lib.writing():
            feeds.track('课程 / 实验','agent',feeds.tracking('课程 / 实验'))
            lib.write(lib.base()/'candidates.json',[dict(watched=['课程 / 实验','保留'])])
        result=self.organize(dict(folder='课程'),dict(folder='课程 / 实验'),ref(a),ref(b,'其他'),destination='归档')
        self.assertEqual(result['moves'],[('课程','归档 / 课程')])
        self.assertCountEqual(result['changed'],[a['id'],b['id']])
        self.assertEqual(shelf.paths(lib.read(b['id'])),['保留','归档'])
        self.assertEqual(shelf.paths(lib.read(a['id'])),['归档 / 课程 / 实验'])
        self.assertEqual(feeds.config()['tracks'],{'归档 / 课程 / 实验':'agent'})
        self.assertEqual(feeds.inbox()[0]['watched'],['归档 / 课程 / 实验','保留'])
        after={f['path']:f['id'] for f in shelf.folders()}
        self.assertIn('其他',after)
        self.assertEqual(after['归档 / 课程 / 实验 / 空目录'],before['课程 / 实验 / 空目录'])
        self.organize(dict(folder='归档 / 课程'),destination='')
        self.assertEqual(feeds.config()['tracks'],{'课程 / 实验':'agent'})
        self.organize(ref(lib.read(b['id'])),destination='归档')
        self.assertEqual(shelf.paths(lib.read(b['id'])),['归档'])

    def test_recycle_bin_follows_renamed_parent(self):
        self.call('Folder',path='甲/子/空')
        a=self.call('Add',body='资料',subject='甲')
        b=self.call('Add',body='子资料',subject='甲 / 子')
        targets=[ref(a),dict(folder='甲 / 子')]
        plan=self.call('DeletePlan',targets=targets)
        self.call('Delete',targets=targets,token=plan['token'])
        self.organize(dict(folder='甲'),name='乙')
        self.assertCountEqual([v['folder'] for v in self.call('Trash')],['乙','乙 / 子'])
        for _ in range(2):self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(shelf.paths(lib.read(a['id'])),['乙'])
        self.assertEqual(shelf.paths(lib.read(b['id'])),['乙 / 子'])
        self.assertIn('乙 / 子 / 空',[f['path'] for f in shelf.folders()])

    def test_validation_and_ambiguous_targets(self):
        for p in ('A/子','B/a','C/A','1/2/3/4/5'):self.call('Folder',path=p)
        row=self.call('Add',body='资料',subject='A')
        folders=shelf.folders()
        target=dict(folder='A')
        for d in ('','A','A / 子','B','C','不存在','1 / 2 / 3 / 4 / 5'):
            with self.subTest(d=d),self.assertRaises(ValueError):self.organize(target,destination=d)
        for name in ('A','b','.',r'..\子','子/目','   ','长'*79):
            with self.subTest(name=name),self.assertRaises(ValueError):self.organize(target,name=name)
        with self.assertRaises(ValueError):self.organize(ref(row),destination='')
        with self.assertRaises(ValueError):self.organize(target,dict(folder='C / A'),destination='1')
        with self.assertRaises(ValueError):self.organize(ref(row),target,name='一')
        self.assertEqual(lib.read(row['id']),row)
        self.assertEqual(shelf.folders(),folders)

    def test_stale_confirmation_practice_isolation_and_rollback(self):
        self.call('Folder',path='教程')
        self.call('Folder',path='目标')
        a=self.call('Add',body='A',subject='教程')
        request=dict(operation='move',targets=[dict(folder='教程')])
        token=self.call('OrganizePlan',**request)['token']
        b=self.call('Add',body='B',subject='教程')
        for practice in (False,True):
            with self.assertRaises(ValueError):
                self.call('Organize',**request,token=token,destination='目标',practice=practice)
        with lib.writing():feeds.track('教程','guide',feeds.tracking('教程'))
        previous=shelf.folders()
        write=lib.write
        def fail(file,data):
            if file.name=='folders.json':raise OSError('目录写入失败')
            write(file,data)
        with patch.object(lib,'write',side_effect=fail),self.assertRaises(OSError):
            self.organize(*request['targets'],destination='目标')
        self.assertEqual(shelf.folders(),previous)
        self.assertEqual(feeds.config()['tracks'],{'教程':'guide'})
        for row in (a,b):self.assertEqual(lib.read(row['id']),row)

    def sort(self,folder,keys,anchor,side='before',**kwargs):
        previous=self.call('List')['order'].get(folder,[])
        return self.call('Reorder',folder=folder,keys=keys,anchor=anchor,side=side,previous=previous,**kwargs)

    def test_mixed_siblings_shared_item_and_backup(self):
        self.call('Folder',path='甲/课程/子目录')
        # Make the move in 乙 a real change even when filesystem iteration order varies.
        with patch.object(lib,'now',return_value='2026-01-01T09:00:00+08:00'):
            c=self.call('Add',body='实验',subject='乙')
        with patch.object(lib,'now',return_value='2026-01-01T09:00:01+08:00'):
            a=self.call('Add',body='共享资料',subject='甲')
            b=self.call('Add',body='论文',subject='甲')
            self.call('Add',body='共享资料',subject='乙')
        ka,kb,kc=['i:'+r['id'] for r in (a,b,c)]
        original=lib.read(a['id'])
        self.sort('乙',[kc],ka)
        first=self.sort('甲',[kb],'d:课程')
        expected=[kb,'d:课程',ka]
        self.assertEqual(first['order'],expected)
        self.assertEqual(lib.read(a['id']),original)
        self.assertEqual(lib.read(b['id']),b)
        self.assertFalse(self.call('List',practice=True)['order'])
        self.assertEqual(self.call('List',q='论文')['order'],{'甲':expected,'乙':[kc,ka]})
        self.update(b,star=True)
        restored=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',restored):
            self.assertEqual(self.call('List')['order'],{'甲':expected,'乙':[kc,ka]})
        next_order=self.sort('甲',[ka,kb],'d:课程','after')
        self.assertEqual(next_order['order'],['d:课程',kb,ka])
        self.call('Reorder',folder='甲',restore=next_order['undo'],previous=next_order['order'])
        self.assertEqual(self.call('List')['order']['甲'],expected)
        self.call('Reorder',folder='甲',restore=first['undo'],previous=expected)
        self.assertEqual(self.call('List')['order'],{'乙':[kc,ka]})

    def test_order_survives_rename_reparent_and_shared_move(self):
        self.call('Folder',path='指南/第一章/子目录')
        self.call('Folder',path='归档')
        row=self.call('Add',subject='指南 / 第一章',body='条目')
        key='i:'+row['id']
        self.sort('',['d:归档'],'d:指南')
        self.sort('指南 / 第一章',[key],'d:子目录')
        self.organize(dict(folder='指南'),name='新指南')
        self.assertEqual(self.call('List')['order'],{'':['d:归档','d:新指南'],'新指南 / 第一章':[key,'d:子目录']})
        self.organize(dict(folder='新指南'),destination='归档')
        self.assertEqual(self.call('List')['order'],{'':['d:归档'],'归档 / 新指南 / 第一章':[key,'d:子目录']})
        fresh=lib.read(row['id'])
        self.organize(ref(fresh),name='改名')
        self.assertEqual(self.call('List')['order']['归档 / 新指南 / 第一章'][0],key)
        self.organize(ref(lib.read(row['id'])),destination='归档')
        self.assertEqual(self.call('List')['order']['归档 / 新指南 / 第一章'],['d:子目录'])

    def test_implicit_and_hidden_siblings_remain_when_sorting_or_restoring(self):
        a=self.call('Add',subject='资料',body='条目')
        hidden=self.call('Add',subject='资料',body='隐藏')
        self.update(hidden,state='已忽略')
        self.call('Add',subject='资料 / 子 / 章节',body='教材')
        ka,kh=['i:'+r['id'] for r in (a,hidden)]
        first=self.sort('资料',[ka],'d:子')
        self.assertEqual(first['order'],[ka,'d:子',kh])
        plan=self.call('DeletePlan',targets=[ref(a)])
        self.call('Delete',targets=[ref(a)],token=plan['token'])
        self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(self.call('List')['order']['资料'],first['order'])
        self.call('Add',subject='资料',body='新文章')
        with self.assertRaises(ValueError):
            self.call('Reorder',folder='资料',restore=first['undo'],previous=first['order'])
        self.assertEqual(self.call('List')['order']['资料'],first['order'])

    def test_stale_invalid_and_failed_reorder_are_non_destructive(self):
        for name in ('甲','乙','丙','甲/丁'):self.call('Folder',path=name)
        current=self.sort('',['d:乙'],'d:甲')['order']
        self.assertEqual(current,['d:乙','d:甲','d:丙'])
        for keys,anchor,side in ((['d:丁'],'d:乙','after'),(['d:甲'],'d:丁','before'),(['d:乙'],'d:乙','before'),
                                (['d:甲','d:甲'],'d:乙','after'),(['d:甲'],'d:乙','into'),([], 'd:丙','before')):
            with self.assertRaises(ValueError):self.sort('',keys,anchor,side)
        with self.assertRaises(ValueError):
            self.call('Reorder',folder='',keys=['d:甲'],anchor='d:乙',previous=[],side='before')
        with self.assertRaises(ValueError):
            self.call('Reorder',folder='',restore=['d:伪造'],previous=current)
        with patch.object(lib,'write',side_effect=OSError),self.assertRaises(OSError):
            self.sort('',['d:丙'],'d:甲')
        self.assertEqual(self.call('List')['order'][''],current)
        self.assertTrue(self.sort('',['d:甲'],'d:乙','after')['unchanged'])

    def test_malformed_order_file_does_not_hide_articles(self):
        self.call('Add',body='正文',subject='甲')
        p=lib.base()/'order.json'
        lib.write(p,{'甲':['i:invalid']})
        before=p.read_bytes()
        data=self.call('List')
        self.assertTrue(data['orderError'])
        self.assertEqual(len(data['rows']),1)
        with self.assertRaises(ValueError):self.call('Reorder',folder='甲',previous=[],restore=[])
        self.assertEqual(p.read_bytes(),before)
