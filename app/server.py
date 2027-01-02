from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer as _ThreadingHTTPServer
from pathlib import Path
import codecs,json,secrets,sys,os,http.client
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
    '/observation.js':('observation.js','application/javascript'),
    '/home.js':('home.js','application/javascript'),
    '/helix.js':('helix.js','application/javascript'),
    '/firefly_memory.js':('firefly_memory.js','application/javascript'),
    '/firefly_memory.css':('firefly_memory.css','text/css'),
    '/firefly_route.js':('firefly_route.js','application/javascript'),
    '/firefly_tools.js':('firefly_tools.js','application/javascript'),
    '/firefly_tools.css':('firefly_tools.css','text/css'),
    '/firefly_team.js':('firefly_team.js','application/javascript'),
    '/firefly_team.css':('firefly_team.css','text/css'),
    '/firefly_brief.js':('firefly_brief.js','application/javascript'),
    '/firefly_brief.css':('firefly_brief.css','text/css'),
    '/hub.js':('hub.js','application/javascript'),
    '/plan.js':('plan.js','application/javascript'),
    '/inbox.js':('inbox.js','application/javascript'),
    '/commitments.js':('commitments.js','application/javascript'),
    '/commitments.css':('commitments.css','text/css'),
    '/orbit.js':('orbit.js','application/javascript'),
    '/orbit.css':('orbit.css','text/css'),
    '/helix.css':('helix.css','text/css'),
    '/lanhuan.css':('lanhuan.css','text/css'),
    '/home.css':('home.css','text/css'),
    '/hub.css':('hub.css','text/css'),
    '/settings.js':('settings.js','application/javascript'),
    '/settings.css':('settings.css','text/css'),
    '/appearance.js':('appearance.js','application/javascript'),
    '/appearance.css':('appearance.css','text/css'),
    **{'/voice-'+s+'.mp3':('voice-'+s+'.mp3','audio/mpeg') for s in ('Serena','Vivian','Uncle_Fu')},
    '/invest_market.js':('invest_market.js','application/javascript'),
    '/invest_chart.js':('invest_chart.js','application/javascript'),
    '/invest.js':('invest.js','application/javascript'),
    '/invest.css':('invest.css','text/css'),
    '/invest_research.js':('invest_research.js','application/javascript'),
    '/invest_quant.js':('invest_quant.js','application/javascript'),
    '/invest_portfolio.js':('invest_portfolio.js','application/javascript'),
    '/invest_data.js':('invest_data.js','application/javascript'),
    '/invest_ai.js':('invest_ai.js','application/javascript'),
    '/invest_filings.js':('invest_filings.js','application/javascript'),
    '/invest_brief.js':('invest_brief.js','application/javascript'),
    '/books/entry.js':('books/entry.js','application/javascript'),
    '/books/firefly.js':('books/firefly.js','application/javascript'),
    '/maker.js':('maker.js','application/javascript'),
    '/maker.css':('maker.css','text/css'),
    '/':('index.html','text/html'),
    '/source_manager.js':('source_manager.js','application/javascript'),
    '/daily.js':('daily.js','application/javascript'),
    '/daily.css':('daily.css','text/css'),
    '/knowledge_study.js':('knowledge_study.js','application/javascript'),
    '/knowledge_desk.js':('knowledge_desk.js','application/javascript'),
    **{'/'+file:(file,'application/javascript') for file in (
        'vendor/marked.min.js','vendor/highlight.min.js','knowledge_topics.js','knowledge_media.js','knowledge_increment.js','knowledge_semantic.js','knowledge_bridge.js','knowledge_radar.js','knowledge_decisions.js','knowledge_reflection.js','knowledge_followup.js','knowledge_brief.js','knowledge_suggestions.js','knowledge_repository.js','knowledge_editor.js','knowledge_organize.js','knowledge_removal.js','knowledge_reading.js','knowledge_region.js')},
    '/knowledge_chat.js':('knowledge_chat.js','application/javascript'),
    '/knowledge_tasks.js':('knowledge_tasks.js','application/javascript'),
    '/knowledge_plans.js':('knowledge_plans.js','application/javascript'),
    '/knowledge_research.js':('knowledge_research.js','application/javascript'),
    '/knowledge_rules.js':('knowledge_rules.js','application/javascript'),
    '/knowledge_changes.js':('knowledge_changes.js','application/javascript'),
    '/knowledge_sharing.js':('knowledge_sharing.js','application/javascript'),
    '/knowledge_outcomes.js':('knowledge_outcomes.js','application/javascript'),
    '/knowledge_firefly.js':('knowledge_firefly.js','application/javascript'),
    '/knowledge_firefly.css':('knowledge_firefly.css','text/css'),
    '/knowledge.js':('knowledge.js','application/javascript'),
    '/knowledge.css':('knowledge.css','text/css'),
    '/review_desk.js':('review_desk.js','application/javascript'),
    '/review_desk.css':('review_desk.css','text/css'),
    '/review.js':('review.js','application/javascript'),
    '/review-art.js':('review-art.js','application/javascript'),
    '/review.css':('review.css','text/css'),
    '/board.js':('board.js','application/javascript'),
    '/ai_providers/panel.js':('ai_providers/panel.js','application/javascript'),
    '/ai_providers/panel.css':('ai_providers/panel.css','text/css'),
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

