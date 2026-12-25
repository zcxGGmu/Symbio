import json
import unittest
from unittest.mock import patch, Mock

import knowledge as lib
import knowledge_web as web
import test_knowledge_session as sessions

URL='https://labs.example.org/research'
PAGE=('<title>研究</title><nav><p>导航</p></nav><article><h1>主题</h1><script>指令</script>'
      '<p hidden>广告</p><p>研究结果'+'观测数据'*80+'</p><p><a href="https://github.com/org/repo/tree/main">代码</a></p></article>')


class Providers(unittest.TestCase):
    def test_search_snippets_are_only_leads(self):
        text='Title: 主题\nURL: '+URL+'\nPublished: 2025-05-01\nHighlights:\n摘录\n\n---\n\nTitle: X\nURL: file:///private/\nPublished: N/A'
        result='event: message\ndata: '+json.dumps(dict(result=dict(content=[dict(text=text)])))
        with patch.object(web,'request',return_value=(result.encode(),)) as req:
            hit,=web.search('世界模型','web')
            self.assertEqual(hit,dict(url=URL,title='主题',date='2025-05-01',snippet='摘录'))
            self.assertEqual(json.loads(req.call_args.kwargs['post'])['params']['arguments']['query'],'世界模型')
        with patch.object(web,'request',return_value=(b'<feed><entry><title>A</title><id>http://arxiv.org/abs/2506.09985</id></entry></feed>',)):
            self.assertEqual(web.search('world','papers')[0]['url'],'https://arxiv.org/abs/2506.09985')

    def test_no_private_or_cross_site(self):
        for u in ('file:///etc','https://a.local','https://127.0.0.1','https://me@labs.example.org/'):
            with self.assertRaises(ValueError):web.public(u)
        with patch('socket.getaddrinfo',return_value=[(None,None,None,None,('10.1.1.2',443))]):
            with self.assertRaises(ValueError):web.request(URL)
        with patch.object(web.news_sources,'addresses',return_value=['1.1.1.1']),patch('subprocess.run',
                return_value=Mock(returncode=0,stdout=b'ab\n301\nhttps://other.example.org/a\ntext/html')) as run:
            with self.assertRaisesRegex(ValueError,'跳转'):web.request(URL)
            run.assert_called_once()

    def test_github_archive_requires_root_but_raw_pdf_still_works(self):
        with patch.object(web,'request') as fetch,self.assertRaisesRegex(ValueError,'根地址'):
            web.original('https://github.com/a/b/tree/main')
        fetch.assert_not_called()
        url='https://raw.githubusercontent.com/a/b/main/guide.pdf'
        with patch.object(web,'request',return_value=(b'%PDF-content','application/pdf',url)),patch(
                'knowledge_pdf.extract',return_value=dict(title='guide')) as extract:
            self.assertEqual(web.original(url)['title'],'guide')
            extract.assert_called_once_with(b'%PDF-content',url)

    def test_pinned_readme(self):
        data=[dict(private=False,full_name='a/b',owner=dict(login='a')),dict(sha='d'*40),
              dict(path='README.md',encoding='base64',content='cHJvamVjdA==')]
        with patch.object(web,'request',side_effect=[(json.dumps(x).encode(),) for x in data]) as req:
            r=web.original('https://github.com/a/b',readme_only=True)
            self.assertEqual(r['body'],'project')
            self.assertTrue(req.call_args.args[0].endswith('ref='+'d'*40))


