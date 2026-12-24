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
