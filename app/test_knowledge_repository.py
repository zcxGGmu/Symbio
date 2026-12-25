import io
import json
import zipfile
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_audit as audit
import knowledge_repository as repo
import knowledge_web as web
import restore_backup
from test_knowledge_session import SessionBase


SHA='b'*40
URL='https://github.com/sample/guide'
META=dict(full_name='sample/guide',private=False,owner=dict(login='sample'),license=dict(spdx_id='MIT'))
DATA={'README.md':'# 导读\n\n课程','code/start.py':'print("仅作文本")','docs/intro.md':'第一章'+'文'*13000,
      'img/page.png':b'\x89PNG\r\n\x1a\nbinary','docs/data.dat':b'\x00abc'}


def package(files=DATA,sha=SHA):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:
        z.comment=sha.encode()
        for name,raw in files.items():z.writestr('guide-'+sha+'/'+name,raw)
    return buf.getvalue()


class Repository(SessionBase):
    def setUp(self):
        super().setUp()
        self.folder='具身智能'
        self.call('Folder',path=self.folder)
        self.call('Poll',session=self.sid,folder=self.folder)
        self.payload=package()

    def propose_zip(self,sha=SHA):
        packets=[json.dumps(META).encode(),json.dumps(dict(sha=sha)).encode(),self.payload]
        with patch.object(web,'request',side_effect=[(p,) for p in packets]) as fetch:
            token=self.propose('inspect',url=URL,ref='release/one')
            self.assertEqual(fetch.call_args.args[0],'https://codeload.github.com/sample/guide/zip/'+sha)
            self.assertIn('/commits/release%2Fone',fetch.call_args_list[1].args[0])
        self.assertEqual(self.c.pending['action'],'collect')
        self.assertNotIn('raw',self.call('Poll',session=self.sid)['pending'])
        return token

    def test_reading_is_pinned_when_queued_and_verified_before_delivery(self):
        key=self.decide(self.propose_zip())['id']
        row=lib.read(key)
        index=self.call('RepoIndex',id=key,version=1)['paths']
        pos=dict(id=key,rev=row['rev'],version=1,folder=self.folder,file=index.index('code/start.py')+1,
                 quote='仅作文本',offset=7)
        self.assertTrue(self.call('Reading',session=self.sid,stamp=1,reading=pos)['linked'])
        self.c.reading_event(f'SYMBIO_PIN {self.sid} question1\n'.encode())
        next_file=dict(pos,file=index.index('docs/intro.md')+1,quote='文',offset=12500)
        self.call('Reading',session=self.sid,stamp=2,reading=next_file)
        self.c.pin(self.sid,'question2')
        self.call('Reading',session=self.sid,stamp=3,reading=None)
        self.assertFalse(self.call('Reading',session=self.sid,stamp=2,reading=pos)['linked'])
        self.c.pin(self.sid,'question3')
        self.c.reading_event(f'SYMBIO_CONTEXT {self.sid} question1 {"b"*32}\n'.encode())
        data=json.loads((self.web.tmp/('reading-'+'b'*32+'.json')).read_text())
        self.assertEqual((data['path'],data['sha'],data['lines']),('code/start.py',SHA,[1,1]))
        self.assertEqual(data['selection'],pos['quote'])
        self.assertIn('print',data['before'])
        self.call('Poll',session=self.sid,folder='其他')
        self.assertEqual(self.direct('fileText',ids=[key],file=pos['file'])['path'],'code/start.py')
        self.assertEqual(self.c.selected,'其他')
        with self.assertRaises(ValueError):self.direct('files',ids=[key],folder='其他')
        self.call('Poll',session=self.sid,folder=self.folder)
        self.c.read.clear()
        self.c.allowed.clear()
        self.assertIsNone(self.c.context(self.sid,'question1'))
        chapter=self.c.context(self.sid,'question2')
        self.assertEqual((chapter['path'],chapter['part']),('docs/intro.md',2))
        self.assertEqual(len(chapter['before']),600)
        self.assertIsNone(self.c.context(self.sid,'question3'))
        self.assertFalse(self.c.read)  # A selection does not grant citation or write rights.
        self.assertIsNone(self.c.pending)
        self.assertEqual(row,lib.read(key))
        self.call('Reading',session=self.sid,stamp=4,reading=dict(next_file,offset=-1))
        self.c.pin(self.sid,'ambiguous')
        self.assertNotIn('lines',self.c.context(self.sid,'ambiguous'))
        self.call('Reading',session=self.sid,stamp=5,reading=pos)
        self.c.pin(self.sid,'old')
        self.decide(self.propose('delete',folder=self.folder,ids=[key]))
        self.assertIsNone(self.c.context(self.sid,'old'))

    def test_reading_is_bound_to_primary_zone_revision_and_expiry(self):
        row=self.call('Add',subject=self.folder,title='一篇文章',body='第一段\n\n不在选区')
        pos=dict(id=row['id'],folder=self.folder,version=1,rev=row['rev'],quote='第一段')
        other='session-00000000-0000-0000-0000-000000000000'
        self.assertFalse(self.call('Reading',session=other,stamp=1,reading=pos)['linked'])
        self.assertFalse(self.call('Reading',practice=True,session=self.sid,stamp=2,reading=pos)['linked'])
        self.web.focus=''
        self.call('Reading',session='',stamp=2,reading=pos)
        self.c.pin(self.sid,'first')
        self.web.focus=self.sid
        data=self.c.context(self.sid,'first')
        self.assertEqual(data['selection'],'第一段')
        self.assertNotIn('不在选区',str(data))
        self.c.pin(other,'different')
        self.assertIsNone(self.c.context(other,'different'))
        with patch('knowledge_session.time.monotonic',return_value=10**14):
            self.c.pin(self.sid,'expired')
        self.assertIsNone(self.c.context(self.sid,'expired'))
        for stamp,wrong in enumerate([dict(version=2),dict(rev=32),dict(folder='其他')],3):
            self.call('Reading',session=self.sid,stamp=stamp,reading=dict(pos,**wrong))
            self.c.pin(self.sid,'stale')
            self.assertIsNone(self.c.context(self.sid,'stale'))
        with self.assertRaises(ValueError):
            self.call('Reading',session=self.sid,stamp=6,reading=dict(pos,quote='大'*6001))
        self.call('Reading',session=self.sid,stamp=7,reading=pos)
        self.c.pin(self.sid,'removed')
        self.update(row,state='已撤回')
        self.assertIsNone(self.c.context(self.sid,'removed'))

    def test_no_write_before_consent_or_on_rejection(self):
        token=self.propose_zip()
        self.assertFalse((lib.base()/'repositories').exists())
        self.call('Decide',session=self.sid,token=token,approve=False)
        self.assertFalse(self.call('List')['rows'])
        self.assertFalse((lib.base()/'repositories').exists())

    def test_pinned_archive_offline_views_evidence_and_backup(self):
        receipt=self.decide(self.propose_zip())
        key=receipt['id']
        self.assertEqual(receipt['files'],len(DATA))
        self.assertEqual(len(self.call('List')['rows']),1)
        self.assertFalse(self.c.read)
        self.assertEqual(lib.version(lib.read(key))['body'],DATA['README.md'])
        digest=lib.version(lib.read(key))['origin']['archive']
        self.assertEqual(repo.path(digest).read_bytes(),self.payload)
        args=dict(id=key,version=1)
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            listing=self.call('RepoFiles',**args)
            files={r['path']:r['file'] for r in listing['items']}
            self.assertEqual(set(files),set(DATA))
            result=self.call('RepoFile',**args,file=files['code/start.py'])
            self.assertEqual(result['text'],DATA['code/start.py'])
            self.assertTrue(self.call('RepoFile',**args,file=files['img/page.png'])['image'].startswith('data:image/png;'))
            with self.assertRaises(ValueError):self.call('RepoFile',**args,file=files['docs/data.dat'])
            with self.assertRaises(ValueError):self.call('RepoFile',**args,file=-1)
            with patch.object(repo.subprocess,'run') as run:
                run.return_value.returncode=0
                self.call('RepoReveal',**args)
                self.assertEqual(run.call_args.args[0],['/usr/bin/open','-R',str(repo.path(digest))])
            self.assertEqual(self.direct('files',ids=[key],query='intro')['total'],1)
            file=files['docs/intro.md']
            text=self.direct('fileText',ids=[key],file=file)
            self.assertEqual(text['nextPart'],2)
            self.assertEqual(len(text['text']),repo.BLOCK)
            draft=dict(folder=self.folder,ids=[key],title='章节',body=f'来源 [1:r{file}.2]')
            with self.assertRaises(ValueError):self.direct('report',**draft)
            part=self.direct('fileText',ids=[key],file=file,part=2)
            self.assertEqual(text['text']+part['text'],DATA['docs/intro.md'])
            token=self.propose('report',**dict(draft,body=f'开头 [1:r{file}.1] 和结尾 [1:r{file}.2]'))
            with patch('knowledge_lens.packet',side_effect=lambda op,prompt,*_:dict(prompt=prompt)):
                self.assertIn('第一章',audit.prepare(self.c.pending)['prompt'])
            self.decide(token)
        backed=restore_backup.restore(desk.backup()['path'],desk.DATA/'restore')
        with patch.object(desk,'DATA',backed):
            self.assertEqual(self.call('RepoFiles',**args)['total'],len(DATA))
        repo.path(digest).write_bytes(b'broken')
        with self.assertRaises(ValueError):self.call('RepoFiles',**args)

    def test_reader_tree_chapter_markdown_images_and_version_binding(self):
        first={'课程/1.md':'# 标题\n\n'+'段落\n\n'*4500+'![图](../img/a%20b.svg)',
               '课程/2.md':'第二章','课程/code.py':'code','img/a b.svg':'<svg xmlns="http://www.w3.org/2000/svg"/>',
               'img/data.dat':b'\0\xff','img/page.webp':b'RIFF1234WEBPdata'}
        self.payload=package(first)
        key=self.decide(self.propose_zip())['id']
        self.assertEqual(self.call('List')['rows'][0]['repoVersion'],1)
        self.assertNotIn('repoVersion',lib.listing({},research=True)['rows'][0])
        ref=dict(id=key,version=1)
        with patch.object(web,'request',side_effect=AssertionError('local only')):
            paths=self.call('RepoIndex',**ref)['paths']
            self.assertEqual(paths,sorted(first))
            ids={p:i for i,p in enumerate(paths,1)}
            file=ids['课程/1.md']
            self.assertEqual(self.call('RepoChapter',**ref,file=file)['text'],first['课程/1.md'])
            self.assertEqual(self.direct('files',ids=[key],query='1.md')['items'][0]['file'],file)
            self.assertEqual(self.direct('fileText',ids=[key],file=file)['nextPart'],2)
            art=ids['img/a b.svg']
            batch=self.call('RepoImages',**ref,files=[art,ids['img/page.webp'],file,ids['img/data.dat']])['images']
            self.assertEqual(len(batch),2)
            self.assertTrue(batch[str(art)].startswith('data:image/svg+xml;base64,'))
            self.assertTrue(batch[str(ids['img/page.webp'])].startswith('data:image/webp;base64,'))
            for bad in (0,-1,True,len(first)+1):
                with self.assertRaises(ValueError):self.call('RepoChapter',**ref,file=bad)
            for bad in ([],[0],[art]*9):
                with self.assertRaises(ValueError):self.call('RepoImages',**ref,files=bad)
            with self.assertRaises(ValueError):self.call('RepoChapter',**ref,file=ids['img/data.dat'])
            with self.assertRaises(ValueError):self.call('RepoIndex',id=key,version=2)
        self.payload=package({'README.md':'新版','second/1.md':'新章节'},sha='c'*40)
        self.decide(self.propose_zip('c'*40))
        self.assertEqual(self.call('List')['rows'][0]['repoVersion'],1)
        self.assertEqual(self.call('RepoIndex',**ref)['paths'],paths)
        self.assertEqual(self.call('RepoChapter',id=key,version=2,file=2)['text'],'新章节')

    def test_only_explicitly_requested_public_chapter_images(self):
        link='https://example.org/diagram.png'
        self.payload=package({'guide.md':'![示意图]('+link+')'})
        ref=dict(id=self.decide(self.propose_zip())['id'],version=1,file=1)
        with patch.object(web,'request',return_value=(DATA['img/page.png'],'image/png',link)) as request:
            self.call('RepoChapter',**ref)
            for url in ('https://example.org/other','http://127.0.0.1/private','file:///secret'):
                with self.assertRaises(ValueError):self.call('RepoExternal',**ref,url=url)
            request.assert_not_called()
            self.assertTrue(self.call('RepoExternal',**ref,url=link)['image'].startswith('data:image/png'))
            request.assert_called_once_with(link,limit=5*1024*1024)

    def test_upgrading_readme_and_duplicate_version(self):
        with lib.writing():
            prior=lib.capture(dict(title='guide',url=URL,subject=self.folder,body='旧首页',origin=dict(sha=SHA),
                              coverage='项目说明'),original=True)
        for i in range(2):
            saved=self.decide(self.propose_zip())
            self.assertEqual(saved['archiveVersion'],2)
            self.assertEqual(saved['id'],prior['id'])
        row=lib.read(prior['id'])
        self.assertEqual((len(row['versions']),row['version'],row['pending']),(2,1,2))
        self.assertEqual(self.call('List')['rows'][0]['repoVersion'],2)
        self.assertEqual(self.call('RepoFiles',id=row['id'],version=2)['total'],len(DATA))
        self.assertEqual(len(list(f for f in (lib.base()/'repositories').glob('*.zip') if not f.name.startswith('.'))),1)

    def test_zip_validation_and_no_readme(self):
        info=repo.describe('sample/guide',SHA,META,package({'src/main.py':'code'}))
        self.assertEqual(info['origin']['files'],1)
        self.assertIn('src/main.py',info['body'])
        for bad in (package({'../escape':'bad'}),package(sha='a'*40),self.payload[:70],b'invalid'):
            with self.assertRaises(ValueError):repo.describe('sample/guide',SHA,META,bad)
        with patch.object(web,'request',return_value=(b'{"private":true}',)) as get,self.assertRaises(ValueError):
            web.original(URL)
        get.assert_called_once()

    def test_failed_save_does_not_leave_orphan_archive(self):
        token=self.propose_zip()
        digest=self.c.pending['data']['origin']['archive']
        with patch.object(lib,'capture',side_effect=ValueError('写入失败')),self.assertRaises(ValueError):
            self.decide(token)
        self.assertFalse(repo.path(digest).exists())
