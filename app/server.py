from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import json,secrets,sys,os,http.client
# The embedded interpreter starts in isolated mode. Only load the packaged app.
if __name__=='__main__' and sys.flags.isolated:
    sys.path.insert(0,str(Path(__file__).resolve().parent))
import desk,threading,re,native_host

BASE=Path(__file__).resolve().parent
TOKEN=secrets.token_hex(32)
BRAND='共生 · Symbio'
TITLE='<title>'+BRAND+'</title>'
# Pinned to the local, offline search script in the GitHub comparison report.
PROJECT_FILTER='sha256-pden4FSyAd0piudGPPnC5bNrjGnJSz2GB2dmQMX0e8s='
ASSETS={
    '/':('index.html','text/html'),
    '/source_manager.js':('source_manager.js','application/javascript'),
    '/daily.js':('daily.js','application/javascript'),
    '/daily.css':('daily.css','text/css'),
    '/review.js':('review.js','application/javascript'),
    '/review-art.js':('review-art.js','application/javascript'),
    '/review.css':('review.css','text/css'),
    '/board.js':('board.js','application/javascript'),
    '/board.css':('board.css','text/css'),
    '/grid.js':('grid.js','application/javascript'),
    '/chat.js':('chat.js','application/javascript'),
    '/chat.css':('chat.css','text/css'),
    '/app.js':('app.js','application/javascript'),
    '/visuals.js':('visuals.js','application/javascript'),
    '/symbio.svg':('symbio.svg','image/svg+xml'),
    '/style.css':('style.css','text/css'),
    '/study':('../docs/system-blueprint.html','text/html'),
    '/projects':('../docs/github-project-comparison.html','text/html')
}