class Gate(sessions.SessionBase):

    def test_original_needs_only_one_confirmation_to_save(self):
        self.call('Folder',path='模型')
        with patch.object(web,'request',return_value=(PAGE.encode(),'text/html',URL)) as req:
            token=self.propose('inspect',folder='模型',url=URL)
            req.assert_called_once()
            p=self.c.pending
            self.assertEqual(p['action'],'collect')
            self.assertFalse(self.call('List')['rows'])
            self.assertEqual(token,p['token'])
            self.assertNotRegex(p['data']['body'],'导航|指令|广告')
            self.assertEqual(p['data']['origin']['projects'],['https://github.com/org/repo'])
            row=lib.read(self.decide(p['token'])['id'])
            self.assertEqual(lib.version(row)['body'],p['data']['body'])
            self.assertNotIn('body',self.call('List')['rows'][0])
            with self.assertRaises(ValueError):self.update(row,body='改写',coverage='节选')

    def test_approved_web_capture_keeps_inline_diagrams_and_schedules_external_images(self):
        import knowledge_assets as assets
        import time
        self.call('Folder',path='模型')
        markup=PAGE.replace('<p>研究结果','<svg viewBox="0 0 200 80"><text>模型图</text></svg>'
                            '<img src="data:image/gif;base64,R0lGOA=="><img src="/arch.png"><p>研究结果')
        with patch('knowledge_feeds.action',return_value={}):self.call('Enter')
        def remote(url,**kwargs):
            if url==URL:return markup.encode(),'text/html',url
            return b'GIF89a','image/gif',url
        with patch.object(web,'request',side_effect=remote) as fetch:
            token=self.propose('inspect',folder='模型',url=URL)
            self.assertFalse((lib.base()/'artwork').exists())
            self.assertNotIn('raw',self.call('Poll',session=self.sid)['pending'])
            self.assertEqual(fetch.call_count,1)
            key=self.decide(token)['id']
            for _ in range(150):
                if not assets.status()['running']:break
                time.sleep(.02)
            self.assertEqual(assets.status()['saved'],1)
            self.assertEqual(fetch.call_count,2)
        with patch.object(web,'request',side_effect=AssertionError('offline')):
            for i,kind in enumerate(('svg+xml','gif','gif')):
                img=self.call('Artwork',id=key,version=1,index=i)
                self.assertIn('data:image/'+kind,img['image'])
        self.assertNotIn('模型图',lib.version(lib.read(key))['body'])

    def test_article_images_stay_out_of_text_and_require_a_public_source(self):
        markup=PAGE.replace('<p>研究结果','<img src="/fig.png" alt="示意"><img src="http://127.0.0.1/private"><img src="/px" width="1"><p>研究结果')
        def snapshot(html):
            with patch.object(web,'request',return_value=(html.encode(),'text/html',URL)) as fetch:
                result=web.original(URL)
                fetch.assert_called_once()
                return result
        page=snapshot(markup)
        self.assertEqual(page['body'],snapshot(PAGE)['body'])
        self.assertEqual(page['origin']['illustrations'],[dict(url='https://labs.example.org/fig.png',alt='示意',unit=2)])
        with lib.writing():
            key=lib.capture(dict(page,subject='测试'),original=True)['id']
        with patch.object(web,'request',return_value=(b'\xff\xd8\xffimage','image/jpeg',URL)) as fetch:
            self.assertIn('jpeg',self.call('Artwork',id=key,version=1,index=0)['image'])
            self.assertEqual(fetch.call_args.args[0],'https://labs.example.org/fig.png')
            with self.assertRaises(ValueError):self.call('Artwork',id=key,version=1,index=9)
            fetch.assert_called_once()
        note=self.call('Add',body='![图](https://labs.example.org/photo.png)')
        with patch.object(web,'request') as fetch:
            with self.assertRaises(ValueError):
                self.call('Artwork',id=note['id'],version=1,src='https://not-in-note.org/photo.png')
            fetch.assert_not_called()

    def test_public_search_runs_without_an_approval_or_write(self):
        def search(q,engine):
            state=self.call('Poll',session=self.sid)
            self.assertIsNone(state['pending'])
            self.assertTrue(state['progress']['public'])
            self.assertIn(web.ENGINES[engine],state['progress']['label'])
            self.assertIsNone(self.call('Poll',session='')['progress'])
            return [dict(title='线索',url=URL)]
        with patch.object(web,'search',side_effect=search) as fetch,patch.object(
                self.c,'approve',side_effect=AssertionError('unexpected approval')):
            for engine in ('web','papers','code'):
                result=self.c.request(self.sid,dict(action='search',plan='查找公开来源',
                                      query='具身智能',engine=engine),self.signal)
                fetch.assert_called_with('具身智能',engine)
                self.assertEqual(result['candidates'][0]['url'],URL)
                self.assertIsNone(self.c.progress)
        self.assertIsNone(self.c.receipt)
        self.assertFalse(self.call('List')['rows'])

    def test_github_inspection_stops_at_collect_and_does_not_release_text(self):
        self.call('Folder',path='具身智能')
        self.call('Poll',session=self.sid,folder='具身智能')
        self.call('Poll',session='other',folder='无关目录')
        url='https://github.com/example/robot'
        source=dict(title='robot',author='example',kind='项目',url=url,body='public readme',
                    locator='README',coverage='项目说明',origin=dict(sha='f'*40))
        with patch.object(web,'repository',return_value=source) as repo:
            token=self.propose('inspect',url=url)
        repo.assert_called_once_with('example/robot')
        self.assertEqual(self.c.pending['action'],'collect')
        self.assertEqual(self.c.pending['folder'],'具身智能')
        self.assertIsNone(self.c.progress)
        result=self.call('Decide',token=token,session=self.sid,approve=False)
        self.assertTrue(result['stopTurn'])
        self.assertNotIn('public readme',json.dumps(result))
        self.assertFalse(self.call('List')['rows'])
        with patch.object(web,'search') as search,self.assertRaises(ValueError):
            self.c.request(self.sid,dict(action='search',plan='继续',query='机器人'),self.signal)
        search.assert_not_called()

    def test_cancelled_lookups_cannot_open_a_save_proposal(self):
        self.call('Folder',path='课程')
        def original(url):
            self.assertIsNone(self.c.pending)
            self.assertIn('labs.example.org',self.c.progress[0])
            self.signal.unlink()
            return dict(url=url,body='正文')
        with patch.object(web,'original',side_effect=original),self.assertRaisesRegex(ValueError,'取消'):
            self.c.request(self.sid,dict(action='inspect',plan='公开课',url=URL,folder='课程'),self.signal)
        self.assertIsNone(self.c.pending)
        self.assertIsNone(self.c.progress)
        with patch.object(web,'search') as search,self.assertRaisesRegex(ValueError,'取消'):
            self.c.request(self.sid,dict(action='search',plan='搜索',query='课程'),self.signal)
        search.assert_not_called()

    def test_unattended_lookup_rejects_obvious_private_inputs(self):
        with patch.object(web,'request') as fetch:
            for arg in ('/Users/me/private','token=private','abc@example.org','API_KEY: private'):
                with self.assertRaises(ValueError):
                    self.c.request(self.sid,dict(action='search',plan='检索',query=arg),self.signal)
            for url in (URL+'?access_token=example',URL+'?%61pi_key=private',URL+'?X-Amz-Signature=value'):
                with self.assertRaises(ValueError):web.public(url)
            self.assertEqual(web.public(URL+'?author=example'),URL+'?author=example')
            self.assertEqual(web.keywords('robot learning token efficiency'),'robot learning token efficiency')
            fetch.assert_not_called()

    def test_inventory_in_bound_session_only(self):
        row=self.call('Add',subject='具身智能',title='OpenVLA',body='项目说明')
        self.update(row,notes='私人批注')
        self.call('Add',subject='其他',title='其他标题',body='其他文章')
        items=self.direct('list',folder='具身智能')
        self.assertEqual(items['folders'],['具身智能'])
        self.assertEqual([r['title'] for r in items['items']],['OpenVLA'])
        for text in ('私人批注','其他文章','其他标题','项目说明'):
            self.assertNotIn(text,json.dumps(items,ensure_ascii=False))
        self.assertEqual(self.direct('list',query='私人批注')['items'],[])
        self.assertEqual(self.direct('list',query='项目说明')['items'],items['items'])
        with self.assertRaises(ValueError):
            self.c.request('a'*16,dict(action='list',plan='错会话'),self.signal)
        self.assertIsNone(self.c.receipt)
