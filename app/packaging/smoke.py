"""Offline release test. No user profile, external packages or DSH requests."""
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile

CHECK = r"""
import sys, os, http.client, threading, shutil
from pathlib import Path
assert sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode
sys.path.insert(0,str(Path('app').resolve()))
import server, desk, engine, yaml, boards, native_host, restore_backup
home=Path.home()
assert home == Path.cwd().parents[4] / 'empty user'
assert engine.STORAGE == home/'Library/Application Support/Symbio'
assert Path(yaml.__file__).is_relative_to(engine.BASE)
assert yaml.safe_load((engine.ROOT/'dsh-core/remote.yml').read_text())
assert not engine.installed()
assert engine.storage_root(home/'source')==home/'source'
# Verify a synthetic desktop model without touching the machine's DSH credentials.
from unittest.mock import patch
import json
desktop=home/'.dsh'
profile=desktop/'profiles/desktop/cordis.patch.yml'
profile.parent.mkdir(parents=True,exist_ok=True)
profile.write_text(json.dumps([
    {'id':'agent-default-model','config':{'provider':'test','model':'demo'}},
    {'id':'llm-pi-ai','config':{'providers':{'test':{
        'api':'openai-completions','baseURL':'https://models.example.org/v1',
        'apiKeyEnv':'TEST_KEY','models':[{'id':'demo'}]}}}}]))
(desktop/'.credentials.yaml').touch()
with patch.object(engine.dsh_route,'DSH',profile):
    route,_=engine.profile()
    assert route['info']['configured'] and route['info']['model']=='demo'
    profile.write_text(json.dumps([{'id':'agent-default-model',
        'config':{'provider':'deepseek-account','model':'deepseek-flash'}}]))
    route,_=engine.profile()
    assert route['info']['host']=='api.deepseek.com'
    for scene in desk.SCENES:
        info,items=native_host.make_route(scene,home,home,'http://127.0.0.1:18761','','')
        assert info==route['info']
        plugins={entry['id']:entry for entry in items if 'id' in entry}
        assert not plugins['llm-deepseek-account']['disabled']
        assert plugins['llm-pi-ai']['disabled']
        assert 'credentials' not in plugins
profile.unlink()
assert len(desk.SCENES)==9 and not desk.action(dict(op='state'))['tasks']
for scene in desk.SCENES:
    assert (engine.WORK/'.dsh/skills'/('desk-'+scene)/'SKILL.md').is_file()
    assert desk.action(dict(op='boardOpen',scene=scene))['rev']==0
action=desk.action
root=engine.STORAGE
if sys.argv[1]=='write':
    assert not (root/'本地资料').exists()
    task=action(dict(op='save',title='Release test',scene='read',fields=['Sample','','',''],
                     state='进行中',step=desk.SCENES['read']['steps'][0],practice=True))
    assert 'Sample' in action(dict(op='preview',id=task['id'],rev=task['rev'],practice=True))['prompt']
    backup=action(dict(op='backup',practice=True))
    assert Path(backup['path']).parent==root/'本地备份'
    assert restore_backup.restore(Path(backup['path']),root/'本地备份').is_dir()
# Exercise lazy imports on both a fresh launch and a restart, without sending requests.
invest = dict(scene='invest', practice=True)
reader = dict(scene='read', practice=True)
for practice in (False, True):
    scope = dict(scene='invest', practice=practice)
    assert set(action(dict(scope, op='investSources'))['sessions']) == {'CN', 'HK'}
    for op, key in [('PaperList','items'), ('Store','stocks'), ('Capacity','runs'),
                    ('Discover','items'), ('RunList','items'), ('ReportList','items'),
                    ('IndustryRead','topics'), ('ExperimentList','items')]:
        request = dict(scope, op='invest'+op)
        if op in ('RunList','ReportList','IndustryRead','ExperimentList'):
            request['code'] = '00700.HK'
        assert not action(request)[key], op
# Import the real video workers and exercise the image codecs inside the shipped interpreter.
import importlib, io, uuid
from zoneinfo import ZoneInfo
from PIL import Image, ImageDraw
import studio_design
for module in engine.BASE.glob('studio_*.py'):
    importlib.import_module(module.stem)
assert ZoneInfo('Asia/Shanghai') and studio_design.ready()
canvas = Image.new('RGB', (100, 48))
ImageDraw.Draw(canvas).text((1, 1), '视频', font=studio_design.font(24), fill='white')
assert canvas.getbbox()
for fmt in ('JPEG', 'PNG'):
    buf = io.BytesIO()
    canvas.save(buf, format=fmt)
    with Image.open(buf) as image:
        image.load()
        assert image.size == canvas.size
for practice in (False, True):
    scope = dict(scene='video', practice=practice)
    title = '海边' if practice else '山顶'
    if sys.argv[1]=='write':
        assert not action(dict(scope, op='makerContentList'))['projects']
        def write_video(op, state=None, **fields):
            args = dict(scope, op='makerContent'+op, actionId=uuid.uuid4().hex, rev=0, epoch=0)
            if state:
                args.update({key: state[key] for key in ('projectId', 'rev', 'epoch')})
            return action(dict(args, **fields))
        def approve(state, part):
            return write_video('Confirm', state, part=part, version=state['refs'][part], approved=True)
        state = write_video('Create', value=dict(title=title, angle='星空', seconds=300, platforms=['B 站']))
        state = write_video('Edit', approve(state, 'topic'), part='interview',
                            value=dict(turns=[dict(question='拍什么？', answer='星光。')]))
        state = write_video('Edit', state, part='brief', value=dict(audience='通勤者', point='光', style='观察'))
        state = write_video('Edit', state, part='copy', value=dict(body='抬头。'))
        shot = dict(id='1'*16, chapter='起', visual='天空', line='抬头。', frames=9000)
        state = write_video('Edit', approve(state, 'copy'), part='script', value=dict(shots=[shot]))
        state = write_video('Edit', approve(state, 'script'), part='selection',
                            value=dict(scriptRev=state['refs']['script'], ranges=[[0, 3600]]))
    project, = action(dict(scope, op='makerContentList'))['projects']
    assert project['title']==title
    opened = action(dict(scope, op='makerContentOpen', projectId=project['projectId']))
    assert opened['documents']['selection']['ranges']==[[0, 3600]]
    assert opened['documents']['interview']['turns'][0]['answer']=='星光。'
    assert not action(dict(scope, op='makerContentScheduleGet'))['active']
    zipped = action(dict(op='backup', practice=practice))
    copy = restore_backup.restore(Path(zipped['path']), root/'本地备份', practice=practice)
    assert (copy/'内容视频/工程.sqlite3').is_file()
    if practice:
        zone_root = copy.parent/('check-'+sys.argv[1])
        zone_root.mkdir()
        copy.rename(zone_root/'练习区')
        copy = zone_root
    with patch.object(desk, 'DATA', copy):
        restored = action(dict(scope, op='makerContentOpen', projectId=project['projectId']))
        assert restored['documents']==opened['documents'] and restored['rev']==opened['rev']
assert action(dict(reader, op='bookLibrary'))['items'] == []
assert action(dict(reader, op='bookEpubExample'))['text']
assert (engine.BASE/'books/mist.pdf').read_bytes().startswith(b'%PDF-')
for scope in (invest, reader):
    panel = action(dict(scope, op='aiPanelOpen'))
    assert panel['backend'] == 'codex' and panel['scene'] == scope['scene'] and not panel['turns']
assert len(action(dict(op='state',practice=True))['tasks'])==1
assert not action(dict(op='state'))['tasks']
assert not (engine.ROOT/'本地资料').exists()
srv=server.ThreadingHTTPServer(('127.0.0.1',0),server.Local)
from voice import desktop
desktop.configure(server, srv, root)
for practice in (True, False):
    result=srv.voice_tools.handle(dict(op='voicePlan',request=server.secrets.token_hex(16),
        practice=practice,plan=dict(mode='priorities',scenes=list(desk.SCENES))))
    assert len(result['steps'])==11, result['steps']
    assert ('Release test' in str(result['rows']))==practice, result['rows']
srv.desktop_key=server.secrets.token_hex(32)
threading.Thread(target=srv.serve_forever,daemon=True).start()
try:
    for url in server.ASSETS:
        con=http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=6)
        con.request('GET',url,headers={'X-Symbio-Desktop':srv.desktop_key})
        response=con.getresponse()
        assert response.status==200 and response.read(),url
        con.close()
finally:
    srv.shutdown()
    srv.server_close()
"""

