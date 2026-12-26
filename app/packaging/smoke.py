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
assert set(action(dict(invest, op='investSources'))['sessions']) == {'CN', 'HK'}
assert action(dict(invest, op='investPaperList'))['items'] == []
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
    assert info['SymbioStandalone'] and info['CFBundleShortVersionString']=='4.0.1'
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
