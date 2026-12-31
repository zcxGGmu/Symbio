"""Batch collection exercises saved snapshots and the real approval channel, fully offline."""
from concurrent.futures import ThreadPoolExecutor
import json
import threading
import time
from unittest.mock import patch

import knowledge as lib
import knowledge_library as shelf
import knowledge_pdf as pdf
import knowledge_session as sessions
import knowledge_web as web
from ai_providers import knowledge as providers
from test_knowledge_pdf import RAW, OUTPUT, URL
from test_knowledge_session import SessionBase


def page(url):
    return dict(title='公开资料 '+url[-1],url=url,kind='文章',coverage='节选',author='观测站',
                body='公开记录 '+url[-1],locator='2026-01-01')


A='https://example.org/a'
B='https://example.org/b'
C='https://example.org/c'


class Batch(SessionBase):
    def setUp(self):
        super().setUp()
        self.folder='新目录'
        self.call('Folder',path=self.folder)
        self.call('Poll',session=self.sid,folder=self.folder)

    def test_pinned_snapshot_explicit_subset_and_replay(self):
        with patch.object(web,'original',side_effect=page) as fetch:
            token=self.propose('batch',urls=[A,B,A,'file:///private/path',C])
        self.assertEqual(fetch.call_count,3)
        proposal=self.call('Poll',session=self.sid,folder='别处')['pending']
        self.assertEqual(proposal['folder'],self.folder)
        self.assertIn('重复',proposal['items'][2]['error'])
        self.assertNotIn('/private/path',str(proposal))
        self.assertFalse(self.call('List')['rows'])
        for selected in (None,[],[True],[1,1],[0],[2,3],[4],[6],['2'],[{}]):
            with self.subTest(selected=selected),self.assertRaises(ValueError):
                self.decide(token,selected=selected)
        self.assertFalse(self.call('List')['rows'])
        reply=self.decide(token,selected=[2,5],folder='别处',urls=[A])
        self.assertEqual([e['index'] for e in reply['results']],[1,2,3,4,5])
        self.assertTrue(reply['results'][0]['skipped'])
        self.assertNotIn('公开记录 a',str(reply))
        self.assertEqual([e['id'] for e in reply['results'] if 'id' in e],list(map(shelf.key_for,[B,C])))
        self.assertTrue(all(r['folder']==self.folder for r in reply['results']))
        self.assertTrue(all(r['subject']==self.folder for r in self.call('List')['rows']))
        with self.assertRaises(ValueError):self.decide(token,selected=[1])

    def test_destination_is_used_without_authorizing_the_folder(self):
        self.call('Add',subject=self.folder,title='其余资料',body='已归档')
        self.call('Folder',path='选中')
        self.call('Poll',session=self.sid,folder='选中')
        self.direct('folder',folder=self.folder)
        with patch.object(web,'original',side_effect=page):
            token=self.propose('batch',urls=[A,B])
        self.assertEqual(self.c.pending['folder'],self.folder)
        receipt=self.decide(token,selected=[2])
        key=receipt['results'][1]['id']
        self.assertEqual(self.c.filed,{key:self.folder})
        self.assertEqual(self.c.selected,'选中')
        self.assertEqual(self.direct('read',ids=[key])['folder'],self.folder)

    def test_malformed_and_all_failed(self):
        with patch.object(web,'original',side_effect=AssertionError('no download')):
            for args in ({},dict(urls=[]),dict(urls=[A]*9),dict(urls=[A],candidates=[]),
                         dict(urls=[A],selected=[1]),dict(urls=[A],readmeOnly=True),dict(urls='a')):
                with self.subTest(args=args),self.assertRaises(ValueError):
                    self.c.prepare(self.sid,dict(action='batch',plan='核对',**args))
            result=self.direct('batch',urls=['https://example.org/?token=secret','http://127.0.0.1'])
            self.assertTrue(all('error' in r and 'id' not in r for r in result['results']))
            self.assertNotIn('secret',str(result))
        self.assertFalse(self.call('List')['rows'])

    def test_candidate_batch_keeps_coverage_and_stale_entries_are_not_written(self):
        old=self.call('Add',**page(A),subject='另一个目录')
        with patch('knowledge_feeds.discovery',return_value=([page(A),dict(page(B),coverage='摘要'),page(C)],[])):
            keys=[r['key'] for r in self.direct('discover',query='观测')['candidates']]
        token=self.propose('batch',candidates=keys+['absent'])
        self.assertTrue(self.c.pending['items'][0]['existing'])
        self.update(old,notes='并发变更')
        concurrent=self.call('Add',**page(C),subject='另一个目录')
        items=self.decide(token,selected=[1,2,3])['results']
        self.assertEqual([i['index'] for i in items if 'error' in i],[1,3,4])
        self.assertTrue(all('id' not in r for r in items if 'error' in r))
        self.assertEqual(lib.version(lib.read(items[1]['id']))['coverage'],'摘要')
        for row in (old,concurrent):
            self.assertEqual(shelf.paths(lib.read(row['id'])),['另一个目录'])

    def test_recreated_folder_rejects_single_writes_too(self):
        for op,data in (('createNote',dict(title='计划',body='待核对')),('inspect',dict(url=A))):
            with self.subTest(op=op),patch.object(web,'original',side_effect=page):
                token=self.propose(op,**data)
                lib.write(lib.base()/'folders.json',[])
                self.call('Folder',path=self.folder)
                with self.assertRaisesRegex(ValueError,'目标目录已变化'):
                    self.decide(token)
                self.assertFalse(self.call('List')['rows'])

    def test_recreated_folder_does_not_inherit_approval(self):
        with patch.object(web,'original',side_effect=page):
            token=self.propose('batch',urls=[A,B])
        lib.write(lib.base()/'folders.json',[])
        self.call('Folder',path=self.folder)
        result=self.decide(token,selected=[1,2])
        self.assertTrue(all('error' in r for r in result['results']))
        self.assertFalse(self.call('List')['rows'])

    def test_paper_attachment_limit_and_poll_never_send_binary(self):
        with patch.object(web,'request',return_value=(RAW,'application/pdf',URL)), \
                patch.object(pdf,'process',return_value=json.dumps(OUTPUT).encode()):
            with patch.object(sessions,'BATCH_RAW_LIMIT',len(RAW)-1):
                blocked=self.direct('batch',urls=[URL])
                self.assertIn('附件',blocked['results'][0]['error'])
            token=self.propose('batch',urls=[URL,URL.replace('/pdf/','/abs/')])
        proposal=self.call('Poll',session=self.sid)['pending']
        self.assertNotIn('raw',json.dumps(proposal))
        self.assertEqual(proposal['items'][0]['origin']['pages'],3)
        result=self.decide(token,selected=[1])['results']
        origin=lib.version(lib.read(result[0]['id']))['origin']
        self.assertEqual(pdf.original(origin),RAW)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_refusal_does_not_save(self):
        with patch.object(web,'original',side_effect=page):
            token=self.propose('batch',urls=[A,B])
        self.assertTrue(self.call('Decide',token=token,session=self.sid,approve=False)['stopTurn'])
        self.assertFalse(self.call('List')['rows'])

    def test_cancellation_while_fetching_discards_all(self):
        def cancel(url):
            self.signal.unlink()
            return page(url)
        with patch.object(web,'original',side_effect=cancel) as fetch,self.assertRaises(ValueError):
            self.direct('batch',urls=[A,B])
        fetch.assert_called_once_with(A)
        self.assertFalse(self.call('List')['rows'])
        self.assertIsNone(self.c.pending)

    def test_expiration_rejects_entire_pending_list(self):
        with patch.object(web,'original',side_effect=page):
            token=self.propose('batch',urls=[A,B])
        self.c.expires=0
        with self.assertRaisesRegex(ValueError,'确认已失效'):
            self.decide(token,selected=[1,2])
        self.assertFalse(self.call('List')['rows'])

    def test_cancellation_after_one_save_keeps_only_confirmed_results(self):
        with patch.object(web,'original',side_effect=page):
            token=self.propose('batch',urls=[A,B])
        save=lib.capture
        def stop(*a,**kw):
            receipt=save(*a,**kw)
            self.signal.unlink()
            return receipt
        with patch.object(lib,'capture',side_effect=stop):
            result=self.decide(token,selected=[1,2])['results']
        self.assertEqual(result[0]['id'],shelf.key_for(A))
        self.assertIn('error',result[1])
        self.assertNotIn('id',result[1])
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_codex_reads_only_approved_new_sources(self):
        old=self.call('Add',subject='私有',title='私有标题',body='私有正文',url=A)
        scope=providers.scope({})[0]
        event=threading.Event()
        tool=providers.KnowledgeTool(scope,event)
        self.assertIn('batch',tool.schema['properties']['action']['enum'])
        self.assertIn('batch',providers.INSTRUCTIONS)
        channel=dict(session=providers.SESSION)
        with patch.object(web,'original',side_effect=page),ThreadPoolExecutor(1) as pool:
            job=pool.submit(tool,dict(action='batch',plan='测试',urls=[A,B,C],folder=self.folder))
            try:
                for _ in range(150):
                    proposal=tool.handle(dict(channel,op='knowledgePoll'))['pending']
                    if proposal:break
                    time.sleep(.01)
                self.assertTrue(proposal)
                receipt=tool.handle(dict(channel,op='knowledgeDecide',approve=True,token=proposal['token'],selected=[1,3]))
                self.assertEqual(receipt['results'][0]['id'],old['id'])
                sent=job.result(timeout=3)
            finally:event.set()
        self.assertNotIn(old['id'],str(sent))
        self.assertNotIn('私有',str(sent))
        self.assertNotIn('公开资料 b',str(sent))
        self.assertEqual(set(tool.grants),{shelf.key_for(C)})
        self.assertEqual(shelf.paths(lib.read(old['id'])),['私有',self.folder])
        self.assertEqual(lib.read(old['id'])['pending'],2)
