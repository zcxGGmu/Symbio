"""Offline background imports, stale destinations and retry/privacy boundaries."""
import threading
import time
import zipfile
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_tasks as tasks
import knowledge_web as web
from test_knowledge import Store


A,B,C=['https://example.org/'+letter for letter in 'abc']


def page(url):
    return dict(title='记录 '+url[-1],url=url,kind='文章',coverage='节选',author='测站',
                body='公开正文 '+url[-1],locator='第 1 段')


class TaskTests(Store):
    def setUp(self):
        super().setUp()
        self.folder='归档'
        self.call('Folder',path=self.folder)
        self.addCleanup(self.drain)

    def drain(self):
        for _ in range(400):
            with desk.LOCK:
                if not any(str(root).startswith(str(desk.DATA)) for root in tasks.QUEUES):return
            time.sleep(.01)
        self.fail('后台收集未结束')

    def preview(self,*urls,practice=False):
        return self.call('TaskPreview',folder=self.folder,urls=list(urls),practice=practice)['token']

    def start(self,token,**kw):
        return self.call('TaskStart',token=token,approve=True,**kw)['jobs'][0]

    def jobs(self,practice=False):
        return self.call('TaskList',practice=practice)['jobs']

    def test_consent_pins_inputs_and_rejects_wrong_zone_or_replay(self):
        with patch.object(web,'original',side_effect=page) as fetch:
            token=self.preview(A)
            self.assertFalse(self.jobs())
            with self.assertRaises(ValueError):self.start(token,practice=True)
            with self.assertRaises(ValueError):self.call('TaskStart',token=token)
            fetch.assert_not_called()
            self.start(token,urls=[B])
            with self.assertRaises(ValueError):self.start(token)
            self.drain()
            fetch.assert_called_once_with(A)
        self.assertFalse(self.jobs(practice=True))
        self.assertEqual(self.jobs()[0]['items'][0]['state'],'saved')
        self.assertEqual(self.call('List')['rows'][0]['subject'],self.folder)
        self.assertNotIn('公开正文',(lib.base()/'tasks.json').read_text())
        with zipfile.ZipFile(desk.backup()['path']) as archive:
            self.assertFalse(any(f.endswith('/tasks.json') for f in archive.namelist()))

    def test_secret_parameters_do_not_enter_the_queue_or_retry_history(self):
        for name in ('accessToken','authToken','clientSecret','X-Amz-Credential','jwt','ticket','passcode','%61ccessToken'):
            url=A+'?'+name+'=example'
            with self.subTest(name=name),self.assertRaises(ValueError):self.preview(url)
            self.assertFalse(tasks.remember(self.folder,[url]))
        self.assertFalse(self.jobs())

    def test_chat_can_retry_public_failures_without_sharing_local_tokens(self):
        from ai_providers import knowledge as providers
        tool=providers.KnowledgeTool(providers.scope({})[0],threading.Event())
        with patch.object(web,'original',side_effect=ValueError('提取失败')):
            result=tool(dict(action='batch',plan='收集',folder=self.folder,urls=[A,'file:///private']))
            token=tool.channel.operations[-1]['retry']
            self.assertNotIn(token,str(result))
            self.assertEqual(self.jobs()[0]['id'],token)
            self.assertEqual([r['url'] for r in self.jobs()[0]['items']],[A])
            tool(dict(action='inspect',plan='提取',folder=self.folder,url=B))
            self.assertEqual(tool.channel.operations[-1]['retry'],self.jobs()[0]['id'])
            self.assertEqual(self.jobs()[0]['items'][0]['url'],B)
            self.assertNotIn('https:',str(tool.channel.operations))
            self.assertFalse(self.call('List')['rows'])

    def test_existing_sources_are_skipped_or_only_linked(self):
        a=self.call('Add',subject=self.folder,url=A,title='原笔记',body='私人正文')
        b=self.call('Add',subject='其他',url=B,title='其他笔记',body='不可覆盖')
        with patch.object(web,'original',side_effect=AssertionError('不应重复下载')) as fetch:
            self.start(self.preview(A,B))
            self.drain()
            fetch.assert_not_called()
        self.assertEqual(self.call('Read',id=a['id'])['rev'],a['rev'])
        linked=lib.read(b['id'])
        self.assertEqual(linked['also'],[self.folder])
        self.assertEqual(linked['versions'],b['versions'])
        self.assertEqual([x['state'] for x in self.jobs()[0]['items']],['skipped','saved'])

    def test_retry_only_failed_items_and_do_not_keep_raw_errors(self):
        def network(url):
            if url==B:raise ValueError('failed /Users/private/path ?token=abcd')
            return page(url)
        with patch.object(web,'original',side_effect=network):
            self.start(self.preview(A,B,C))
            self.drain()
        job=self.jobs()[0]
        self.assertEqual([r['state'] for r in job['items']],['saved','failed','saved'])
        self.assertNotIn('private',str(job))
        self.assertNotIn('token=',str(job))
        with patch.object(web,'original',side_effect=page) as fetch:
            self.start(self.preview(*(r['url'] for r in job['items'] if r['state']=='failed')))
            self.drain()
            fetch.assert_called_once_with(B)
        self.assertEqual(len(self.call('List')['rows']),3)
        self.call('TaskClear')
        self.assertFalse(self.jobs())
        self.assertEqual(len(self.call('List')['rows']),3)

    def test_stopping_inflight_work_retains_saved_sources_and_allows_next_job(self):
        started=threading.Event()
        release=threading.Event()
        def network(url):
            if url==B:
                started.set()
                release.wait(3)
            return page(url)
        with patch.object(web,'original',side_effect=network):
            first=self.start(self.preview(A,B))
            try:
                self.assertTrue(started.wait(2))
                self.assertEqual([r['state'] for r in self.jobs()[0]['items']],['saved','running'])
                self.start(self.preview(C))
                self.assertEqual(self.jobs()[0]['items'][0]['state'],'queued')
                with self.assertRaises(ValueError):self.call('TaskStop',id=first['id'],practice=True)
                self.call('TaskStop',id=first['id'])
            finally:release.set()
            self.drain()
        self.assertEqual({r['url'] for r in self.call('List')['rows']},{A,C})
        self.assertEqual(next(j for j in self.jobs() if j['id']==first['id'])['items'][1]['state'],'stopped')

    def test_clear_during_inflight_stop_cannot_restore_private_history(self):
        started=threading.Event()
        release=threading.Event()
        def network(url):
            started.set()
            release.wait(3)
            raise ValueError('限流')
        with patch.object(web,'original',side_effect=network):
            job=self.start(self.preview(A))
            try:
                self.assertTrue(started.wait(2))
                self.call('TaskStop',id=job['id'])
                self.assertFalse(self.call('TaskClear')['jobs'])
                with self.assertRaises(ValueError):self.call('TaskStop',id=job['id'])
            finally:release.set()
            self.drain()
        self.assertFalse(self.jobs())

    def test_background_thread_keeps_practice_zone(self):
        self.call('Folder',path=self.folder,practice=True)
        with patch.object(web,'original',side_effect=page):
            self.start(self.preview(A,practice=True),practice=True)
            self.drain()
        self.assertFalse(self.jobs())
        self.assertFalse(self.call('List')['rows'])
        self.assertEqual(len(self.call('List',practice=True)['rows']),1)

    def test_changed_directory_during_fetch_does_not_receive_import(self):
        def replace(url):
            with lib.writing():lib.write(lib.base()/'folders.json',[])
            self.call('Folder',path=self.folder)
            return page(url)
        with patch.object(web,'original',side_effect=replace):
            self.start(self.preview(A))
            self.drain()
        self.assertEqual(self.jobs()[0]['items'][0]['state'],'failed')
        self.assertFalse(self.call('List')['rows'])

    def test_unsafe_or_duplicate_links_never_enter_queue(self):
        for urls in ([A,A+'?utm_source=ad'],[A+'?access_token=private'],['https://localhost/a'],
                     ['https://test@example.org/x'],[],[A]*9):
            with self.subTest(urls=urls),self.assertRaises(ValueError):self.preview(*urls)
        self.assertFalse(self.jobs())

    def test_restart_marks_inflight_items_interrupted_without_running(self):
        with patch.object(tasks.threading,'Thread') as thread,patch.object(web,'original') as fetch:
            self.start(self.preview(B))
            thread.return_value.start.assert_called_once()
            with desk.LOCK:tasks.QUEUES.pop(lib.base())
            self.assertEqual(self.jobs()[0]['items'][0]['state'],'stopped')
            fetch.assert_not_called()
        self.assertFalse(self.call('List')['rows'])

    def test_chat_retry_keys_are_scoped_bounded_and_expire(self):
        key=tasks.remember(self.folder,['https://example.org/a?key=secret',A,B])
        job=self.jobs()[0]
        self.assertEqual(job['id'],key)
        self.assertFalse(self.jobs(practice=True))
        self.assertEqual([r['url'] for r in job['items']],[A,B])
        self.assertNotIn('secret',(lib.base()/'tasks.json').read_text())
        self.assertFalse(self.call('List')['rows'])
        with patch.object(time,'time',return_value=job['created']+tasks.RETENTION+1):
            self.assertFalse(self.jobs())
        self.assertEqual((lib.base()/'tasks.json').read_text(),'[]')
