import base64
import hashlib
import json
import threading
import time
import zipfile
from pathlib import Path
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_assets as art
import knowledge_repository as repo
import knowledge_web as web
import restore_backup
from test_knowledge import Store
from test_knowledge_repository import package, META, SHA
from test_knowledge_web import URL, PAGE

PNG=b'\x89PNG\r\n\x1a\nimage'
LINK='https://labs.example.org/diagram.png'


class Illustrations(Store):
    def snapshot(self,markup,legacy=False):
        with patch.object(web,'request',return_value=(markup.encode(),'text/html',URL)):
            page=web.original(URL)
        if legacy:del page['origin']['illustrations']
        with lib.writing():return lib.capture(page,original=True)

    def test_article_offline_backup_versions_and_missing_blob(self):
        markup=PAGE.replace('<p>研究结果','<img src="/mini.png" srcset="/mini.png 180w, /diagram.png 1100w"><p>研究结果')
        first=self.snapshot(markup)
        self.assertEqual(lib.version(first)['origin']['illustrations'][0]['url'],LINK)
        key=first['id']
        before=(lib.base()/(key+'.json')).read_bytes()
        local=dict(id=key,index=0,localOnly=True)
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            with self.assertRaisesRegex(ValueError,'回原文'):self.call('Artwork',version=1,**local)
        with patch.object(web,'request',return_value=(PNG,'image/png',LINK)) as fetch:
            art.backfill(key,art.stats())
            old=self.call('Artwork',id=key,version=1,index=0)
            self.assertEqual(old['image'],repo.image_data(PNG))
            fetch.assert_called_once()
        self.assertEqual(before,(lib.base()/(key+'.json')).read_bytes())
        self.snapshot(markup.replace('研究结果','新的研究结果'))
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            with self.assertRaisesRegex(ValueError,'回原文'):self.call('Artwork',version=2,**local)
        with patch.object(web,'request',return_value=(PNG+b'v2','image/png',LINK)) as fetch:
            art.backfill(key,art.stats())
            fetch.assert_called_once()
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            file=Path(desk.backup()['path'])
            with zipfile.ZipFile(file) as z:
                self.assertEqual(len([p for p in z.namelist() if p.endswith('.img')]),2)
            restored=restore_backup.restore(file,desk.DATA/'restore')
            with patch.object(desk,'DATA',restored):
                self.assertEqual(old,self.call('Artwork',id=key,version=1,index=0))
                self.assertEqual(repo.image_data(PNG+b'v2'),self.call('Artwork',id=key,version=2,index=0)['image'])
                self.assertEqual(dict(image=repo.image_data(PNG)),self.call('Artwork',version=1,**local))
                self.assertEqual(dict(image=repo.image_data(PNG+b'v2')),self.call('Artwork',version=2,**local))
        blob=art.path(art.sha(PNG),'.img')
        blob.write_bytes(b'corrupt')
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            with self.assertRaisesRegex(ValueError,'回原文'):self.call('Artwork',version=1,**local)
        with patch.object(web,'request',return_value=(PNG+b'v2','image/png',LINK)):
            with self.assertRaisesRegex(ValueError,'图片已变化'):self.call('Artwork',id=key,version=1,index=0)
        self.assertEqual(blob.read_bytes(),b'corrupt')

    def test_legacy_requires_matching_original_and_is_then_offline(self):
        markup=PAGE.replace('<p>研究结果','<img data-original="/diagram.png"><p>研究结果')
        key=self.snapshot(markup,True)['id']
        with patch.object(web,'original',side_effect=AssertionError('必须使用快照中的图序')):
            with self.assertRaisesRegex(ValueError,'回原文'):
                self.call('Artwork',id=key,version=1,index=0,localOnly=True)
        with patch.object(web,'request',return_value=(PAGE.encode(),'text/html',URL)) as fetch:
            stats=art.stats()
            art.backfill(key,stats)
            self.assertEqual(stats['skipped'],1)
            fetch.assert_called_once()
        with patch.object(art,'RETRY',{}),patch.object(web,'request',side_effect=[
                (markup.encode(),'text/html',URL),(PNG,'image/png',LINK)]) as fetch:
            art.backfill(key,art.stats())
            self.assertEqual(fetch.call_count,2)
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            self.assertEqual(self.call('Artwork',id=key,version=1)['pictures'][0]['url'],LINK)
            self.assertEqual(self.call('Artwork',id=key,version=1,index=0)['image'],repo.image_data(PNG))

    def test_all_markdown_chapters_local_pinning_and_external_dedup(self):
        embedded='https://github.com/sample/guide/blob/main/assets/diagram.png?raw=1'
        raw=package({'README.md':'![图](assets/diagram.png)',
                     'assets/diagram.png':PNG,'course/a.mdx':'![图][paper]\n\n[paper]: '+LINK,
                     'course/b.md':'<img alt="图" src="'+LINK+'">\n![本地]('+embedded+')',
                     'course/c.md':'[link](https://example.org/never)\n~~~md\n![例](https://example.org/demo)\n~~~',
                     'demo.py':'![example](https://example.org/not-markdown)'})
        article=repo.describe('sample/guide',SHA,META,raw)
        with lib.writing(),repo.attach(article,raw):
            row=lib.capture(article,original=True)
        key=row['id']
        with patch.object(web,'request',return_value=(PNG,'image/png',LINK)) as fetch:
            stats=art.stats()
            art.backfill(key,stats)
            self.assertEqual(stats,dict(total=1,missing=0,saved=1,skipped=0))
            fetch.assert_called_once_with(LINK,limit=art.LIMIT)
        ref=dict(id=key,version=1)
        paths=self.call('RepoIndex',**ref)['paths']
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            for name in ('course/a.mdx','course/b.md'):
                image=self.call('RepoExternal',**ref,file=paths.index(name)+1,url=LINK)
                self.assertEqual(image['image'],repo.image_data(PNG))
            with self.assertRaises(ValueError):
                self.call('RepoExternal',**ref,file=paths.index('course/c.md')+1,url='https://example.org/never')
            with self.assertRaises(ValueError):
                self.call('RepoExternal',**ref,file=paths.index('README.md')+1,url=LINK)
            self.assertEqual(repo.path(article['origin']['archive']).read_bytes(),raw)

    def test_github_readme_links_omit_code_and_private_sources(self):
        v=dict(url='https://github.com/sample/guide',origin=dict(sha=SHA,path='docs/README.md'))
        base='https://raw.githubusercontent.com/sample/guide/'+SHA+'/'
        md="""![图](../assets/图.svg)
<img data-src="/logo.png">
![外部](https://github.com/elsewhere/guide/blob/main/diagram.png)
![图](https://raw.githubusercontent.com/sample/guide/master/flow.svg)
![图](https://example.org/image?token=xxx)
<img src="https://127.0.0.1/foo">
<!-- ![计数](https://example.org/pixel) -->
`![code](https://example.org/code)`
"""
        self.assertCountEqual(list(art.links(v,md)),[base+'assets/%E5%9B%BE.svg',base+'logo.png',
            'https://raw.githubusercontent.com/elsewhere/guide/main/diagram.png',base+'flow.svg'])

    def test_enter_and_capture_racing_reader_share_one_transfer(self):
        row=self.snapshot(PAGE.replace('<p>研究结果','<img src="/diagram.png"><p>研究结果'))
        key=row['id']
        started=threading.Event()
        release=threading.Event()
        def fetch(*args,**kw):
            started.set()
            release.wait(3)
            return PNG,'image/png',LINK
        with patch('knowledge_feeds.action',return_value={}),patch.object(web,'request',side_effect=fetch) as request:
            self.call('Enter')
            self.assertTrue(started.wait(2))
            with patch('knowledge_session.action',return_value=dict(id=key,title='已保存')):
                self.call('Decide',approve=True)
            release.set()
            self.call('Artwork',id=key,version=1,index=0)
            for _ in range(150):
                if not art.status()['running']:break
                time.sleep(.02)
            self.assertFalse(art.status()['running'])
            request.assert_called_once()
            with self.assertRaises(ValueError):self.call('Artwork',id=key,version=1,index=0,practice=True)

    def test_github_api_fallback_bound_to_path_commit_and_content(self):
        url='https://raw.githubusercontent.com/sample/guide/'+SHA+'/img/arch.png'
        info=dict(type='file',path='img/arch.png',size=len(PNG),encoding='base64',
                  sha=hashlib.sha1(b'blob %d\0'%len(PNG)+PNG).hexdigest(),content=base64.b64encode(PNG).decode())
        with patch.object(web,'request',side_effect=[ValueError('503'),(json.dumps(info).encode(),)]) as fetch:
            self.assertEqual(art.request_image(url)[0],PNG)
            self.assertEqual(fetch.call_args.args[0],'https://api.github.com/repos/sample/guide/contents/img/arch.png?ref='+SHA)
        for change in [dict(sha='0'*40),dict(path='elsewhere.png')]:
            with patch.object(web,'request',side_effect=[ValueError('503'),(json.dumps(dict(info,**change)).encode(),)]):
                with self.assertRaises(ValueError):art.request_image(url)

    def test_more_than_32_figures_and_repeated_anchors(self):
        tags=''.join('<img src="/fig%d.png">'%i for i in range(86))
        r=self.snapshot(PAGE.replace('<p>研究结果',tags+'<p>研究结果'))
        self.assertEqual(len(lib.version(r)['origin']['illustrations']),86)

    def test_failure_isolated_ignored_and_no_executable_markup(self):
        row=self.snapshot(PAGE.replace('<p>研究结果','<img src="/bad"><img src="/diagram.png"><p>研究结果'))
        stats=art.stats()
        with patch.object(web,'request',side_effect=[(b'<html><svg></svg></html>','text/html',URL),
                                                     (PNG,'image/png',LINK)]):
            art.backfill(row['id'],stats)
        self.assertEqual(stats,dict(total=2,saved=1,missing=1,skipped=0))
        self.update(row,state='已忽略')
        with patch.object(web,'request',side_effect=AssertionError('ignored')):
            art.backfill(row['id'],art.stats())
            with self.assertRaises(ValueError):self.call('Artwork',id=row['id'],version=1,index=1)