def test(bundle):
    verify=['/usr/bin/codesign','--verify','--strict','--deep']
    subprocess.run([*verify,bundle],check=True)
    info=plistlib.loads((bundle/'Contents/Info.plist').read_bytes())
    assert info['SymbioStandalone'] and info['CFBundleShortVersionString']=='5.0.0'
    assert info['LSMinimumSystemVersion']=='26.0' and info['NSMicrophoneUsageDescription']
    assert info['CFBundleIdentifier']=='local.symbio.workbench'
    res=bundle/'Contents/Resources'
    assert (res/'model.gguf').stat().st_size==1834426016
    assert (res/'Qwen3-License.txt').is_file() and (res/'llama-license.txt').is_file()
    assert (bundle/'Contents/Frameworks/libllama.dylib').is_file()
    assert not (res/'payload/app/voice/synthetic').exists()
    script=(res/'payload/app/voice/workbench.js').read_text()
    assert 'const synthetic=false' in script and 'const installedVoice=true' in script
    assert 'src="/voice-a.js"' in (res/'payload/app/index.html').read_text()
    assert not any(p.name in {'本地资料','本地备份','.git','.credentials.yaml','node_modules'}
                   for p in bundle.rglob('*'))
    with tempfile.TemporaryDirectory() as base:
        base=Path(base).resolve()
        app=base/'Test Applications'/'Symbio.app'
        home=base/'empty user'
        home.mkdir()
        subprocess.run(['/usr/bin/ditto',bundle,app],check=True)
        resources=app/'Contents/Resources'
        for mode in ['write','read']:
            subprocess.run([resources/'runtime/bin/python3.12','-I','-S','-B','-u','-c',CHECK,mode],
                cwd=resources/'payload',check=True,timeout=35,env={'HOME':str(home),'PATH':'/usr/bin:/bin',
                    'PYTHONHOME':'/invalid','PYTHONPATH':'/invalid','LANG':'en_US.UTF-8'})
        subprocess.run([*verify,app],check=True)
    print('Standalone smoke test passed: clean home, 9 scenes, practice, backup, restore, restart, assets and signature.')


if __name__=='__main__':
    test(Path(sys.argv[1]).resolve())
