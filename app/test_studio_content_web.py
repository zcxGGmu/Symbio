"""Run explicitly on macOS with python3 -B app/test_studio_content_web.py.

Exercise maker.js in a small host using the real API, modal helpers, server
dispatch and SQLite. Never run the desktop shell or use the real data directory.
"""
import base64
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from unittest.mock import patch

import desk
import server
import studio_content
import studio_workbench
import studio_sources
import studio_topics
import studio_pitch
import studio_jobs
import studio_schedule
from test_studio_topics import fixture
from test_studio_inquiry import answer, article
from test_studio_writer import offline
from test_studio_story import LINES, model as newsroom


BASE = Path(__file__).resolve().parent
ALLOWED = studio_workbench.ALLOWED
PAGE = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="local-key" content="TOKEN_PLACEHOLDER">
<script src="/appearance.js"></script>
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/appearance.css">
<link rel="stylesheet" href="/lanhuan.css">
<section id="production"></section><section id="studio"></section><span id="notice"></span>
<dialog id="pop"><div id="content"></div><div class="actions">
<button id="cancel">关闭</button><button id="ok">保存</button></div></dialog>
<script src="/maker.js"></script><script src="/test.js"></script></html>"""


def harness():
    ui = 'classic' if os.getenv('SYMBIO_TEST_CLASSIC') else 'lanhuan'
    return studio_workbench.helpers()+f"const testUI='{ui}';\n"+(BASE / 'test_studio_content_web.js').read_text()


class Host(server.Local):
    def do_GET(self):
        if self.headers.get('Host') != self.origin():
            return self.send({}, code=403)
        if self.path.startswith('/production/'):
            return super().do_GET()
        if self.path == '/':
            return self.send(PAGE.replace('TOKEN_PLACEHOLDER', server.TOKEN), 'text/html')
        if self.path == '/test.js':
            return self.send(harness(), 'application/javascript')
        if self.path in ('/style.css', '/appearance.js', '/appearance.css', '/lanhuan.css', '/maker.js', '/maker.css'):
            return super().do_GET()
        self.send({}, code=404)

    def do_POST(self):
        if self.path != '/api':
            return self.send({}, code=403)
        size = int(self.headers.get('Content-Length', '0'))
        if not 0 < size <= 512000:
            return self.send({}, code=400)
        body = self.rfile.read(size)
        if json.loads(body)['op'] not in ALLOWED:
            return self.send({}, code=403)
        with patch.object(self, 'rfile', BytesIO(body)):
            return super().do_POST()


def run(binary, folder, width, height):
    invoke = desk.action
    answers = [dict(question='故事从哪里开始？'), dict(question='你希望谁来看？'),
               dict(audience='学生', point='光线', style='口述'),
               dict(body='故事从街灯开始。', blocks=[dict(chapter='开篇', kind='事实', refs=[1], locked=False)]),
               dict(shots=[dict(index=1, chapter='开篇', visual='路口的灯')],
                    plan=dict(assets='夜景', rights='自摄', budget='一小时', checks='隐私'))]

    replies = iter(answers)

    def respond(route, prompt):
        if prompt.startswith(('你是中文视频研究员', '你是中文视频主编')):
            return answer(route, prompt)
        return json.dumps(next(replies))

    def sample(url):
        report, rows = fixture(url)
        for row in rows:
            row['summary'] = '照明 <img src=x>'
            row['url'] = row['url'].replace('example.org', 'space.bilibili.com')
        return report, rows

    def dispatch(request):
        if request['op'] == 'makerProfileGet':
            return dict(name='练习', engines={})
        desk.check(request['op'] in ALLOWED, 'Unexpected operation')
        if request['op']=='makerContentJobPilotScope':
            return dict(trial=dict(tracks={'曲目':'fake'},maxPictures=32,model='离线替身'),
                        research=dict(articles=[],feeds=[],limit=12),visuals=dict(library=[]),extraPictures=8)
        return invoke(request)

    with patch.object(desk, 'DATA', folder / str(width)), patch.object(desk, 'action', dispatch), \
            patch('studio_discovery.fetch', side_effect=sample), \
            patch.object(desk.engine, 'scoped_profile', side_effect=offline), \
            patch('news_sources.download', side_effect=lambda spec:('<p>'+''.join(LINES)+'</p>').encode()+article(spec)), \
            patch('studio_director_tools.write',side_effect=newsroom), \
            patch('studio_director_tools.check_models'), \
            patch('studio_dossier.questions', return_value=[dict(question='核对采访变化',keys=['采访'])]), \
            patch.object(desk.engine, 'run', side_effect=respond) as model, \
            server.ThreadingHTTPServer(('127.0.0.1', 0), Host) as http:
        http.desktop_key = 'test'
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            print(f'Video UI {width} × {height}', flush=True)
            subprocess.run([binary, str(http.server_port), str(width), str(height)], check=True, timeout=75)
            assert model.call_count == len(answers)+2
            assert not (desk.DATA / '内容视频').exists()
            if studio_jobs.design.ready() and all(studio_jobs.cut.media.tools().get(k) for k in ('ffmpeg','ffprobe')):
                with tempfile.TemporaryDirectory(dir=folder) as temp, patch.object(desk,'DATA',Path(temp)), \
                        patch(__name__+'.harness',return_value=harness().replace('run().then(', 'pipeline().then(')):
                    print('General production workflow',flush=True)
                    subprocess.run([binary,str(http.server_port),str(width),str(height)],check=True,timeout=45)
            import studio_demo
            from test_studio_demo import fixture as demo_fixture
            if studio_demo.media.tools()['ffmpeg'] and studio_demo.media.tools()['ffprobe']:
                with tempfile.TemporaryDirectory(dir=folder) as temp, patch.object(desk, 'DATA', Path(temp)), \
                        patch.object(desk.ZONE, 'practice', True, create=True):
                    raw, movie, timeline = demo_fixture(Path(temp))
                    rendered = studio_demo.attach(raw, movie, timeline)
                    script = harness().replace('run().then(', 'reviewDemo().then(')
                    with patch(__name__+'.harness', return_value=script):
                        print('Demo playback and review', flush=True)
                        subprocess.run([binary, str(http.server_port), str(width), str(height)], check=True, timeout=30)
                    import studio_content as content
                    from test_studio_delivery import fixture as deliver
                    with content.database() as db:
                        project = content.view(db, content.get(db, rendered['projectId'], desk.journal()))
                    sid=project['documents']['script']['shots'][0]['id']
                    review=dict(model='测试',read=1,matched=1,changes=[],voice='测试',score=[],
                                visuals=[dict(shot=sid,kind='步骤图解',title='第一次登记',ref=[1],inserts=1,photo=None)],
                                pictures=[dict(shot=sid,selected=2,matches=[.23,.33],role='主景'),
                                          dict(shot='e'*16,parent=sid,role='细节',paletteShift=.25,similarity=.54,
                                               selected=1,matches=[.32,.28])],
                                demo=dict(checked=1),film=dict(checked=1,rms=-22,matches=[.28]))
                    delivered = deliver(Path(temp), project, dict(timeline,plates={sid:dict(source='import')},mix=dict(director=review)))
                    images=[base64.b64encode((Path(temp)/f'{n}wide.jpg').read_bytes()).decode() for n in (1,2)]
                    # Crash fixture without a live lease. Then delay the first retry until cancelled.
                    import studio_audit
                    job = dict(id=desk.uid(), mode='audit', state='working', rev=delivered['rev'],
                               epoch=delivered['epoch'], options={})
                    studio_jobs.progress.begin(job, {})
                    home = studio_jobs.inputs.root(delivered['projectId'])
                    home.mkdir(parents=True, exist_ok=True)
                    studio_jobs.inputs.save(home/'任务.json', job)
                    review_movie = studio_audit.review

                    def hold_first(p, report, poll):
                        if review_task.call_count == 1:
                            report.checkpoint('核对测试帧', 1, 2, '帧')
                            for _ in range(300):
                                poll()
                                time.sleep(.05)
                        return review_movie(p, report, poll)

                    from test_studio_sound import offline_sound, fake_repair
                    with offline_sound(drift=125), patch('studio_retouch.repair',side_effect=fake_repair), \
                            patch('studio_audit.review', side_effect=hold_first) as review_task, \
                            patch('studio_director_tools.compare',return_value=dict(images=images)) as pair, \
                            patch(__name__+'.harness', return_value=harness().replace('run().then(', 'reviewFilm().then(')):
                        print('Delivery and C4', flush=True)
                        subprocess.run([binary, str(http.server_port), str(width), str(height)], check=True, timeout=55)
                        assert pair.call_count==1 and pair.call_args.args[1]==sid
        finally:
            http.shutdown()
            thread.join()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        binary = folder / 'web'
        subprocess.run(['clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit',
                        BASE / 'test_studio_content_web.m', '-o', binary], check=True)
        for size in [(1440, 900), (1024, 768), (800, 700), (390, 844)]:
            run(binary, folder, *size)
