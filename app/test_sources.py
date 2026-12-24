"""News sources and archives, tested without outbound requests."""
import gzip
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import daily
import desk
import engine
import news_sources as ns
import news_topics as topics
import restore_backup
import review
from test_daily import NOW, DAY, section, entry

SOURCE=dict(name='模型周刊',url='https://feeds.example.org/models.rss',region='cn',host='example.org')
FEED=b"""<rss version="2.0"><channel><item><title>LLM news</title>
<link>https://example.org/story?id=81&amp;utm_source=feed</link>
<pubDate>Wed, 23 Dec 2026 22:00:00 +0000</pubDate>
<description>Public model announcement</description></item></channel></rss>"""


class SourceTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        p=patch.object(desk,'DATA',self.root/'store')
        p.start()
        self.addCleanup(p.stop)
        self.base=daily.storage()

    def call(self,action,**data):
        return desk.action(dict(op='dailySources',scene='review',action=action,**data))

    def add(self):
        with patch.object(ns,'download',return_value=FEED),patch.object(review,'datetime',wraps=review.datetime) as dt:
            dt.now.return_value=NOW
            health=self.call('probe',source=SOURCE)
            self.assertEqual((health['total'],health['withText']),(1,1))
            return self.call('add',source=SOURCE,verified=health['verified'])

    def test_management_is_local_and_respects_generation_lock(self):
        self.assertEqual(set(review.SOURCES),set(ns.active(self.base)))
        with self.assertRaises(ValueError):
            self.call('add',source=SOURCE)
        state=self.add()
        name=SOURCE['name']
        self.assertIn(name,ns.active(self.base))
        self.assertNotIn(name,desk.action(dict(op='dailyKeywords',scene='review',practice=True))['sources'])
        for dup in [dict(SOURCE,name='Another'),dict(SOURCE,url='https://news.example.org/feed')]:
            with self.assertRaises(ValueError):
                self.call('add',source=dup,enabled=False)
        fd=daily.claim(self.base)
        try:
            with self.assertRaises(ValueError):
                self.call('remove',name=name)
        finally:
            os.close(fd)
        off=self.call('toggle',name=name,enabled=False)
        self.assertNotEqual(state['version'],off['version'])
        with patch.object(ns,'download') as request,self.assertRaises(ValueError):
            review.news(dict(scene='review',source=name,cached=True))
        request.assert_not_called()
        self.call('toggle',name=name,enabled=True)
        self.call('remove',name=name)
        self.assertFalse(ns.load(self.base)['custom'])
        self.call('remove',name='OpenAI')
        self.assertNotIn('OpenAI',ns.active(self.base))
        self.call('restore',name='OpenAI')
        self.assertNotIn('OpenAI',ns.active(self.base))
        self.call('toggle',name='OpenAI',enabled=True)
        self.assertIn('OpenAI',ns.active(self.base))

    def test_custom_only_publication_survives_deletion_and_backup(self):
        self.add()
        settings=ns.load(self.base)
        settings['switches'].update(dict.fromkeys(ns.CATALOG,False))
        (self.base/'sources.json').write_text(json.dumps(settings))
        write=dict(title='公开模型发布与评估',thesis='公开材料披露了模型评测的最新情况，仍需核实实际效果。'*2,sections=[section('模型',1)])
        with patch.object(ns,'download',return_value=FEED) as fetch,patch.object(engine,'profile',return_value=({'info':{'model':'test'}},None)),patch.object(engine,'run',side_effect=['{"events":[[1]]}',json.dumps(write)]) as run:
            self.assertEqual(daily.run(NOW),'ready')
            fetch.assert_called_once()
            self.assertNotIn('feeds.example.org',str(run.call_args_list))
        name=SOURCE['name']
        self.call('remove',name=name)
        saved=daily.read(self.base,DAY)
        self.assertEqual(saved['origins'],{name:'example.org'})
        self.assertIn('https://example.org/story?id=81',daily.editor.markdown(saved))
        backup=Path(desk.backup()['path'])
        with zipfile.ZipFile(backup) as f:
            self.assertIn('review/daily/sources.json',f.namelist())
            self.assertFalse(any('/checks/' in path for path in f.namelist()))
        recovered=restore_backup.restore(backup,self.root/'recovered')/'review/daily'
        self.assertEqual(daily.read(recovered,DAY),saved)
        self.assertEqual(ns.active(recovered),{})
        with patch.object(review,'fetch') as fetch,self.assertRaisesRegex(ValueError,'没有启用'):
            daily.collect(NOW,set())
        fetch.assert_not_called()
        saved['origins'][name]='unrelated.org'
        with self.assertRaises(ValueError):
            daily.validate(saved,DAY)

    def test_public_feeds_only(self):
        for url in ['file:///etc/passwd','http://blog.example.org/f','https://127.0.0.1/rss',
                    'https://localhost/rss','https://user:password@host.example.org/',
                    'https://host.example.org:8080/rss','https://blog.example.org/?access_token=secret',
                    'https://host.local/rss','https://[::1]/rss','https://example.org/#bad']:
            with self.subTest(url=url),self.assertRaises(ValueError):
                ns.custom(dict(SOURCE,url=url))
        with patch.object(ns.socket,'getaddrinfo',return_value=[(None,None,None,None,(ip,443)) for ip in ('8.8.8.8','192.168.0.1')]),patch.object(ns.subprocess,'run') as run:
            with self.assertRaises(ValueError):
                ns.download(ns.custom(SOURCE))
            run.assert_not_called()

    def test_bound_gzip_and_redirect_handling(self):
        with patch.object(ns,'addresses',return_value=['8.8.8.8']),patch.object(ns.subprocess,'run') as run:
            run.return_value=subprocess.CompletedProcess([],0,gzip.compress(FEED)+b'\n200')
            self.assertEqual(ns.download(ns.custom(SOURCE)),FEED)
            args=run.call_args.args[0]
            self.assertIn('feeds.example.org:443:8.8.8.8:443',args)
            self.assertNotIn('-L',args)
            for body in [b'\n302',b'\n403',gzip.compress(b'a'*(ns.MAX_BYTES+1))+b'\n200']:
                run.return_value=subprocess.CompletedProcess([],0,body)
                with self.assertRaises(ValueError):
                    ns.download(ns.custom(SOURCE))

    def test_retry_only_transient_failures(self):
        with patch.object(ns.subprocess,'run') as run,patch.object(ns.time,'sleep'):
            ok=subprocess.CompletedProcess([],0,FEED+b'\n200')
            run.side_effect=[subprocess.CompletedProcess([],28,b'partial'),ok]
            self.assertEqual(ns.download(ns.CATALOG['OpenAI']),FEED)
            self.assertEqual(run.call_count,2)
            run.side_effect=[subprocess.CompletedProcess([],0,b'\n403')]
            with self.assertRaises(ValueError):
                ns.download(ns.CATALOG['OpenAI'])
            self.assertEqual(run.call_count,3)

    def test_reject_nonfeed_and_cross_site_articles(self):
        for raw in (b'<!DOCTYPE rss>'+FEED,b'<html/>',FEED.replace(b'example.org',b'example.org.evil.net'),
                    FEED.replace(b'+0000',b'')):
            with patch.object(ns,'download',return_value=raw):
                self.assertFalse(self.call('probe',source=SOURCE)['ok'])
        self.call('add',source=SOURCE,enabled=False)
        self.assertNotIn(SOURCE['name'],ns.active(self.base))

    def test_source_kinds_and_keyword_quality(self):
        model=dict(id='Qwen/Qwen-Example',private=False,createdAt=NOW.isoformat(),tags=['license:other'])
        model['pipeline_tag']='text-generation'
        items=[model,dict(model,private=True),dict(model,id='somebody/Qwen')]
        hits=review.parse('通义千问',json.dumps(items).encode(),True,NOW)
        self.assertEqual([r['kind'] for r in hits],['仓库元数据'])
        atom=b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>0.3rc</title><link href="https://github.com/vllm-project/vllm/releases/tag/v0.3rc"/><updated>2026-12-23T15:00:00Z</updated><content>Preview</content></entry></feed>'
        cfg=topics.rule(dict(include=['算力芯片','开源模型','大模型'],exclude=[],mode='any'))
        self.assertEqual(review.parse('vLLM',atom,True,NOW,cfg)[0]['kind'],'版本说明')
        self.assertFalse(review.parse('vLLM',atom.replace(b'vllm-project',b'another'),True,NOW))
        feed=FEED.replace(b'example.org',b'ithome.com').replace(b'LLM news',b'Game reviews').replace(b'Public model',b'GPU')
        self.assertFalse(review.parse('IT之家',feed,True,NOW,cfg))
        self.assertIn('算力芯片',topics.matched(cfg,'AI 晶片與高頻寬記憶體',''))

    def test_one_outlet_cannot_displace_the_rest(self):
        def fixture(name,*args):
            if name=='IT之家':
                return [entry(name,i) for i in range(50)]
            if name=='OpenAI':
                return [entry(name,500)]
            if name=='Hugging Face 博客':
                return [entry(name,501)]
            return []
        with patch.object(review,'fetch',side_effect=fixture):
            rows,failed=daily.collect(NOW,set())
        self.assertFalse(failed)
        self.assertEqual(len(rows),ns.CATALOG['IT之家']['cap']+1)
        self.assertEqual(rows[1]['source'],'OpenAI')
