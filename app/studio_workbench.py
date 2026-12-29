"""Run only the video workbench in a local practice zone, without the native desktop."""
import argparse
from io import BytesIO
import json
import os
from pathlib import Path
import time
import webbrowser

import desk
import production
import server
import studio_content
import studio_jobs
import studio_pitch
import studio_schedule
import studio_sources
import studio_topics

BASE=Path(__file__).resolve().parent
ALLOWED = set(studio_content.READS) | set(studio_content.WRITES) | set(studio_jobs.OPS)
ALLOWED.update(studio_topics.OPS, studio_sources.OPS, studio_schedule.OPS, studio_pitch.OPS)
ALLOWED.update({'makerProfileGet','makerContentWriterPreview','makerContentWriterGenerate'})

PAGE = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="local-key" content="TOKEN_PLACEHOLDER">
<title>Symbio · 内容类视频制作</title>
<script src="/appearance.js"></script>
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/appearance.css">
<style>
body{max-width:1500px;margin:auto}
#video-label{display:flex;align-items:center;gap:12px;padding:17px 18px 6px;color:var(--sub);font-size:13px;flex-wrap:wrap}
#video-label strong{font-size:16px;color:var(--ink)}
#video-label span{margin-left:auto}
#content pre{white-space:pre-wrap;overflow-wrap:anywhere}
#content small,#content details{display:block;overflow-wrap:anywhere}
#content .row{display:flex;align-items:center;gap:6px}
#content .wrap{flex-wrap:wrap}
#content input[type=file]{max-width:100%}
</style>
<div id="video-label"><strong>共生　/　视频工作台</strong> 内容类视频制作
<span>本机练习区　·　模型发送前需授权　·　不发布</span></div>
<section id="production"></section><section id="studio"></section><span id="notice"></span>
<dialog id="pop"><div id="content"></div><div class="actions">
<button id="cancel">关闭</button><button id="ok">保存</button></div></dialog>
<script src="/maker.js"></script><script src="/video.js"></script></html>"""


def helpers():
    """Reuse the real API and modal functions, without mounting other workbenches."""
    source=(BASE/'app.js').read_text()
    # Only import the two declarations, never the desktop's DOM bootstrap.
    pieces=["'use strict'"]+[next(line for line in source.splitlines() if line.startswith(name))
                             for name in ('const $=', 'const html=')]
    pieces.extend([
            source[source.index('let practice='):source.index('let sceneOrder')],
            source[source.index('function modal('):source.index('const tag=')],
            source[source.index('function routeCard('):source.index('function modelPanel(')],
            source[source.index('async function sending('):source.index('function showRequest(')]])
    for name in ('const val=', 'const ptr='):
        pieces.append(next(line for line in source.splitlines() if line.startswith(name)))
    return '\n'.join(pieces)+'\n'


ENTRY = """
let pending=false
practice=true;scene='video'
S={tasks:[],letters:[],scenes:{video:{fields:[]}}}
const viewRoot=$('production').shadowRoot
viewRoot.addEventListener('click',event=>{
 if(event.target.closest('button')?.dataset.mk==='cvQuick'){
   event.stopImmediatePropagation()
   toast('此独立练习窗口只打开内容类工程。快速视频制作保留在 Symbio 桌面版中。')
 }
},true)
Maker.route('home')
Maker.open().then(()=>viewRoot.querySelector('[data-mk="cvStart"]')?.click())
"""


class Host(server.Local):
    def do_GET(self):
        if self.headers.get('Host') != self.origin():
            return self.send({},code=403)
        if self.path=='/':
            return self.send(PAGE.replace('TOKEN_PLACEHOLDER',server.TOKEN),'text/html')
        if self.path=='/video.js':
            return self.send(helpers()+ENTRY,'application/javascript')
        if self.path.startswith('/production/') or self.path in (
                '/style.css','/appearance.js','/appearance.css','/maker.js','/maker.css'):
            return super().do_GET()
        return self.send({},code=404)

    def do_POST(self):
        if self.path!='/api' or self.headers.get('Host')!=self.origin():
            return self.send({},code=403)
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=512000:
                return self.send({},code=400)
            raw=self.rfile.read(size)
            d=json.loads(raw)
            if not isinstance(d,dict) or d.get('practice') is not True or d.get('op') not in ALLOWED:
                return self.send({'error':'仅限视频练习区。'},code=403)
        except (TypeError,ValueError,RecursionError):
            return self.send({},code=400)
        # The existing server still checks the original origin, token, size and scene.
        original=self.rfile
        try:
            self.rfile=BytesIO(raw)
            return super().do_POST()
        finally:
            self.rfile=original


def produce(key):
    common=dict(practice=True,scene='video',projectId=desk.ident(key))
    state=desk.action(dict(common,op='makerContentOpen'))
    common.update(rev=state['rev'],epoch=state['epoch'])
    options=desk.action(dict(common,op='makerContentJobPilotScope'))
    return desk.action(dict(common,op='makerContentJobStart',mode='pilot',approved=True,options=options))


def main():
    parser=argparse.ArgumentParser(description='内容类视频制作 · 仅本机练习区')
    parser.add_argument('--data',type=Path,required=True,help='隔离练习资料的父目录')
    parser.add_argument('--produce',metavar='PROJECT',help='委托单期自主试映，允许刷新本期公开订阅及本地模型制作，停止在验收前')
    parser.add_argument('--open',action='store_true',help='启动后在浏览器打开')
    parser.add_argument('--hours',type=int,default=2,choices=range(1,25))
    args=parser.parse_args()
    os.umask(0o077)
    home=args.data.expanduser().resolve()
    if home==desk.DATA.resolve() or (home/'练习区').is_symlink():
        parser.error('请选择独立的练习资料目录。')
    home.mkdir(parents=True,mode=0o700,exist_ok=True)
    desk.DATA=home
    helpers()
    with server.ThreadingHTTPServer(('127.0.0.1',0),Host) as http:
        http.timeout=3
        http.daemon_threads=False
        url='http://127.0.0.1:'+str(http.server_port)+'/'
        print('Symbio · 内容类视频制作　'+url,flush=True)
        print('仅本机练习。按 Control-C 停止。窗口有效 %d 小时，文件继续保留。'%args.hours,flush=True)
        if args.produce:
            job=produce(args.produce)
            print('自主制作已开始 · '+job['id'],flush=True)
        if args.open:
            webbrowser.open(url)
        end=time.monotonic()+args.hours*3600
        while time.monotonic()<end or production.ACTIVE:
            try:
                http.handle_request()
            except KeyboardInterrupt:
                if not production.ACTIVE:
                    break
                print('请先在工作台停止制作或等待完成。',flush=True)


if __name__=='__main__':
    main()
