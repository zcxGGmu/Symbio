"""Exercise the cache through the real knowledge API with an offline vector codec."""
from pathlib import Path
from unittest.mock import patch
import sqlite3
import zipfile

import desk
import knowledge as lib
import knowledge_index as index
import knowledge_vectors as vectors
from test_knowledge import Store


class Index(Store):
    query='离线缓存过期复查'
    url='https://example.org/guide'

    def setUp(self):
        super().setUp()
        self.encoded=[]
        def encode(texts):
            self.encoded.extend(texts)
            return [b'v' for _ in texts]
        for guard in (patch.object(vectors,'model_key',return_value='native-1'),
                      patch.object(vectors,'encode',side_effect=encode),
                      patch.object(vectors,'cosine',return_value=.1)):
            guard.start()
            self.addCleanup(guard.stop)

    def search(self,**kwargs):
        return self.call('Semantic',query=self.query,**kwargs)

    def test_offsets_multiple_passages_and_no_128_cap(self):
        body='\n'.join('实验编号'+str(i)+'，'+('📚离线缓存过期复查，核对第'+str(i)+'组' if i in (68,129,162) else '桌面整理'*35)
                       for i in range(180))
        self.call('Add',title='实验记录',body=body)
        res=self.search()
        self.assertEqual(res['compared'],180)
        row,=res['rows']
        self.assertEqual({p['line'] for p in row['passages']},{69,130,163})
        for p in row['passages']:
            self.assertEqual(body[p['offset']:p['offset']+len(p['quote'])],p['quote'])
        self.encoded.clear()
        again=self.search()
        self.assertEqual(again['index']['reused'],180)
        self.assertEqual(self.encoded,[self.query])
        self.assertEqual(again['rows'],res['rows'])

    def test_score_unique_text_once_without_merging_sources_or_context(self):
        a=self.call('Add',title='手册甲',body=(self.query+'\n')*400+'末行注记')
        b=self.call('Add',title='手册乙',body='另一份手册\n'+self.query)
        with patch.object(vectors,'cosine',return_value=.1) as cosine:
            result=self.search()
            self.assertEqual(cosine.call_count,3)
            self.assertEqual(result['index']['evaluated'],3)
            self.assertEqual(result['index']['segments'],403)
            self.assertEqual(result['compared'],3)
        found={r['id']:r for r in result['rows']}
        self.assertEqual(set(found),{a['id'],b['id']})
        self.assertEqual((found[a['id']]['line'],found[b['id']]['line']),(1,2))
        self.assertEqual(len(found[a['id']]['passages']),1)
        self.assertNotEqual(found[a['id']]['key'],found[b['id']]['key'])
        row=found[b['id']]
        ctx=self.call('SemanticVerify',query=self.query,target=dict(id=b['id'],rev=b['rev']),
                      key=row['key'],quote=row['quote'],offset=row['offset'])
        self.assertEqual(ctx['before'],'另一份手册\n')
        scoped=self.call('Semantic',id=a['id'],rev=a['rev'])
        self.assertEqual(scoped['index']['evaluated'],2)
        self.assertEqual([r['id'] for r in scoped['rows']],[b['id']])
        self.update(a,state='已撤回')
        after=self.search()
        self.assertEqual(after['index']['created'],0)
        self.assertEqual(after['index']['evaluated'],2)
        self.assertEqual(after['rows'],[row])

    def test_boundary_overlap_preserves_unicode_coordinates_and_rejects_stale_context(self):
        body='📚'*257+self.query+'字'*1000
        src=self.call('Add',body=body)
        row,=self.search()['rows']
        args=dict(query=self.query,target=dict(id=row['id'],rev=row['rev']),key=row['key'],
                  offset=row['offset'],quote=row['quote'])
        self.assertIn(self.query,row['quote'])
        self.assertEqual(self.call('SemanticVerify',**args)['before'],body[:row['offset']])
        with self.assertRaises(ValueError):
            self.call('SemanticVerify',**dict(args,offset=0))
        self.update(src,state='已撤回')
        with self.assertRaises(ValueError):
            self.call('SemanticVerify',**args)
        self.assertFalse(self.search()['rows'])
        with sqlite3.connect(index.path()) as db:
            self.assertEqual(db.execute('select count(*) from parts').fetchone()[0],0)

    def test_pending_update_resumes_unchanged_passages_no_copied_cache(self):
        self.call('Add',title='演练',body=self.query+'旧内容\n公开原文\n样本统计',url=self.url)
        self.search()
        pending=self.call('Add',body=self.query+'新内容\n公开原文\n样本统计',url=self.url)
        self.assertEqual(self.search()['index']['segments'],0)
        changed=self.update(pending,use=2)
        self.encoded.clear()
        fresh=self.search()
        self.assertEqual(self.encoded,[self.query+'新内容',self.query])
        self.assertEqual(fresh['index']['reused'],2)
        self.assertNotIn('旧内容',str(fresh))
        self.update(changed,notes='私有批注仅用于核实')
        self.assertEqual(self.search()['index']['created'],0)
        self.assertNotIn('私有批注仅用于核实',self.encoded)
        with zipfile.ZipFile(desk.backup()['path']) as archive:
            self.assertFalse(any('passages' in name for name in archive.namelist()))

    def test_missing_file_zone_clear_and_model_revision(self):
        r=self.call('Add',body=self.query)
        self.search()
        self.assertFalse(self.search(practice=True)['rows'])
        self.call('SemanticClear',confirm=True,practice=True)
        self.assertEqual(self.search()['index']['reused'],1)
        with patch.object(vectors,'model_key',return_value='native-2'):
            self.assertEqual(self.search()['index']['created'],1)
        with self.assertRaises(ValueError):self.call('SemanticClear')
        self.call('SemanticClear',confirm=True)
        self.assertFalse(index.path().exists())
        self.assertEqual(self.search()['index']['created'],1)
        (lib.base()/(r['id']+'.json')).unlink()
        self.assertEqual(self.search()['index']['segments'],0)

    def test_damaged_cache_falls_back_and_links_are_rejected(self):
        self.call('Add',body=self.query)
        path=index.path()
        path.write_bytes(b'not a sqlite database')
        r=self.search()
        self.assertFalse(r['index']['persistent'])
        self.assertEqual(len(r['rows']),1)
        self.call('SemanticClear',confirm=True)
        other=Path(desk.DATA)/'unrelated'
        other.write_text('do not change')
        path.symlink_to(other)
        with self.assertRaises(ValueError):self.search()
        with self.assertRaises(ValueError):self.call('SemanticClear',confirm=True)
        self.assertEqual(other.read_text(),'do not change')

    def test_change_during_encoding_not_visible(self):
        row=self.call('Add',body=self.query)
        def expire(texts):
            if not hasattr(self,'expired'):
                self.expired=self.update(row,state='已忽略')
            return [None]*len(texts)
        with patch.object(vectors,'encode',side_effect=expire):
            self.assertFalse(self.search()['rows'])
        self.assertFalse(self.search()['rows'])
