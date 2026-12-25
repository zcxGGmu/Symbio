import json
import time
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

    def test_pinned_readme(self):
        data=[dict(private=False,full_name='a/b',owner=dict(login='a')),dict(sha='d'*40),
              dict(path='README.md',encoding='base64',content='cHJvamVjdA==')]
        with patch.object(web,'request',side_effect=[(json.dumps(x).encode(),) for x in data]) as req:
            r=web.original('https://github.com/a/b')
            self.assertEqual(r['body'],'project')
            self.assertTrue(req.call_args.args[0].endswith('ref='+'d'*40))


class Gate(sessions.SessionBase):

    def test_second_confirmation(self):
        self.call('Folder',path='模型')
        with patch.object(web,'request',return_value=(PAGE.encode(),'text/html',URL)) as req:
            token=self.propose('inspect',folder='模型',url=URL)
            req.assert_not_called()
            self.decide(token)
            for _ in range(100):
                if self.c.pending:break
                time.sleep(.01)
            p=self.c.pending
            self.assertEqual(p['action'],'collect')
            self.assertFalse(self.call('List')['rows'])
            self.assertNotEqual(token,p['token'])
            self.assertNotRegex(p['data']['body'],'导航|指令|广告')
            self.assertEqual(p['data']['origin']['projects'],['https://github.com/org/repo'])
            row=lib.read(self.decide(p['token'])['id'])
            self.assertEqual(lib.version(row)['body'],p['data']['body'])
            self.assertNotIn('body',self.call('List')['rows'][0])
            with self.assertRaises(ValueError):self.update(row,body='改写',coverage='节选')