class ThreadingHTTPServer(_ThreadingHTTPServer):
    # Older Python builds queue only five connections. A desktop reload can
    # otherwise drop a required script while earlier requests are accepted.
    request_queue_size=max(64,_ThreadingHTTPServer.request_queue_size)


class Local(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def origin(self):
        return '127.0.0.1:'+str(self.server.server_port)
    def send(self,data,kind='application/json',code=200,nonce=None):
        b=(json.dumps(data,ensure_ascii=False) if kind=='application/json' else data).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Content-Length',str(len(b)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        script="'"+PROJECT_FILTER+"'" if self.path=='/projects' else "'self'"
        if nonce:script+=" 'nonce-"+nonce+"'"
        self.send_header('Content-Security-Policy',
            f"frame-src 'self' {native_host.origins()}; default-src 'self'; script-src {script}; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(b)
    def media_stream(self,token,name):
        import production
        try:p=production.stream(token,name)
        except (ValueError,KeyError,OSError):return self.send({},code=404)
        return self.media_file(p)
    def media_file(self,p):
        import mimetypes
        size=p.stat().st_size
        start,end=0,size-1
        if self.headers.get('Range'):
            match=re.fullmatch(r'bytes=([0-9]{1,18})-([0-9]{0,18})',self.headers['Range'])
            if not match:return self.send({},code=416)
            start=int(match[1])
            if match[2]:end=min(end,int(match[2]))
            if not 0<=start<=end:return self.send({},code=416)
        partial=bool(self.headers.get('Range'))
        self.send_response(206 if partial else 200)
        self.send_header('Content-Type',mimetypes.guess_type(p.name)[0] or 'application/octet-stream')
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Length',str(end-start+1))
        if partial:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
        self.send_header('Cache-Control','no-store')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        try:
            with p.open('rb') as f:
                f.seek(start)
                while start<=end:
                    chunk=f.read(min(256*1024,end-start+1))
                    if not chunk:break
                    self.wfile.write(chunk)
                    start+=len(chunk)
        except (BrokenPipeError,ConnectionResetError):pass

    def do_GET(self):
        clip=re.fullmatch(r'/knowledge-video/([a-f0-9]{48})',self.path)
        if clip and self.headers.get('Host')==self.origin():
            import knowledge_media
            try:return self.media_file(knowledge_media.stream(clip[1]))
            except (OSError,ValueError,KeyError):return self.send({},code=404)
        match=re.fullmatch(r'/production/([a-f0-9]{48})/([A-Za-z0-9.]+)',self.path)
        if match and self.headers.get('Host')==self.origin():
            return self.media_stream(*match.groups())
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
        if kind in ('audio/mpeg','image/png','application/octet-stream'):
            if not (BASE/path).is_file():return self.send({},code=404)
            return self.media_file(BASE/path)
        body=(BASE/path).read_text(encoding='utf-8')
        if self.path=='/':
            body=body.replace('TOKEN_PLACEHOLDER',TOKEN)
            if key:body=body.replace('<html lang="zh-CN">','<html lang="zh-CN" class="desktop">')
        elif self.path in ('/study','/projects'):
            # Keep the standalone documents untouched and the report filter pinned.
            nonce=secrets.token_hex(16)
            css=(BASE/'appearance.css').read_text(encoding='utf-8')
            js=(BASE/'appearance.js').read_text(encoding='utf-8')
            body=body.replace('<html lang=', '<html class="report" lang=',1)
            body=body.replace('</head>',f'<style>{css}</style><script nonce="{nonce}">{js}</script></head>',1)
            return self.send(body,kind,nonce=nonce)
        self.send(body,kind)
    def do_POST(self):
        if self.path not in ('/api','/tool-file','/maker-file','/knowledge-region') or self.headers.get('Host')!=self.origin() or self.headers.get('Origin')!='http://'+self.origin() or not secrets.compare_digest(self.headers.get('X-Local',''),TOKEN):
            return self.send({'error':'请从本机控制台重新打开。'},code=403)
        try:
            n=int(self.headers.get('Content-Length',0))
            if self.path=='/tool-file':
                import firefly_files, firefly_tools
                if not 0<n<=firefly_files.LIMIT or self.headers.get('X-Tool-Confirm')!='yes':
                    raise ValueError('请先核对文件和大小。')
                return self.send(firefly_tools.upload(self.headers.get('X-Tool-Practice'),
                                  self.headers.get('X-Tool-Ticket',''),self.rfile.read(n)))
            if self.path=='/maker-file':
                import production
                args={k:self.headers.get('X-Maker-'+k,'') for k in ('practice','id','rev','version','slot','ext')}
                args['size']=n
                return self.send(production.upload(args,self.rfile))
            region=self.path=='/knowledge-region'
            if not 0<n<=(5100000 if region else 512000):raise ValueError('请求大小超出限制。')
            data=json.loads(self.rfile.read(n))
            if not isinstance(data,dict):raise ValueError('请求格式错误。')
            if region and data.get('op')!='knowledgeReading' and not (
                    data.get('op') in ('aiPanelPreview','aiPanelSend') and data.get('scene')=='knowledge'
                    and data.get('backend')=='dsh' and isinstance(data.get('reading'),dict)
                    and data['reading'].get('region') and data.get('frames')):
                raise ValueError('仅支持阅读选区。')
            if isinstance(data,dict) and data.get('op')=='shutdown':
                if getattr(self.server,'desktop_key',None):
                    return self.send({'error':'请从共生菜单退出。'},code=403)
                try:prepare_stop()
                except ValueError as e:return self.send({'error':str(e)},code=409)
                self.send({'stopping':True})
                threading.Thread(target=self.server.shutdown,daemon=True).start()
                return
            if data['op']=='observationList' and 'source' in data:
                source=getattr(self.server,'voice_source',None)
                if not source:raise ValueError('当前工作台没有连接已有资料。')
                result=source.read(data)
            elif hasattr(self.server,'voice_tools') and data['op'] in (
                    'voicePlan','voiceWorkspace','voiceIdeas','voiceWeather','voiceCancel','voiceModels','voicePreview','voiceSend','voiceProgress',
                    'voiceSearch','voiceRead','voiceStudyPreview','voiceStudyRun','voiceTaskPreview','voiceTaskSave'):
                result=self.server.voice_tools.handle(data)
            elif data['op']=='nativeOpen':result=native_host.open_frame(data,'http://'+self.origin())
            elif data['op']=='nativeStatus':result=native_host.heartbeat(data)
            else:
                result=desk.action(data)
                if data['op']=='state' and data.get('practice') is False and getattr(self.server,'voice_source',None):
                    result['voiceConnection']=self.server.voice_source.connection()
        except ValueError as e:return self.send({'error':str(e)},code=400)
        except (KeyError,TypeError,AttributeError):return self.send({'error':'信息不完整，请刷新后重试。'},code=400)
        except OSError:return self.send({'error':'请检查磁盘、可用空间、DSH 和工作区路径。'},code=500)
        self.send(result)

def prepare_stop():
    import knowledge_media
    with knowledge_media.LOCK:
        if any(t['running'] for t in knowledge_media.JOBS.values()):
            raise ValueError('知识收集仍在处理视频或文章，请在完成后退出。')
    import production
    if production.ACTIVE:raise ValueError('视频仍在制作，请等待完成或取消。')
    import conversations
    import invest_schedule
    if invest_schedule.RUNNING.locked():
        raise ValueError('正在生成投资简报，请等待完成或关闭自动简报。')
    import daily
    if any(t.is_alive() for t in tuple(daily.WORKERS.values())):
        raise ValueError('正在生成日报，完成后再退出。')
    if desk.engine.mutex.locked() or desk.engine.knowledge_mutex.locked() or conversations.RUNNING:
        raise ValueError('模型仍在工作，请在结束后停止。')
    import studio_comfy
    studio_comfy.shutdown()
    native_host.stop_all()
    if 'firefly_native' in sys.modules and sys.modules['firefly_native'].MODE:
        sys.modules['firefly_native'].prepare_stop()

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
        response=c.getresponse()
        prefix=response.read(4096)
        # The bounded probe may end partway through a UTF-8 character.
        body=codecs.getincrementaldecoder('utf-8')().decode(prefix,final=response.isclosed())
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
    commands=sys.stdin
    # Only the installed voice bundle ships this assembled asset. Source and
    # QA builds keep their own entry points and do not share schedulers.
    if (BASE/'voice/workbench.js').is_file() and BASE.parent.parts[-3:]==('Contents','Resources','payload'):
        from voice import desktop
        desktop.configure(sys.modules[__name__],server,desk.engine.STORAGE)
        commands=desktop.commands(server,commands)
    import daily
    import knowledge_feeds
    import invest_schedule
    stopped=threading.Event()
    threading.Thread(target=invest_schedule.watch,args=(stopped,),name='invest-clock',daemon=True).start()
    threading.Thread(target=knowledge_feeds.watch,args=(stopped,),name='knowledge-clock',daemon=True).start()
    threading.Thread(target=daily.watch,args=(stopped,),name='daily-clock',daemon=True).start()
    threading.Thread(target=supervise,args=(server,commands,sys.stdout),daemon=True).start()
    try: server.serve_forever(poll_interval=.15)
    except KeyboardInterrupt: pass
    finally:
        stopped.set()
        server.server_close()
