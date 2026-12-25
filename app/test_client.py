"""Exercise the Mac-only entry point on an isolated socket, never the live app."""
import http.client,io,json,plistlib,re,secrets,threading,unittest
from unittest.mock import patch
import server

class MacClient(unittest.TestCase):
    def setUp(self):
        srv=self.service=server.ThreadingHTTPServer(('127.0.0.1',0),server.Local)
        srv.desktop_key=secrets.token_hex(32)
        self.addCleanup(srv.server_close)
        th=self.thread=threading.Thread(target=srv.serve_forever,kwargs={'poll_interval':.01},daemon=True)
        th.start()
        self.addCleanup(th.join,2)
        self.addCleanup(srv.shutdown)

    def fetch(self,path,key=None):
        c=http.client.HTTPConnection('127.0.0.1',self.service.server_port,timeout=2)
        try:
            c.request('GET',path,headers={'X-Symbio-Desktop':key} if key else {})
            r=c.getresponse()
            return r.status,r.read().decode()
        finally:c.close()

    def test_app_only(self):
        for path in ('/','/study','/projects'):
            for key in (None,server.TOKEN,'invalid'):
                code,page=self.fetch(path,key)
                self.assertEqual(code,403)
                self.assertNotIn(server.TOKEN,page)
                self.assertNotIn(self.service.desktop_key,page)
            code,page=self.fetch(path,self.service.desktop_key)
            self.assertEqual(code,200)
            self.assertNotIn(self.service.desktop_key,page)
            if path=='/':
                self.assertIn('class="desktop"',page)
                self.assertIn(server.TOKEN,page)
            else:self.assertNotIn(server.TOKEN,page)
        self.assertEqual(self.fetch('/server.py',self.service.desktop_key)[0],404)

    def test_no_shutdown_from_renderer(self):
        origin='127.0.0.1:'+str(self.service.server_port)
        c=http.client.HTTPConnection(origin,timeout=2)
        try:
            c.request('POST','/api',json.dumps(dict(op='shutdown')),headers={'Origin':'http://'+origin,'X-Local':server.TOKEN})
            self.assertEqual(c.getresponse().status,403)
        finally:c.close()
        self.assertTrue(self.thread.is_alive())

    def test_pipe_shutdown_busy_then_saving(self):
        out=io.StringIO()
        with patch.object(server,'prepare_stop',side_effect=[ValueError('processing'),None]) as stop:
            server.supervise(self.service,io.StringIO('STOP\nIGNORE\nSTOP\n'),out)
        self.assertEqual(stop.call_count,2)
        self.assertEqual(out.getvalue().splitlines(),['READY '+self.service.desktop_key,'BUSY'])
        self.thread.join(1)
        self.assertFalse(self.thread.is_alive())

    def test_parent_closed(self):
        server.supervise(self.service,io.StringIO(''),io.StringIO())
        self.thread.join(1)
        self.assertFalse(self.thread.is_alive())

    def test_window_bundle(self):
        p=server.BASE.parent/'Symbio.app'/'Contents'
        info=plistlib.loads((p/'Info.plist').read_bytes())
        self.assertEqual(info['CFBundleShortVersionString'],'4.0')
        self.assertFalse(info.get('LSUIElement'))
        self.assertTrue((p/'MacOS'/info['CFBundleExecutable']).is_file())
        source=(server.BASE/'Symbio.m').read_text()
        catalog=source.split('static NSArray *scenes(void) {')[1].split('}')[0]
        self.assertEqual(re.findall(r'@\[@"(\w+)",@"([^"]+)"',catalog),
                         [(key,item['name']) for key,item in server.desk.SCENES.items()])
        self.assertNotIn('openURL:[NSURL URLWithString:',source)

if __name__=='__main__':unittest.main()
