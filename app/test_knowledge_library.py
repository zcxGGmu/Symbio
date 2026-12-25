from pathlib import Path
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_study as study
import restore_backup
from test_knowledge import Store


class Library(Store):
    def test_empty_folder_and_isolation(self):
        item=self.call('Folder',path=' 世界模型/具身智能 ')
        self.assertEqual(item['path'],'世界模型 / 具身智能')
        self.assertEqual(self.call('List')['rows'],[])
        self.assertEqual(len(self.call('List')['folders']),2)
        self.assertFalse(self.call('List',practice=True)['folders'])
        for path in ('世界模型','世界模型 / 具身智能','/home','..','AI//工具'):
            with self.assertRaises(ValueError):self.call('Folder',path=path)
        output=restore_backup.restore(Path(desk.backup()['path']),desk.DATA/'restore')
        with patch.object(desk,'DATA',output):
            self.assertEqual(shelf.folders()[-1],item)

    def test_link_and_move_existing(self):
        row=self.call('Add',body='原文',subject='原目录')
        self.call('Folder',path='新目录')
        second=self.call('Add',body='原文',subject='新目录')
        self.assertEqual(shelf.paths(second),['原目录','新目录'])
        with lib.writing():
            with self.assertRaises(ValueError):shelf.relocate(row,'新目录',False)
            updated=shelf.relocate(second,'新目录',False)
        self.assertEqual(shelf.paths(updated),['新目录'])
        self.assertEqual(len(self.call('List')['rows']),1)
        self.assertEqual(lib.version(updated),lib.version(row))

    def test_history_and_transitive_correction(self):
        origin=self.call('Add',body='原文')
        def draft(row):
            return dict(folder='AI 前沿',title='判断',body='这是判断 [1]',sources=[shelf.citation(row)])
        with lib.writing():
            with self.assertRaises(ValueError):shelf.report(dict(draft(origin),body='没有标注'),'test')
            report=shelf.report(draft(origin),'test')
            new=shelf.report(dict(draft(origin),id=report['id'],rev=report['rev'],title='新判断'),'test')
            child=shelf.report(draft(new),'test')
        self.assertEqual([v['title'] for v in new['versions']],['判断','新判断'])
        basis=study.bind(dict(study.pointer(child),quote='判断'))
        self.assertTrue(study.current(basis))
        withdrawn=self.update(origin,state='已撤回')
        self.update(withdrawn,state='研读中')
        with self.assertRaises(ValueError):study.bind(basis)
        self.assertFalse(lib.version(self.call('Read',id=child['id']))['sources'][0]['current'])