class Local(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def origin(self):
        return '127.0.0.1:'+str(self.server.server_port)
    def send(self,data,kind='application/json',code=200):
        b=(json.dumps(data,ensure_ascii=False) if kind=='application/json' else data).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Content-Length',str(len(b)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        script="'"+PROJECT_FILTER+"'" if self.path=='/projects' else "'self'"
        self.send_header('Content-Security-Policy',
            f"frame-src 'self' {native_host.origins()}; default-src 'self'; script-src {script}; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(b)
    def do_GET(self):
        # The desktop bootstrap secret is delivered once over the parent pipe,
        # never through a cookie, environment variable, URL or command line.
        key=getattr(self.server,'desktop_key',None)
        if key and self.path in ('/','/study','/projects'):
            if not secrets.compare_digest(self.headers.get('X-Symbio-Desktop','').encode(),key.encode()):
                return self.send('请在访达中打开「Symbio.app」。','text/plain',403)
        if self.path.startswith('/frame/') and self.headers.get('Host')==self.origin():
            if self.headers.get('Sec-Fetch-Site')!='same-origin' or self.headers.get('Sec-Fetch-Dest')!='iframe':
                return self.send({},code=403)
            dest=native_host.redirect(self.path[len('/frame/'):])
            if not dest:return self.send({},code=410)
            self.send_response(302)
            self.send_header('Location',dest)
            self.send_header('Referrer-Policy','no-referrer')
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            return
        if self.headers.get('Host')!=self.origin() or self.path not in ASSETS:return self.send({},code=404)
        path,kind=ASSETS[self.path]
        body=(BASE/path).read_text(encoding='utf-8')
        if self.path=='/':
            body=body.replace('TOKEN_PLACEHOLDER',TOKEN)
            if key:body=body.replace('<html lang="zh-CN">','<html lang="zh-CN" class="desktop">')
        self.send(body,kind)
    def do_POST(self):
        if self.path!='/api' or self.headers.get('Host')!=self.origin() or self.headers.get('Origin')!='http://'+self.origin() or not secrets.compare_digest(self.headers.get('X-Local',''),TOKEN):
            return self.send({'error':'请从本机控制台重新打开。'},code=403)
        try:
            n=int(self.headers.get('Content-Length',0))
            if not 0<n<=512000:raise ValueError('请求大小超出限制。')
            data=json.loads(self.rfile.read(n))
            if isinstance(data,dict) and data.get('op')=='shutdown':
                if getattr(self.server,'desktop_key',None):
                    return self.send({'error':'请从共生菜单退出。'},code=403)
                try:prepare_stop()
                except ValueError as e:return self.send({'error':str(e)},code=409)
                self.send({'stopping':True})
                threading.Thread(target=self.server.shutdown,daemon=True).start()
                return
            if data['op']=='nativeOpen':result=native_host.open_frame(data,'http://'+self.origin())
            elif data['op']=='nativeStatus':result=native_host.heartbeat(data)
            else:result=desk.action(data)
        except ValueError as e:return self.send({'error':str(e)},code=400)
        except (KeyError,TypeError,AttributeError):return self.send({'error':'信息不完整，请刷新后重试。'},code=400)
        except OSError:return self.send({'error':'请检查磁盘、可用空间、DSH 和工作区路径。'},code=500)
        self.send(result)

def prepare_stop():
    import conversations
    import daily
    if any(t.is_alive() for t in tuple(daily.WORKERS.values())):
        raise ValueError('正在生成日报，完成后再退出。')
    if desk.engine.mutex.locked() or conversations.RUNNING:
        raise ValueError('模型仍在工作，请在结束后停止。')
    native_host.stop_all()

def supervise(server,commands,notices):
    """Only the parent application controls the lifetime of the desktop store."""
    try:
        print('READY '+server.desktop_key,file=notices,flush=True)
        for command in commands:
            if command.strip()!='STOP':continue
            try:prepare_stop()
            except (ValueError,OSError):
                print('BUSY',file=notices,flush=True)
                continue
            break
    except (BrokenPipeError,OSError):
        pass
    finally:
        server.shutdown()

def stop(port=18761):
    origin='http://127.0.0.1:'+str(port)
    c=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
    try:
        c.request('GET','/')
        body=c.getresponse().read(4096).decode('utf-8')
        key=re.search(r'<meta name="local-key" content="([0-9a-f]{64})">',body)
        if not key or TITLE not in body:
            raise ValueError('此端口上的程序未识别为共生 · Symbio，未停止。')
        c.request('POST','/api',json.dumps(dict(op='shutdown')),headers={
            'Content-Type':'application/json','Origin':origin,'X-Local':key.group(1)})
        response=c.getresponse()
        if response.status==409:raise ValueError(json.loads(response.read())['error'])
        if response.status!=200 or not json.loads(response.read()).get('stopping'):
            raise ValueError('没有收到共生 · Symbio 的停止确认。')
    finally:c.close()

if __name__=='__main__':
    os.umask(0o077)
    if '--stop' in sys.argv:
        try:stop()
        except ConnectionRefusedError:sys.exit('共生 · Symbio 当前没有运行。')
        except (OSError,ValueError,http.client.HTTPException) as e:sys.exit(str(e))
        print('已请求停止共生 · Symbio，待保存与服务退出后再弹出磁盘。')
        sys.exit(0)
    if sys.argv[1:]!=['--desktop'] or sys.stdin.isatty() or sys.stdout.isatty():
        sys.exit('请在访达中打开「Symbio.app」。')
    try: server=ThreadingHTTPServer(('127.0.0.1',18761),Local)
    except OSError:sys.exit(48)
    server.daemon_threads=False
    server.desktop_key=secrets.token_hex(32)
    import daily
    stopped=threading.Event()
    threading.Thread(target=daily.watch,args=(stopped,),name='daily-clock',daemon=True).start()
    threading.Thread(target=supervise,args=(server,sys.stdin,sys.stdout),daemon=True).start()
    try: server.serve_forever(poll_interval=.15)
    except KeyboardInterrupt: pass
    finally:
        stopped.set()
        server.server_close()
