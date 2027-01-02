"""Symbio 3.0. Serve static resources and synthetic records on a temporary port."""
import base64
import hashlib
import http.client
import json
import os
import re
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

import desk
import server

class DesktopStartup(unittest.TestCase):
    def test_pending_desktop_assets_survive_a_busy_accept_loop(self):
        # Queue the initial requests before accepting any, as during a reload.
        assets=['/appearance.js','/visuals.js','/home.js','/helix.js','/home.css','/helix.css']
        with server.ThreadingHTTPServer(('127.0.0.1',0),server.Local) as httpd:
            httpd.timeout=2
            clients=[]
            for path in assets*2:
                conn=http.client.HTTPConnection('127.0.0.1',httpd.server_port,timeout=2)
                self.addCleanup(conn.close)
                conn.request('GET',path)
                clients.append((path,conn))
            for _ in clients:
                httpd.handle_request()
            for path,conn in clients:
                with conn.getresponse() as response:
                    self.assertEqual(response.status,200,path)
                    self.assertEqual(response.read().decode(),(server.BASE/server.ASSETS[path][0]).read_text(encoding='utf-8'),path)


class SymbioInterface(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        scope=patch.object(desk,'DATA',Path(folder.name))
        scope.start()
        self.addCleanup(scope.stop)
        srv=server.ThreadingHTTPServer(('127.0.0.1',0),server.Local)
        self.addCleanup(srv.server_close)
        thread=threading.Thread(target=srv.serve_forever,kwargs={'poll_interval':.02},daemon=True)
        thread.start()
        self.addCleanup(thread.join,2)
        self.addCleanup(srv.shutdown)
        self.port=srv.server_port

    def get(self,url):
        c=http.client.HTTPConnection('127.0.0.1',self.port,timeout=4)
        try:
            c.request('GET',url)
            r=c.getresponse()
            return r.status,dict(r.getheaders()),r.read().decode()
        finally:c.close()

    def test_stop_handles_partial_utf8_at_probe_boundary(self):
        def serve_page(handler):
            handler.send(page,'text/html')

        key=f'<meta name="local-key" content="{server.TOKEN}">'
        with patch.object(server.Local,'do_GET',serve_page), desk.engine.mutex:
            for prefix,error in [(server.TITLE+key,'仍在工作'),(key,'未识别'),(server.TITLE,'未识别')]:
                for split in (1,2):
                    with self.subTest(title=server.TITLE in prefix,key=key in prefix,split=split):
                        page=prefix+' '*(4096-len(prefix.encode())-split)+'台'
                        with self.assertRaisesRegex(ValueError,error):
                            server.stop(self.port)

    def test_local_brand_and_assets(self):
        status,headers,page=self.get('/')
        self.assertEqual(status,200)
        self.assertIn('<title>共生 · Symbio</title>',page)
        self.assertIn(server.TITLE,page)
        self.assertIn(server.TOKEN,page)
        self.assertEqual(headers['Cache-Control'],'no-store')
        assets=set(re.findall(r'(?:src|href)="([^"]+)"',page))
        self.assertLess(page.index('/ai_providers/panel.js'),page.index('/board.js'))
        self.assertLess(page.index('/books/entry.js'),page.index('/app.js'))
        self.assertLess(page.index('/books/firefly.js'),page.index('/books/entry.js'))
        self.assertLess(page.index('/observation.js'),page.index('/home.js'))
        self.assertLess(page.index('/orbit.js'),page.index('/home.js'))
        self.assertLess(page.index('/orbit.css'),page.index('/helix.css'))
        self.assertLess(page.index('/knowledge_firefly.js'),page.index('/knowledge.js'))
        self.assertEqual(assets,{'/firefly_tools.js','/firefly_tools.css','/firefly_route.js','/firefly_team.js','/firefly_team.css','/firefly_brief.js','/firefly_brief.css','/firefly_memory.js','/firefly_memory.css','/knowledge_firefly.js','/knowledge_firefly.css','/observation.js','/orbit.js','/orbit.css','/helix.css','/helix.js','/books/firefly.js',
                                 '/home.js','/home.css','/hub.js','/hub.css','/plan.js','/inbox.js','/commitments.js','/commitments.css','/lanhuan.css','/ai_providers/panel.js','/ai_providers/panel.css','/books/entry.js','/settings.js','/settings.css','/appearance.js','/appearance.css','/style.css','/symbio.svg','/visuals.js','/app.js','/chat.js','/chat.css','/grid.js','/board.js','/board.css','/review.js','/review_desk.js','/review_desk.css','/knowledge.js','/knowledge_chat.js','/knowledge_tasks.js','/knowledge_plans.js','/knowledge_outcomes.js','/knowledge_sharing.js','/knowledge_changes.js','/knowledge_rules.js','/knowledge_research.js','/knowledge_desk.js','/knowledge_study.js','/knowledge_topics.js','/knowledge_media.js','/knowledge_increment.js','/knowledge_semantic.js','/knowledge_bridge.js','/knowledge_radar.js','/knowledge_decisions.js','/knowledge_reflection.js','/knowledge_followup.js','/knowledge_brief.js','/knowledge_suggestions.js','/knowledge_repository.js','/knowledge_editor.js','/knowledge_organize.js','/knowledge_removal.js','/knowledge_reading.js','/knowledge_region.js','/vendor/marked.min.js','/vendor/highlight.min.js','/knowledge.css','/review-art.js','/review.css','/source_manager.js','/daily.js','/daily.css','/maker.js','/invest_brief.js','/invest_filings.js','/invest_ai.js','/invest_data.js','/invest_portfolio.js','/invest_quant.js','/invest_market.js','/invest_chart.js','/invest.js','/invest_research.js'})
        self.assertLess(page.index('/knowledge_desk.js'),page.index('/knowledge_chat.js'))
        self.assertLess(page.index('/knowledge_tasks.js'),page.index('/knowledge.js'))
        self.assertLess(page.index('/knowledge_chat.js'),page.index('/knowledge.js'))
        self.assertLess(page.index('/appearance.js'),page.index('/style.css'))
        self.assertLess(page.index('/knowledge_editor.js'),page.index('/knowledge.js'))
        self.assertLess(page.index('/knowledge_removal.js'),page.index('/knowledge.js'))
        self.assertLess(page.index('/knowledge_organize.js'),page.index('/knowledge_removal.js'))
        for private in ('/voice-a.js','/voice-a.css','/voice/formal.py','/voice/study.py',
                        '/books/__init__.py','/investment/__init__.py','/ai_mock.py',
                        '/ai_providers/__init__.py','/ai_providers/codex.py','/ai_providers/panel.py',
                        '/knowledge_organize.py','/knowledge_removal.py','/knowledge-tool.cjs','/knowledge_session.py','/symbio-web.cjs'):
            self.assertEqual(self.get(private)[0],404)
        self.assertEqual(self.get('/maker.css')[0],200)
        self.assertEqual(self.get('/invest.css')[0],200)
        for url in assets:
            status,headers,body=self.get(url)
            self.assertEqual(status,200)
            self.assertNotIn(server.TOKEN,body)
            self.assertIn(server.ASSETS[url][1],headers['Content-Type'])
            if url.endswith('.svg'):
                self.assertTrue(ET.fromstring(body).tag.endswith('svg'))
                self.assertIn(server.BRAND,body)

    def test_all_scenes_have_art(self):
        visuals=self.get('/visuals.js')[2]
        self.assertEqual(set(re.findall(r"^ (\w+):\['#",visuals,flags=re.M)),set(desk.SCENES))
        self.assertEqual(len(desk.SCENES),9)
        self.assertEqual(list(desk.SCENES)[:2],['review','inspiration'])
        self.assertEqual([desk.SCENES[k]['name'] for k in ('inspiration','career','film')],
                         ['灵感收集','工作相关','个人爱好'])
        manifest=(server.BASE/'packaging'/'build.py').read_text()
        self.assertEqual(re.search(r"^SCENES = '([^']+)'",manifest,flags=re.M)[1].split(),list(desk.SCENES))
        starters=self.get('/chat.js')[2]
        self.assertEqual(set(re.findall(r"^  (\w+):\['",starters,flags=re.M)),set(desk.SCENES))
        self.assertNotRegex(visuals,r'https?://')

    def test_backup_list_keeps_libraries_separate(self):
        def listing(practice=False):
            return desk.action(dict(op='backupList',practice=practice))
        out=desk.backup_folder()
        self.assertEqual(listing()['recent'],[])
        self.assertFalse(out.exists())
        with patch('native_host.flush_all'):
            personal=Path(desk.action(dict(op='backup'))['path'])
            practice=Path(desk.action(dict(op='backup',practice=True))['path'])
        self.assertEqual(listing()['recent'][0]['name'],personal.name)
        self.assertEqual(listing(True)['recent'][0]['name'],practice.name)
        self.assertEqual(listing()['size'],personal.stat().st_size)
        self.assertEqual(listing(True)['count'],1)
        for name in ('正式-20251225-120000-abc123.part','正式-手动保存.zip','._'+personal.name):
            (out/name).touch()
        (out/'正式-20251225-120000-abc124.zip').symlink_to(practice)
        self.assertEqual(listing()['count'],1)
        for i in range(6):
            file=out/('正式-20240101-01010%d-000001.zip'%i)
            file.touch()
            os.utime(file,(1000000000+i,1000000000+i))
        data=listing()
        self.assertEqual(data['count'],7)
        self.assertEqual(len(data['recent']),5)
        self.assertEqual(data['recent'][0]['name'],personal.name)
        self.assertEqual(data['recent'][1]['name'],file.name)
        self.assertEqual(listing(True)['count'],1)

    def test_local_speaker_previews(self):
        for speaker in ('Serena','Vivian','Uncle_Fu'):
            con=http.client.HTTPConnection('127.0.0.1',self.port,timeout=4)
            try:
                con.request('GET','/voice-'+speaker+'.mp3',headers={'Range':'bytes=0-31'})
                r=con.getresponse()
                self.assertEqual(r.status,206)
                self.assertEqual(r.getheader('Content-Type'),'audio/mpeg')
                self.assertEqual(len(r.read()),32)
            finally:con.close()
        self.assertEqual(self.get('/voice-custom.mp3')[0],404)

    def test_offline_documents(self):
        for url in ('/study','/projects'):
            status,h,page=self.get(url)
            self.assertEqual(status,200)
            self.assertIn('<title>'+server.BRAND,page)
            self.assertNotIn(server.TOKEN,page)
            self.assertIn('<html class="report"',page)
            nonce=re.search(r'<script nonce="([0-9a-f]{32})">',page)[1]
            self.assertIn("'nonce-"+nonce+"'",h['Content-Security-Policy'])
            self.assertNotIn(nonce,self.get(url)[2])
            self.assertIn('symbio.appearance.v1',page)
            if url=='/projects':
                content=page.split('<script>')[1].split('</script>')[0]
                digest=base64.b64encode(hashlib.sha256(content.encode()).digest()).decode()
                self.assertIn("'sha256-"+digest+"'",h['Content-Security-Policy'])
        self.assertNotIn(server.PROJECT_FILTER,self.get('/')[1]['Content-Security-Policy'])

    def test_local_links_and_unpublished_files(self):
        project=server.BASE.parent
        for p in [project/'README.md',project/'USER_GUIDE.md',*(project/'docs').glob('*.md')]:
            if p.name.startswith('._'):continue
            for target in re.findall(r'\]\(([^)]+)\)',p.read_text()):
                if not target.startswith('http'):
                    path,_,anchor=target.partition('#')
                    dest=p.parent/path if path else p
                    if anchor and dest.suffix=='.md':
                        headings=re.findall(r'^#+ +(.+)$',dest.read_text(),re.MULTILINE)
                        self.assertIn(anchor,[h.strip().lower().replace(' ','-') for h in headings],target)
                    self.assertTrue(dest.is_dir() if target.endswith('/') else dest.is_file(),f'{p.name} → {target}')
        for url in ('/desk.py','/../desk.py','/server.py','/api'):
            self.assertEqual(self.get(url)[0],404)

    def test_region_transport_only_accepts_local_reading_context(self):
        def post(op,token=server.TOKEN):
            con=http.client.HTTPConnection('127.0.0.1',self.port,timeout=4)
            try:
                headers={'X-Local':token,'Origin':'http://127.0.0.1:'+str(self.port)}
                body=json.dumps(dict(op=op,scene='review',reading=None,frames=['v'*520000]))
                con.request('POST','/knowledge-region',body,headers)
                return con.getresponse().status
            finally:con.close()
        with patch('native_host.WORKERS',{}):
            self.assertEqual(post('knowledgeReading'),200)
            self.assertEqual(post('knowledgeDecide'),400)
            self.assertEqual(post('shutdown'),400)

    def test_state_through_local_service(self):
        s=desk.SCENES['read']
        t=desk.action(dict(op='save',scene='read',title='测试用资料',fields=['','','',''],state='待处理',step=s['steps'][0]))
        before={p:p.read_bytes() for p in desk.DATA.rglob('*.json')}
        for practice in (True,False):
            c=http.client.HTTPConnection('127.0.0.1',self.port,timeout=4)
            try:
                headers={'Content-Type':'application/json','X-Local':server.TOKEN,'Origin':'http://127.0.0.1:'+str(self.port)}
                c.request('POST','/api',json.dumps(dict(op='state',practice=practice)),headers)
                response=c.getresponse()
                self.assertEqual(response.status,200)
                data=json.loads(response.read())
                self.assertEqual(data['version'],'4.0')
                self.assertEqual([x['id'] for x in data['tasks']],[] if practice else [t['id']])
            finally:c.close()
        self.assertEqual(before,{p:p.read_bytes() for p in desk.DATA.rglob('*.json')})

if __name__=='__main__':unittest.main(verbosity=2)
